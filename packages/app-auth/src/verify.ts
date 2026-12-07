import { compactVerify, decodeProtectedHeader, errors as joseErrors } from "jose";
import { AppTokenError } from "./errors.js";
import { JwksCache, type Fetch } from "./jwks.js";
import type { JtiStore } from "./stores.js";

/** Clock skew allowed on `iat` and `exp` (F-039 D10, F-055 Edge Cases). */
export const CLOCK_SKEW_SECONDS = 60;
/** The longest life an App token may claim: `exp - iat` (F-055 decision 7). */
export const MAX_TOKEN_LIFETIME_SECONDS = 300;
/** The only `typ` an App token carries (RFC 9068, F-055 decision 7). */
export const APP_TOKEN_TYP = "at+jwt";

/**
 * An App's client id: `urn:altimist:app:<listing id>`, plus `:staging` on staging (F-055 decision 1).
 * The listing id matches `^[a-z][a-z0-9-]{0,38}[a-z0-9]$`, has no `--` and never ends in `-staging`.
 */
const CLIENT_ID = /^urn:altimist:app:([a-z][a-z0-9-]{0,38}[a-z0-9])(:staging)?$/;

export function isAppClientId(clientId: string): boolean {
  const m = CLIENT_ID.exec(clientId);
  if (!m) return false;
  const listingId = m[1] as string;
  return !listingId.includes("--") && !listingId.endsWith("-staging");
}

export interface AppTokenVerifierConfig {
  /** Altimist ID's issuer: `https://id.altimist.ai`, staging `https://id.staging.altimist.ai`. */
  issuer: string;
  /** This App's own client id (decision 1). Tokens for any other audience are refused. */
  clientId: string;
  /** Where spent `jti`s are kept (AC-22). Use the D1 or Durable Object adapter in production. */
  jtiStore: JtiStore;
  /** Scopes every token must carry. Default `["account"]` (F-055 decision 9). */
  requiredScopes?: readonly string[];
  /** Default `<issuer>/oauth/jwks.json`. */
  jwksUrl?: string;
  /** Default the global `fetch`. */
  fetch?: Fetch;
  /** Seconds since the epoch. Default the system clock. */
  now?: () => number;
  /** Default 600 s. */
  jwksMaxAgeSeconds?: number;
  /** Default 30 s. */
  unknownKidCooldownSeconds?: number;
  /**
   * Allow a plain-http issuer on loopback (the conformance CLI's fake issuer). Tests only: never set it in
   * a deployed App, or whatever listens on that port can mint tokens it accepts.
   */
  allowLoopbackIssuer?: boolean;
}

/** What a verified App token says. */
export interface VerifiedAppToken {
  /** The person, as this App sees them: a public DID for Altimist's own Apps, `p1.…` for others (decision 8). */
  sub: string;
  scope: string[];
  clientId: string;
  jti: string;
  /** Seconds since the epoch. */
  iat: number;
  exp: number;
}

export interface AppTokenVerifier {
  /**
   * Verify, then spend the `jti`. Throws AppTokenError on any refusal; KeySetUnavailableError, or the
   * store's own error, when it cannot decide (answer 503).
   */
  verify(token: string): Promise<VerifiedAppToken>;
}

const isLoopback = (host: string): boolean => host === "localhost" || host === "127.0.0.1" || host === "[::1]";

function checkConfig(c: AppTokenVerifierConfig): void {
  let issuer: URL;
  try {
    issuer = new URL(c.issuer);
  } catch {
    throw new TypeError("app-auth: issuer is not a URL");
  }
  // Plain http only for a test issuer on this machine, and only when asked for explicitly.
  if (issuer.protocol !== "https:" && !(c.allowLoopbackIssuer === true && issuer.protocol === "http:" && isLoopback(issuer.hostname)))
    throw new TypeError("app-auth: issuer must be https (plain http only on loopback with allowLoopbackIssuer)");
  if (!isAppClientId(c.clientId)) throw new TypeError("app-auth: clientId is not an App client id (F-055 decision 1)");
  if (typeof c.jtiStore?.spend !== "function") throw new TypeError("app-auth: a jtiStore is required (F-055 AC-22)");
  if (c.requiredScopes !== undefined && c.requiredScopes.length === 0)
    throw new TypeError("app-auth: requiredScopes may not be empty");
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNonEmptyString = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 1024;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

export function createAppTokenVerifier(config: AppTokenVerifierConfig): AppTokenVerifier {
  checkConfig(config);
  const issuer = config.issuer;
  const clientId = config.clientId;
  const required = [...(config.requiredScopes ?? ["account"])];
  const now = config.now ?? (() => Math.floor(Date.now() / 1000));
  const jwks = new JwksCache({
    url: config.jwksUrl ?? `${issuer.replace(/\/$/, "")}/oauth/jwks.json`,
    fetch: config.fetch ?? ((input, init) => fetch(input, init)),
    now,
    ...(config.jwksMaxAgeSeconds !== undefined && { maxAgeSeconds: config.jwksMaxAgeSeconds }),
    ...(config.unknownKidCooldownSeconds !== undefined && { unknownKidCooldownSeconds: config.unknownKidCooldownSeconds }),
  });

  async function verify(token: string): Promise<VerifiedAppToken> {
    if (typeof token !== "string" || token.length > 8192 || token.split(".").length !== 3) throw new AppTokenError("malformed");

    // 1. The header, before any key is looked up.
    let header: Record<string, unknown>;
    try {
      header = decodeProtectedHeader(token) as Record<string, unknown>;
    } catch {
      throw new AppTokenError("malformed");
    }
    if (header.typ !== APP_TOKEN_TYP) throw new AppTokenError("typ");
    if (header.alg !== "ES256") throw new AppTokenError("alg");
    if ("jwk" in header || "jku" in header || "x5u" in header || "x5c" in header) throw new AppTokenError("embedded_key");
    if (!isNonEmptyString(header.kid)) throw new AppTokenError("kid");

    // 2. The signature, with a key from the issuer's key set only.
    const key = await jwks.key(header.kid);
    let payloadBytes: Uint8Array;
    try {
      ({ payload: payloadBytes } = await compactVerify(token, key, { algorithms: ["ES256"] }));
    } catch (e) {
      if (e instanceof joseErrors.JOSEAlgNotAllowed) throw new AppTokenError("alg");
      throw new AppTokenError("signature");
    }
    let claims: unknown;
    try {
      claims = JSON.parse(new TextDecoder().decode(payloadBytes));
    } catch {
      throw new AppTokenError("malformed");
    }
    if (!isObject(claims)) throw new AppTokenError("malformed");

    // 3. The claims (F-055 decision 7, AC-20).
    const { iss, aud, client_id, sub, jti, scope, iat, exp } = claims;
    if (!isNonEmptyString(iss) || !isNonEmptyString(sub) || !isNonEmptyString(jti) || typeof scope !== "string" || !isTime(iat) || !isTime(exp))
      throw new AppTokenError("claims");
    if (iss !== issuer) throw new AppTokenError("iss");
    // One string, exactly this App's client id. An array is refused even if it names this App.
    if (aud !== clientId) throw new AppTokenError("aud");
    if (client_id !== clientId) throw new AppTokenError("client_id");
    const t = now();
    if (exp + CLOCK_SKEW_SECONDS <= t) throw new AppTokenError("expired");
    if (iat - CLOCK_SKEW_SECONDS > t) throw new AppTokenError("iat");
    if (exp <= iat || exp - iat > MAX_TOKEN_LIFETIME_SECONDS) throw new AppTokenError("lifetime");
    // F-055 issues no `nbf`; one that is present is honoured.
    if (claims.nbf !== undefined && (!isTime(claims.nbf) || claims.nbf - CLOCK_SKEW_SECONDS > t)) throw new AppTokenError("nbf");
    const granted = scope.split(" ").filter(Boolean);
    // TODO(F-055 open question 4): `profile` and `email` are reserved; nothing here reads them until F-055 adds them.
    if (!required.every((s) => granted.includes(s))) throw new AppTokenError("scope");

    // 4. Spend the jti last, so a token refused above never uses up a good one (AC-22).
    const fresh = await config.jtiStore.spend(jti, exp + CLOCK_SKEW_SECONDS);
    if (!fresh) throw new AppTokenError("replay");

    return { sub, scope: granted, clientId, jti, iat, exp };
  }

  return { verify };
}
