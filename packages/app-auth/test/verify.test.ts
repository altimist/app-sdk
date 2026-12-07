// F-055 AC-19 to AC-22 at the library: every check has a test that turns red when the check is removed.
import { beforeEach, describe, expect, it } from "vitest";
import { AppTokenError, createAppTokenVerifier, isAppClientId, memoryJtiStore, type AppTokenVerifier } from "../src/index.js";
import { createFakeIssuer, type FakeIssuer } from "../src/testing.js";
import { HOSTILE_SHAPES } from "./expected.js";

const CLIENT = "urn:altimist:app:checkers:staging";
let t: number;
const now = () => t;
let issuer: FakeIssuer;
let verifier: AppTokenVerifier;

const refusal = async (token: string, v: AppTokenVerifier = verifier) => {
  try {
    await v.verify(token);
  } catch (e) {
    if (e instanceof AppTokenError) return e.code;
    throw e;
  }
  return "accepted";
};

beforeEach(async () => {
  t = 1_800_000_000;
  issuer = await createFakeIssuer({ now });
  verifier = createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, jtiStore: memoryJtiStore(now), fetch: issuer.fetch, now });
});

describe("AC-20: a valid token", () => {
  it("is accepted and returns sub and scope", async () => {
    const token = await issuer.appToken({ clientId: CLIENT, sub: "p1.abc", scope: "account" });
    const v = await verifier.verify(token);
    expect(v).toMatchObject({ sub: "p1.abc", scope: ["account"], clientId: CLIENT, iat: t, exp: t + 300 });
  });
  it("is accepted 59 s after exp (60 s skew) and refused at 60 s", async () => {
    const token = await issuer.appToken({ clientId: CLIENT });
    t += 300 + 59;
    expect(await refusal(token)).toBe("accepted");
    const token2 = await issuer.appToken({ clientId: CLIENT, iat: t - 300 - 60 });
    expect(await refusal(token2)).toBe("expired");
  });
  it("is accepted with exactly 300 s of life, and refused at 301", async () => {
    expect(await refusal(await issuer.appToken({ clientId: CLIENT, lifetime: 300 }))).toBe("accepted");
    expect(await refusal(await issuer.appToken({ clientId: CLIENT, lifetime: 301 }))).toBe("lifetime");
  });
  it("needs every required scope", async () => {
    const v = createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, jtiStore: memoryJtiStore(now), fetch: issuer.fetch, now, requiredScopes: ["account", "profile"] });
    expect(await refusal(await issuer.appToken({ clientId: CLIENT, scope: "account" }), v)).toBe("scope");
    expect(await refusal(await issuer.appToken({ clientId: CLIENT, scope: "account profile" }), v)).toBe("accepted");
  });
});

describe("AC-20, AC-21: every hostile token is refused with its own code", () => {
  it("the fake issuer makes exactly these shapes, in this order", async () => {
    expect((await issuer.hostileTokens(CLIENT)).map((h) => h.name)).toEqual(HOSTILE_SHAPES);
  });
  // Each entry asserts the exact code, so removing that check changes the code (or accepts the token): red.
  it.each(HOSTILE_SHAPES)("%s", async (name) => {
    const h = (await issuer.hostileTokens(CLIENT)).find((x) => x.name === name);
    expect(h, `fake issuer makes ${name}`).toBeDefined();
    expect(await refusal(h!.token)).toBe(h!.expect);
  });
});

describe("AC-21: other Altimist tokens", () => {
  it("an F-042 MCP access token (same key, same typ) is refused on aud", async () => {
    expect(await refusal(await issuer.mcpAccessToken())).toBe("aud");
  });
  it("an F-039 session token signed with a key in the App key set is refused on typ", async () => {
    expect(await refusal(await issuer.sessionToken())).toBe("typ");
  });
  it("an F-025 id_token is refused on typ", async () => {
    expect(await refusal(await issuer.idToken())).toBe("typ");
  });
});

describe("AC-19: audiences", () => {
  it("a token for App A is refused by App B, and a staging token by production", async () => {
    const prod = createAppTokenVerifier({ issuer: issuer.issuer, clientId: "urn:altimist:app:checkers", jtiStore: memoryJtiStore(now), fetch: issuer.fetch, now });
    const chess = createAppTokenVerifier({ issuer: issuer.issuer, clientId: "urn:altimist:app:chess:staging", jtiStore: memoryJtiStore(now), fetch: issuer.fetch, now });
    expect(await refusal(await issuer.appToken({ clientId: CLIENT }), prod)).toBe("aud");
    expect(await refusal(await issuer.appToken({ clientId: CLIENT }), chess)).toBe("aud");
  });
});

describe("AC-22: jti", () => {
  it("a second presentation is refused", async () => {
    const token = await issuer.appToken({ clientId: CLIENT });
    expect(await refusal(token)).toBe("accepted");
    expect(await refusal(token)).toBe("replay");
  });
  it("is spent until exp + 60 s", async () => {
    let kept = 0;
    const v = createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, fetch: issuer.fetch, now, jtiStore: { spend: async (_j, until) => ((kept = until), true) } });
    await v.verify(await issuer.appToken({ clientId: CLIENT }));
    expect(kept).toBe(t + 300 + 60);
  });
  it("a refused token does not spend its jti", async () => {
    const spent: string[] = [];
    const v = createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, fetch: issuer.fetch, now, jtiStore: { spend: async (j) => (spent.push(j), true) } });
    await refusal(await issuer.appToken({ clientId: CLIENT, scope: "" }), v);
    expect(spent).toEqual([]);
  });
  it("a store that fails rejects the verify (never an accept)", async () => {
    const v = createAppTokenVerifier({ issuer: issuer.issuer, clientId: CLIENT, fetch: issuer.fetch, now, jtiStore: { spend: async () => { throw new Error("down"); } } });
    await expect(v.verify(await issuer.appToken({ clientId: CLIENT }))).rejects.toThrow("down");
  });
});

describe("configuration", () => {
  it("accepts only App client ids (F-055 decision 1)", () => {
    for (const ok of ["urn:altimist:app:checkers", "urn:altimist:app:checkers:staging", "urn:altimist:app:a1"]) expect(isAppClientId(ok), ok).toBe(true);
    for (const bad of ["urn:altimist:app:foo-staging", "urn:altimist:app:Foo", "urn:altimist:app:foo--bar", "urn:altimist:app:-foo", `urn:altimist:app:${"a".repeat(41)}`, "urn:altimist:sync-api:staging", "https://checkers.altimist.app"])
      expect(isAppClientId(bad), bad).toBe(false);
  });
  it("refuses a non-https issuer except on loopback, a bad client id, and no jti store", () => {
    const base = { issuer: "https://id.altimist.ai", clientId: CLIENT, jtiStore: memoryJtiStore() };
    expect(() => createAppTokenVerifier({ ...base, issuer: "http://id.altimist.ai" })).toThrow(/https/);
    expect(() => createAppTokenVerifier({ ...base, issuer: "http://127.0.0.1:4455" })).toThrow(/https/);
    expect(() => createAppTokenVerifier({ ...base, issuer: "http://127.0.0.1:4455", allowLoopbackIssuer: true })).not.toThrow();
    expect(() => createAppTokenVerifier({ ...base, issuer: "http://id.altimist.ai", allowLoopbackIssuer: true })).toThrow(/https/);
    expect(() => createAppTokenVerifier({ ...base, clientId: "checkers" })).toThrow(/client id/);
    expect(() => createAppTokenVerifier({ ...base, jtiStore: undefined as never })).toThrow(/jtiStore/);
    expect(() => createAppTokenVerifier({ ...base, requiredScopes: [] })).toThrow(/requiredScopes/);
  });
});
