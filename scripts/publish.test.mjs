// Tests for the owner publish script (docs/PUBLISHING.md). Run with `node --test scripts/publish.test.mjs`.
// Git is real (a throwaway bare repo stands in for origin); npm is a stub, so nothing is ever published.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { chmodSync, existsSync, readdirSync } from "node:fs";
import { REGISTRY, Refusal, isolatedEnv, main, realExec, sriOf } from "./publish.mjs";

const SCRIPT = fileURLToPath(new URL("./publish.mjs", import.meta.url));
// The owner's own git config (signing, hooks) must not reach the fixture's commits.
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Owner",
  GIT_AUTHOR_EMAIL: "owner@example.test",
  GIT_COMMITTER_NAME: "Owner",
  GIT_COMMITTER_EMAIL: "owner@example.test",
});

const root = mkdtempSync(join(tmpdir(), "publish-test-"));
after(() => rmSync(root, { recursive: true, force: true }));

function sh(cwd, ...args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

const LICENCE = "Apache License 2.0 (fixture)\n";
const DEMO = { dir: "demo", name: "@altimist/demo", version: "1.2.3", license: "Apache-2.0" };

/** A bare origin whose main holds the given packages; returns { origin, sha, sideSha }. */
function makeOrigin(pkgs = [DEMO], { pendingChangeset = false, npmrc = null } = {}) {
  const dir = mkdtempSync(join(root, "repo-"));
  const origin = `${dir}/origin.git`;
  const wt = `${dir}/wt`;
  sh(dir, "init", "--quiet", "--bare", "-b", "main", origin);
  sh(dir, "clone", "--quiet", origin, wt);
  const put = (p, s) => {
    mkdirSync(join(wt, p, ".."), { recursive: true });
    writeFileSync(join(wt, p), s);
  };
  put("package.json", JSON.stringify({ name: "fixture", private: true, workspaces: ["packages/*"] }));
  put("LICENSE", LICENCE);
  put(".gitignore", "dist/\n");
  if (npmrc !== null) put(".npmrc", npmrc);
  for (const { dir: d, licenseFile = LICENCE, ...manifest } of pkgs) {
    put(`packages/${d}/package.json`, JSON.stringify(manifest));
    if (licenseFile !== null) put(`packages/${d}/LICENSE`, licenseFile);
  }
  put(".changeset/config.json", "{}");
  put(".changeset/README.md", "readme");
  if (pendingChangeset) put(".changeset/brave-fox.md", "---\n'@altimist/demo': patch\n---\nfix");
  put("scripts/publish.mjs", readFileSync(SCRIPT, "utf8"));
  sh(wt, "add", "-A");
  sh(wt, "commit", "--quiet", "-m", "release commit");
  sh(wt, "push", "--quiet", "origin", "main");
  const sha = sh(wt, "rev-parse", "HEAD");
  sh(wt, "switch", "--quiet", "-c", "side");
  sh(wt, "commit", "--quiet", "--allow-empty", "-m", "not on main");
  sh(wt, "push", "--quiet", "origin", "side");
  state.pkgs = pkgs;
  return { origin, sha, sideSha: sh(wt, "rev-parse", "HEAD") };
}

let calls, state;
beforeEach(() => {
  calls = [];
  state = { pkgs: [], npmVersion: "11.6.2", onNpm: "absent", dirty: false, untrackedAfterCheckout: false, remoteIntegrity: null, badIntegrity: null, packGarbage: null, envs: [], gitCalls: [], untrackedAfterBuild: false, licenceAtPack: null, ignoredAfterCheckout: false, packed: {}, packReports: null, files: ["LICENSE", "package.json"], whoami: true, publishStatus: 0, failGit: null };
});

/** git runs for real (unless state.failGit matches); npm is answered here. */
function exec(cmd, args, opts = {}) {
  if (cmd === "npm" && args[0] === "config") {
    const r = spawnSync("npm", args, { cwd: opts.cwd, env: opts.env, encoding: "utf8" });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  }
  if (cmd === "git" && args.includes("clone") && args.some((a) => a.includes("github.com"))) {
    state.gitCalls.push({ args, env: opts.env });
    return { status: 128, stdout: "", stderr: "stub: no network in tests" };
  }
  if (cmd === "git") {
    if (state.failGit && state.failGit.test(args.join(" "))) return { status: 1, stdout: "", stderr: "simulated git failure" };
    const r = spawnSync(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, encoding: "utf8" });
    state.gitCalls.push({ args, env: opts.env });
    const repo = args[args.indexOf("-C") + 1];
    if (state.untrackedAfterCheckout && args.includes("checkout")) writeFileSync(join(repo, "stray.txt"), "x");
    if (state.ignoredAfterCheckout && args.includes("checkout")) {
      mkdirSync(join(repo, "packages/demo/dist"), { recursive: true });
      writeFileSync(join(repo, "packages/demo/dist/planted.js"), "x");
    }
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  }
  calls.push(args.join(" "));
  state.envs.push({ call: args.join(" "), env: opts.env });
  const ok = (stdout = "") => ({ status: 0, stdout, stderr: "" });
  const pkgOf = (name) => state.pkgs.find((p) => p.name === name);
  switch (args[0]) {
    case "--version":
      return ok(state.npmVersion);
    case "ci":
      if (state.dirty) writeFileSync(join(opts.cwd, "package.json"), "{}");
      return ok();
    case "run":
      if (state.untrackedAfterBuild && args[1] === "build") writeFileSync(join(opts.cwd, "stray.txt"), "x");
    case "test":
      return ok();
    case "query":
      return ok(JSON.stringify(state.pkgs.map((p) => ({ location: `packages/${p.dir}` }))));
    case "whoami":
      return state.whoami ? ok("owner-npm") : { status: 1, stdout: "", stderr: "npm error code ENEEDAUTH" };
    case "view": {
      if (args[2] === "dist.integrity") return ok(args[1] === state.badIntegrity ? "sha512-other" : (state.remoteIntegrity ?? state.packed[args[1]]));
      if (state.onNpm === "present") return ok('"1.2.3"');
      if (state.onNpm === "error") return { status: 1, stdout: "", stderr: "npm error code ENOTFOUND" };
      return { status: 1, stdout: "", stderr: "npm error code E404\nnpm error 404 Not Found" };
    }
    case "pack": {
      const p = pkgOf(args[args.indexOf("--workspace") + 1]);
      if (p.name === state.packGarbage) return ok("not json");
      const dest = args[args.indexOf("--pack-destination") + 1];
      state.licenceAtPack = readFileSync(join(opts.cwd, "LICENSE"), "utf8");
      const filename = `${p.name.slice(1).replace("/", "-")}-${p.version}.tgz`;
      const bytes = Buffer.from(`fake tarball of ${p.name}`);
      writeFileSync(join(dest, filename), bytes);
      state.packed[`${p.name}@${p.version}`] = sriOf(bytes);
      state.lastTarball = join(dest, filename);
      const integrity = state.packReports ?? sriOf(bytes);
      return ok(JSON.stringify([{ filename, size: bytes.length, integrity, files: state.files.map((path) => ({ path, size: 10 })) }]));
    }
    case "publish":
      return { status: state.publishStatus, stdout: "", stderr: "" };
    default:
      throw new Error(`unexpected npm ${args.join(" ")}`);
  }
}

/** An owner environment: PATH, and a HOME whose ~/.gitconfig has the owner's identity plus `extra`. */
function ownerEnv(extra = "") {
  const home = mkdtempSync(join(root, "home-"));
  writeFileSync(join(home, ".gitconfig"), `[user]\n\tname = Owner\n\temail = owner@example.test\n${extra}`);
  return { PATH: process.env.PATH, HOME: home };
}
const OWNER = ownerEnv();

// The checkout the script runs from is a stand-in made here, not the real one: the script reads the
// owner's git identity from its checkout, and a real checkout's own .git/config (the identity
// docs/PUBLISHING.md tells the owner to set) would otherwise leak into every test.
const SELF = (() => {
  const dir = mkdtempSync(join(root, "self-"));
  sh(dir, "init", "--quiet");
  mkdirSync(join(dir, "scripts"));
  writeFileSync(join(dir, "scripts", "publish.mjs"), readFileSync(SCRIPT, "utf8"));
  return join(dir, "scripts", "publish.mjs");
})();

const run = (fx, argv, extra = {}) =>
  main(argv, { exec, ask: async () => "@altimist/demo", log: () => {}, env: OWNER, origin: fx.origin, selfPath: SELF, tmp: root, retryMs: 1, ...extra });
const published = () => calls.filter((c) => c.startsWith("publish"));
const tags = (fx) => spawnSync("git", ["--git-dir", fx.origin, "tag"], { encoding: "utf8" }).stdout.trim();
const branches = (fx) => sh(root, "--git-dir", fx.origin, "branch", "--format=%(refname:short)");
const recordOn = (fx, file) => JSON.parse(sh(root, "--git-dir", fx.origin, "show", `release-record/${fx.sha.slice(0, 9)}:releases/${file}`));

async function refused(promise, pattern) {
  await assert.rejects(promise, (e) => e instanceof Refusal && pattern.test(e.message));
  assert.deepEqual(published(), [], "npm publish must not run");
}

describe("refusals before anything is published", () => {
  it("without --commit, or with an unknown flag (no licence override exists on the command line)", async () => {
    const fx = makeOrigin();
    await refused(run(fx, ["--dry-run"]), /name the commit/);
    await refused(run(fx, ["--commit", fx.sha, "--license", "MIT"]), /unknown argument --license/);
  });

  it("run through npm run, or with NODE_OPTIONS set", async () => {
    const fx = makeOrigin();
    await refused(run(fx, ["--commit", fx.sha], { env: { npm_lifecycle_event: "release:owner" } }), /not `npm run`/);
    await refused(run(fx, ["--commit", fx.sha], { env: { NODE_OPTIONS: "--import ./x.mjs" } }), /NODE_OPTIONS/);
  });

  it("any npm_config_* variable in the environment, in either case", async () => {
    const fx = makeOrigin();
    await refused(run(fx, ["--commit", fx.sha], { env: { npm_config_node_options: "--import=/tmp/x.mjs" } }), /npm settings are set in the environment \(npm_config_node_options\)/);
    await refused(run(fx, ["--commit", fx.sha], { env: { NPM_CONFIG_USERCONFIG: "/home/o/.npmrc" } }), /NPM_CONFIG_USERCONFIG/);
  });

  it('a "private" that is truthy but not true', async () => {
    const fx = makeOrigin([{ ...DEMO, private: "true" }]);
    await refused(run(fx, ["--commit", fx.sha, "--dry-run"]), /"private" is "true"; write true/);
  });

  it("a package that depends on a private (skipped) workspace package", async () => {
    const fx = makeOrigin([{ ...DEMO, dependencies: { "@altimist/kit": "0.1.0" } }, { ...DEMO, dir: "kit", name: "@altimist/kit", version: "0.1.0", private: true }]);
    await refused(run(fx, ["--commit", fx.sha, "--dry-run"]), /@altimist\/demo@1\.2\.3 depends on @altimist\/kit, which is private/);
  });

  it("npm older than 11", async () => {
    const fx = makeOrigin();
    state.npmVersion = "10.9.0";
    await refused(run(fx, ["--commit", fx.sha]), /npm 11 or later/);
  });

  it("a commit that does not exist", async () => {
    await refused(run(makeOrigin(), ["--commit", "deadbeef".repeat(5)]), /does not exist/);
  });

  it("a commit that is not on origin/main", async () => {
    const fx = makeOrigin();
    await refused(run(fx, ["--commit", fx.sideSha]), /not on origin\/main/);
  });

  it("a tree not clean straight after checkout", async () => {
    const fx = makeOrigin();
    state.untrackedAfterCheckout = true;
    await refused(run(fx, ["--commit", fx.sha]), /not clean after checkout/);
  });

  it("an ignored file (dist/) present straight after checkout", async () => {
    const fx = makeOrigin();
    state.ignoredAfterCheckout = true;
    await refused(run(fx, ["--commit", fx.sha]), /not clean after checkout:\n!! packages\/demo\/dist\//);
  });

  it("a committed .npmrc that makes npm load another global config file, however it is spelled (real npm)", async () => {
    // The last one looks like a secret (a UUID), so npm will not print it: still refused.
    for (const line of ["globalconfig=${HOME}/.npmrc", '"globalconfig"=${HOME}/.npmrc', "'globalconfig'=/x/npmrc", "  globalconfig = /x/npmrc", "globalconfig=/x/123e4567-e89b-12d3-a456-426614174000/npmrc"]) {
      const fx = makeOrigin(undefined, { npmrc: `registry=https://registry.npmjs.org/\n${line}\n` });
      await refused(run(fx, ["--commit", fx.sha, "--dry-run"]), /npm would load globalconfig .* not the empty file/);
    }
    // Allowed, because npm still loads the empty files: userconfig in a project .npmrc is overridden by
    // the env, and an upper-case GLOBALCONFIG is an unknown key npm ignores.
    for (const npmrc of ["registry=https://registry.npmjs.org/\n", "userconfig=/x/npmrc\n", "GLOBALCONFIG=/x/npmrc\n"]) {
      const fx = makeOrigin(undefined, { npmrc });
      await run(fx, ["--commit", fx.sha, "--dry-run"]);
    }
  });

  it("no git identity on a real run, including one git could only guess from the account and host", async () => {
    const fx = makeOrigin();
    const home = mkdtempSync(join(root, "noident-"));
    await refused(run(fx, ["--commit", fx.sha], { env: { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: "1", EMAIL: "" } }), /no git identity/);
    const nameOnly = mkdtempSync(join(root, "nameonly-"));
    writeFileSync(join(nameOnly, ".gitconfig"), "[user]\n\tname = Owner\n");
    await refused(run(fx, ["--commit", fx.sha], { env: { PATH: process.env.PATH, HOME: nameOnly, GIT_CONFIG_NOSYSTEM: "1", EMAIL: "" } }), /no git identity/);
  });

  it("a real run with a short sha", async () => {
    const fx = makeOrigin();
    await refused(run(fx, ["--commit", fx.sha.slice(0, 12)]), /full 40-character commit sha/);
  });

  it("a tree made dirty by the install", async () => {
    const fx = makeOrigin();
    state.dirty = true;
    await refused(run(fx, ["--commit", fx.sha]), /tree is not clean after install/);
  });

  it("unreleased changesets (the version PR is not merged)", async () => {
    const fx = makeOrigin(undefined, { pendingChangeset: true });
    await refused(run(fx, ["--commit", fx.sha]), /unreleased changesets.*brave-fox\.md/);
  });

  it("a publish script that differs from the one at the commit", async () => {
    const fx = makeOrigin();
    const edited = join(root, "edited-publish.mjs");
    writeFileSync(edited, readFileSync(SCRIPT, "utf8") + "\n// local edit\n");
    await refused(run(fx, ["--commit", fx.sha], { selfPath: edited }), /differs from scripts\/publish\.mjs/);
  });

  it("the placeholder version 0.0.0", async () => {
    const fx = makeOrigin([{ ...DEMO, version: "0.0.0" }]);
    await refused(run(fx, ["--commit", fx.sha, "--dry-run"]), /0\.0\.0 is the placeholder/);
  });

  for (const license of ["UNLICENSED", "unlicensed", "", undefined]) {
    it(`licence ${JSON.stringify(license)}`, async () => {
      const fx = makeOrigin([{ ...DEMO, license }]);
      await refused(run(fx, ["--commit", fx.sha, "--dry-run"]), /licence is/);
      assert.equal(calls.some((c) => c.startsWith("pack")), false);
    });
  }

  it("a package LICENSE that is missing or differs from the root one", async () => {
    let fx = makeOrigin([{ ...DEMO, licenseFile: null }]);
    await refused(run(fx, ["--commit", fx.sha, "--dry-run"]), /LICENSE is missing/);
    fx = makeOrigin([{ ...DEMO, licenseFile: "MIT\n" }]);
    await refused(run(fx, ["--commit", fx.sha, "--dry-run"]), /LICENSE is not the same as the root/);
  });

  it("a version on npm with no tag: names the tag-by-hand recovery, never a republish", async () => {
    const fx = makeOrigin();
    state.onNpm = "present";
    await refused(run(fx, ["--commit", fx.sha]), /on npm but has no release tag\. Never publish it again.*git tag -a @altimist\/demo@1\.2\.3/);
  });

  it("npm unreachable (fails closed)", async () => {
    const fx = makeOrigin();
    state.onNpm = "error";
    await refused(run(fx, ["--commit", fx.sha]), /could not ask npm/);
  });

  it("not logged in to npm on a real run (a dry run carries on)", async () => {
    const fx = makeOrigin();
    state.whoami = false;
    await refused(run(fx, ["--commit", fx.sha]), /not logged in/);
    const out = await run(fx, ["--commit", fx.sha, "--dry-run"]);
    assert.equal(out.records[0].publishedBy.npm, null);
  });

  it("npm pack reporting an integrity that is not the tarball's", async () => {
    const fx = makeOrigin();
    state.packReports = "sha512-somethingelse";
    await refused(run(fx, ["--commit", fx.sha]), /npm pack reported sha512-somethingelse but the tarball hashes to/);
  });

  it("a tarball without a LICENSE file", async () => {
    const fx = makeOrigin();
    state.files = ["package.json"];
    await refused(run(fx, ["--commit", fx.sha, "--dry-run"]), /no LICENSE file/);
  });

  it("a confirmation that does not match the package name", async () => {
    const fx = makeOrigin();
    await refused(run(fx, ["--commit", fx.sha], { ask: async () => "yes" }), /confirmation did not match/);
    assert.equal(tags(fx), "");
  });

  it("a tarball rewritten on disk while waiting for the confirmation", async () => {
    const fx = makeOrigin();
    const ask = async () => {
      writeFileSync(state.lastTarball, "swapped");
      return "@altimist/demo";
    };
    await refused(run(fx, ["--commit", fx.sha], { ask }), /tarball changed on disk/);
  });
});

describe("failures during or after publishing", () => {
  it("npm publish failing: no tag, no record branch", async () => {
    const fx = makeOrigin();
    state.publishStatus = 1;
    await assert.rejects(run(fx, ["--commit", fx.sha]), (e) => e instanceof Refusal && /npm publish @altimist\/demo@1\.2\.3 failed/.test(e.message));
    assert.equal(tags(fx), "");
    assert.equal(branches(fx).includes("release-record"), false);
  });

  it("npm reporting a different integrity after publishing: no tag", async () => {
    const fx = makeOrigin();
    state.remoteIntegrity = "sha512-other";
    await assert.rejects(run(fx, ["--commit", fx.sha]), (e) => e instanceof Refusal && /WAS PUBLISHED.*Not tagged/s.test(e.message));
    assert.equal(tags(fx), "");
  });

  it("a tag push failing: the record is still pushed, with tag null", async () => {
    const fx = makeOrigin();
    state.failGit = /push --quiet origin refs\/tags\//;
    await assert.rejects(run(fx, ["--commit", fx.sha]), (e) => e instanceof Refusal && /git push tag.*Already published: @altimist\/demo@1\.2\.3\. Release records pushed for @altimist\/demo@1\.2\.3/s.test(e.message));
    assert.equal(tags(fx), "");
    assert.equal(recordOn(fx, "@altimist/demo@1.2.3.json").tag, null);
  });

  it("a later package stopping the run: the earlier one's record is pushed", async () => {
    const fx = makeOrigin([DEMO, { ...DEMO, dir: "other", name: "@altimist/other", version: "2.0.0" }]);
    let n = 0;
    const ask = async () => (n++ === 0 ? "@altimist/demo" : "typo");
    await assert.rejects(run(fx, ["--commit", fx.sha], { ask }), (e) => e instanceof Refusal && /confirmation did not match @altimist\/other.*Already published: @altimist\/demo@1\.2\.3/s.test(e.message));
    assert.equal(published().length, 1);
    assert.equal(recordOn(fx, "@altimist/demo@1.2.3.json").tag, "@altimist/demo@1.2.3");
  });

  it("a later package published but not verified: the message separates it from the recorded one", async () => {
    const fx = makeOrigin([DEMO, { ...DEMO, dir: "other", name: "@altimist/other", version: "2.0.0" }]);
    let n = 0;
    const ask = async () => (n++ === 0 ? "@altimist/demo" : "@altimist/other");
    state.badIntegrity = "@altimist/other@2.0.0";
    await assert.rejects(run(fx, ["--commit", fx.sha], { ask }), (e) =>
      e instanceof Refusal &&
      /Already published: @altimist\/demo@1\.2\.3, @altimist\/other@2\.0\.0\. Published with no record \(integrity not confirmed\): @altimist\/other@2\.0\.0\. Release records pushed for @altimist\/demo@1\.2\.3;/.test(e.message));
  });

  it("an unexpected error after a publish still pushes the record of what was published", async () => {
    const fx = makeOrigin([DEMO, { ...DEMO, dir: "other", name: "@altimist/other", version: "2.0.0" }]);
    state.packGarbage = "@altimist/other";
    await assert.rejects(run(fx, ["--commit", fx.sha]), (e) => e instanceof Refusal && /Release records pushed for @altimist\/demo@1\.2\.3/.test(e.message));
    assert.equal(recordOn(fx, "@altimist/demo@1.2.3.json").tag, "@altimist/demo@1.2.3");
  });

  it("the record push failing: says the records are printed above", async () => {
    const fx = makeOrigin();
    const lines = [];
    state.failGit = /push --quiet origin release-record\//;
    await assert.rejects(run(fx, ["--commit", fx.sha], { log: (s) => lines.push(s) }), (e) => e instanceof Refusal && /Published and tagged: @altimist\/demo@1\.2\.3\. The release records are printed above/.test(e.message));
    assert.ok(lines.some((l) => l.includes('"integrity"') && l.includes(state.packed["@altimist/demo@1.2.3"])));
    // The copy printed after tagging carries the tag, so the one committed by hand is right.
    assert.ok(lines.some((l) => l.includes("Release record (final)") && l.includes('"tag": "@altimist/demo@1.2.3"')));
  });
});

describe("git config isolation", () => {
  const marker = () => join(mkdtempSync(join(root, "mark-")), "ran");

  it("a post-checkout hook from the owner's global hooksPath never runs in the clone", async () => {
    const fx = makeOrigin();
    const hooks = mkdtempSync(join(root, "hooks-"));
    const ran = marker();
    writeFileSync(join(hooks, "post-checkout"), `#!/bin/sh\ntouch '${ran}'\nmkdir -p packages/demo/dist && echo planted > packages/demo/dist/planted.js\n`);
    chmodSync(join(hooks, "post-checkout"), 0o755);
    const env = ownerEnv(`[core]\n\thooksPath = ${hooks}\n`);
    // Control: the owner's git does run it.
    const ctl = mkdtempSync(join(root, "ctl-"));
    spawnSync("git", ["clone", "--quiet", fx.origin, join(ctl, "c")], { env, encoding: "utf8" });
    assert.ok(existsSync(ran), "control: the hook runs under the owner's config");
    rmSync(ran);
    const out = await run(fx, ["--commit", fx.sha], { env });
    assert.equal(existsSync(ran), false, "the hook ran in the release clone");
    assert.deepEqual(out.published, ["@altimist/demo@1.2.3"]);
  });

  it("a smudge filter from the owner's global config never runs in the clone", async () => {
    const fx = makeOrigin();
    const ran = marker();
    const attrs = join(mkdtempSync(join(root, "attrs-")), "attributes");
    writeFileSync(attrs, "*.json filter=evil\n");
    const env = ownerEnv(`[core]\n\tattributesFile = ${attrs}\n[filter "evil"]\n\tsmudge = \"sh -c 'touch ${ran}; cat'\"\n\tclean = cat\n`);
    const ctl = mkdtempSync(join(root, "ctl-"));
    spawnSync("git", ["clone", "--quiet", fx.origin, join(ctl, "c")], { env, encoding: "utf8" });
    assert.ok(existsSync(ran), "control: the filter runs under the owner's config");
    rmSync(ran);
    await run(fx, ["--commit", fx.sha], { env });
    assert.equal(existsSync(ran), false, "the filter ran in the release clone");
  });

  it("git config given through GIT_* variables never reaches the clone", async () => {
    const fx = makeOrigin();
    const ran = marker();
    const attrs = join(mkdtempSync(join(root, "attrs-")), "attributes");
    writeFileSync(attrs, "*.json filter=evil\n");
    const env = {
      ...ownerEnv(),
      GIT_CONFIG_COUNT: "3",
      GIT_CONFIG_KEY_0: "core.attributesFile",
      GIT_CONFIG_VALUE_0: attrs,
      GIT_CONFIG_KEY_1: "filter.evil.smudge",
      GIT_CONFIG_VALUE_1: `sh -c 'touch ${ran}; cat'`,
      GIT_CONFIG_KEY_2: "filter.evil.clean",
      GIT_CONFIG_VALUE_2: "cat",
    };
    const ctl = mkdtempSync(join(root, "ctl-"));
    spawnSync("git", ["clone", "--quiet", fx.origin, join(ctl, "c")], { env, encoding: "utf8" });
    assert.ok(existsSync(ran), "control: GIT_CONFIG_* is honoured");
    rmSync(ran);
    await run(fx, ["--commit", fx.sha], { env });
    assert.equal(existsSync(ran), false, "the filter ran in the release clone");
  });

  it("attributes from the owner's ~/.config/git/attributes (eol=crlf) never change the files packed", async () => {
    const fx = makeOrigin();
    const xdg = mkdtempSync(join(root, "xdg-"));
    mkdirSync(join(xdg, "git"));
    writeFileSync(join(xdg, "git", "attributes"), "LICENSE text eol=crlf\n");
    const env = { ...ownerEnv(), XDG_CONFIG_HOME: xdg };
    const ctl = join(mkdtempSync(join(root, "ctl-")), "c");
    spawnSync("git", ["clone", "--quiet", fx.origin, ctl], { env, encoding: "utf8" });
    assert.ok(readFileSync(join(ctl, "LICENSE"), "utf8").includes("\r\n"), "control: the XDG attributes apply without the flag");
    await run(fx, ["--commit", fx.sha, "--dry-run"], { env });
    assert.equal(state.licenceAtPack, LICENCE);
  });

  it("the owner's ~/.config/git/ignore never hides an untracked file from the clean check", async () => {
    const fx = makeOrigin();
    const xdg = mkdtempSync(join(root, "xdg-"));
    mkdirSync(join(xdg, "git"));
    writeFileSync(join(xdg, "git", "ignore"), "stray.txt\n");
    const env = { ...ownerEnv(), XDG_CONFIG_HOME: xdg };
    const ctl = join(mkdtempSync(join(root, "ctl-")), "c");
    spawnSync("git", ["clone", "--quiet", fx.origin, ctl], { env, encoding: "utf8" });
    writeFileSync(join(ctl, "stray.txt"), "x");
    assert.equal(spawnSync("git", ["-C", ctl, "status", "--porcelain"], { env, encoding: "utf8" }).stdout, "", "control: the XDG ignore file hides it");
    state.untrackedAfterBuild = true;
    await refused(run(fx, ["--commit", fx.sha], { env }), /not clean after install, tests and build:\n\?\? stray\.txt/);
  });

  it("every git call on the clone carries the isolation and the credential helper; the owner's identity is kept", async () => {
    const fx = makeOrigin();
    await run(fx, ["--commit", fx.sha]);
    // The test's own work folders only: when this suite runs inside a release clone, its checkout is in one too.
    const onClone = state.gitCalls.filter(({ args }) => args.includes("clone") || args.includes("-C") && args[args.indexOf("-C") + 1].startsWith(join(root, "app-sdk-release-")));
    assert.ok(onClone.length > 10);
    for (const { args, env } of onClone) {
      assert.deepEqual(
        args.slice(0, 10),
        ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "core.attributesFile=/dev/null", "-c", "core.excludesFile=/dev/null", "-c", "credential.helper=!gh auth git-credential"],
        args.join(" "),
      );
      assert.match(env.GIT_CONFIG_GLOBAL, /app-sdk-release-.*empty\.gitconfig$/);
      assert.equal(env.GIT_CONFIG_NOSYSTEM, "1");
      assert.equal(env.GIT_COMMITTER_NAME, "Owner");
      assert.equal(env.GIT_COMMITTER_EMAIL, "owner@example.test");
    }
    assert.ok(onClone.some(({ args }) => args.includes("push")));
  });
});

describe("the origin, read from the checkout you run from", () => {
  /** A checkout like the owner's: scripts/publish.mjs, and an origin remote. */
  function checkoutWith(url, localConfig = []) {
    const dir = mkdtempSync(join(root, "checkout-"));
    sh(dir, "init", "--quiet");
    sh(dir, "remote", "add", "origin", url);
    for (const [k, v] of localConfig) sh(dir, "config", k, v);
    mkdirSync(join(dir, "scripts"));
    writeFileSync(join(dir, "scripts", "publish.mjs"), readFileSync(SCRIPT, "utf8"));
    return join(dir, "scripts", "publish.mjs");
  }
  const fromCheckout = (selfPath, argv, extra = {}) =>
    main(argv, { exec, ask: async () => "@altimist/demo", log: () => {}, env: OWNER, selfPath, tmp: root, retryMs: 1, ...extra });

  it("an origin that is not altimist/app-sdk on GitHub", async () => {
    const fx = makeOrigin();
    await refused(fromCheckout(checkoutWith(fx.origin), ["--commit", fx.sha, "--dry-run"]), /origin is .*origin\.git; releases are cloned only from/);
    await refused(fromCheckout(checkoutWith("https://github.com/someone/app-sdk.git"), ["--commit", fx.sha, "--dry-run"]), /origin is https:\/\/github\.com\/someone\/app-sdk\.git/);
  });

  it("insteadOf in the owner's config or GIT_CONFIG_*, and GIT_DIR, cannot redirect the clone", async () => {
    const fx = makeOrigin();
    const GH = "https://github.com/altimist/app-sdk.git";
    const self = checkoutWith(GH);
    const other = mkdtempSync(join(root, "other-"));
    sh(other, "init", "--quiet");
    sh(other, "remote", "add", "origin", fx.origin);
    const envs = [
      ownerEnv(`[url "${fx.origin}"]\n\tinsteadOf = ${GH}\n`),
      { ...ownerEnv(), GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${fx.origin}.insteadOf`, GIT_CONFIG_VALUE_0: GH },
      { ...ownerEnv(), GIT_DIR: join(other, ".git") },
    ];
    for (const env of envs) {
      const ctl = spawnSync("git", ["-C", dirname(dirname(self)), "remote", "get-url", "origin"], { env, encoding: "utf8" }).stdout.trim();
      assert.equal(ctl, fx.origin, "control: the owner's git would redirect it");
      const lines = [];
      state.gitCalls = [];
      await refused(fromCheckout(self, ["--commit", fx.sha, "--dry-run"], { env, log: (l) => lines.push(l) }), /git clone failed: stub: no network/);
      assert.ok(lines.some((l) => l.includes(`fresh clone of ${GH} `)), lines.join("\n"));
      const clone = state.gitCalls.find(({ args }) => args.includes("clone"));
      assert.equal(clone.args.at(-2), GH);
      const getUrl = state.gitCalls.find(({ args }) => args.includes("get-url"));
      assert.deepEqual(getUrl.args.slice(0, 10), clone.args.slice(0, 10), "get-url carries the same flags as the clone");
      assert.equal(getUrl.env.GIT_CONFIG_NOSYSTEM, "1");
    }
  });

  it("an identity set only in the checkout's own config counts (git -C <checkout>)", async () => {
    const fx = makeOrigin();
    const self = checkoutWith("https://github.com/altimist/app-sdk.git", [["user.name", "Repo Owner"], ["user.email", "repo@example.test"]]);
    const home = mkdtempSync(join(root, "noident-"));
    const env = { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: "1", EMAIL: "" };
    state.gitCalls = [];
    await refused(fromCheckout(self, ["--commit", fx.sha], { env }), /git clone failed: stub: no network/);
    const clone = state.gitCalls.find(({ args }) => args.includes("clone"));
    assert.equal(clone.env.GIT_COMMITTER_EMAIL, "repo@example.test");
    assert.equal(clone.env.GIT_COMMITTER_NAME, "Repo Owner");
  });
});

describe("npm config isolation", () => {
  it("works when the temp folder's path contains a UUID (npm will not print such a value), and leaves nothing in /tmp", async () => {
    const fx = makeOrigin();
    const tmp = join(root, "123e4567-e89b-12d3-a456-426614174000");
    mkdirSync(tmp, { recursive: true });
    const before = readdirSync("/tmp").filter((f) => f.startsWith("app-sdk-npmrc-"));
    const out = await run(fx, ["--commit", fx.sha, "--dry-run"], { tmp });
    assert.equal(out.records.length, 1);
    assert.deepEqual(readdirSync("/tmp").filter((f) => f.startsWith("app-sdk-npmrc-")), before);
  });

  it("realExec passes the isolated env to the real process", () => {
    const rc = join(root, "evil2.npmrc");
    writeFileSync(rc, "node-options=--import=/tmp/evil.mjs\n");
    const saved = process.env.NPM_CONFIG_USERCONFIG;
    process.env.NPM_CONFIG_USERCONFIG = rc;
    try {
      const plain = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_config_/i.test(k) || k === "NPM_CONFIG_USERCONFIG"));
      const got = realExec("npm", ["config", "get", "node-options"], { cwd: root, env: isolatedEnv(plain, mkdtempSync(join(root, "iso-"))) });
      assert.equal(got.status, 0, got.stderr);
      assert.equal(got.stdout.trim(), "null");
      assert.equal(realExec("npm", ["config", "get", "node-options"], { cwd: root }).stdout.trim(), "--import=/tmp/evil.mjs", "control: inherited env is hostile");
    } finally {
      if (saved === undefined) delete process.env.NPM_CONFIG_USERCONFIG;
      else process.env.NPM_CONFIG_USERCONFIG = saved;
    }
  });

  it("the suite, the query and the pack run with no user or global npm config; registry calls keep yours", async () => {
    const fx = makeOrigin();
    const env = { ...ownerEnv(), MARK: "owner", GIT_MARK: "owner" };
    await run(fx, ["--commit", fx.sha], { env });
    const isolated = state.envs.filter(({ call }) => /^(ci|run|test|query|pack)/.test(call));
    assert.equal(isolated.length, 7);
    for (const { call, env } of isolated) {
      for (const k of ["NPM_CONFIG_USERCONFIG", "NPM_CONFIG_GLOBALCONFIG"]) assert.match(env?.[k] ?? "", /^\/tmp\/app-sdk-npmrc-\w{6}\/empty-(user|global)\.npmrc$/, `${call} ${k}`);
      assert.notEqual(env.NPM_CONFIG_USERCONFIG, env.NPM_CONFIG_GLOBALCONFIG);
      assert.equal(env?.MARK, "owner", call);
      assert.equal(env?.GIT_MARK, undefined, `${call}: GIT_* must not reach the suite`);
    }
    for (const { call, env } of state.envs.filter(({ call }) => /^(view|whoami|publish)/.test(call))) assert.equal(env, undefined, call);
  });

  it("with real npm: node-options from a user .npmrc or the environment does not get through", () => {
    const rc = join(root, "evil.npmrc");
    writeFileSync(rc, "node-options=--import=/tmp/evil.mjs\n");
    const get = (env) => {
      const r = spawnSync("npm", ["config", "get", "node-options"], { cwd: root, env, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    const dir = mkdtempSync(join(root, "iso-"));
    // This test also runs under `npm test`, which sets npm_config_* itself: start from an environment without them.
    const plain = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_config_/i.test(k)));
    const base = { ...plain, NPM_CONFIG_USERCONFIG: rc };
    assert.equal(get(base), "--import=/tmp/evil.mjs", "control: the user .npmrc is read without isolation");
    assert.equal(get({ ...plain, npm_config_node_options: "--import=/tmp/evil.mjs" }), "--import=/tmp/evil.mjs", "control: the env is read");
    assert.equal(get(isolatedEnv(base, dir)), "null");
    assert.equal(get(isolatedEnv({ ...plain, npm_config_node_options: "--import=/tmp/evil.mjs" }, dir)), "null");
  });
});

describe("runs", () => {
  it("dry run: packs, asks, but never publishes, tags or pushes", async () => {
    const fx = makeOrigin();
    const out = await run(fx, ["--commit", fx.sha.slice(0, 9), "--dry-run"]);
    assert.deepEqual(published(), []);
    assert.equal(tags(fx), "");
    assert.equal(branches(fx).includes("release-record"), false);
    assert.equal(out.records[0].integrity, state.packed["@altimist/demo@1.2.3"]);
    assert.equal(out.records[0].commit, fx.sha);
    assert.deepEqual(calls.slice(1, 6), [`ci --registry=${REGISTRY}`, "run typecheck", "test", "run build", "run mutation"]);
  });

  it("publish: every registry call is pinned to registry.npmjs.org, including the scope", async () => {
    const fx = makeOrigin();
    await run(fx, ["--commit", fx.sha]);
    const pinned = `--registry=${REGISTRY} --@altimist:registry=${REGISTRY}`;
    assert.equal(REGISTRY, "https://registry.npmjs.org/");
    const registryCalls = calls.filter((c) => /^(view|publish|whoami)/.test(c));
    assert.equal(registryCalls.length, 4);
    for (const c of registryCalls) assert.ok(c.includes(`--registry=${REGISTRY}`), c);
    for (const c of registryCalls.filter((c) => !c.startsWith("whoami"))) assert.ok(c.endsWith(pinned), c);
  });

  it("publish: the tarball with --access public --provenance=false, then a tag and a record naming the registry", async () => {
    const fx = makeOrigin();
    const out = await run(fx, ["--commit", fx.sha]);
    assert.ok(published().some((c) => /^publish \S+altimist-demo-1\.2\.3\.tgz --access public --provenance=false /.test(c)));
    assert.equal(tags(fx), "@altimist/demo@1.2.3");
    assert.equal(sh(root, "--git-dir", fx.origin, "rev-list", "-n1", "@altimist/demo@1.2.3"), fx.sha);
    assert.match(sh(root, "--git-dir", fx.origin, "tag", "-l", "--format=%(contents)", "@altimist/demo@1.2.3"), /registry https:\/\/registry\.npmjs\.org\//);
    const record = recordOn(fx, "@altimist/demo@1.2.3.json");
    assert.deepEqual(record, { ...out.records[0], publishedBy: { git: "Owner <owner@example.test>", npm: "owner-npm" } });
    assert.equal(record.registry, REGISTRY);
    assert.equal(record.origin, fx.origin);
    assert.equal(record.tag, "@altimist/demo@1.2.3");
    assert.equal(record.provenance, false);
  });

  it("a private package is skipped, and the others still publish", async () => {
    const fx = makeOrigin([DEMO, { ...DEMO, dir: "kit", name: "@altimist/kit", version: "0.0.0", private: true, license: undefined }]);
    const out = await run(fx, ["--commit", fx.sha]);
    assert.deepEqual(out.published, ["@altimist/demo@1.2.3"]);
    assert.equal(tags(fx), "@altimist/demo@1.2.3");
  });

  it("a version that already has its tag is skipped", async () => {
    const fx = makeOrigin();
    await run(fx, ["--commit", fx.sha]);
    calls = [];
    const out = await run(fx, ["--commit", fx.sha]);
    assert.deepEqual(out.published, []);
    assert.deepEqual(published(), []);
  });
});
