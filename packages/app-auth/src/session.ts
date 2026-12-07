import { SessionError } from "./errors.js";
import type { VerifiedAppToken } from "./verify.js";

/** An App session ends at most this long after the newest verified token's `iat` (F-055 decision 11). */
export const SESSION_CEILING_SECONDS = 900;
/** The cookie the shell sets in an App's partition today (altimist-app `desktop/src/app-session.ts`). */
export const APP_SESSION_COOKIE = "__Host-altimist_app";

/** What an App keeps about one of its sessions. Times are seconds since the epoch. */
export interface AppSession {
  sub: string;
  /** The `iat` of the newest token this session was minted or renewed with. */
  newestIat: number;
  expiresAt: number;
}

const nowSeconds = (): number => Math.floor(Date.now() / 1000);
const ceilingOf = (newestIat: number): number => newestIat + SESSION_CEILING_SECONDS;

/**
 * Start a session from a verified token. It ends at `iat + 900`, or earlier if `lifetimeSeconds` asks.
 * Refused (`ceiling`) when that point has already passed.
 */
export function startSession(token: VerifiedAppToken, options: { now?: number; lifetimeSeconds?: number } = {}): AppSession {
  const now = options.now ?? nowSeconds();
  const lifetime = options.lifetimeSeconds ?? SESSION_CEILING_SECONDS;
  if (!Number.isInteger(lifetime) || lifetime <= 0) throw new TypeError("app-auth: lifetimeSeconds must be a positive integer");
  const expiresAt = Math.min(ceilingOf(token.iat), now + lifetime);
  if (expiresAt <= now) throw new SessionError("ceiling");
  return { sub: token.sub, newestIat: token.iat, expiresAt };
}

/** Renew with a newer token for the same person (the shell does this every 10 minutes, Flow 4). */
export function renewSession(session: AppSession, token: VerifiedAppToken, options: { now?: number } = {}): AppSession {
  if (token.sub !== session.sub) throw new SessionError("subject");
  const now = options.now ?? nowSeconds();
  const newestIat = Math.max(session.newestIat, token.iat);
  const expiresAt = ceilingOf(newestIat);
  if (expiresAt <= now) throw new SessionError("ceiling");
  return { sub: session.sub, newestIat, expiresAt };
}

/** Move a session's end without a new token. Refused (`ceiling`) past `newestIat + 900` (AC-23). */
export function extendSession(session: AppSession, expiresAt: number, options: { now?: number } = {}): AppSession {
  const now = options.now ?? nowSeconds();
  if (!isSessionLive(session, now)) throw new SessionError("ended");
  if (expiresAt > ceilingOf(session.newestIat)) throw new SessionError("ceiling");
  return { ...session, expiresAt };
}

/** True while the session may be used: before its end, and its end within the ceiling (a stored record that says otherwise is not trusted). */
export function isSessionLive(session: AppSession, now: number = nowSeconds()): boolean {
  return now < session.expiresAt && session.expiresAt <= ceilingOf(session.newestIat);
}

/** 32 random bytes in base64url (43 characters): a session value nobody can guess. */
export function newSessionValue(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export interface SessionCookieOptions {
  /** Must start with `__Host-`. Default `__Host-altimist_app`. */
  name?: string;
  sameSite?: "Strict" | "Lax";
  now?: number;
  /** Never allowed (F-055 decision 15). Present in the type only so the refusal is explicit. */
  domain?: never;
}

/**
 * A `Set-Cookie` value for the session: host-only (`__Host-`, `Path=/`, `Secure`, no `Domain`),
 * `HttpOnly`, and `Max-Age` running to the session's end, which is never past `newestIat + 900`.
 */
export function sessionCookie(session: AppSession, value: string, options: SessionCookieOptions = {}): string {
  if ("domain" in options) throw new SessionError("cookie_domain");
  const sameSite = options.sameSite ?? "Lax";
  if (sameSite !== "Strict" && sameSite !== "Lax") throw new SessionError("cookie_samesite");
  const name = options.name ?? APP_SESSION_COOKIE;
  if (!/^__Host-[A-Za-z0-9_-]{1,64}$/.test(name)) throw new SessionError("cookie_name");
  if (!/^[A-Za-z0-9._~-]{1,512}$/.test(value)) throw new SessionError("cookie_value");
  const now = options.now ?? nowSeconds();
  if (!isSessionLive(session, now)) throw new SessionError("ended");
  const maxAge = Math.min(session.expiresAt, ceilingOf(session.newestIat)) - now;
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}`;
}
