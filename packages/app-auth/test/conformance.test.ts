// F-055 AC-25: the suite passes a conformant App, its checks are exactly the pinned list, and every check
// fails at least one planted fault (so a check that is removed or made to always pass turns a test red).
import { describe, expect, it } from "vitest";
import { runConformance, type ConformanceReport } from "../src/conformance.js";
import { createFakeIssuer } from "../src/testing.js";
import { exampleApp, type Break } from "./example-app.js";
import { CHECK_IDS } from "./expected.js";

const CLIENT = "urn:altimist:app:example:staging";

async function run(
  breaks: Break[] = [],
  extra: { accountExists?: false | ((sub: string) => Promise<boolean>); ceiling?: "skip" } = {},
): Promise<ConformanceReport> {
  let t = 1_800_000_000;
  const now = () => t;
  const issuer = await createFakeIssuer({ now });
  const app = exampleApp({ issuer, clientId: CLIENT, now, breaks });
  const accountExists = extra.accountExists === undefined ? app.accountExists : extra.accountExists;
  return runConformance({
    target: app.handle,
    issuer,
    clientId: CLIENT,
    protectedPath: "/api/me",
    now,
    sleep: async (s) => void (t += s),
    ...(accountExists && { accountExists }),
    ...(extra.ceiling && { ceiling: extra.ceiling }),
  });
}
const failed = (r: ConformanceReport) => r.checks.filter((c) => c.status !== "pass").map((c) => c.id).sort();

/** Each planted fault and exactly the checks it must fail. */
const FAULTS: Array<[Break, string[]]> = [
  ["noJtiSpend", ["account-delete-replay", "replay", "replay-across-routes"]],
  ["nonAtomicStore", ["replay"]],
  ["twelveHourSession", ["account-delete-cookie", "native-session-mint", "session-ceiling", "session-usable"]],
  ["ignoreSessionEnd", ["session-ceiling"]],
  ["protectedAlways401", ["account-delete-cross-site", "session-usable"]],
  ["anonymousAllowed", ["no-session-401"]],
  ["domainCookie", ["no-domain-cookie"]],
  ["acceptBrowser", ["browser-cookie", "browser-fetch-site", "browser-origin"]],
  ["readsQueryToken", ["bearer-only-from-header"]],
  ["staleKeySet", ["account-delete-cookie", "account-delete-cross-site", "account-delete-replay", "account-delete-token", "end-session", "key-rotation", "replay", "replay-across-routes", "session-ceiling"]],
  ["verifierPerRequest", ["key-set-fetches"]],
  ["ignoresEndSession", ["end-session"]],
  ["keepSessionsOnDelete", ["account-delete-cookie", "account-delete-token"]],
  ["cookieOnlyDeletion", ["account-delete-token"]],
  ["keepAccountOnDelete", ["account-delete-cookie", "account-delete-token"]],
  ["deleteWithoutCredential", ["account-delete-no-credential"]],
  ["deleteAcceptsCrossSite", ["account-delete-cross-site"]],
  ["ignore:malformed", ["refuse-malformed"]],
  ["ignore:typ", ["refuse-id-token", "refuse-session-token", "refuse-typ-jwt", "refuse-typ-missing"]],
  ["ignore:alg", ["refuse-alg-hs256-public-key", "refuse-alg-none"]],
  ["ignore:embedded_key", ["refuse-embedded-jwk", "refuse-jku", "refuse-x5c", "refuse-x5u"]],
  ["ignore:kid", ["refuse-no-kid"]],
  ["ignore:unknown_key", ["refuse-unknown-key"]],
  ["ignore:signature", ["refuse-tampered", "refuse-wrong-key-known-kid"]],
  ["ignore:claims", ["refuse-no-jti", "refuse-no-sub"]],
  ["ignore:iss", ["refuse-wrong-issuer"]],
  ["ignore:aud", ["refuse-aud-array", "refuse-mcp-access-token", "refuse-other-app", "refuse-other-environment"]],
  ["ignore:client_id", ["refuse-client-id-mismatch"]],
  ["ignore:expired", ["refuse-expired"]],
  ["ignore:iat", ["refuse-future-iat"]],
  ["ignore:nbf", ["refuse-future-nbf"]],
  ["ignore:lifetime", ["refuse-too-long"]],
  ["ignore:scope", ["refuse-no-scope"]],
];

describe("AC-25: the conformance suite", () => {
  it("passes an App built on the library, with exactly the pinned checks in order", async () => {
    const r = await run();
    expect(r.checks.map((c) => c.id)).toEqual(CHECK_IDS);
    expect(failed(r), JSON.stringify(r.checks.filter((c) => c.status !== "pass"))).toEqual([]);
    expect(r.passed).toBe(true);
    expect(r.library).toBe("0.0.0");
  });

  it("every check fails at least one planted fault", () => {
    const caught = new Set(FAULTS.flatMap(([, ids]) => ids));
    expect(CHECK_IDS.filter((id) => !caught.has(id))).toEqual([]);
  });

  it.each(FAULTS)("fails an App with %s on exactly the checks meant to catch it", async (b, expected) => {
    const r = await run([b]);
    expect(r.passed).toBe(false);
    expect(failed(r)).toEqual(expected);
  });

  it("does not pass when the ceiling check is skipped or deletion cannot be observed", async () => {
    expect(failed(await run([], { ceiling: "skip" }))).toEqual(["session-ceiling"]);
    expect(failed(await run([], { accountExists: false }))).toEqual(["account-delete-observed"]);
  });

  it("a probe that never sees the account fails the deletion checks, even for an App that keeps data", async () => {
    for (const b of [[], ["keepAccountOnDelete"]] as Break[][]) {
      const r = await run(b, { accountExists: async () => false });
      expect(r.passed).toBe(false);
      expect(r.checks.find((c) => c.id === "account-delete-cookie")?.detail).toBe("the probe does not see the account");
      expect(r.checks.find((c) => c.id === "account-delete-token")?.detail).toBe("the probe does not see the account");
    }
  });
});
