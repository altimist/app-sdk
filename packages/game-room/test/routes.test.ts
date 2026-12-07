import { expect, it } from "vitest";
import { gameApi, registerKind, type MoveListEnv } from "../src/index.js";

// gameApi refuses a kind no game registered, on every route and before any binding is used: a game that forgot registerKind fails loudly instead of playing with generic rules.
const untouchable = new Proxy({}, { get: (_, k) => { throw new Error(`the env was read (${String(k)}) for a kind that is not registered`); } }) as MoveListEnv;

it("a kind with no registration is a 404 on every route, the preflight included, and touches no binding", async () => {
	for (const [method, rest] of [["POST", "device"], ["POST", "games"], ["GET", "games/ABC234/ws"], ["OPTIONS", "games"]] as const) {
		const res = await gameApi("unregistered", new Request(`https://example.test/unregistered/api/${rest}`, { method, headers: { origin: "https://example.test" } }), untouchable, rest);
		expect(res.status, `${method} ${rest}`).toBe(404);
		expect(await res.json()).toEqual({ error: { code: "not_found", message: "Not found." } });
	}
});

it("once registered, the same kind is served (the device route answers)", async () => {
	registerKind("registered-later", { move: /^x$/, winReasons: [], drawReasons: [] });
	const res = await gameApi("registered-later", new Request("https://example.test/registered-later/api/device", { method: "POST", headers: { "sec-fetch-site": "same-origin" } }), {} as MoveListEnv, "device");
	expect(res.status).toBe(204);
});
