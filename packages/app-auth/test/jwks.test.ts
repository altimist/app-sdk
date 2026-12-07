// F-055 AC-20 (unknown kid: one rate-limited refetch) and the key set cache.
import { beforeEach, describe, expect, it } from "vitest";
import { AppTokenError, KeySetUnavailableError, createAppTokenVerifier, memoryJtiStore, type Fetch } from "../src/index.js";
import { createFakeIssuer, type FakeIssuer } from "../src/testing.js";

const CLIENT = "urn:altimist:app:checkers";
let t: number;
const now = () => t;
let issuer: FakeIssuer;

const make = (fetch: Fetch = issuer.fetch) =>
  createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, jtiStore: memoryJtiStore(now), fetch, now });
const code = (p: Promise<unknown>) =>
  p.then(() => "accepted", (e) => (e instanceof AppTokenError ? e.code : e instanceof KeySetUnavailableError ? "unavailable" : Promise.reject(e)));

beforeEach(async () => {
  t = 1_800_000_000;
  issuer = await createFakeIssuer({ now });
});

describe("key set", () => {
  it("is fetched once and cached", async () => {
    const v = make();
    await v.verify(await issuer.appToken({ clientId: CLIENT }));
    await v.verify(await issuer.appToken({ clientId: CLIENT }));
    expect(issuer.jwksFetches).toBe(1);
  });
  it("an unknown kid causes one refetch, so a rotated key is accepted", async () => {
    const v = make();
    await v.verify(await issuer.appToken({ clientId: CLIENT }));
    await issuer.rotateKey();
    expect(await code(v.verify(await issuer.appToken({ clientId: CLIENT })))).toBe("accepted");
    expect(issuer.jwksFetches).toBe(2);
  });
  it("concurrent tokens signed with a newly rotated key are all accepted (they share one refetch)", async () => {
    const v = make();
    await v.verify(await issuer.appToken({ clientId: CLIENT }));
    await issuer.rotateKey();
    const tokens = await Promise.all([1, 2, 3].map(() => issuer.appToken({ clientId: CLIENT })));
    expect(await Promise.all(tokens.map((tk) => code(v.verify(tk))))).toEqual(["accepted", "accepted", "accepted"]);
    expect(issuer.jwksFetches).toBe(2);
  });
  it("unknown kids refetch at most once per 30 s", async () => {
    const v = make();
    const bad = (await issuer.hostileTokens(CLIENT)).find((h) => h.name === "unknown-key")!.token;
    for (let i = 0; i < 5; i++) expect(await code(v.verify(bad))).toBe("unknown_key");
    expect(issuer.jwksFetches).toBe(2); // the first load, then one refetch for the unknown kid
    // A concurrent burst of made-up kids inside the cooldown fetches nothing more.
    await Promise.all(Array.from({ length: 20 }, () => code(v.verify(bad))));
    expect(issuer.jwksFetches).toBe(2);
    t += 30;
    expect(await code(v.verify(bad))).toBe("unknown_key");
    expect(issuer.jwksFetches).toBe(3);
  });
  it("is refetched after 600 s", async () => {
    const v = make();
    await v.verify(await issuer.appToken({ clientId: CLIENT }));
    t += 600;
    await v.verify(await issuer.appToken({ clientId: CLIENT }));
    expect(issuer.jwksFetches).toBe(2);
  });
  it("cannot be read: an outage (KeySetUnavailableError, not a refusal); a cached set is used until it is 600 s old, then refused", async () => {
    let up = true;
    const v = make(async (url, init) => (up ? issuer.fetch(url, init) : new Response("down", { status: 503 })));
    expect(await code(make(async () => { throw new Error("offline"); }).verify(await issuer.appToken({ clientId: CLIENT })))).toBe("unavailable");
    await v.verify(await issuer.appToken({ clientId: CLIENT }));
    up = false;
    t += 599;
    expect(await code(v.verify(await issuer.appToken({ clientId: CLIENT })))).toBe("accepted");
    t += 1;
    expect(await code(v.verify(await issuer.appToken({ clientId: CLIENT })))).toBe("unavailable");
  });
  it("a fetch that throws synchronously once does not stop the key set being fetched again", async () => {
    let calls = 0;
    const v = make(((url, init) => {
      if (calls++ === 0) throw new Error("thrown before any promise");
      return issuer.fetch(url, init);
    }) as Fetch);
    expect(await code(v.verify(await issuer.appToken({ clientId: CLIENT })))).toBe("unavailable");
    expect(await code(v.verify(await issuer.appToken({ clientId: CLIENT })))).toBe("accepted");
    expect(calls).toBe(2);
  });
  it("ignores private keys and keys that are not ES256 P-256", async () => {
    const token = await issuer.appToken({ clientId: CLIENT });
    const [pub] = issuer.jwks().keys;
    for (const evil of [{ ...pub, d: "AAAA" }, { ...pub, crv: "P-384" }, { ...pub, alg: "RS256" }, { ...pub, use: "enc" }]) {
      const v = make(async () => Response.json({ keys: [evil] }));
      expect(await code(v.verify(token))).toBe("unknown_key");
    }
  });
  it("does not follow a redirect to another key set", async () => {
    // Like a real fetch: follows the redirect to the attacker's key set unless told `manual`.
    const attacker = await createFakeIssuer({ issuer: issuer.issuer, now });
    const v = make(async (_url, init) =>
      init?.redirect === "manual" ? new Response(null, { status: 302, headers: { location: "https://attacker.example/jwks.json" } }) : Response.json(attacker.jwks()),
    );
    expect(await code(v.verify(await attacker.appToken({ clientId: CLIENT })))).toBe("unavailable");
  });
});
