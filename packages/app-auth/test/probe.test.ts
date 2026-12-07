// F-001 AC-14: the CLI's account probe counts 200 as "exists" and 404 as "does not"; any other status
// is an error, so a probe that answers 5xx after DELETE /api/account is never read as "deleted".
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accountProbe } from "../src/probe.js";

const server = createServer((req, res) => {
  const sub = decodeURIComponent(req.url!.split("/").pop()!);
  res.writeHead(sub === "p1.here" ? 200 : sub === "p1.gone" ? 404 : 500).end();
});
let probe: (sub: string) => Promise<boolean>;
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  probe = accountProbe(`http://127.0.0.1:${(server.address() as AddressInfo).port}/test/account/{sub}`);
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("account probe", () => {
  it("200 means the account exists", async () => expect(await probe("p1.here")).toBe(true));
  it("404 means it does not", async () => expect(await probe("p1.gone")).toBe(false));
  it("any other status is an error, never an answer", async () =>
    await expect(probe("p1.broken")).rejects.toThrow("the account probe answered 500"));
});
