import { importJWK, type JWK } from "jose";
import { AppTokenError, KeySetUnavailableError } from "./errors.js";

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface JwksCacheOptions {
  url: string;
  fetch: Fetch;
  /** Seconds since the epoch. */
  now: () => number;
  /** How long a fetched key set is used before it is fetched again. Default 600 s. */
  maxAgeSeconds?: number;
  /** The least time between two refetches caused by an unknown `kid`. Default 30 s. */
  unknownKidCooldownSeconds?: number;
}

/** Only ES256 public signing keys are kept; anything else in the set is ignored. */
function usable(jwk: unknown): jwk is JWK & { kid: string } {
  if (typeof jwk !== "object" || jwk === null) return false;
  const k = jwk as Record<string, unknown>;
  return (
    k.kty === "EC" &&
    k.crv === "P-256" &&
    typeof k.kid === "string" &&
    k.kid.length > 0 &&
    typeof k.x === "string" &&
    typeof k.y === "string" &&
    !("d" in k) && // never a private key
    (k.use === undefined || k.use === "sig") &&
    (k.alg === undefined || k.alg === "ES256")
  );
}

/**
 * The issuer's key set, fetched over HTTPS and cached. An unknown `kid` causes at most one refetch
 * per cooldown (F-055 AC-20), so a stream of tokens with made-up `kid`s cannot make the App hammer
 * Altimist ID. A key set older than `maxAgeSeconds` is never used, even when a refetch fails.
 */
export class JwksCache {
  private readonly opts: Required<JwksCacheOptions>;
  private keys = new Map<string, JWK>();
  private fetchedAt = Number.NEGATIVE_INFINITY;
  private lastUnknownKidFetch = Number.NEGATIVE_INFINITY;
  private inFlight: Promise<boolean> | null = null;

  constructor(opts: JwksCacheOptions) {
    this.opts = { maxAgeSeconds: 600, unknownKidCooldownSeconds: 30, ...opts };
  }

  /** Fetch the set once; concurrent callers share the request. True when a fresh set was stored. */
  private refresh(): Promise<boolean> {
    this.inFlight ??= (async () => {
      try {
        const res = await this.opts.fetch(this.opts.url, {
          redirect: "manual",
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(5000),
        });
        if (res.status !== 200) return false;
        const body: unknown = await res.json();
        const list = (body as { keys?: unknown }).keys;
        if (!Array.isArray(list)) return false;
        const next = new Map<string, JWK>();
        for (const jwk of list) if (usable(jwk)) next.set(jwk.kid, jwk);
        this.keys = next;
        this.fetchedAt = this.opts.now();
        return true;
      } catch {
        return false;
      }
      // Cleared in a `.finally` and not inside the body: a `fetch` that throws synchronously settles the
      // body before `??=` assigns it, and a clear inside the body would then run first and leave it stuck.
    })().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private fresh(): boolean {
    return this.opts.now() - this.fetchedAt < this.opts.maxAgeSeconds;
  }

  /** The verification key for `kid`; AppTokenError `unknown_key`, or KeySetUnavailableError (an outage). */
  async key(kid: string): Promise<CryptoKey> {
    if (!this.fresh()) {
      const ok = await this.refresh();
      if (!ok && !this.fresh()) throw new KeySetUnavailableError();
    }
    let jwk = this.keys.get(kid);
    if (!jwk) {
      const now = this.opts.now();
      if (now - this.lastUnknownKidFetch >= this.opts.unknownKidCooldownSeconds) {
        this.lastUnknownKidFetch = now;
        await this.refresh();
      } else if (this.inFlight) {
        // Another request is already refetching for a new kid (a rotation): wait for it, then look again.
        await this.inFlight;
      }
      jwk = this.keys.get(kid);
    }
    if (!jwk) throw new AppTokenError("unknown_key");
    return (await importJWK({ ...jwk, alg: "ES256" }, "ES256")) as CryptoKey;
  }
}
