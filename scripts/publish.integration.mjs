// A real dry run of the publish script against the real origin and the real npm registry (read-only):
// fresh clone, npm ci, the full suite, `npm view`, `npm pack`. It never publishes, tags or pushes.
// Not part of `npm test` (the publish script runs `npm test` itself). Run by hand:
//
//   node scripts/publish.integration.mjs --branch <branch> --commit <sha>
//
// Run 1 is the script as the owner gets it: a "private": true package (app-auth, until F-055 is
// approved, F-001 AC-3) is skipped, and the dry run reaches the step before `npm publish` for every
// other package, at its real version. Run 2 lays "private": false and version 0.0.1 over each
// package.json for the checks only (a test-only option of main(); there is no such command-line flag;
// 0.0.0 is refused as the placeholder) to reach that step for every package. Its records say 0.0.1
// while the packed tarballs carry each package's real version: expected here.
//
// The confirmation is answered the way the owner answers it: with the name of the package whose
// tarball was just printed (the script's "== <name>@<version>" line), never a fixed name, so the
// script's own check that the typed name matches each package is exercised, not bypassed.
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
const packagesDir = join(dirname(dirname(fileURLToPath(import.meta.url))), "packages");
const manifests = readdirSync(packagesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => JSON.parse(readFileSync(join(packagesDir, d.name, "package.json"), "utf8")));
const expected = manifests.map((m) => m.name).sort();
const publishable = manifests.filter((m) => m.private !== true).map((m) => m.name).sort();
const skipped = expected.filter((n) => !publishable.includes(n));

let shown = null; // the package whose tarball the script printed last
const asked = [];
const log = (s) => {
  console.log(s);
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

console.log(`### Run 1: as shipped (expect: ${skipped.join(", ") || "nothing"} skipped as private; dry run reaches npm publish for ${publishable.join(", ") || "nothing"}, publishes nothing)`);
const first = await main(["--commit", commit, "--dry-run"], { branch, ask, log });
const firstRecorded = first.records.map((r) => r.package);
const firstProblems = [
  first.published.length !== 0 && `published ${first.published.join(", ")}`,
  !same(firstRecorded, publishable) && `records for ${firstRecorded.join(", ") || "nothing"}, expected ${publishable.join(", ") || "nothing"}`,
  !same(asked, publishable) && `confirmations asked for ${asked.join(", ") || "nothing"}, expected one each for ${publishable.join(", ") || "nothing"}`,
  ...first.records.filter((r) => !r.integrity?.startsWith("sha512-") || r.dryRun !== true).map((r) => `bad record for ${r.package}`),
].filter(Boolean);
if (firstProblems.length) {
  console.error(`FAIL: run 1: ${firstProblems.join("; ")}`, first);
  process.exit(1);
}
console.log(`PASS: run 1 skipped ${skipped.join(", ") || "nothing"} and completed for ${firstRecorded.join(", ") || "nothing"}`);
asked.length = 0;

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
