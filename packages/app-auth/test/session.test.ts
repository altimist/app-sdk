// F-055 AC-23 and decision 15: the session helper.
import { describe, expect, it } from "vitest";
import { SessionError, extendSession, isSessionLive, newSessionValue, renewSession, sessionCookie, startSession, type VerifiedAppToken } from "../src/index.js";

const T = 1_800_000_000;
const token = (iat: number, sub = "p1.a"): VerifiedAppToken => ({ sub, iat, exp: iat + 300, jti: `j${iat}`, scope: ["account"], clientId: "urn:altimist:app:checkers" });
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof SessionError) return e.code;
    throw e;
  }
  return "ok";
};

describe("AC-23: the ceiling", () => {
  it("a session ends at iat + 900", () => {
    expect(startSession(token(T), { now: T + 10 })).toEqual({ sub: "p1.a", newestIat: T, expiresAt: T + 900 });
  });
  it("a shorter lifetime is allowed, a longer one is capped", () => {
    expect(startSession(token(T), { now: T, lifetimeSeconds: 60 }).expiresAt).toBe(T + 60);
    expect(startSession(token(T), { now: T, lifetimeSeconds: 43_200 }).expiresAt).toBe(T + 900);
  });
  it("no session from a token whose ceiling has passed", () => {
    expect(code(() => startSession(token(T), { now: T + 900 }))).toBe("ceiling");
  });
  it("renewal with a newer token moves the ceiling; with an older one it does not", () => {
    const s = startSession(token(T), { now: T });
    expect(renewSession(s, token(T + 600), { now: T + 600 }).expiresAt).toBe(T + 1500);
    expect(renewSession(s, token(T - 100), { now: T }).expiresAt).toBe(T + 900);
  });
  it("renewal for another person is refused", () => {
    expect(code(() => renewSession(startSession(token(T), { now: T }), token(T + 1, "p1.b"), { now: T + 1 }))).toBe("subject");
  });
  it("extending without a new token past iat + 900 is refused (the AC-23 falsifier)", () => {
    const s = startSession(token(T), { now: T, lifetimeSeconds: 300 });
    expect(extendSession(s, T + 900, { now: T + 10 }).expiresAt).toBe(T + 900);
    expect(code(() => extendSession(s, T + 901, { now: T + 10 }))).toBe("ceiling");
  });
  it("a stored record whose end is past its ceiling is not live", () => {
    expect(isSessionLive({ sub: "p1.a", newestIat: T, expiresAt: T + 43_200 }, T + 1)).toBe(false);
    expect(isSessionLive({ sub: "p1.a", newestIat: T, expiresAt: T + 900 }, T + 899)).toBe(true);
    expect(isSessionLive({ sub: "p1.a", newestIat: T, expiresAt: T + 900 }, T + 900)).toBe(false);
  });
});

describe("decision 15: the cookie", () => {
  const s = { sub: "p1.a", newestIat: T, expiresAt: T + 900 };
  it("is host-only with Max-Age to the session's end", () => {
    expect(sessionCookie(s, "abc", { now: T + 100 })).toBe("__Host-altimist_app=abc; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=800");
  });
  it("Max-Age never runs past iat + 900, even for a tampered record", () => {
    expect(code(() => sessionCookie({ ...s, expiresAt: T + 43_200 }, "abc", { now: T }))).toBe("ended");
  });
  it("refuses a Domain attribute", () => {
    expect(code(() => sessionCookie(s, "abc", { now: T, domain: "altimist.app" } as never))).toBe("cookie_domain");
  });
  it("refuses SameSite other than Strict or Lax at run time (a cast cannot smuggle a Domain in)", () => {
    expect(code(() => sessionCookie(s, "abc", { now: T, sameSite: "None; Domain=altimist.app" as never }))).toBe("cookie_samesite");
    expect(sessionCookie(s, "abc", { now: T, sameSite: "Strict" })).toContain("SameSite=Strict;");
  });
  it("refuses a lifetime that is not a positive integer", () => {
    for (const bad of [NaN, 0, -1, 1.5]) expect(() => startSession(token(T), { now: T, lifetimeSeconds: bad })).toThrow(/lifetimeSeconds/);
  });
  it("refuses a name without __Host- and a value that could inject attributes", () => {
    expect(code(() => sessionCookie(s, "abc", { now: T, name: "session" }))).toBe("cookie_name");
    expect(code(() => sessionCookie(s, "abc; Domain=altimist.app", { now: T }))).toBe("cookie_value");
  });
  it("a new session value is 43 base64url characters and unique", () => {
    const a = newSessionValue();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionValue()).not.toBe(a);
  });
});
