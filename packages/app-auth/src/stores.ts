/**
 * Where an App keeps the `jti`s it has spent (F-055 AC-22): one atomic "spend if unseen, keep until"
 * method. A `jti` only has to be kept until its token can no longer pass the expiry check
 * (`exp` + 60 s), so the store stays small.
 */
export interface JtiStore {
  /**
   * Record `jti` as spent until `keepUntil` (seconds since the epoch), atomically.
   * Resolves `true` if it was not already spent (the caller may accept the token), `false` if it was.
   * Must reject (not resolve `true`) when the store cannot be reached.
   */
  spend(jti: string, keepUntil: number): Promise<boolean>;
}

/**
 * In memory. For tests and for a single long-lived process only: on Workers each isolate has its own
 * memory, so a replay that reaches another isolate is not caught. Use the D1 or Durable Object adapter there.
 */
export function memoryJtiStore(now: () => number = () => Math.floor(Date.now() / 1000)): JtiStore {
  const spent = new Map<string, number>();
  return {
    async spend(jti, keepUntil) {
      const t = now();
      for (const [k, until] of spent) if (until <= t) spent.delete(k);
      if (spent.has(jti)) return false;
      spent.set(jti, keepUntil);
      return true;
    },
  };
}

/** The part of a Cloudflare D1 database this adapter uses (structural, so no Workers types are needed). */
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): { run(): Promise<{ meta: { changes: number } }> };
  };
}

export interface D1JtiStoreOptions {
  /** Default `app_auth_spent_jti`. Letters, digits and underscores only. */
  table?: string;
  now?: () => number;
}

/**
 * D1. Needs this table (run it as a migration):
 *
 *   CREATE TABLE app_auth_spent_jti (jti TEXT PRIMARY KEY, keep_until INTEGER NOT NULL);
 *
 * One statement does the spend: insert, or take over a row whose time has passed. `changes` is 1 only
 * when this call spent it. `sweep()` deletes rows whose time has passed; call it from a cron.
 */
export function d1JtiStore(db: D1Like, options: D1JtiStoreOptions = {}): JtiStore & { sweep(): Promise<number> } {
  const table = options.table ?? "app_auth_spent_jti";
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(table)) throw new TypeError("app-auth: bad table name");
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  const spendSql =
    `INSERT INTO ${table} (jti, keep_until) VALUES (?1, ?2) ` +
    `ON CONFLICT (jti) DO UPDATE SET keep_until = excluded.keep_until WHERE ${table}.keep_until <= ?3`;
  return {
    async spend(jti, keepUntil) {
      const { meta } = await db.prepare(spendSql).bind(jti, keepUntil, now()).run();
      return meta.changes === 1;
    },
    async sweep() {
      const { meta } = await db.prepare(`DELETE FROM ${table} WHERE keep_until <= ?1`).bind(now()).run();
      return meta.changes;
    },
  };
}

/** The part of a Durable Object's storage `spendJtiInStorage` uses. */
export interface DurableObjectStorageLike {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  list(options: { prefix: string }): Promise<Map<string, unknown>>;
}

const DO_PREFIX = "jti:";

/**
 * The spend, inside a Durable Object. A Durable Object runs one request at a time between awaits on
 * its own storage (input gates), so get-then-put here is atomic. In the App's Worker:
 *
 *   export class SpentJti extends DurableObject {
 *     spend(jti: string, keepUntil: number) { return spendJtiInStorage(this.ctx.storage, jti, keepUntil); }
 *   }
 *
 * and pass `durableObjectJtiStore(env.SPENT_JTI)` to the verifier. Sweep with `sweepJtiStorage` from an alarm.
 */
export async function spendJtiInStorage(
  storage: DurableObjectStorageLike,
  jti: string,
  keepUntil: number,
  now: number = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const key = DO_PREFIX + jti;
  const until = await storage.get(key);
  if (typeof until === "number" && until > now) return false;
  await storage.put(key, keepUntil);
  return true;
}

export async function sweepJtiStorage(storage: DurableObjectStorageLike, now: number = Math.floor(Date.now() / 1000)): Promise<number> {
  let n = 0;
  for (const [key, until] of await storage.list({ prefix: DO_PREFIX })) {
    if (typeof until !== "number" || until <= now) {
      await storage.delete(key);
      n++;
    }
  }
  return n;
}

/** The part of a Durable Object namespace `durableObjectJtiStore` uses (RPC stubs). */
export interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: never): { spend(jti: string, keepUntil: number): Promise<boolean> };
}

/**
 * A Durable Object store. One object by default; `shards` spreads `jti`s over that many objects by a
 * hash of the `jti` (the same `jti` always goes to the same object, so atomicity holds).
 */
export function durableObjectJtiStore(namespace: DurableObjectNamespaceLike, options: { shards?: number } = {}): JtiStore {
  const shards = options.shards ?? 1;
  if (!Number.isInteger(shards) || shards < 1 || shards > 1024) throw new TypeError("app-auth: shards must be 1 to 1024");
  return {
    async spend(jti, keepUntil) {
      let h = 0;
      for (let i = 0; i < jti.length; i++) h = (h * 31 + jti.charCodeAt(i)) >>> 0;
      const stub = namespace.get(namespace.idFromName(`app-auth-jti-${h % shards}`) as never);
      return (await stub.spend(jti, keepUntil)) === true;
    },
  };
}
