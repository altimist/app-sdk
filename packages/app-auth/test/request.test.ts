// F-055 AC-24 and decision 14 at the request helpers.
import { beforeEach, describe, expect, it } from "vitest";
import { AppRequestError, KeySetUnavailableError, authenticateAccountDeletion, bearerToken, createAppTokenVerifier, memoryJtiStore, nativeSessionAnswer, verifyNativeSessionRequest, type AppTokenVerifier } from "../src/index.js";
import { createFakeIssuer, type FakeIssuer } from "../src/testing.js";

const CLIENT = "urn:altimist:app:checkers";
let t: number;
const now = () => t;
let issuer: FakeIssuer;
let verifier: AppTokenVerifier;
const req = (headers: Record<string, string>, method = "POST") => new Request("https://checkers.altimist.app/api/native-session", { method, headers });
const refusal = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof AppRequestError ? `${e.status} ${e.code}` : Promise.reject(e)));

beforeEach(async () => {
  t = 1_800_000_000;
  issuer = await createFakeIssuer({ now });
  verifier = createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, jtiStore: memoryJtiStore(now), fetch: issuer.fetch, now });
});

describe("AC-24: POST /api/native-session", () => {
  it("accepts a bearer from Authorization", async () => {
    const token = await issuer.appToken({ clientId: CLIENT, sub: "p1.x" });
    expect((await verifyNativeSessionRequest(req({ authorization: `Bearer ${token}` }), verifier)).sub).toBe("p1.x");
  });
  it.each([["origin", "https://evil.example"], ["cookie", "a=1"], ["sec-fetch-site", "same-site"]])("refuses a request carrying %s with 400 before looking at the token", async (h, v) => {
    const spent: string[] = [];
    const watching = createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, fetch: issuer.fetch, now, jtiStore: { spend: async (j) => (spent.push(j), true) } });
    const token = await issuer.appToken({ clientId: CLIENT });
    expect(await refusal(verifyNativeSessionRequest(req({ authorization: `Bearer ${token}`, [h]: v }), watching))).toBe("400 browser");
    expect(spent).toEqual([]);
  });
  it("allows Sec-Fetch-Site none (the shell's main process)", async () => {
    const token = await issuer.appToken({ clientId: CLIENT });
    expect(await refusal(verifyNativeSessionRequest(req({ authorization: `Bearer ${token}`, "sec-fetch-site": "none" }), verifier))).toBe("ok");
  });
  it("refuses no bearer, another scheme, and a bad token, each 401", async () => {
    const token = await issuer.appToken({ clientId: CLIENT });
    expect(await refusal(verifyNativeSessionRequest(req({}), verifier))).toBe("401 no_bearer");
    expect(await refusal(verifyNativeSessionRequest(req({ authorization: `Basic ${token}` }), verifier))).toBe("401 no_bearer");
    expect(await refusal(verifyNativeSessionRequest(req({ authorization: `Bearer ${await issuer.sessionToken()}` }), verifier))).toBe("401 token");
    expect(bearerToken(req({ authorization: `Bearer ${token} extra` }))).toBeNull();
  });
  it("a key set outage is not a 401: the error reaches the App, which answers 503", async () => {
    const down = createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, jtiStore: memoryJtiStore(now), fetch: async () => new Response("", { status: 503 }), now });
    const token = await issuer.appToken({ clientId: CLIENT });
    await expect(verifyNativeSessionRequest(req({ authorization: `Bearer ${token}` }), down)).rejects.toBeInstanceOf(KeySetUnavailableError);
  });
  it("the answer is JSON sessionId and ISO expiresAt, no-store, no Set-Cookie", async () => {
    const res = nativeSessionAnswer("v", { sub: "p1.x", newestIat: t, expiresAt: t + 900 });
    expect(await res.json()).toEqual({ sessionId: "v", expiresAt: new Date((t + 900) * 1000).toISOString() });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("decision 14: DELETE /api/account", () => {
  const sessions = new Map([["live", { sub: "p1.c", newestIat: 1_800_000_000, expiresAt: 1_800_000_900 }]]);
  const opts = () => ({ verifier, sessionFor: async (v: string) => sessions.get(v) ?? null, now: t });
  const del = (headers: Record<string, string>) => new Request("https://checkers.altimist.app/api/account", { method: "DELETE", headers });

  it("accepts a fresh token with no cookie, and refuses it replayed", async () => {
    const token = await issuer.appToken({ clientId: CLIENT, sub: "p1.t" });
    expect(await authenticateAccountDeletion(del({ authorization: `Bearer ${token}` }), opts())).toEqual({ sub: "p1.t", via: "token" });
    expect(await refusal(authenticateAccountDeletion(del({ authorization: `Bearer ${token}` }), opts()))).toBe("401 token");
  });
  it("accepts a live session cookie", async () => {
    expect(await authenticateAccountDeletion(del({ cookie: "__Host-altimist_app=live" }), opts())).toEqual({ sub: "p1.c", via: "session" });
  });
  it("refuses an expired cookie, an unknown cookie and no credential", async () => {
    t += 900;
    expect(await refusal(authenticateAccountDeletion(del({ cookie: "__Host-altimist_app=live" }), opts()))).toBe("401 session");
    expect(await refusal(authenticateAccountDeletion(del({ cookie: "__Host-altimist_app=nope" }), opts()))).toBe("401 session");
    expect(await refusal(authenticateAccountDeletion(del({}), opts()))).toBe("401 no_credential");
  });
  it.each([
    [{ origin: "https://evil.altimist.app" }],
    [{ "sec-fetch-site": "same-site" }],
    [{ "sec-fetch-site": "cross-site" }],
  ])("the cookie path refuses a cross-site or same-site request %o with 400", async (h) => {
    expect(await refusal(authenticateAccountDeletion(del({ cookie: "__Host-altimist_app=live", ...h }), opts()))).toBe("400 browser");
  });
  it("the cookie path accepts its own origin and Sec-Fetch-Site same-origin or none", async () => {
    for (const h of [{ origin: "https://checkers.altimist.app" }, { "sec-fetch-site": "same-origin" }, { "sec-fetch-site": "none" }])
      expect(await refusal(authenticateAccountDeletion(del({ cookie: "__Host-altimist_app=live", ...h }), opts()))).toBe("ok");
  });
  it("the cookie path trusts Sec-Fetch-Site same-origin behind a TLS-terminating proxy (request.url is http://)", async () => {
    const behindProxy = (headers: Record<string, string>) => new Request("http://checkers.altimist.app/api/account", { method: "DELETE", headers });
    const own = { cookie: "__Host-altimist_app=live", origin: "https://checkers.altimist.app" };
    expect(await refusal(authenticateAccountDeletion(behindProxy({ ...own, "sec-fetch-site": "same-origin" }), opts()))).toBe("ok");
    expect(await refusal(authenticateAccountDeletion(behindProxy(own), opts()))).toBe("400 browser"); // no Fetch metadata: still fails closed
  });
  it("a bad bearer is refused even when a live cookie is also sent", async () => {
    expect(await refusal(authenticateAccountDeletion(del({ authorization: "Bearer junk", cookie: "__Host-altimist_app=live" }), opts()))).toBe("401 token");
  });
});
