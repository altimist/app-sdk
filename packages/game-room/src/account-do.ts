// GameAccountDO: one Durable Object per network address (IPv6: per /64, address.ts) which makes that address's shared-move-list games, so the limits in limits.ts hold: a RATE window for the
// address, and an open-games limit for each DEVICE (there is no account). Deciding, making the game and recording it happen inside one blockConcurrencyWhile, so two quick presses cannot both slip under a limit.
// It keeps nothing for more than a day: an alarm a day after the last game made clears it all (nothing about a device or an address outlives the games it made).
import { DurableObject } from "cloudflare:workers";
import { newCode } from "./code.js";
import { KEEP_MS, decideGame, maxOpenFrom, type MatchState } from "./limits.js";
import type { Person, RoomConfig, SeatName } from "./move-list-room.js";
import { allowsRule } from "./kinds.js";
import type { MoveListEnv } from "./env.js";

export class GameAccountDO extends DurableObject<MoveListEnv> {
	private async statusOf(code: string): Promise<MatchState> {
		try {
			const res = await this.env.MOVE_LIST.get(this.env.MOVE_LIST.idFromName(code)).fetch("https://game/status");
			return res.ok ? ((await res.json()) as MatchState) : null;
		} catch {
			return null;
		}
	}

	/** POST /create {kind, colour, maker, rules?} -> 201 {code} | 429 {code, message, retryAfter?} | 503 */
	async fetch(request: Request): Promise<Response> {
		if (new URL(request.url).pathname !== "/create" || request.method !== "POST") return new Response("not found", { status: 404 });
		const { kind, colour, maker, rules } = (await request.json()) as { kind: string; colour: SeatName; maker: Person; rules?: string };
		return this.ctx.blockConcurrencyWhile(async () => {
			const now = Date.now();
			const key = `d:${maker.id}`;
			const window = ((await this.ctx.storage.get<number[]>("window")) ?? []).filter((t) => typeof t === "number");
			const device = ((await this.ctx.storage.get<{ id: string; at: number }[]>(key)) ?? []).filter((c) => c && typeof c.id === "string" && typeof c.at === "number");
			const verdict = await decideGame(window, device, now, maxOpenFrom(this.env), (id) => this.statusOf(id));
			if (!verdict.ok) {
				await this.ctx.storage.put("window", verdict.keepWindow);
				if (verdict.keepDevice.length) await this.ctx.storage.put(key, verdict.keepDevice); else await this.ctx.storage.delete(key);
				return Response.json({ code: verdict.code, message: verdict.message, retryAfter: verdict.retryAfter }, { status: 429 });
			}
			for (let attempt = 0; attempt < 5; attempt++) {
				const code = newCode();
				const config: RoomConfig = { code, kind, maker: maker.id, ...(allowsRule(kind, rules) ? { rules } : {}) };
				const res = await this.env.MOVE_LIST.get(this.env.MOVE_LIST.idFromName(code)).fetch("https://game/init", { method: "POST", body: JSON.stringify({ config, maker, colour }) });
				if (res.status === 409) continue; // the code was taken: draw another
				await this.ctx.storage.put("window", [...verdict.keepWindow, now]);
				await this.ctx.storage.put(key, [...verdict.keepDevice, { id: code, at: now }]);
				await this.ctx.storage.setAlarm(now + KEEP_MS);
				return Response.json({ code }, { status: 201 });
			}
			return new Response("busy", { status: 503 });
		});
	}

	/** A day after the last game was made, everything is older than the limiter remembers: clear it all (and so the Durable Object itself). */
	async alarm(): Promise<void> {
		await this.ctx.storage.deleteAll();
	}
}
