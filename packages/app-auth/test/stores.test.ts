// F-055 AC-22: the jti stores. D1 is exercised against real SQLite (node:sqlite), the engine D1 runs.
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { d1JtiStore, durableObjectJtiStore, memoryJtiStore, spendJtiInStorage, sweepJtiStorage, type D1Like, type DurableObjectStorageLike, type JtiStore } from "../src/index.js";

let t = 1_800_000_000;
const now = () => t;

function sqliteAsD1(): D1Like {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE app_auth_spent_jti (jti TEXT PRIMARY KEY, keep_until INTEGER NOT NULL)");
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(values as (string | number)[])).changes) } }),
      }),
    }),
  };
}

function mapStorage(): DurableObjectStorageLike {
  const m = new Map<string, unknown>();
  return {
    get: async (k) => m.get(k),
    put: async (k, v) => void m.set(k, v),
    delete: async (k) => m.delete(k),
    list: async ({ prefix }) => new Map([...m].filter(([k]) => k.startsWith(prefix))),
  };
}

const contract = (name: string, make: () => JtiStore) =>
  describe(`${name}: spend if unseen`, () => {
    it("spends once, refuses the second, and frees it after keepUntil", async () => {
      t = 1_800_000_000;
      const s = make();
      expect(await s.spend("a", t + 360)).toBe(true);
      expect(await s.spend("a", t + 360)).toBe(false);
      expect(await s.spend("b", t + 360)).toBe(true);
      t += 360;
      expect(await s.spend("a", t + 360)).toBe(true);
    });
    it("one of many concurrent spends of the same jti wins", async () => {
      const s = make();
      const results = await Promise.all(Array.from({ length: 20 }, () => s.spend("race", t + 360)));
      expect(results.filter(Boolean)).toHaveLength(1);
    });
  });

contract("memory", () => memoryJtiStore(now));
contract("D1", () => d1JtiStore(sqliteAsD1(), { now }));
contract("Durable Object storage", () => {
  const storage = mapStorage();
  // One object handles one call at a time (input gates); a queue stands in for that here.
  let queue = Promise.resolve<unknown>(undefined);
  return { spend: (j, u) => (queue = queue.then(() => spendJtiInStorage(storage, j, u, now()))) as Promise<boolean> };
});

describe("sweeps and options", () => {
  it("D1 sweep deletes rows whose time has passed", async () => {
    t = 1_800_000_000;
    const s = d1JtiStore(sqliteAsD1(), { now });
    await s.spend("a", t + 10);
    await s.spend("b", t + 100);
    t += 10;
    expect(await s.sweep()).toBe(1);
  });
  it("D1 refuses a table name that is not an identifier", () => {
    expect(() => d1JtiStore(sqliteAsD1(), { table: "x; DROP TABLE y" })).toThrow(/table/);
  });
  it("Durable Object sweep deletes only passed entries", async () => {
    const storage = mapStorage();
    await spendJtiInStorage(storage, "a", 10, 0);
    await spendJtiInStorage(storage, "b", 100, 0);
    expect(await sweepJtiStorage(storage, 10)).toBe(1);
    expect(await spendJtiInStorage(storage, "b", 100, 10)).toBe(false);
  });
  it("the Durable Object client sends one jti to the same shard every time", async () => {
    const names: string[] = [];
    const ns = { idFromName: (n: string) => (names.push(n), n), get: () => ({ spend: async () => true }) };
    const s = durableObjectJtiStore(ns, { shards: 8 });
    await s.spend("same", 1);
    await s.spend("same", 1);
    expect(names[0]).toBe(names[1]);
    expect(() => durableObjectJtiStore(ns, { shards: 0 })).toThrow();
  });
});
