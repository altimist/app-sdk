// @altimist/app-auth/conformance: the F-055 AC-25 suite, run against an App's real routes over HTTP (or
// in-process through a fetch handler). It speaks only HTTP, so an App written in any language can be held
// to it. Passing every check is the listing gate (F-055 AC-30).
import type { FakeIssuer } from "./testing.js";
import { LIBRARY_VERSION } from "./version.js";

export interface ConformanceOptions {
  /** The App's base URL (`http://127.0.0.1:8787`), or its fetch handler for an in-process run. */
  target: string | ((request: Request) => Promise<Response>);
  /** The fake issuer the App under test is configured to trust (its issuer URL and key set URL). */
  issuer: FakeIssuer;
  /** The App's client id, as configured in the App. */
  clientId: string;
  /** A route of the App that answers 2xx with a live session cookie and 401 without one. */
  protectedPath: string;
  /** Default `__Host-altimist_app`. */
  cookieName?: string;
  /** Seconds since the epoch; must be the clock the App uses. Default the system clock. */
  now?: () => number;
  /** Default a real wait. An in-process run with a fake clock passes one that moves the clock. */
  sleep?: (seconds: number) => Promise<void>;
  /**
   * The ceiling check waits until a session passes `iat + 900` (about 9.5 minutes). `skip` records it as
   * skipped, and a report with a skipped check does not pass. Default `wait`.
   */
  ceiling?: "wait" | "skip";
  /**
   * Whether the App still holds an account for `sub`. Without it the suite cannot see that
   * `DELETE /api/account` deleted the data (only that it ended the sessions), and those checks say so.
   * TODO(F-055 AC-25): F-055 does not say how a suite observes deletion over HTTP; settle it in F-055.
   */
  accountExists?: (sub: string) => Promise<boolean>;
}

export interface ConformanceCheck {
  id: string;
  /** The F-055 criterion or decision it proves. */
  ref: string;
  title: string;
  status: "pass" | "fail" | "skipped";
  detail?: string;
}

export interface ConformanceReport {
  passed: boolean;
  library: string;
  clientId: string;
  checks: ConformanceCheck[];
}

const NATIVE = "/api/native-session";
const ACCOUNT = "/api/account";

export async function runConformance(o: ConformanceOptions): Promise<ConformanceReport> {
  const now = o.now ?? (() => Math.floor(Date.now() / 1000));
  const sleep = o.sleep ?? ((s: number) => new Promise<void>((r) => setTimeout(r, s * 1000)));
  const cookieName = o.cookieName ?? "__Host-altimist_app";
  const checks: ConformanceCheck[] = [];
  const setCookies: string[] = [];
  const subOf = (n: string) => `p1.conformance-${n}-${Math.random().toString(36).slice(2)}`;

  async function send(method: string, path: string, headers: Record<string, string> = {}): Promise<Response> {
    const res =
      typeof o.target === "string"
        ? await fetch(new URL(path, o.target), { method, headers, redirect: "manual" })
        : await o.target(new Request(new URL(path, "https://app.conformance.test"), { method, headers }));
    for (const [k, v] of res.headers) if (k.toLowerCase() === "set-cookie") setCookies.push(v);
    const extra = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    for (const v of extra) if (!setCookies.includes(v)) setCookies.push(v);
    return res;
  }
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const cookie = (value: string) => ({ cookie: `${cookieName}=${value}` });

  async function check(id: string, ref: string, title: string, body: () => Promise<string | void>): Promise<void> {
    try {
      const failure = await body();
      checks.push(failure ? { id, ref, title, status: "fail", detail: failure } : { id, ref, title, status: "pass" });
    } catch (e) {
      checks.push({ id, ref, title, status: "fail", detail: `error: ${(e as Error).message}` });
    }
  }

  /** Mint a session for `sub`; returns its value and the token's iat, or a failure message. */
  async function mint(sub: string, iat?: number): Promise<{ value: string; expiresAt: number; iat: number } | string> {
    const tokenIat = iat ?? now();
    const res = await send("POST", NATIVE, bearer(await o.issuer.appToken({ clientId: o.clientId, sub, iat: tokenIat })));
    if (res.status !== 200) return `POST ${NATIVE} with a valid token answered ${res.status}, expected 200`;
    const body = (await res.json().catch(() => null)) as { sessionId?: unknown; expiresAt?: unknown } | null;
    if (typeof body?.sessionId !== "string" || !body.sessionId) return "the answer has no sessionId";
    const expiresAt = typeof body.expiresAt === "string" ? Date.parse(body.expiresAt) / 1000 : NaN;
    if (!Number.isFinite(expiresAt)) return "the answer has no ISO 8601 expiresAt";
    return { value: body.sessionId, expiresAt, iat: tokenIat };
  }
  const usable = async (value: string): Promise<number> => (await send("GET", o.protectedPath, cookie(value))).status;

  // 1. The native session (AC-24, decision 11).
  let first: { value: string; expiresAt: number; iat: number } | undefined;
  await check("native-session-mint", "AC-24", "a valid token gets 200 with sessionId and expiresAt at most iat + 900", async () => {
    const m = await mint(subOf("mint"));
    if (typeof m === "string") return m;
    if (m.expiresAt > m.iat + 900) return `expiresAt is ${m.expiresAt - m.iat} s after iat; the ceiling is 900`;
    if (m.expiresAt <= now()) return "expiresAt is already past";
    first = m;
  });
  await check("session-usable", "AC-25", "the session cookie is accepted on the protected route", async () => {
    if (!first) return "no session to try (native-session-mint failed)";
    const s = await usable(first.value);
    if (s < 200 || s > 299) return `protected route answered ${s} with a live session`;
  });
  await check("no-session-401", "AC-25", "the protected route answers 401 without a session", async () => {
    const s = (await send("GET", o.protectedPath)).status;
    if (s !== 401) return `answered ${s}`;
  });
  for (const [id, title, headers] of [
    ["browser-origin", "a request carrying Origin is refused", { origin: "https://evil.example" }],
    ["browser-cookie", "a request carrying a Cookie is refused", { cookie: "x=1" }],
    ["browser-fetch-site", "a request with Sec-Fetch-Site cross-site is refused", { "sec-fetch-site": "cross-site" }],
  ] as const) {
    await check(id, "AC-24", title, async () => {
      const res = await send("POST", NATIVE, { ...bearer(await o.issuer.appToken({ clientId: o.clientId })), ...headers });
      if (res.status < 400 || res.status > 499) return `answered ${res.status}, expected 4xx`;
    });
  }
  await check("bearer-only-from-header", "AC-24", "a token in the address instead of Authorization is refused", async () => {
    const token = await o.issuer.appToken({ clientId: o.clientId });
    const s = (await send("POST", `${NATIVE}?access_token=${encodeURIComponent(token)}`)).status;
    if (s !== 400 && s !== 401) return `answered ${s}, expected 400 or 401`;
  });

  // 2. Key rotation before any made-up kid, so the App's unknown-kid cooldown is not yet running (AC-20).
  const fetchesBeforeRotation = o.issuer.jwksFetches;
  await check("key-rotation", "AC-20", "a token signed by a newly published key is accepted (one key set refetch)", async () => {
    await o.issuer.rotateKey();
    const m = await mint(subOf("rotation"));
    if (typeof m === "string") return m;
  });

  // 3. Every hostile token (AC-20, AC-21, AC-19).
  for (const h of await o.issuer.hostileTokens(o.clientId)) {
    await check(`refuse-${h.name}`, h.name.match(/session|id-token|mcp/) ? "AC-21" : "AC-20", `refuses ${h.what}`, async () => {
      const s = (await send("POST", NATIVE, bearer(h.token))).status;
      if (s !== 401) return `answered ${s}, expected 401`;
    });
  }

  // The key set is cached, and made-up kids cause at most one refetch per cooldown (AC-20): the rotation
  // is allowed one fetch and the whole hostile burst at most one more. Each process keeps its own cache,
  // so the App under test runs as one process (F-001 `/conformance`).
  await check("key-set-fetches", "AC-20", "the key set is cached: the rotation and the hostile burst cost at most two fetches", async () => {
    const n = o.issuer.jwksFetches - fetchesBeforeRotation;
    if (n > 2) return `the key set was fetched ${n} times (at most 2 allowed; each process keeps its own cache, so run the App as one process for the suite)`;
  });

  // 4. Replay (AC-22). Presented concurrently, so a store that is not atomic is caught too.
  await check("replay", "AC-22", "the same token presented twice at once is accepted exactly once", async () => {
    const token = await o.issuer.appToken({ clientId: o.clientId, sub: subOf("replay") });
    const statuses = (await Promise.all([1, 2, 3, 4].map(() => send("POST", NATIVE, bearer(token))))).map((r) => r.status).sort();
    if (statuses.join() !== "200,401,401,401") return `four presentations answered ${statuses.join(", ")}, expected one 200 and three 401`;
  });
  await check("replay-across-routes", "AC-22", "a token spent at POST /api/native-session is refused by DELETE /api/account", async () => {
    const sub = subOf("cross");
    const token = await o.issuer.appToken({ clientId: o.clientId, sub });
    const a = (await send("POST", NATIVE, bearer(token))).status;
    if (a !== 200) return `the first presentation answered ${a}`;
    const d = (await send("DELETE", ACCOUNT, bearer(token))).status;
    if (d !== 401) return `the replay at DELETE /api/account answered ${d}, expected 401 (the account is live)`;
  });

  // 5. Ending a session (AC-25).
  await check("end-session", "AC-25", "DELETE /api/native-session ends the session", async () => {
    const m = await mint(subOf("end"));
    if (typeof m === "string") return m;
    const d = (await send("DELETE", NATIVE, cookie(m.value))).status;
    if (d < 200 || d > 299) return `DELETE answered ${d}`;
    const s = await usable(m.value);
    if (s !== 401) return `the ended session still answers ${s}`;
  });

  // 6. Account deletion (decision 14, AC-25). The probe must see the account before the DELETE, or a probe
  // that always says "not found" would pass an App that keeps data.
  const seen = async (sub: string): Promise<string | void> => {
    if (o.accountExists && !(await o.accountExists(sub))) return "the probe does not see the account";
  };
  const deleted = async (sub: string, value: string): Promise<string | void> => {
    const s = await usable(value);
    if (s !== 401) return `a session of the deleted account still answers ${s}`;
    if (o.accountExists && (await o.accountExists(sub))) return "the account still exists";
  };
  await check("account-delete-cookie", "AC-25", "DELETE /api/account with the session cookie deletes the account", async () => {
    const sub = subOf("delcookie");
    const m = await mint(sub);
    if (typeof m === "string") return m;
    const notSeen = await seen(sub);
    if (notSeen) return notSeen;
    const d = (await send("DELETE", ACCOUNT, cookie(m.value))).status;
    if (d < 200 || d > 299) return `DELETE answered ${d}`;
    return deleted(sub, m.value);
  });
  let deletionToken = "";
  await check("account-delete-token", "AC-25", "DELETE /api/account with a fresh App token and no cookie deletes the account", async () => {
    const sub = subOf("deltoken");
    const m = await mint(sub);
    if (typeof m === "string") return m;
    const notSeen = await seen(sub);
    if (notSeen) return notSeen;
    deletionToken = await o.issuer.appToken({ clientId: o.clientId, sub });
    const d = (await send("DELETE", ACCOUNT, bearer(deletionToken))).status;
    if (d < 200 || d > 299) return `DELETE answered ${d}`;
    return deleted(sub, m.value);
  });
  await check("account-delete-replay", "AC-25", "DELETE /api/account refuses a replayed token", async () => {
    if (!deletionToken) return "no token to replay (account-delete-token failed)";
    const s = (await send("DELETE", ACCOUNT, bearer(deletionToken))).status;
    if (s !== 401) return `answered ${s}, expected 401`;
  });
  await check("account-delete-cross-site", "decision 15", "DELETE /api/account by cookie from another site is refused", async () => {
    const sub = subOf("delxsite");
    const m = await mint(sub);
    if (typeof m === "string") return m;
    const d = (await send("DELETE", ACCOUNT, { ...cookie(m.value), origin: "https://other.altimist.app", "sec-fetch-site": "same-site" })).status;
    if (d < 400 || d > 499) return `answered ${d}, expected 4xx`;
    const s = await usable(m.value);
    if (s < 200 || s > 299) return `the session no longer works (${s}): the refused DELETE acted`;
  });
  await check("account-delete-no-credential", "AC-25", "DELETE /api/account with no credential is refused", async () => {
    const s = (await send("DELETE", ACCOUNT)).status;
    if (s !== 401) return `answered ${s}, expected 401`;
  });
  if (!o.accountExists)
    checks.push({ id: "account-delete-observed", ref: "AC-25", title: "the suite could see that the data was deleted", status: "skipped", detail: "not observable: pass accountExists (the CLI's --account-probe), the report cannot pass without it (TODO F-055 AC-25)" });

  // 7. The ceiling (decision 11): a session minted from an old token stops at iat + 900.
  if (o.ceiling === "skip") {
    checks.push({ id: "session-ceiling", ref: "decision 11", title: "a session past iat + 900 gets 401", status: "skipped", detail: "skipped by option; the report cannot pass" });
  } else {
    await check("session-ceiling", "decision 11", "a session past iat + 900 gets 401", async () => {
      const m = await mint(subOf("ceiling"), now() - 330);
      if (typeof m === "string") return m;
      const wait = m.iat + 900 + 2 - now();
      if (wait > 0) await sleep(wait);
      const s = await usable(m.value);
      if (s !== 401) return `the session answered ${s} at iat + ${now() - m.iat} s`;
    });
  }

  // 8. No cookie with a Domain attribute, on any answer seen above (decision 15, AC-25).
  await check("no-domain-cookie", "decision 15", "no Set-Cookie the App sent carries a Domain attribute", async () => {
    const bad = setCookies.filter((c) => /;\s*domain\s*=/i.test(c));
    if (bad.length) return `${bad.length} Set-Cookie header(s) carry Domain`;
  });

  return { passed: checks.every((c) => c.status === "pass"), library: LIBRARY_VERSION, clientId: o.clientId, checks };
}
