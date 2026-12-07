// The move list's HTTP and WebSocket routes for one game, under /<kind>/api/ (README.md): the person is a DEVICE (device.ts), no sign-in.
//   POST /<g>/api/device               204; sets the device cookie unless a well-formed one came. A listed Origin, or Sec-Fetch-Site: same-origin (meOriginOk); otherwise 403.
//   POST /<g>/api/games {colour, rules?}  (rules: one the kind registered, kinds.ts, stored in the game record) 201 {code, invite}. No device cookie: 401 no_device. Limits per IP (the GameAccountDO, limits.ts).
//   GET  /<g>/api/games/:code/ws       WebSocket. No device cookie: 401 no_device, before any game object is named. Unknown, expired, full and not yours, or of another kind: one 404.
// The game's Worker sends its paths here, and only where MOVE_LIST / GAME_ACCOUNT are bound. A kind that was never registered is a 404 on every route.
import { MoveListDO, GAME_PERSON_HEADER, GAME_KIND_HEADER, GAME_CAP_HEADER } from "./move-list-do.js";
import { GameAccountDO } from "./account-do.js";
import { deviceCookieName, deviceSetCookie, devicePerson, deviceValue, newDeviceValue } from "./device.js";
import { addressKey } from "./address.js";
import { allowedOrigins, cookieOriginOk, corsHeaders, meOriginOk } from "./origins.js";
import { fail, json } from "./http.js";
import { allowsRule, kindOf } from "./kinds.js";
import type { MoveListEnv } from "./env.js";

export { MoveListDO, GameAccountDO };

const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const noGame = (): Response => fail(404, "no_game", "There is no game with that code.");
const badOrigin = (): Response => fail(403, "bad_origin", "This request must come from the game page.");
/** A listed, real Origin (a browser sends one on every POST and every WebSocket handshake): the guard against another site, including a sibling site, making this device play. */
const originOk = (request: Request, env: MoveListEnv): boolean => cookieOriginOk(request.headers.get("origin"), allowedOrigins(env.GAME_ALLOWED_ORIGINS));
let warnedNoJoinLimit = false;
const noDevice = (): Response => fail(401, "no_device", "This device has no game pass yet. Reload the page and try again.");

/** The part of the path after /<kind>/api/ that this module serves, or null. */
export const gamesPath = (kind: string, pathname: string): string | null => {
	const p = `/${kind}/api/`;
	if (!pathname.startsWith(p)) return null;
	const rest = pathname.slice(p.length);
	return rest === "device" || rest === "games" || /^games\/[^/]+\/ws$/.test(rest) ? rest : null;
};

async function route(kind: string, request: Request, env: MoveListEnv, url: URL, rest: string, log: { name: string; code: string }): Promise<Response> {
	const cookie = deviceCookieName(env);
	if (rest === "device") {
		log.name = "device";
		if (request.method !== "POST") return fail(405, "method", "Use POST.", { allow: "POST" });
		if (!meOriginOk(request, env)) return (log.code = "bad_origin", fail(403, "bad_origin", "This request must come from the game page."));
		// `x-device` says whether the browser sent a pass: "new" twice in a row means it keeps no cookies (the page then says so).
		const known = deviceValue(request.headers.get("cookie"), cookie) !== null;
		const res = new Response(null, { status: 204, headers: { "cache-control": "no-store", "x-device": known ? "known" : "new" } });
		if (!known) res.headers.set("set-cookie", deviceSetCookie(newDeviceValue(), cookie));
		return res;
	}

	if (rest === "games") {
		log.name = "games";
		if (request.method !== "POST") return fail(405, "method", "Use POST.", { allow: "POST" });
		if (!originOk(request, env)) return (log.code = "bad_origin", badOrigin());
		const value = deviceValue(request.headers.get("cookie"), cookie);
		if (!value) return (log.code = "no_device", noDevice());
		const maker = await devicePerson(value);
		let body: { colour?: unknown; rules?: unknown } = {};
		try { body = ((await request.json()) as typeof body | null) ?? {}; } catch { /* an empty body is fine */ }
		if (body.colour !== undefined && body.colour !== "w" && body.colour !== "b") return (log.code = "bad_request", fail(400, "bad_request", "colour must be w or b."));
		// The rule is the maker's choice, made here once and kept in the game record: one the kind registered (kinds.ts), or "standard"/absent. Anything else is refused, never guessed.
		const choices = kindOf(kind)?.rules ?? [];
		if (body.rules !== undefined && body.rules !== "standard" && !allowsRule(kind, body.rules)) return (log.code = "bad_request", fail(400, "bad_request", choices.length ? `rules must be standard or ${choices.join(" or ")}.` : "This game has no rules choice."));
		const res = await env.GAME_ACCOUNT.get(env.GAME_ACCOUNT.idFromName(addressKey(request.headers.get("cf-connecting-ip")))).fetch("https://account/create", { method: "POST", body: JSON.stringify({ kind, colour: body.colour ?? "w", maker, rules: allowsRule(kind, body.rules) ? body.rules : undefined }) });
		if (res.status === 429) {
			const r = (await res.json()) as { code: string; message: string; retryAfter?: number };
			log.code = r.code;
			return fail(429, r.code, r.message, r.retryAfter ? { "retry-after": String(r.retryAfter) } : {});
		}
		if (res.status !== 201) return (log.code = "busy", fail(503, "busy", "Could not make a game just now. Please try again."));
		const { code } = (await res.json()) as { code: string };
		return json({ code, invite: `${url.origin}/${kind}/?join=${code}` }, 201);
	}

	log.name = "ws";
	const code = rest.split("/")[1].toUpperCase();
	if (request.method !== "GET") return fail(405, "method", "Use GET.", { allow: "GET" });
	if (request.headers.get("upgrade") !== "websocket") return (log.code = "upgrade_required", fail(426, "upgrade_required", "This address speaks WebSocket."));
	// Checked HERE, before any game object is named, so a guess without a device costs nothing and stores nothing. The person and the kind go to the game in headers only this Worker sets.
	if (!originOk(request, env)) return (log.code = "bad_origin", badOrigin());
	const value = deviceValue(request.headers.get("cookie"), cookie);
	if (!value) return (log.code = "no_device", noDevice());
	// A brake on guessing codes: every handshake counts, whatever its code, per address (IPv6 per /64). Every deployment must bind it (README.md); without it there is no brake,
	// and the Worker says so once in its log.
	if (!env.GAME_JOIN_LIMIT && !warnedNoJoinLimit) { warnedNoJoinLimit = true; console.warn(JSON.stringify({ evt: `${kind}.no_join_limit`, message: "GAME_JOIN_LIMIT is not bound: nothing slows down guessing game codes" })); }
	if (env.GAME_JOIN_LIMIT && !(await env.GAME_JOIN_LIMIT.limit({ key: `join:${addressKey(request.headers.get("cf-connecting-ip"))}` })).success) return (log.code = "rate_limited", fail(429, "rate_limited", "Too many tries. Wait a minute, then try again.", { "retry-after": "60" }));
	if (!CODE.test(code)) return (log.code = "no_game", noGame());
	const person = await devicePerson(value);
	const headers = new Headers(request.headers);
	headers.delete(GAME_PERSON_HEADER);
	headers.delete(GAME_KIND_HEADER);
	headers.delete(GAME_CAP_HEADER);
	if (url.searchParams.get("v") === "2") headers.set(GAME_CAP_HEADER, "2"); // a page that understands a game's rules says so; only this Worker sets the header
	headers.set(GAME_PERSON_HEADER, JSON.stringify(person));
	headers.set(GAME_KIND_HEADER, kind);
	headers.delete("cookie");
	const res = await env.MOVE_LIST.get(env.MOVE_LIST.idFromName(code)).fetch(new Request(request, { headers }));
	if (res.status === 101) return res;
	await res.body?.cancel().catch(() => {});
	return (log.code = "no_game", noGame());
}

/** The device, make and socket routes of one game. CORS is pinned to GAME_ALLOWED_ORIGINS (never `*`). One log line per request: route, status, code and time, never a cookie, a device or an address. */
export async function gameApi(kind: string, request: Request, env: MoveListEnv, rest: string): Promise<Response> {
	const started = Date.now();
	const url = new URL(request.url);
	const log = { name: "preflight", code: "ok" };
	let status = 500;
	try {
		// A kind no game registered (kinds.ts) is not served at all: a game that forgot registerKind fails loudly, not with generic rules.
		if (!kindOf(kind)) return (status = 404, log.code = "no_kind", fail(404, "not_found", "Not found."));
		const cors = corsHeaders(request.headers.get("origin"), allowedOrigins(env.GAME_ALLOWED_ORIGINS));
		if (request.method === "OPTIONS") return (status = 204, new Response(null, { status: 204, headers: cors }));
		const res = await route(kind, request, env, url, rest, log);
		status = res.status;
		if (res.status === 101) return res;
		const out = new Response(res.body, res);
		for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
		return out;
	} catch (err) {
		log.code = "internal";
		console.error(JSON.stringify({ evt: `${kind}.crash`, name: (err as Error)?.name ?? typeof err }));
		return fail(500, "internal", "Something went wrong on the server. Please try again.");
	} finally {
		console.log(JSON.stringify({ evt: `${kind}.${log.name}`, status, code: log.code, ms: Date.now() - started }));
	}
}
