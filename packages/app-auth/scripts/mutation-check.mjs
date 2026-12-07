// Falsifier check (F-001 AC-6, AC-13). Each mutation weakens one check in the source; the suite must then
// report at least one failed test. Run from packages/app-auth: `npm run mutation` (Node 22.18+: it reads
// test/expected.ts with Node's type stripping). Restores every file, even on failure.
//
// Exit codes: 0 every mutation killed; 1 a mutation survived; 2 the unmutated suite is not green, a
// pattern is missing, or a run errored (vitest did not run, or failed without a failed test).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHECK_IDS } from "../test/expected.ts";

/** [file, find (string or list), replace (string or list), what, test files to run (default all)] */
const library = [
  ["verify.ts", 'if (header.typ !== APP_TOKEN_TYP) throw new AppTokenError("typ");', "", "typ check (AC-21 session token, id_token)"],
  // alg is checked twice on purpose (the header check, then jose's `algorithms`); this removes both.
  ["verify.ts", ['if (header.alg !== "ES256") throw new AppTokenError("alg");', 'algorithms: ["ES256"]'], ["", ""], "alg check, both layers (AC-20 none, HS256)"],
  ["verify.ts", 'if ("jwk" in header || "jku" in header || "x5u" in header || "x5c" in header) throw new AppTokenError("embedded_key");', "", "embedded key check, all four (AC-20)"],
  ["verify.ts", ' || "x5c" in header', "", "embedded key check, x5c only"],
  ["verify.ts", 'if (iss !== issuer) throw new AppTokenError("iss");', "", "iss check (AC-20)"],
  ["verify.ts", 'if (aud !== clientId) throw new AppTokenError("aud");', "", "aud check (AC-19, AC-21 MCP token)"],
  ["verify.ts", 'if (client_id !== clientId) throw new AppTokenError("client_id");', "", "client_id check"],
  ["verify.ts", 'if (exp + CLOCK_SKEW_SECONDS <= t) throw new AppTokenError("expired");', "", "expiry check (AC-20)"],
  ["verify.ts", 'if (iat - CLOCK_SKEW_SECONDS > t) throw new AppTokenError("iat");', "", "future iat check"],
  ["verify.ts", 'if (exp <= iat || exp - iat > MAX_TOKEN_LIFETIME_SECONDS) throw new AppTokenError("lifetime");', "", "lifetime check (AC-20)"],
  ["verify.ts", 'throw new AppTokenError("nbf");', ";", "future nbf check"],
  ["verify.ts", 'if (!required.every((s) => granted.includes(s))) throw new AppTokenError("scope");', "", "scope check (AC-20)"],
  ["verify.ts", "const fresh = await config.jtiStore.spend(jti, exp + CLOCK_SKEW_SECONDS);", "const fresh = true;", "jti spend (AC-22)"],
  ["verify.ts", "c.allowLoopbackIssuer === true && ", "", "loopback issuer needs an explicit opt-in"],
  ["jwks.ts", "if (now - this.lastUnknownKidFetch >= this.opts.unknownKidCooldownSeconds) {", "if (true) {", "unknown kid refetch limit (AC-20)"],
  ["jwks.ts", "} else if (this.inFlight) {", "} else if (false) {", "concurrent rotation waits for the refetch in flight"],
  ["jwks.ts", '!("d" in k) && // never a private key', "", "private keys refused in the key set"],
  ["jwks.ts", 'redirect: "manual",', 'redirect: "follow",', "no redirects for the key set"],
  ["jwks.ts", "throw new KeySetUnavailableError();", 'throw new AppTokenError("unknown_key");', "a key set outage is not a token refusal"],
  ["session.ts", "const expiresAt = Math.min(ceilingOf(token.iat),", "const expiresAt = Math.max(ceilingOf(token.iat),", "session start capped at iat + 900 (AC-23)"],
  ["session.ts", 'if (expiresAt > ceilingOf(session.newestIat)) throw new SessionError("ceiling");', "", "extension capped at iat + 900 (AC-23)"],
  ["session.ts", "&& session.expiresAt <= ceilingOf(session.newestIat)", "", "stored record past its ceiling not trusted"],
  ["session.ts", 'if (token.sub !== session.sub) throw new SessionError("subject");', "", "renewal only for the same person"],
  ["session.ts", 'if ("domain" in options) throw new SessionError("cookie_domain");', "", "no Domain cookie (decision 15)"],
  ["session.ts", 'if (sameSite !== "Strict" && sameSite !== "Lax") throw new SessionError("cookie_samesite");', "", "SameSite checked at run time"],
  ["request.ts", 'if (isBrowserLike(request)) throw new AppRequestError(400, "browser");', "", "browser-like refusal (AC-24)"],
  ["request.ts", '|| site === "cross-site" || site === "same-site")', ")", "cookie deletion refuses cross-site and same-site"],
  ["stores.ts", " WHERE ${table}.keep_until <= ?3", "", "D1 spend refuses an unexpired jti (AC-22)"],
  ["probe.ts", "if (status === 404) return false;", "return false;", "CLI account probe: only 404 means gone (AC-14)", ["test/probe.test.ts"]],
];

// Every conformance check, removed from the report and, separately, made to always pass.
const CHECK_FN = "async function check(id: string, ref: string, title: string, body: () => Promise<string | void>): Promise<void> {";
const conformance = CHECK_IDS.flatMap((id) => [
  ["conformance.ts", CHECK_FN, `${CHECK_FN} if (id === ${JSON.stringify(id)}) return;`, `suite check ${id} removed`, ["test/conformance.test.ts"]],
  ["conformance.ts", CHECK_FN, `${CHECK_FN} if (id === ${JSON.stringify(id)}) body = async () => undefined;`, `suite check ${id} always passes`, ["test/conformance.test.ts"]],
]);

const out = mkdtempSync(join(tmpdir(), "app-auth-mutation-"));
let runs = 0;
/** "green", "red" (vitest ran and at least one test failed) or "error" (it did not run cleanly). */
function suite(files = []) {
  const file = join(out, `run-${runs++}.json`);
  try {
    execFileSync("npx", ["vitest", "run", "--reporter=json", `--outputFile=${file}`, ...files], { stdio: "pipe" });
  } catch {
    /* a red suite exits non-zero; the report decides */
  }
  let r;
  try {
    r = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return "error";
  }
  if (r.numFailedTests > 0) return "red";
  if (r.success === true && r.numTotalTests > 0 && r.numPassedTests === r.numTotalTests) return "green";
  return "error";
}

try {
  const baseline = suite();
  if (baseline !== "green") {
    console.error(`The unmutated suite is ${baseline}, not green: nothing can be concluded.`);
    process.exit(2);
  }
  console.log("baseline: the unmutated suite is green\n");

  let killed = 0;
  const all = [...library, ...conformance];
  for (const [file, find, replace, what, files] of all) {
    const path = new URL(`../src/${file}`, import.meta.url);
    const original = readFileSync(path, "utf8");
    const finds = [find].flat();
    const replaces = [replace].flat();
    if (!finds.every((f) => original.includes(f))) {
      console.error(`MISSING  ${what}: pattern not found in ${file}; update this script`);
      process.exitCode = 2;
      continue;
    }
    writeFileSync(path, finds.reduce((text, f, i) => text.replace(f, replaces[i]), original));
    let status;
    try {
      status = suite(files);
    } finally {
      writeFileSync(path, original);
    }
    if (status === "red") killed++;
    else if (status === "green") process.exitCode = Math.max(process.exitCode ?? 0, 1);
    else process.exitCode = 2;
    console.log(`${status === "red" ? "killed  " : status === "green" ? "SURVIVED" : "ERROR   "} ${what}`);
  }
  console.log(`\n${killed} of ${all.length} mutations killed (a failed test reported).`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
