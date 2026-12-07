// A real dry run of the publish script against the real origin and the real npm registry (read-only):
// fresh clone, npm ci, the full suite, `npm view`, `npm pack`. It never publishes, tags or pushes.
// Not part of `npm test` (the publish script runs `npm test` itself). Run by hand:
//
//   node scripts/publish.integration.mjs --branch <branch> --commit <sha>
//
// Run 1 is the script as the owner gets it: @altimist/app-auth is "private": true until F-055 is
// approved (F-001 AC-3), so it is skipped and there is nothing to publish. Run 2 lays "private": false
// and version 0.0.1 over each package.json for the checks only (a test-only option of main(); there is
// no such command-line flag; 0.0.0 is refused as the placeholder) to reach the step before
// `npm publish`. Its record says 0.0.1 while the packed tarball is the real 0.0.0: expected here.
import { main } from "./publish.mjs";

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const branch = arg("--branch");
const commit = arg("--commit");
if (!branch || !commit || !process.argv.includes("--branch") || !process.argv.includes("--commit")) {
  console.error("usage: node scripts/publish.integration.mjs --branch <branch> --commit <sha>");
  process.exit(2);
}
const ask = async (q) => {
  console.log(`${q}(answered by the test: the package name)`);
  return "@altimist/app-auth";
};

console.log('### Run 1: as shipped (expect: app-auth skipped as private, nothing to publish)');
const first = await main(["--commit", commit, "--dry-run"], { branch, ask });
if (first.records.length !== 0) {
  console.error("FAIL: run 1 found something to publish", first);
  process.exit(1);
}
console.log("PASS: nothing to publish");

console.log('\n### Run 2: test-only override "private": false, 0.0.1 (expect: dry run reaches npm publish, publishes nothing)');
const out = await main(["--commit", commit, "--dry-run"], { branch, ask, manifestOverride: { private: false, version: "0.0.1" } });
if (out.published.length !== 0 || out.records.length !== 1 || !out.records[0].integrity.startsWith("sha512-")) {
  console.error("FAIL: unexpected result", out);
  process.exit(1);
}
console.log("PASS: dry run completed");
