import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import worker from "./worker.js";
import { addressKey, devicePerson, GAME_RATE, type MoveListEnv } from "../src/index.js";

// The room's walls and brakes, end to end through the fixture Worker (two kinds on one Worker, sharing the Durable Objects): a game of one kind is unreachable through
// another's route; the person and the kind the room acts on are the route's own, never a client's headers; the device route's Origin rule; and every limit REFERENCE.md
// section 11.2 states (open games per device, games made per address, the join brake), with addresses keyed by IPv6 /64.

const ORIGIN = "https://pebbles.example";
const E = env as unknown as MoveListEnv;
let counter = 0;
const ipOf = () => `10.8.${Math.floor(++counter / 250)}.${counter % 250}`;
const call = (kind: string, rest: string, init: RequestInit = {}, e: MoveListEnv = E) => worker.fetch(new Request(`${ORIGIN}/${kind}/api/${rest}`, init), e);
async function device(kind = "pebbles"): Promise<string> {
	const res = await call(kind, "device", { method: "POST", headers: { origin: ORIGIN } });
	return /__Host-game_device=[A-Za-z0-9_-]{43}/.exec(res.headers.get("set-cookie") ?? "")![0];
}
const make = (cookie: string, ip = ipOf(), e: MoveListEnv = E, kind = "pebbles") => call(kind, "games", { method: "POST", headers: { origin: ORIGIN, cookie, "content-type": "application/json", "cf-connecting-ip": ip }, body: "{}" }, e);
const codeOf = async (cookie: string, kind = "pebbles") => ((await (await make(cookie, ipOf(), E, kind)).json()) as { code: string }).code;
const ws = (kind: string, code: string, headers: Record<string, string>, e: MoveListEnv = E) => call(kind, `games/${code}/ws`, { headers: { upgrade: "websocket", origin: ORIGIN, "cf-connecting-ip": ipOf(), ...headers } }, e);
const errorCode = async (r: Response) => ((await r.json()) as { error: { code: string } }).error.code;

describe("one kind cannot reach another's games", () => {
	it("a game of one kind opened through another kind's route is the same 404 as no game, whatever x-game-kind the client sends", async () => {
		const cookie = await device();
		const code = await codeOf(cookie, "pebbles");
		const wrong = await ws("stones", code, { cookie });
		expect(wrong.status).toBe(404);
		expect((await ws("stones", code, { cookie, "x-game-kind": "pebbles" })).status).toBe(404); // the route says stones, whatever the client says
		const none = await ws("stones", "QWERT2", { cookie });
		expect(await wrong.text()).toBe(await none.text()); // one answer for both
		const right = await ws("pebbles", code, { cookie });
		expect(right.status).toBe(101);
		right.webSocket!.accept(); right.webSocket!.close();
	});

	it("an x-game-person sent by a client is overwritten by the route: a third device naming the maker cannot take the maker's seat", async () => {
		const maker = await device(), friend = await device(), third = await device();
		const code = await codeOf(maker);
		for (const c of [maker, friend]) { const r = await ws("pebbles", code, { cookie: c }); expect(r.status).toBe(101); r.webSocket!.accept(); }
		const makerPerson = JSON.stringify(await devicePerson(maker.split("=")[1]!));
		expect((await ws("pebbles", code, { cookie: third, "x-game-person": makerPerson, "X-Game-Kind": "pebbles" })).status).toBe(404);
	});
});

describe("the device route's Origin rule", () => {
	it("a foreign, opaque or sibling Origin is 403; no Origin is 403 unless the browser says same-origin; neither sets a cookie", async () => {
		for (const h of [{ origin: "https://evil.example" }, { origin: "null" }, { origin: "https://other.altimist.app" }, {}, { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }] as Record<string, string>[]) {
			const res = await call("pebbles", "device", { method: "POST", headers: h });
			expect(res.status, JSON.stringify(h)).toBe(403);
			expect(res.headers.get("set-cookie")).toBeNull();
		}
		expect((await call("pebbles", "device", { method: "POST", headers: { "sec-fetch-site": "same-origin" } })).status).toBe(204);
	});

	it("GAME_DEVICE_COOKIE names that are not exactly __Host- and 1 to 64 safe characters answer 500", async () => {
		for (const name of ["game", "__host-x", "__Host-a;Domain=x", "__Host-", `__Host-${"a".repeat(65)}`]) {
			expect((await call("pebbles", "device", { method: "POST", headers: { origin: ORIGIN } }, { ...E, GAME_DEVICE_COOKIE: name } as MoveListEnv)).status, name).toBe(500);
		}
	});
});

describe("the limits", () => {
	it("open games per DEVICE (5 by default; the account object reads GAME_MAX_OPEN from its own binding): a sixth is 429 too_many_open; another device at the same address is not held back", async () => {
		const ip = ipOf(), mine = await device();
		for (let i = 0; i < 5; i++) expect((await make(mine, ip)).status, String(i)).toBe(201);
		const over = await make(mine, ip);
		expect(over.status).toBe(429);
		expect(await errorCode(over)).toBe("too_many_open");
		expect((await make(await device(), ip)).status).toBe(201);
	});

	it("games made per ADDRESS, IPv6 by its /64: the 31st in 10 minutes from one /64 (any interface id) is 429 rate_limited with retry-after; another /64 is fine", async () => {
		expect(GAME_RATE).toEqual({ createsPerWindow: 30, windowMs: 600_000 });
		for (let i = 0; i < 30; i++) expect((await make(await device(), `2001:db8:aa:bb::${i + 1}`)).status, String(i)).toBe(201);
		const over = await make(await device(), "2001:db8:aa:bb:ffff::7");
		expect(over.status).toBe(429);
		expect(over.headers.get("retry-after")).toBeTruthy();
		expect(await errorCode(over)).toBe("rate_limited");
		expect((await make(await device(), "2001:db8:aa:cc::1")).status).toBe(201);
	});

	it("the join brake (GAME_JOIN_LIMIT): a refused handshake is 429 before any game is named, a wrong code costs the same, and it is keyed by the /64, never the device or code", async () => {
		const cookie = await device(), code = await codeOf(cookie);
		const shut = { ...E, GAME_JOIN_LIMIT: { limit: async () => ({ success: false }) } } as unknown as MoveListEnv;
		const res = await ws("pebbles", code, { cookie }, shut);
		expect([res.status, res.headers.get("retry-after")]).toEqual([429, "60"]);
		expect((await ws("pebbles", "QWERT2", { cookie }, shut)).status).toBe(429);
		const keys: string[] = [];
		const spy = { ...E, GAME_JOIN_LIMIT: { limit: async (o: { key: string }) => { keys.push(o.key); return { success: true }; } } } as unknown as MoveListEnv;
		for (const ip of ["2001:db8:7:8::1", "2001:db8:7:8:1:2:3:4"]) { const r = await ws("pebbles", code, { cookie, "cf-connecting-ip": ip }, spy); if (r.status === 101) { r.webSocket!.accept(); r.webSocket!.close(); } }
		expect(keys).toEqual([`join:${addressKey("2001:db8:7:8::")}`, `join:${addressKey("2001:db8:7:8::")}`]);
		expect(keys[0]).toBe("join:ip:v6:2001:db8:7:8::/64");
		expect(keys.join()).not.toContain(code);
	});
});
