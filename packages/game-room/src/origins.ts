// Which origins may call a game's API across origins (CORS), and which may use the game's cookie (the device pass). Pure.
// A game page calls /<game>/api on its own origin, so it needs no CORS at all: the list (GAME_ALLOWED_ORIGINS) is the page's own origin only,
// and it is what lets the cookie count. Nothing is ever answered with `*`, and "null" never counts for the cookie.

export const allowedOrigins = (value: string | undefined): Set<string> => new Set((value ?? "").split(",").map((s) => s.trim()).filter(Boolean));

/** The CORS headers for a response to `origin`: the origin echoed back only when it is listed; otherwise none (the browser then refuses the page the answer). */
export function corsHeaders(origin: string | null, allowed: Set<string>): Record<string, string> {
	if (!origin || !allowed.has(origin)) return { vary: "origin" };
	return { vary: "origin", "access-control-allow-origin": origin, "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-max-age": "86400" };
}

/** May this request use the game's cookie? Only from a listed, real origin: never with no Origin, and never from an opaque ("null") one. Browsers send
 *  Origin on every POST and every WebSocket handshake, so this is the guard against cross-site request forgery and cross-site WebSocket hijacking. */
export const cookieOriginOk = (origin: string | null, allowed: Set<string>): boolean => !!origin && origin !== "null" && allowed.has(origin);

/** For a game's device route only: a request with no Origin counts when the browser's own Sec-Fetch-Site says same-origin; a listed Origin counts as everywhere else.
 */
export const meOriginOk = (request: Request, env: { GAME_ALLOWED_ORIGINS?: string }): boolean => {
	const origin = request.headers.get("origin");
	if (origin === null) return request.headers.get("sec-fetch-site") === "same-origin";
	return cookieOriginOk(origin, allowedOrigins(env.GAME_ALLOWED_ORIGINS));
};
