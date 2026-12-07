// The limits on making games, with no sign-in and so no account to count against (README.md). Pure; account-do.ts hosts it.
//   per DEVICE: how many games may be open at once (5, GAME_MAX_OPEN);
//   per ADDRESS (IPv6 by its /64): how many games may be made in a short time. An address is shared by a whole school or household, so it carries no open-games limit, only a generous rate window.
// It also holds a game's state, how long it counts as open and how many are asked about.

/** A game made more than this long ago is forgotten by the limiter. */
export const KEEP_MS = 24 * 60 * 60_000;
/** A game nobody has joined stops counting as open after an hour (Cancel does not end a game on the server, so an abandoned one must lapse). */
export const WAITING_OPEN_MS = 60 * 60_000;
/** The most games one request asks about. Finished and lapsed games are dropped from the list, so it stays short; this bounds the work if it does not. */
export const MAX_STATUS_CHECKS = 30;
/** How many games one maker may have open at once, unless a variable says otherwise. */
export const MAX_OPEN_DEFAULT = 5;

export type Created = { id: string; at: number };
export type MatchState = { status: "waiting" | "playing" | "over"; createdAt: number } | null;

/** A whole number from a Worker variable, kept only when it is in [lo, hi]; anything else is the fallback. */
export const intIn = (v: string | undefined, fallback: number, lo: number, hi: number): number => {
	const n = Number(v);
	return Number.isInteger(n) && n >= lo && n <= hi ? n : fallback;
};

/** The open-games limit per device, from GAME_MAX_OPEN (never declared in wrangler.jsonc: tests may set it); missing or out of range keeps the default. */
export const maxOpenFrom = (env: { GAME_MAX_OPEN?: string }): number => intIn(env.GAME_MAX_OPEN, MAX_OPEN_DEFAULT, 1, 100);

/** Does this game still count against its maker? A game in play counts until it ends (or a day passes); one waiting for a second player, for an hour. */
export function isOpen(s: MatchState, now: number): boolean {
	if (!s) return false;
	if (s.status === "playing") return now - s.createdAt < KEEP_MS;
	if (s.status === "waiting") return now - s.createdAt < WAITING_OPEN_MS;
	return false;
}

export const GAME_RATE = { createsPerWindow: 30, windowMs: 10 * 60_000 };
export type GamesDecision = { ok: true; keepDevice: Created[]; keepWindow: number[] } | { ok: false; code: "rate_limited" | "too_many_open"; message: string; retryAfter?: number; keepDevice: Created[]; keepWindow: number[] };

/** `window` is the times of every game made from this address in the last window; `device` is this device's games from the last day. */
export async function decideGame(window: number[], device: Created[], now: number, maxOpen: number, statusOf: (id: string) => Promise<MatchState>): Promise<GamesDecision> {
	const inWindow = (t: number) => now - t < GAME_RATE.windowMs && now >= t;
	const keepWindow = window.filter(inWindow);
	const recent = device.filter((c) => now - c.at < KEEP_MS && now >= c.at);
	if (keepWindow.length >= GAME_RATE.createsPerWindow) {
		return { ok: false, code: "rate_limited", message: "Lots of games were started from here just now. Try again in a few minutes.", retryAfter: Math.max(1, Math.ceil((Math.min(...keepWindow) + GAME_RATE.windowMs - now) / 1000)), keepDevice: recent, keepWindow };
	}
	const newestFirst = [...recent].reverse();
	const kept: Created[] = [];
	let open = 0;
	for (let i = 0; i < newestFirst.length; i++) {
		const c = newestFirst[i];
		if (i >= MAX_STATUS_CHECKS) { kept.push(c); continue; }
		const stillOpen = isOpen(await statusOf(c.id), now);
		if (stillOpen) open++;
		if (stillOpen) kept.push(c);
		if (open >= maxOpen) return { ok: false, code: "too_many_open", message: `You already have ${maxOpen} games waiting or in play. Finish one before making another (a game nobody joins lapses after an hour).`, keepDevice: [...kept, ...newestFirst.slice(i + 1)].reverse(), keepWindow };
	}
	return { ok: true, keepDevice: kept.reverse(), keepWindow };
}
