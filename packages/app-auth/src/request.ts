import { AppRequestError, AppTokenError } from "./errors.js";
import { APP_SESSION_COOKIE, isSessionLive, type AppSession } from "./session.js";
import type { AppTokenVerifier, VerifiedAppToken } from "./verify.js";

/**
 * A request a browser could have made: it carries `Origin` or `Cookie`, or a `Sec-Fetch-Site` other
 * than `none`. The shell calls from its main process and sends none of these (F-055 AC-24).
 */
export function isBrowserLike(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return request.headers.has("origin") || request.headers.has("cookie") || (site !== null && site !== "none");
}

/** The token in `Authorization: Bearer <token>`, or null. Never from the body or the address. */
export function bearerToken(request: Request): string | null {
  return /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}

/** The value of one cookie, or null. */
export function cookieValue(request: Request, name: string = APP_SESSION_COOKIE): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim() || null;
  }
  return null;
}

async function verifyBearer(token: string, verifier: AppTokenVerifier): Promise<VerifiedAppToken> {
  try {
    return await verifier.verify(token);
  } catch (e) {
    if (e instanceof AppTokenError) throw new AppRequestError(401, "token", e);
    throw e; // the jti store or the network failed: the App answers 5xx, never "signed out"
  }
}

/**
 * For `POST /api/native-session` (F-055 App server contract step 2): refuse a browser-like request
 * (400), read the bearer from `Authorization` only (401 if absent), verify and spend it (401).
 */
export async function verifyNativeSessionRequest(request: Request, verifier: AppTokenVerifier): Promise<VerifiedAppToken> {
  if (isBrowserLike(request)) throw new AppRequestError(400, "browser");
  const token = bearerToken(request);
  if (!token) throw new AppRequestError(401, "no_bearer");
  return verifyBearer(token, verifier);
}

export interface AccountDeletionOptions {
  verifier: AppTokenVerifier;
  /** The App's own lookup of a session by its cookie value; null when unknown or ended. */
  sessionFor(value: string): Promise<AppSession | null>;
  cookieName?: string;
  now?: number;
}

/**
 * For `DELETE /api/account` (F-055 decision 14): the person is named by a fresh App token (verified and
 * its `jti` spent, as for the native session) or, failing that, by a live session cookie on a request
 * that is not cross-site or same-site. The shell
 * usually removes an App when it is closed and its cookie has expired, so the token path is the normal one.
 */
export async function authenticateAccountDeletion(request: Request, options: AccountDeletionOptions): Promise<{ sub: string; via: "token" | "session" }> {
  if (request.headers.has("authorization")) {
    const token = bearerToken(request);
    if (!token) throw new AppRequestError(401, "no_bearer");
    const verified = await verifyBearer(token, options.verifier);
    return { sub: verified.sub, via: "token" };
  }
  // A cookie rides along on cross-site and same-site requests (every <id>.altimist.app is same-site
  // until the Public Suffix List entry is live, decision 15), so the cookie path refuses them. The browser's
  // `Sec-Fetch-Site: same-origin` outranks comparing `Origin` with `request.url`, which is `http://` on Node
  // behind a TLS-terminating proxy.
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if ((origin !== null && site !== "same-origin" && origin !== new URL(request.url).origin) || site === "cross-site" || site === "same-site")
    throw new AppRequestError(400, "browser");
  const value = cookieValue(request, options.cookieName);
  if (!value) throw new AppRequestError(401, "no_credential");
  const session = await options.sessionFor(value);
  if (!session || !isSessionLive(session, options.now)) throw new AppRequestError(401, "session");
  return { sub: session.sub, via: "session" };
}

/**
 * The answer to `POST /api/native-session`: JSON `{ sessionId, expiresAt }` (ISO 8601), no `Set-Cookie`,
 * `Cache-Control: no-store`. The shell sets the cookie itself, expiring at `expiresAt` (F-055 Flow 3).
 */
export function nativeSessionAnswer(sessionId: string, session: AppSession): Response {
  return Response.json(
    { sessionId, expiresAt: new Date(session.expiresAt * 1000).toISOString() },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}
