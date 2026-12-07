import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import worker from "./worker.js";
import { DEVICE_COOKIE, type MoveListEnv } from "../src/index.js";

// The game room end to end, in the Workers runtime, through the fixture Worker (test/worker.ts) that mounts it the way a game's Worker does: the device cookie and its
// attributes, the Origin rule of the App SDK (REFERENCE.md section 7: refuse any other origin, a sibling *.altimist.app one included, before anything changes), CORS for the
// App's own origin only, making a game, and two devices playing a move through the real Durable Objects.

const ORIGIN = "https://pebbles.example";
const E = env as unknown as MoveListEnv;
let counter = 0;
const ipOf = () => `10.9.${Math.floor(++counter / 250)}.${counter % 250}`; // each test its own address (the limits are per address)
const call = (path: string, init: RequestInit = {}, e: MoveListEnv = E) => worker.fetch(new Request(`${ORIGIN}/pebbles/api/${path}`, init), e);
const J = { "content-type": "application/json" };

async function device(e: MoveListEnv = E, name = DEVICE_COOKIE): Promise<Record<string, string>> {
	const res = await call("device", { method: "POST", headers: { origin: ORIGIN } }, e);
	expect(res.status).toBe(204);
	return { origin: ORIGIN, cookie: new RegExp(`${name}=[A-Za-z0-9_-]{43}`).exec(res.headers.get("set-cookie") ?? "")![0] };
}
const make = (headers: Record<string, string>, body: unknown = { colour: "w" }, e: MoveListEnv = E) => call("games", { method: "POST", headers: { ...J, "cf-connecting-ip": ipOf(), ...headers }, body: JSON.stringify(body) }, e);
const socket = (code: string, headers: Record<string, string>, query = "") => call(`games/${code}/ws${query}`, { headers: { upgrade: "websocket", ...headers } });

type Frame = Record<string, any> & { t: string };
async function open(code: string, who: Record<string, string>) {
	const res = await socket(code, who);
	expect(res.status).toBe(101);
	const ws = res.webSocket!;
	ws.accept();
	const frames: Frame[] = [];
	ws.addEventListener("message", (e) => { frames.push(JSON.parse(String(e.data))); });
	const next = async (t: string) => { for (let i = 0; i < 300; i++) { const f = frames.find((x) => x.t === t); if (f) return f; await new Promise((r) => setTimeout(r, 10)); } throw new Error(`timed out waiting for ${t}: ${JSON.stringify(frames)}`); };
	return { ws, frames, next, send: (m: object) => ws.send(JSON.stringify(m)) };
}

describe("the device cookie", () => {
	it("is host-only and locked down: __Host-, HttpOnly, Secure, SameSite=Lax, Path=/, no Domain; issued only when no well-formed one came", async () => {
		const res = await call("device", { method: "POST", headers: { origin: ORIGIN } });
		const set = res.headers.get("set-cookie")!;
		expect(set).toMatch(/^__Host-game_device=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=34560000$/);
		expect(set).not.toMatch(/domain/i);
		expect(res.headers.get("x-device")).toBe("new");
		const again = await call("device", { method: "POST", headers: { origin: ORIGIN, cookie: set.split(";")[0] } });
		expect([again.status, again.headers.get("set-cookie"), again.headers.get("x-device")]).toEqual([204, null, "known"]);
	});

	it("a Worker may name its own cookie (GAME_DEVICE_COOKIE): it issues and reads only that name; a name that is not __Host- is a 500, never a quiet fallback", async () => {
		const own = { ...E, GAME_DEVICE_COOKIE: "__Host-my_game" } as MoveListEnv;
		const d = await device(own, "__Host-my_game");
		expect((await make(d, { colour: "w" }, own)).status).toBe(201);
		expect((await make(d)).status).toBe(401); // the default name's Worker does not read it
		const bad = { ...E, GAME_DEVICE_COOKIE: "my_game" } as MoveListEnv;
		expect((await call("device", { method: "POST", headers: { origin: ORIGIN } }, bad)).status).toBe(500);
	});
});

describe("who may act: the App's own origin only (REFERENCE.md section 7)", () => {
	it("a foreign Origin, a sibling *.altimist.app Origin, an opaque one or none is refused (403) on making a game and on the socket, and nothing changes", async () => {
		const d = await device();
		const ip = ipOf();
		for (let i = 0; i < 4; i++) expect((await make({ ...d, "cf-connecting-ip": ip })).status).toBe(201); // four of this device's five open games
		for (const origin of ["https://evil.example", "https://other.altimist.app", "https://other-staging.altimist.app", "null"]) {
			const res = await make({ ...d, origin, "cf-connecting-ip": ip });
			expect(res.status, origin).toBe(403);
			expect(((await res.json()) as { error: { code: string } }).error.code).toBe("bad_origin");
		}
		const { origin: _, ...noOrigin } = d;
		expect((await make({ ...noOrigin, "cf-connecting-ip": ip })).status).toBe(403);
		const made = await make({ ...d, "cf-connecting-ip": ip }); // the refusals made no game: the fifth is still free, and a sixth is refused
		expect(made.status).toBe(201);
		expect((await make({ ...d, "cf-connecting-ip": ip })).status).toBe(429);
		const { code } = (await made.json()) as { code: string };
		for (const origin of ["https://evil.example", "https://other.altimist.app", "null"]) expect((await socket(code, { ...d, origin })).status, origin).toBe(403);
		expect((await socket(code, { cookie: d.cookie })).status).toBe(403);
	});

	it("CORS answers only the App's own origin, never *", async () => {
		const own = await call("games", { method: "OPTIONS", headers: { origin: ORIGIN } });
		expect([own.status, own.headers.get("access-control-allow-origin")]).toEqual([204, ORIGIN]);
		const other = await call("games", { method: "OPTIONS", headers: { origin: "https://other.altimist.app" } });
		expect(other.headers.get("access-control-allow-origin")).toBeNull();
		expect(own.headers.get("vary")).toBe("origin");
	});
});

describe("making a game and playing a move", () => {
	it("201 with a six-character code and the join link; no device is 401; a rule the kind did not register is 400", async () => {
		const d = await device();
		const res = await make(d);
		expect(res.status).toBe(201);
		const g = (await res.json()) as { code: string; invite: string };
		expect(g.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
		expect(g.invite).toBe(`${ORIGIN}/pebbles/?join=${g.code}`);
		expect((await make({ origin: ORIGIN })).status).toBe(401);
		expect((await make(d, { colour: "w", rules: "fast" })).status).toBe(400);
		expect((await make(d, { colour: "w", rules: "quick" })).status).toBe(201);
	});

	it("two devices take the two seats and a move flows from one to the other through the room; a move of the wrong shape is refused", async () => {
		const alice = await device(), bob = await device();
		const { code } = (await (await make(alice)).json()) as { code: string };
		const a = await open(code, alice);
		expect(await a.next("hello")).toMatchObject({ you: "w", moves: [], result: null, rules: "standard" });
		const b = await open(code, bob);
		expect(await b.next("hello")).toMatchObject({ you: "b" });
		await a.next("seat");
		a.send({ t: "move", n: 0, move: "a1b2" });
		expect(await b.next("moved")).toMatchObject({ n: 0, move: "a1b2" });
		b.send({ t: "move", n: 1, move: "z9" });
		expect(await b.next("refused")).toMatchObject({ code: "bad_move" });
		expect((await socket(code, await device())).status).toBe(404); // a third device: the game is full, one 404
		a.ws.close(); b.ws.close();
	});

	it("a game with a rule other than standard opens only for a page that says it understands rules (?v=2)", async () => {
		const d = await device();
		const { code } = (await (await make(d, { colour: "w", rules: "quick" })).json()) as { code: string };
		expect((await socket(code, d)).status).toBe(404);
		const ok = await socket(code, d, "?v=2");
		expect(ok.status).toBe(101);
		ok.webSocket!.accept(); ok.webSocket!.close();
	});
});
