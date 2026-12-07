#!/usr/bin/env node
// Owner-run publish (docs/PUBLISHING.md). Publishes the packages whose version has no release tag yet,
// from a FRESH clone of origin/main at the commit you name, never from the folder you are standing in,
// and only to the public npm registry.
//
//   node scripts/publish.mjs --commit <sha> --dry-run   everything except `npm publish`, the tag and the pushes
//   node scripts/publish.mjs --commit <sha>             publish (npm asks for your 2FA code itself)
//
// Run it with plain `node`, not `npm run`: npm run hands the checkout's .npmrc (including node-options)
// and node_modules/.bin to everything the script starts, so the script refuses to run under it.
//
// Run it yourself. An assistant never publishes, never logs in to npm and never handles a token or OTP;
// this script never reads, stores or prints either (npm prompts for the OTP on your terminal).
// macOS and Linux only (it spawns `npm` without a shell, which does not find npm.cmd on Windows).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

export class Refusal extends Error {}
const refuse = (msg) => {
  throw new Refusal(msg);
};

/** Every npm call that talks to a registry is pinned here, so no .npmrc, env or scope setting can redirect it. */
export const REGISTRY = "https://registry.npmjs.org/";
const SELF = fileURLToPath(import.meta.url);
const SUITE = [["ci"], ["run", "typecheck"], ["test"], ["run", "build"], ["run", "mutation"]];

/**
 * The environment for every npm command run in the clone except the registry calls (view, whoami,
 * publish, which need your login): no npm_config_* variable, and user and global npm config pointed at
 * two empty files, so no `node-options` (or anything else) from your ~/.npmrc or shell reaches the
 * install, the tests or the build whose dist/ is packed. Only the clone's own .npmrc applies.
 * (Two files, not /dev/null twice: npm refuses to load one file as both user and global config.)
 */
export function isolatedEnv(base, dir) {
  // GIT_* too: no git setting of yours (GIT_DIR, GIT_WORK_TREE, ...) reaches the suite.
  const env = Object.fromEntries(Object.entries(base).filter(([k]) => !/^(npm_config_|GIT_)/i.test(k)));
  const user = join(dir, "empty-user.npmrc");
  const global = join(dir, "empty-global.npmrc");
  writeFileSync(user, "");
  writeFileSync(global, "");
  return { ...env, NPM_CONFIG_USERCONFIG: user, NPM_CONFIG_GLOBALCONFIG: global };
}

/**
 * The environment for every git command run on the clone (clone, checks, checkout, status, tag,
 * commit, push): no GIT_* variable from your shell, and no global or system git config, so none of
 * your hooks, filters (smudge/clean), fsmonitor or other settings reach the files that are built and
 * packed. Your identity is carried over by name and email only (for the tag and the record commit).
 * Credentials for an https origin come from GitHub CLI's helper (GIT_FLAGS); an ssh origin uses ssh.
 */
export function isolatedGitEnv(base, dir, ident) {
  const env = Object.fromEntries(Object.entries(base).filter(([k]) => !/^GIT_/i.test(k)));
  const global = join(dir, "empty.gitconfig");
  writeFileSync(global, "");
  const who = ident ? { GIT_AUTHOR_NAME: ident.name, GIT_AUTHOR_EMAIL: ident.email, GIT_COMMITTER_NAME: ident.name, GIT_COMMITTER_EMAIL: ident.email } : {};
  return { ...env, ...who, GIT_CONFIG_GLOBAL: global, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" };
}
// core.attributesFile and core.excludesFile default to files under ~/.config/git even with no global
// config, so they are switched off by name: attributes such as `text eol=crlf` would change the bytes
// packed, and an ignore file could hide an untracked file from the clean checks.
export const GIT_FLAGS = [
  "-c", "core.hooksPath=/dev/null",
  "-c", "core.fsmonitor=false",
  "-c", "core.attributesFile=/dev/null",
  "-c", "core.excludesFile=/dev/null",
  "-c", "credential.helper=!gh auth git-credential",
];
/** The only origins a release is cloned from. */
export const ORIGINS = /^(https:\/\/github\.com\/altimist\/app-sdk|git@github\.com:altimist\/app-sdk)(\.git)?$/;

export function realExec(cmd, args, { cwd, inherit = false, env } = {}) {
  const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8", stdio: inherit ? "inherit" : "pipe" });
  if (r.error) return { status: 1, stdout: "", stderr: String(r.error) };
  return { status: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

async function realAsk(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

export function parseArgs(argv) {
  const opts = { commit: undefined, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dry-run") opts.dryRun = true;
    else if (argv[i] === "--commit") opts.commit = argv[++i];
    else refuse(`unknown argument ${argv[i]}. Usage: --commit <sha> [--dry-run]`);
  }
  if (!opts.commit || !/^[0-9a-f]{7,40}$/.test(opts.commit)) refuse("name the commit to publish: --commit <sha> (7 to 40 hex characters)");
  if (!opts.dryRun && opts.commit.length !== 40) refuse("a real run needs the full 40-character commit sha (git rev-parse origin/main)");
  return opts;
}

export const sriOf = (buf) => `sha512-${createHash("sha512").update(buf).digest("base64")}`;

/** --registry, plus the package's scope registry, which npm would otherwise prefer over --registry. */
const pin = (name) => [`--registry=${REGISTRY}`, ...(name?.startsWith("@") ? [`--${name.split("/")[0]}:registry=${REGISTRY}`] : [])];

/**
 * deps (tests replace these): exec, ask, log, env, origin (clone URL), selfPath, now, tmp, retryMs.
 * Test-only, never reachable from the command line: branch (default "main") and manifestOverride
 * (fields laid over each package.json for the checks only).
 */
export async function main(argv, deps = {}) {
  const exec = deps.exec ?? realExec;
  const ask = deps.ask ?? realAsk;
  const log = deps.log ?? ((s) => console.log(s));
  const env = deps.env ?? process.env;
  const selfPath = deps.selfPath ?? SELF;
  const branch = deps.branch ?? "main";
  const now = deps.now ?? (() => new Date());

  if (env.npm_lifecycle_event) refuse("run this with `node scripts/publish.mjs`, not `npm run`: npm run passes the checkout's .npmrc and node_modules/.bin to everything it starts");
  if (env.NODE_OPTIONS) refuse("NODE_OPTIONS is set; unset it, so no code outside the reviewed commit runs in the build or the publish");
  const npmVars = Object.keys(env).filter((k) => /^npm_config_/i.test(k));
  if (npmVars.length) refuse(`npm settings are set in the environment (${npmVars.join(", ")}); unset them, so none (node-options above all) reaches the build`);
  const opts = parseArgs(argv);
  const mode = opts.dryRun ? "DRY RUN" : "PUBLISH";

  const must = (cmd, args, o, what) => {
    const r = exec(cmd, args, o);
    if (r.status !== 0) refuse(`${what} failed${r.stderr ? `: ${r.stderr.trim()}` : ""}`);
    return r.stdout.trim();
  };

  const npmMajor = Number(must("npm", ["--version"], {}, "npm --version").split(".")[0]);
  // The packages set publishConfig.provenance, which cannot work off CI, so the publish passes
  // --provenance=false. A command-line flag overrides publishConfig from npm 10.6; npm 11 is required
  // because that is the version this was checked against (11.6.2's publish.js).
  if (!(npmMajor >= 11)) refuse(`npm 11 or later is needed (found ${npmMajor})`);

  const checkout = dirname(dirname(selfPath));
  // Your git identity, read once from your own config (useConfigOnly: git must not guess one from the
  // account name and host); everything after this runs without that config.
  const identLine = exec("git", ["-c", "user.useConfigOnly=true", "-C", checkout, "var", "GIT_COMMITTER_IDENT"], { env }).stdout.trim();
  const identMatch = identLine.match(/^(.*) <([^>]*)> \d+ [+-]\d{4}$/);
  const ident = identMatch ? { name: identMatch[1], email: identMatch[2] } : null;
  if (!ident && !opts.dryRun) refuse("no git identity: set user.name and user.email in your git config");
  const work = mkdtempSync(join(deps.tmp ?? tmpdir(), "app-sdk-release-"));
  let npmrcDir;
  const src = join(work, "src");
  try {
    // The two empty npm config files live under /tmp, not the temp folder: `npm config get` (the check
    // below) refuses to print a value that looks like a secret, and a temp path can hold a UUID.
    npmrcDir = mkdtempSync("/tmp/app-sdk-npmrc-");
    const npmEnv = isolatedEnv(env, npmrcDir);
    const gitEnv = isolatedGitEnv(env, work, ident);
    let origin = deps.origin;
    if (!origin) {
      // Read without your git config or GIT_* variables (no insteadOf, no GIT_DIR), then checked.
      origin = must("git", [...GIT_FLAGS, "-C", checkout, "remote", "get-url", "origin"], { env: gitEnv }, "reading origin");
      if (!ORIGINS.test(origin)) refuse(`origin is ${origin}; releases are cloned only from https://github.com/altimist/app-sdk or git@github.com:altimist/app-sdk`);
    }
    const slug = origin.match(/github\.com[:/](.+?)(\.git)?$/)?.[1];
    const gitx = (args) => exec("git", [...GIT_FLAGS, "-C", src, ...args], { env: gitEnv });
    log(`\n== ${mode}: fresh clone of ${origin} (${branch}); registry ${REGISTRY}`);
    must("git", [...GIT_FLAGS, "clone", "--quiet", "--branch", branch, origin, src], { env: gitEnv }, "git clone");
    const git = (args, what) => must("git", [...GIT_FLAGS, "-C", src, ...args], { env: gitEnv }, what);
    const sha = gitx(["rev-parse", "--verify", "--quiet", `${opts.commit}^{commit}`]).stdout.trim();
    if (!sha) refuse(`commit ${opts.commit} does not exist in ${origin}`);
    if (gitx(["merge-base", "--is-ancestor", sha, `origin/${branch}`]).status !== 0)
      refuse(`commit ${sha} is not on origin/${branch}; only merged commits are published`);
    git(["checkout", "--quiet", "--detach", sha], "git checkout");
    const tip = git(["rev-parse", `origin/${branch}`], "git rev-parse");
    log(git(["log", "-1", "--format=commit %H%n%cd  %s", "--date=iso"], "git log"));
    if (tip !== sha) log(`note: origin/${branch} is ahead of this commit (tip ${tip.slice(0, 9)})`);

    // Catches a stale or edited local copy of this file; it does not make your machine trustworthy.
    let committed = "";
    try {
      committed = readFileSync(join(src, "scripts/publish.mjs"), "utf8");
    } catch {}
    if (committed !== readFileSync(selfPath, "utf8"))
      refuse("this publish script differs from scripts/publish.mjs at that commit; run the reviewed version (git switch main && git pull)");

    const pending = readdirSync(join(src, ".changeset")).filter((f) => f.endsWith(".md") && f !== "README.md");
    if (pending.length) refuse(`unreleased changesets at that commit (${pending.join(", ")}): merge the version PR (npx changeset version) first`);

    const clean = (when, ignored = false) => {
      const s = git(["status", "--porcelain", ...(ignored ? ["--ignored"] : [])], "git status");
      if (s) refuse(`the clone's tree is not clean ${when}:\n${s}`);
    };
    // A fresh checkout has no ignored files either (dist/ is ignored, and would be packed).
    clean("after checkout", true);

    // npm lets a project .npmrc choose the global config file, which would undo the isolation below:
    // ask npm itself, in the clone, which files it would load.
    for (const [key, want] of [["globalconfig", npmEnv.NPM_CONFIG_GLOBALCONFIG], ["userconfig", npmEnv.NPM_CONFIG_USERCONFIG]]) {
      const r = exec("npm", ["config", "get", key], { cwd: src, env: npmEnv });
      // npm will not print a value that looks like a secret; ours never does, so that is a refusal too.
      const got = r.status === 0 ? r.stdout.trim() : /is protected/.test(r.stderr) ? "(a value npm will not print)" : refuse(`npm config get ${key} failed: ${r.stderr.trim()}`);
      if (got !== want) refuse(`in the clone npm would load ${key} ${got}, not the empty file: the committed .npmrc sets it, which would bring your own npm config back into the build`);
    }

    log("\n== Installing and running the full suite (typecheck, tests and conformance, build, mutation check)");
    for (const args of SUITE) {
      const full = args[0] === "ci" ? [...args, `--registry=${REGISTRY}`] : args;
      if (exec("npm", full, { cwd: src, inherit: true, env: npmEnv }).status !== 0) refuse(`npm ${args.join(" ")} failed`);
    }
    // Not --ignored here: node_modules/ and dist/ now exist, ignored by the repo's own .gitignore (and only
    // by it: core.excludesFile is off).
    clean("after install, tests and build");

    const rootLicence = readFileSync(join(src, "LICENSE"));
    const workspaces = JSON.parse(must("npm", ["query", ".workspace", "--json"], { cwd: src, env: npmEnv }, "npm query"));
    const candidates = [];
    const privates = new Set();
    for (const w of workspaces) {
      const manifest = { ...JSON.parse(readFileSync(join(src, w.location, "package.json"), "utf8")), ...deps.manifestOverride };
      const tag = `${manifest.name}@${manifest.version}`;
      // As Changesets and npm's workspace publish do: a private package is not for publishing yet.
      if (manifest.private === true) {
        log(`${tag}: private, skipped`);
        privates.add(manifest.name);
      } else if (manifest.private) refuse(`${tag}: "private" is ${JSON.stringify(manifest.private)}; write true (to keep it private) or remove it`);
      else if (gitx(["rev-parse", "--verify", "--quiet", `refs/tags/${tag}`]).status === 0) log(`${tag}: already released (tag exists), skipped`);
      else candidates.push({ manifest, location: w.location, tag });
    }
    for (const { manifest: m, tag } of candidates) {
      const deps = Object.keys({ ...m.dependencies, ...m.peerDependencies, ...m.optionalDependencies }).filter((d) => privates.has(d));
      if (deps.length) refuse(`${tag} depends on ${deps.join(", ")}, which is private and so is not published: nobody could install it`);
    }
    if (!candidates.length) {
      log("\nNothing to publish: every package is private or its version already has a release tag.");
      return { published: [], records: [] };
    }

    log(`\n== Checking ${candidates.map((c) => c.tag).join(", ")}`);
    for (const { manifest: m, location, tag } of candidates) {
      if (m.version === "0.0.0") refuse(`${tag}: 0.0.0 is the placeholder version; merge a version PR (npx changeset version) first`);
      if (typeof m.license !== "string" || !m.license.trim() || m.license.trim().toUpperCase() === "UNLICENSED")
        refuse(`${tag}: licence is ${JSON.stringify(m.license ?? null)}. A public package needs a real licence`);
      let own = null;
      try {
        own = readFileSync(join(src, location, "LICENSE"));
      } catch {}
      // npm ships a LICENSE only from the package's own folder, so each package keeps a copy of the root one.
      if (!own?.equals(rootLicence)) refuse(`${tag}: ${location}/LICENSE is ${own ? "not the same as" : "missing; copy"} the root LICENSE`);
      const v = exec("npm", ["view", tag, "version", "--json", ...pin(m.name)], { cwd: work });
      if (v.status === 0 && v.stdout.trim())
        refuse(`${tag} is on npm but has no release tag. Never publish it again. If an earlier run published it, check \`npm view ${tag} dist.integrity --registry=${REGISTRY}\` against its release record (or the integrity this script printed), then tag the commit by hand: git tag -a ${tag} <sha> && git push origin refs/tags/${tag}. Otherwise bump the version with a changeset`);
      if (v.status !== 0 && !/E404|404 Not Found/.test(v.stdout + v.stderr))
        refuse(`could not ask npm whether ${tag} exists: ${(v.stderr || v.stdout).trim()}`);
    }

    const npmUser = exec("npm", ["whoami", ...pin()], { cwd: work });
    if (!opts.dryRun && npmUser.status !== 0) refuse(`not logged in to ${REGISTRY}. Run \`npm login --registry=${REGISTRY}\` yourself, then run this again`);
    const who = { git: ident ? `${ident.name} <${ident.email}>` : null, npm: npmUser.status === 0 ? npmUser.stdout.trim() : null };

    const recordBranch = `release-record/${sha.slice(0, 9)}`;
    const pushRecords = () => {
      git(["switch", "--quiet", "-c", recordBranch, `origin/${branch}`], "git switch");
      for (const r of records) {
        const file = join(src, "releases", `${r.package}@${r.version}.json`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(r, null, 2)}\n`);
      }
      git(["add", "releases"], "git add");
      git(["commit", "--quiet", "-m", `chore(release): record ${records.map((r) => `${r.package}@${r.version}`).join(", ")}`], "git commit");
      git(["push", "--quiet", "origin", recordBranch], "git push record branch");
      return slug ? `https://github.com/${slug}/compare/${branch}...${recordBranch}?expand=1` : `branch ${recordBranch} on ${origin}`;
    };

    const packs = join(work, "packs");
    mkdirSync(packs);
    const published = [];
    const records = [];
    try {
      for (const { manifest: m, tag } of candidates) {
        log(`\n== ${tag}`);
        const [info] = JSON.parse(must("npm", ["pack", "--workspace", m.name, "--json", "--pack-destination", packs], { cwd: src, env: npmEnv }, `npm pack ${m.name}`));
        const tarball = join(packs, info.filename);
        const integrity = sriOf(readFileSync(tarball));
        if (info.integrity !== integrity) refuse(`${tag}: npm pack reported ${info.integrity} but the tarball hashes to ${integrity}`);
        if (!info.files.some((f) => f.path === "LICENSE")) refuse(`${tag}: the tarball has no LICENSE file`);
        log(`tarball  ${info.filename} (${info.size} bytes, ${info.files.length} files)`);
        for (const f of info.files) log(`  ${String(f.size).padStart(8)}  ${f.path}`);
        log(`integrity ${integrity}`);
        const typed = (await ask(`Type the package name to ${opts.dryRun ? "confirm (dry run, nothing is published)" : `publish it to ${REGISTRY}`}: `)).trim();
        if (typed !== m.name) refuse(`confirmation did not match ${m.name}; stopped`);
        // The file is read again by npm publish: refuse if it changed while waiting for you.
        if (sriOf(readFileSync(tarball)) !== integrity) refuse(`${tag}: the tarball changed on disk after it was hashed; nothing was published for it`);

        const record = { package: m.name, version: m.version, commit: sha, integrity, tarball: info.filename, registry: REGISTRY, origin, tag: null, publishedAt: now().toISOString(), publishedBy: who, provenance: false, dryRun: opts.dryRun };
        if (opts.dryRun) {
          log(`dry run: would run  npm publish ${info.filename} --access public --provenance=false ${pin(m.name).join(" ")}`);
          log(`dry run: would check ${REGISTRY}'s dist.integrity, then tag ${tag} on ${sha.slice(0, 9)} and push the tag`);
          records.push(record);
          continue;
        }
        if (exec("npm", ["publish", tarball, "--access", "public", "--provenance=false", ...pin(m.name)], { cwd: work, inherit: true }).status !== 0)
          refuse(`npm publish ${tag} failed. Before retrying, check \`npm view ${tag} version --registry=${REGISTRY}\``);
        published.push(tag);
        let remote = "";
        for (let i = 0; i < 6 && remote !== integrity; i++) {
          if (i) await new Promise((r) => setTimeout(r, deps.retryMs ?? 5000));
          remote = exec("npm", ["view", tag, "dist.integrity", ...pin(m.name)], { cwd: work }).stdout.trim();
        }
        if (remote !== integrity)
          refuse(`${tag} WAS PUBLISHED but ${REGISTRY} reports integrity ${remote || "(none)"}, not ${integrity}. Not tagged. Investigate before anything else (docs/PUBLISHING.md)`);
        records.push(record);
        log(`${REGISTRY} has ${tag} with the same integrity. Release record:\n${JSON.stringify(record, null, 2)}`);
        git(["tag", "-a", tag, sha, "-m", `${tag}\n\nintegrity ${integrity}\nregistry ${REGISTRY}\norigin ${origin}\npublished by the owner from a fresh clone (no npm provenance)`], `git tag ${tag}`);
        git(["push", "--quiet", "origin", `refs/tags/${tag}`], `git push tag ${tag}`);
        record.tag = tag;
        log(`tagged and pushed ${tag}. Release record (final):\n${JSON.stringify(record, null, 2)}`);
      }
    } catch (e) {
      if (opts.dryRun || !published.length) throw e;
      const recorded = records.map((r) => `${r.package}@${r.version}`);
      const unrecorded = published.filter((t) => !recorded.includes(t));
      let note = unrecorded.length ? ` Published with no record (integrity not confirmed): ${unrecorded.join(", ")}.` : "";
      if (records.length) {
        try {
          note += ` Release records pushed for ${recorded.join(", ")}; open their PR: ${pushRecords()}`;
        } catch (e2) {
          note += ` The release records for ${recorded.join(", ")} could not be pushed (${e2.message}); the last copy of each printed above is the one to commit under releases/ by hand`;
        }
      }
      refuse(`${e.message}\nAlready published: ${published.join(", ")}.${note}`);
    }

    if (opts.dryRun) {
      log("\n== Release records that a real run would commit:");
      for (const r of records) log(JSON.stringify(r, null, 2));
      log(`\nDry run finished. Nothing was published, tagged or pushed.`);
      return { published, records };
    }
    let url;
    try {
      url = pushRecords();
    } catch (e) {
      refuse(`${e.message}. Published and tagged: ${published.join(", ")}. The release records are printed above (each "final" copy, with its tag): commit them under releases/ by hand`);
    }
    log(`\nPublished ${published.join(", ")} to ${REGISTRY}. Release records pushed to ${recordBranch}; open its PR:\n${url}`);
    return { published, records };
  } finally {
    rmSync(work, { recursive: true, force: true });
    if (npmrcDir) rmSync(npmrcDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(
    () => process.exit(0),
    (e) => {
      if (e instanceof Refusal) console.error(`\nRefused: ${e.message}`);
      else console.error(e);
      process.exit(1);
    },
  );
}
