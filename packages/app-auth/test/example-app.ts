// A small App server built on the library, the way F-055's App server contract describes. The conformance
// suite must pass against it, and each `breaks` flag plants one fault the suite must catch.
import {
  AppRequestError,
  AppTokenError,
  authenticateAccountDeletion,
  bearerToken,
  cookieValue,
  createAppTokenVerifier,
  isSessionLive,
  memoryJtiStore,
  nativeSessionAnswer,
  newSessionValue,
  startSession,
  verifyNativeSessionRequest,
  type AppSession,
  type AppTokenErrorCode,
  type AppTokenVerifier,
  type Fetch,
  type JtiStore,
  type VerifiedAppToken,
} from "../src/index.js";
import type { FakeIssuer } from "../src/testing.js";

export type Break =
  | "noJtiSpend" // a store that never remembers
  | "nonAtomicStore" // a get-then-put store with an await in between (KV-like)
  | "twelveHourSession" // the old Checkers lifetime instead of the ceiling
  | "ignoreSessionEnd" // the protected route never checks the session's end
  | "protectedAlways401" // the protected route refuses even a live session
  | "anonymousAllowed" // the protected route answers 200 with no cookie at all
  | "domainCookie" // sets a cookie with Domain=altimist.app
  | "acceptBrowser" // skips the browser-like refusal
  | "readsQueryToken" // takes ?access_token= when there is no Authorization header
  | "staleKeySet" // keeps the first key set it fetched for ever (never sees a rotation)
  | "verifierPerRequest" // builds a new verifier for every request, so the key set is never cached
  | "ignoresEndSession" // DELETE /api/native-session does nothing
  | "keepSessionsOnDelete" // deleting the account leaves its sessions working
  | "cookieOnlyDeletion" // DELETE /api/account ignores a token
  | "keepAccountOnDelete" // ends sessions but keeps the data
  | "deleteWithoutCredential" // DELETE /api/account with no credential answers 200
  | "deleteAcceptsCrossSite" // DELETE /api/account by cookie ignores Origin and Sec-Fetch-Site
  | `ignore:${AppTokenErrorCode}`; // a hand-written verifier that skips one check

const decodePart = (token: string): Record<string, unknown> => {
  try {
    const p = token.split(".")[1] ?? "";
    const v: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export function exampleApp(o: { issuer: FakeIssuer; clientId: string; now: () => number; breaks?: Break[] }) {
  const broken = (b: Break) => o.breaks?.includes(b) ?? false;
  const accounts = new Map<string, { createdAt: number }>();
  const sessions = new Map<string, AppSession>();

  const spent = new Map<string, number>();
  // nonAtomicStore puts only once every request in flight has done its get (or finished), so presentations
  // sent at once all read "unspent" whatever order their signature checks finish in. A 1 ms sleep between get
  // and put lost the race only when all the checks finished within that millisecond; when they did not, the
  // store acted atomically and "replay" passed (#9).
  let inFlight = 0;
  const waiting: Array<() => void> = [];
  const settle = () => {
    if (waiting.length === inFlight) for (const go of waiting.splice(0)) go();
  };
  const store: JtiStore = broken("noJtiSpend")
    ? { spend: async () => true }
    : broken("nonAtomicStore")
      ? {
          async spend(jti, until) {
            const seen = spent.has(jti);
            await new Promise<void>((go) => {
              waiting.push(go);
              settle();
            });
            if (seen) return false;
            spent.set(jti, until);
            return true;
          },
        }
      : memoryJtiStore(o.now);

  let snapshot: unknown;
  const fetch: Fetch = broken("staleKeySet")
    ? async (url, init) => {
        snapshot ??= await (await o.issuer.fetch(url, init)).json();
        return Response.json(snapshot);
      }
    : o.issuer.fetch;
  const makeVerifier = () => createAppTokenVerifier({ issuer: o.issuer.issuer, clientId: o.clientId, jtiStore: store, fetch, now: o.now });
  const shared = makeVerifier();

  const ignored = new Set((o.breaks ?? []).filter((b) => b.startsWith("ignore:")).map((b) => b.slice("ignore:".length)));
  const withIgnores = (v: AppTokenVerifier): AppTokenVerifier => ({
    async verify(token) {
      try {
        return await v.verify(token);
      } catch (e) {
        if (!(e instanceof AppTokenError) || !ignored.has(e.code)) throw e;
        const c = decodePart(token);
        const t = o.now();
        const iat = typeof c.iat === "number" ? c.iat : t;
        return { sub: typeof c.sub === "string" ? c.sub : "p1.unknown", scope: ["account"], clientId: o.clientId, jti: String(c.jti), iat, exp: iat + 300 } satisfies VerifiedAppToken;
      }
    },
  });
  const verifier = (): AppTokenVerifier => withIgnores(broken("verifierPerRequest") ? makeVerifier() : shared);

  const live = (s: AppSession | undefined): s is AppSession => {
    if (!s) return false;
    if (broken("ignoreSessionEnd")) return true;
    if (broken("twelveHourSession")) return o.now() < s.expiresAt; // its own check, not the library's
    return isSessionLive(s, o.now());
  };

  async function handle(input: Request): Promise<Response> {
    inFlight++;
    try {
      return await serve(input);
    } finally {
      inFlight--;
      settle();
    }
  }

  async function serve(input: Request): Promise<Response> {
    let request = input;
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    const without = (...names: string[]) => {
      const h = new Headers(request.headers);
      for (const n of names) h.delete(n);
      request = new Request(request.url, { method: request.method, headers: h });
    };
    try {
      if (route === "POST /api/native-session") {
        if (broken("acceptBrowser")) without("origin", "cookie", "sec-fetch-site");
        if (broken("readsQueryToken") && !request.headers.has("authorization") && url.searchParams.has("access_token")) {
          const h = new Headers(request.headers);
          h.set("authorization", `Bearer ${url.searchParams.get("access_token")}`);
          request = new Request(request.url, { method: request.method, headers: h });
        }
        const token = await verifyNativeSessionRequest(request, verifier());
        if (!accounts.has(token.sub)) accounts.set(token.sub, { createdAt: o.now() });
        const session = broken("twelveHourSession")
          ? { sub: token.sub, newestIat: token.iat, expiresAt: o.now() + 43_200 }
          : startSession(token, { now: o.now() });
        const value = newSessionValue();
        sessions.set(value, session);
        const res = nativeSessionAnswer(value, session);
        if (broken("domainCookie")) res.headers.append("set-cookie", "pref=1; Domain=altimist.app; Path=/; Secure");
        return res;
      }
      if (route === "DELETE /api/native-session") {
        const value = cookieValue(request);
        if (value && !broken("ignoresEndSession")) sessions.delete(value);
        return Response.json({ ok: true });
      }
      if (route === "GET /api/me") {
        if (broken("anonymousAllowed") && !request.headers.has("cookie")) return Response.json({ sub: null });
        const s = sessions.get(cookieValue(request) ?? "");
        if (broken("protectedAlways401")) return Response.json({ error: "signed_out" }, { status: 401 });
        return live(s) ? Response.json({ sub: s.sub }) : Response.json({ error: "signed_out" }, { status: 401 });
      }
      if (route === "DELETE /api/account") {
        if (broken("cookieOnlyDeletion")) without("authorization");
        if (broken("deleteAcceptsCrossSite")) without("origin", "sec-fetch-site");
        if (broken("deleteWithoutCredential") && !request.headers.has("cookie") && !bearerToken(request)) return Response.json({ ok: true });
        const { sub } = await authenticateAccountDeletion(request, {
          verifier: verifier(),
          sessionFor: async (value) => sessions.get(value) ?? null,
          now: o.now(),
        });
        if (!broken("keepAccountOnDelete")) accounts.delete(sub);
        if (!broken("keepSessionsOnDelete")) for (const [v, s] of sessions) if (s.sub === sub) sessions.delete(v);
        return Response.json({ ok: true });
      }
      return new Response("not found", { status: 404 });
    } catch (e) {
      if (e instanceof AppRequestError) return Response.json({ error: "refused" }, { status: e.status });
      return Response.json({ error: "unavailable" }, { status: 503 });
    }
  }

  return { handle, accountExists: async (sub: string) => accounts.has(sub) };
}
