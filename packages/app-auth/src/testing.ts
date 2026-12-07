// @altimist/app-auth/testing: a fake Altimist ID that mints valid App tokens and hostile tokens of every
// Altimist type, for an App's own tests and for the conformance suite. Never use it in production code:
// its keys are made in memory and anyone holding the issuer object can sign anything.
import { CompactSign, exportJWK, generateKeyPair, type JWK } from "jose";
import type { AppTokenErrorCode } from "./errors.js";
import type { Fetch } from "./jwks.js";

export interface FakeIssuerOptions {
  /** Default `https://id.altimist.test`. The App under test must be configured with this issuer. */
  issuer?: string;
  /** Seconds since the epoch. Default the system clock. */
  now?: () => number;
}

export interface AppTokenOptions {
  clientId: string;
  /** Default a pairwise-looking `p1.` subject. */
  sub?: string;
  /** Default `account`. */
  scope?: string;
  /** Default now. */
  iat?: number;
  /** `exp - iat`. Default 300. */
  lifetime?: number;
  /** Default a random id. */
  jti?: string;
  /** Merged over the header (`undefined` removes a field). */
  header?: Record<string, unknown>;
  /** Merged over the claims (`undefined` removes a field). */
  claims?: Record<string, unknown>;
}

/** A token the verifier must refuse, and the code it must refuse it with. */
export interface HostileToken {
  name: string;
  /** What it stands for, in words, for test names and the conformance report. */
  what: string;
  token: string;
  expect: AppTokenErrorCode;
}

interface SigningKey {
  kid: string;
  privateKey: CryptoKey;
  publicJwk: JWK;
}

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const b64json = (v: unknown): string => b64url(enc.encode(JSON.stringify(v)));
const randomId = (): string => b64url(crypto.getRandomValues(new Uint8Array(16)));
const merge = (base: Record<string, unknown>, over: Record<string, unknown> = {}): Record<string, unknown> => {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) delete out[k];
    else out[k] = v;
  }
  return out;
};

async function newKey(kid: string): Promise<SigningKey> {
  const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
  const publicJwk = { ...(await exportJWK(publicKey)), kid, alg: "ES256", use: "sig" };
  return { kid, privateKey: privateKey as CryptoKey, publicJwk };
}

async function sign(key: CryptoKey, header: Record<string, unknown>, claims: Record<string, unknown>): Promise<string> {
  return new CompactSign(enc.encode(JSON.stringify(claims))).setProtectedHeader(header as { alg: string }).sign(key);
}

export class FakeIssuer {
  readonly issuer: string;
  readonly jwksUrl: string;
  /** How many times the key set has been fetched through `fetch`. */
  jwksFetches = 0;
  private readonly now: () => number;
  private keys: SigningKey[];
  private readonly attacker: SigningKey;

  private constructor(issuer: string, now: () => number, first: SigningKey, attacker: SigningKey) {
    this.issuer = issuer;
    this.jwksUrl = `${issuer}/oauth/jwks.json`;
    this.now = now;
    this.keys = [first];
    this.attacker = attacker;
  }

  static async create(options: FakeIssuerOptions = {}): Promise<FakeIssuer> {
    const issuer = (options.issuer ?? "https://id.altimist.test").replace(/\/$/, "");
    const now = options.now ?? (() => Math.floor(Date.now() / 1000));
    return new FakeIssuer(issuer, now, await newKey(`k-${randomId()}`), await newKey("attacker"));
  }

  private get current(): SigningKey {
    return this.keys[this.keys.length - 1] as SigningKey;
  }

  /** The published key set: public halves only. */
  jwks(): { keys: JWK[] } {
    return { keys: this.keys.map((k) => k.publicJwk) };
  }

  /** A `fetch` that answers the key set URL, for `createAppTokenVerifier({ fetch })`. */
  readonly fetch: Fetch = async (input) => {
    if (String(input) !== this.jwksUrl) return new Response("not found", { status: 404 });
    this.jwksFetches++;
    return Response.json(this.jwks());
  };

  /** Add a new current key; the old ones stay published (the rotation overlap). Returns the new `kid`. */
  async rotateKey(): Promise<string> {
    const key = await newKey(`k-${randomId()}`);
    this.keys.push(key);
    return key.kid;
  }

  /** A valid F-055 App token. */
  async appToken(o: AppTokenOptions): Promise<string> {
    const iat = o.iat ?? this.now();
    const header = merge({ alg: "ES256", typ: "at+jwt", kid: this.current.kid }, o.header);
    const claims = merge(
      {
        iss: this.issuer,
        sub: o.sub ?? `p1.${b64url(crypto.getRandomValues(new Uint8Array(32)))}`,
        aud: o.clientId,
        client_id: o.clientId,
        scope: o.scope ?? "account",
        jti: o.jti ?? randomId(),
        iat,
        exp: iat + (o.lifetime ?? 300),
      },
      o.claims,
    );
    return sign(this.current.privateKey, header, claims);
  }

  /** An F-042 MCP access token: same key and `typ`, `aud` the MCP resource, carries `link` (AC-21). */
  async mcpAccessToken(o: { resource?: string } = {}): Promise<string> {
    const iat = this.now();
    return sign(this.current.privateKey, { alg: "ES256", typ: "at+jwt", kid: this.current.kid }, {
      iss: this.issuer,
      sub: "did:web:altimist.com:u:00000000-0000-0000-0000-000000000001",
      aud: o.resource ?? "https://altimist.ai/mcp",
      client_id: `dcr-${randomId()}`,
      scope: "mcp",
      link: randomId(),
      jti: randomId(),
      iat,
      exp: iat + 300,
    });
  }

  /** An F-039 D15 session token (`typ: altimist-session+jwt`), signed with a key in the App key set (AC-21). */
  async sessionToken(o: { env?: string } = {}): Promise<string> {
    const iat = this.now();
    return sign(this.current.privateKey, { alg: "ES256", typ: "altimist-session+jwt", kid: this.current.kid }, {
      iss: this.issuer,
      sub: "did:web:altimist.com:u:00000000-0000-0000-0000-000000000001",
      aud: `urn:altimist:sync-api:${o.env ?? "staging"}`,
      sid: randomId(),
      jti: randomId(),
      iat,
      exp: iat + 300,
    });
  }

  /** An F-025 id_token (`typ: JWT`, `aud` an OIDC client id), signed with a key in the App key set (AC-21). */
  async idToken(o: { oidcClientId?: string } = {}): Promise<string> {
    const iat = this.now();
    return sign(this.current.privateKey, { alg: "ES256", typ: "JWT", kid: this.current.kid }, {
      iss: this.issuer,
      sub: "did:web:altimist.com:u:00000000-0000-0000-0000-000000000001",
      aud: o.oidcClientId ?? "client_oidc_example",
      email: "someone@example.com",
      nonce: randomId(),
      iat,
      exp: iat + 300,
    });
  }

  /** Every hostile shape the verifier must refuse for `clientId`, each with the code expected. */
  async hostileTokens(clientId: string): Promise<HostileToken[]> {
    const now = this.now();
    const otherEnv = clientId.endsWith(":staging") ? clientId.slice(0, -":staging".length) : `${clientId}:staging`;
    const valid = await this.appToken({ clientId });
    const [h, p] = valid.split(".") as [string, string, string];
    const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    const hmacKey = await crypto.subtle.importKey("raw", enc.encode(JSON.stringify(this.current.publicJwk)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const hsHeader = b64json({ alg: "HS256", typ: "at+jwt", kid: this.current.kid });
    const hsSig = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, enc.encode(`${hsHeader}.${p}`)));
    const tampered = `${h}.${b64json({ ...claims, sub: "p1.someone-else" })}.${valid.split(".")[2]}`;
    const attackerSigned = (header: Record<string, unknown>) =>
      sign(this.attacker.privateKey, { alg: "ES256", typ: "at+jwt", ...header }, claims);

    const list: Array<[string, string, Promise<string> | string, AppTokenErrorCode]> = [
      ["malformed", "not a JWT", "not-a-token", "malformed"],
      ["alg-none", "alg none, no signature", `${b64json({ alg: "none", typ: "at+jwt", kid: this.current.kid })}.${p}.`, "alg"],
      ["alg-hs256-public-key", "HS256 keyed with the issuer's public JWK", `${hsHeader}.${p}.${b64url(hsSig)}`, "alg"],
      ["embedded-jwk", "a key embedded in the header (jwk)", attackerSigned({ kid: this.attacker.kid, jwk: this.attacker.publicJwk }), "embedded_key"],
      ["jku", "a key set URL in the header (jku)", attackerSigned({ kid: this.attacker.kid, jku: "https://attacker.example/jwks.json" }), "embedded_key"],
      ["x5u", "a certificate URL in the header (x5u)", attackerSigned({ kid: this.attacker.kid, x5u: "https://attacker.example/cert.pem" }), "embedded_key"],
      ["x5c", "a certificate chain in the header (x5c)", attackerSigned({ kid: this.attacker.kid, x5c: ["MIIBattacker"] }), "embedded_key"],
      ["no-kid", "no kid", this.appToken({ clientId, header: { kid: undefined } }), "kid"],
      ["unknown-key", "signed by a key not in the issuer's key set", attackerSigned({ kid: this.attacker.kid }), "unknown_key"],
      ["wrong-key-known-kid", "signed by another key under the issuer's kid", attackerSigned({ kid: this.current.kid }), "signature"],
      ["tampered", "claims changed after signing", tampered, "signature"],
      ["typ-jwt", "typ JWT", this.appToken({ clientId, header: { typ: "JWT" } }), "typ"],
      ["typ-missing", "no typ", this.appToken({ clientId, header: { typ: undefined } }), "typ"],
      ["session-token", "an F-039 session token (typ altimist-session+jwt)", this.sessionToken(), "typ"],
      ["id-token", "an F-025 id_token (typ JWT, aud an OIDC client)", this.idToken(), "typ"],
      ["mcp-access-token", "an F-042 MCP access token (aud the MCP resource, carries link)", this.mcpAccessToken(), "aud"],
      ["other-app", "a token for another App", this.appToken({ clientId: "urn:altimist:app:someone-else" }), "aud"],
      ["other-environment", "the same App in the other environment", this.appToken({ clientId: otherEnv }), "aud"],
      ["aud-array", "aud as an array naming this App", this.appToken({ clientId, claims: { aud: [clientId] } }), "aud"],
      ["client-id-mismatch", "client_id names another App", this.appToken({ clientId, claims: { client_id: "urn:altimist:app:someone-else" } }), "client_id"],
      ["wrong-issuer", "another issuer", this.appToken({ clientId, claims: { iss: "https://id.attacker.example" } }), "iss"],
      ["expired", "expired more than 60 s ago", this.appToken({ clientId, iat: now - 400, lifetime: 300 }), "expired"],
      ["future-iat", "issued more than 60 s in the future", this.appToken({ clientId, iat: now + 120 }), "iat"],
      ["too-long", "a life of more than 300 s", this.appToken({ clientId, lifetime: 301 }), "lifetime"],
      ["future-nbf", "not valid before an hour from now (nbf)", this.appToken({ clientId, claims: { nbf: now + 3600 } }), "nbf"],
      ["no-scope", "without the account scope", this.appToken({ clientId, scope: "" }), "scope"],
      ["no-jti", "no jti", this.appToken({ clientId, claims: { jti: undefined } }), "claims"],
      ["no-sub", "no sub", this.appToken({ clientId, claims: { sub: undefined } }), "claims"],
    ];
    return Promise.all(list.map(async ([name, what, token, expect]) => ({ name, what, token: await token, expect })));
  }
}

export const createFakeIssuer = (options?: FakeIssuerOptions): Promise<FakeIssuer> => FakeIssuer.create(options);
