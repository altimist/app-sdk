// A real dry run of the publish script against the real origin and the real npm registry (read-only):
// fresh clone, npm ci, the full suite, `npm view`, `npm pack`. It never publishes, tags or pushes.
// Not part of `npm test` (the publish script runs `npm test` itself). Run by hand:
//
//   node scripts/publish.integration.mjs --branch <branch> --commit <sha>
//
// Run 1 is the script as the owner gets it: a "private": true package (app-auth, until F-055 is
// approved, F-001 AC-3) is skipped, a package whose version already has a release tag on origin is
// skipped as released, and the dry run reaches the step before `npm publish` for every other package,
// at its real version (when every publishable version is released, run 1 expects "nothing to
// publish"). The test reads origin's tags itself, so it keeps passing after each release. Run 2 lays "private": false and version 0.0.1 over each
// package.json for the checks only (a test-only option of main(); there is no such command-line flag;
// 0.0.0 is refused as the placeholder) to reach that step for every package. Its records say 0.0.1
// while the packed tarballs carry each package's real version: expected here.
//
// The confirmation is answered the way the owner answers it: with the name of the package whose
// tarball was just printed (the script's "== <name>@<version>" line), never a fixed name, so the
// script's own check that the typed name matches each package is exercised, not bypassed.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./publish.mjs";

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const branch = arg("--branch");
const commit = arg("--commit");
if (!branch || !commit || !process.argv.includes("--branch") || !process.argv.includes("--commit")) {
  console.error("usage: node scripts/publish.integration.mjs --branch <branch> --commit <sha>");
  process.exit(2);
}

// Every package in this checkout (the script refuses to run unless this checkout's publish.mjs
// matches the commit's, so this is the commit's package list too).
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packagesDir = join(root, "packages");
const manifests = readdirSync(packagesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => JSON.parse(readFileSync(join(packagesDir, d.name, "package.json"), "utf8")));
const expected = manifests.map((m) => m.name).sort();
const publishable = manifests.filter((m) => m.private !== true).map((m) => m.name).sort();
const skipped = expected.filter((n) => !publishable.includes(n));
// The release tags on origin, read here rather than taken from the script, so the script's own
// "already released (tag exists)" check is tested, not trusted.
const tags = new Set(
  execFileSync("git", ["-C", root, "ls-remote", "--tags", "origin"], { encoding: "utf8" })
    .split("\n")
    .map((l) => l.split("\t")[1]?.replace(/^refs\/tags\//, "").replace(/\^\{\}$/, ""))
    .filter(Boolean),
);
const released = manifests.filter((m) => m.private !== true && tags.has(`${m.name}@${m.version}`)).map((m) => m.name).sort();
const pending = publishable.filter((n) => !released.includes(n));

let shown = null; // the package whose tarball the script printed last
const asked = [];
const lines = [];
const log = (s) => {
  console.log(s);
  lines.push(s);
  const m = /^\n== (@[a-z0-9-]+\/[a-z0-9-]+)@\S+$/.exec(s);
  if (m) shown = m[1];
};
const ask = async (q) => {
  if (!shown) throw new Error(`asked to confirm before any package was shown: ${q}`);
  console.log(`${q}${shown}   (typed by the test: the package just shown)`);
  asked.push(shown);
  const answer = shown;
  shown = null; // one answer per package shown
  return answer;
};
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

const said = (re) => lines.some((l) => re.test(l));
const esc = (n) => n.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
console.log(`### Run 1: as shipped (expect: ${skipped.join(", ") || "nothing"} skipped as private; ${released.join(", ") || "nothing"} skipped as released; dry run reaches npm publish for ${pending.join(", ") || "nothing"}, publishes nothing)`);
const first = await main(["--commit", commit, "--dry-run"], { branch, ask, log });
const firstRecorded = first.records.map((r) => r.package);
const firstProblems = [
  first.published.length !== 0 && `published ${first.published.join(", ")}`,
  !same(firstRecorded, pending) && `records for ${firstRecorded.join(", ") || "nothing"}, expected ${pending.join(", ") || "nothing"}`,
  !same(asked, pending) && `confirmations asked for ${asked.join(", ") || "nothing"}, expected one each for ${pending.join(", ") || "nothing"}`,
  ...skipped.filter((n) => !said(new RegExp(`^${esc(n)}@\\S+: private, skipped$`))).map((n) => `${n} was not skipped as private`),
  ...released.filter((n) => !said(new RegExp(`^${esc(n)}@\\S+: already released \\(tag exists\\), skipped$`))).map((n) => `${n} was not skipped as released`),
  ...first.records.filter((r) => !r.integrity?.startsWith("sha512-") || r.dryRun !== true).map((r) => `bad record for ${r.package}`),
].filter(Boolean);
if (firstProblems.length) {
  console.error(`FAIL: run 1: ${firstProblems.join("; ")}`, first);
  process.exit(1);
}
console.log(`PASS: run 1 skipped ${skipped.join(", ") || "nothing"} as private and ${released.join(", ") || "nothing"} as released, and completed for ${firstRecorded.join(", ") || "nothing"}`);
asked.length = 0;
lines.length = 0;

console.log(`\n### Run 2: test-only override "private": false, 0.0.1 (expect: dry run reaches npm publish for ${expected.join(", ")}, publishes nothing)`);
const out = await main(["--commit", commit, "--dry-run"], { branch, ask, log, manifestOverride: { private: false, version: "0.0.1" } });
const recorded = out.records.map((r) => r.package);
const problems = [
  out.published.length !== 0 && `published ${out.published.join(", ")}`,
  !same(recorded, expected) && `records for ${recorded.join(", ") || "nothing"}, expected ${expected.join(", ")}`,
  !same(asked, expected) && `confirmations asked for ${asked.join(", ") || "nothing"}, expected one each for ${expected.join(", ")}`,
  ...out.records.filter((r) => !r.integrity?.startsWith("sha512-") || r.dryRun !== true || r.version !== "0.0.1").map((r) => `bad record for ${r.package}`),
].filter(Boolean);
if (problems.length) {
  console.error(`FAIL: ${problems.join("; ")}`, out);
  process.exit(1);
}
console.log(`PASS: dry run completed for ${recorded.join(", ")}`);
