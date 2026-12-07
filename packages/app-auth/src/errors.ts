/**
 * Why a token was refused. Callers answer every one of these with the same `401` and never tell the
 * client which check failed (F-055 API errors: "no detail about which check failed"). The code is for
 * the App's own logs and for tests.
 */
export type AppTokenErrorCode =
  | "malformed" // not a compact JWS, or a header or payload that is not a JSON object
  | "typ" // header `typ` is not `at+jwt`
  | "alg" // header `alg` is not `ES256`
  | "embedded_key" // header carries `jwk`, `jku`, `x5u` or `x5c`
  | "kid" // header has no `kid`
  | "unknown_key" // `kid` not in the issuer's key set, after the one allowed refetch
  | "signature" // the signature does not verify
  | "claims" // a required claim is missing or has the wrong type
  | "iss" // `iss` is not the configured issuer
  | "aud" // `aud` is not exactly the configured client id (one string)
  | "client_id" // `client_id` is not the configured client id
  | "expired" // `exp` is in the past, beyond the 60 s skew
  | "iat" // `iat` is in the future, beyond the 60 s skew
  | "nbf" // `nbf` is present and in the future, beyond the 60 s skew
  | "lifetime" // `exp - iat` is more than 300 s, or not positive
  | "scope" // a required scope is missing
  | "replay"; // the `jti` was already spent

export class AppTokenError extends Error {
  readonly code: AppTokenErrorCode;
  constructor(code: AppTokenErrorCode) {
    super(`App token refused (${code})`);
    this.name = "AppTokenError";
    this.code = code;
  }
}

/**
 * The issuer's key set could not be read and no copy younger than its cache lifetime is held. This is an
 * outage, not a refusal: the App answers 503, never "signed out" (F-055 Edge Cases).
 */
export class KeySetUnavailableError extends Error {
  constructor() {
    super("App token key set unavailable");
    this.name = "KeySetUnavailableError";
  }
}

export type SessionErrorCode =
  | "ceiling" // the session would end more than 900 s after the newest token's `iat`
  | "ended" // the session has already ended
  | "subject" // a renewal token is for another person
  | "cookie_name" // the cookie name does not start with `__Host-`
  | "cookie_domain" // a `Domain` attribute was asked for (F-055 decision 15)
  | "cookie_samesite" // SameSite other than Strict or Lax
  | "cookie_value"; // the value has characters a cookie cannot carry safely

export class SessionError extends Error {
  readonly code: SessionErrorCode;
  constructor(code: SessionErrorCode) {
    super(`App session refused (${code})`);
    this.name = "SessionError";
    this.code = code;
  }
}

/** A request the App's routes must refuse, with the status to answer. */
export class AppRequestError extends Error {
  readonly status: 400 | 401;
  readonly code: "browser" | "no_bearer" | "token" | "no_credential" | "session";
  readonly cause?: AppTokenError;
  constructor(status: 400 | 401, code: AppRequestError["code"], cause?: AppTokenError) {
    super(`App request refused (${code})`);
    this.name = "AppRequestError";
    this.status = status;
    this.code = code;
    if (cause) this.cause = cause;
  }
}
