// MoveListDO: one Durable Object per game, its shared move list (README.md). SQLite-backed, WebSocket Hibernation API, wrapping the transport-agnostic MoveListRoom.
// The room is rebuilt from SQL whenever the object wakes, so an eviction loses nothing. Generic: it holds seats, an append-only move list and a result, never a rule of any game.
import { DurableObject } from "cloudflare:workers";
import { MoveListRoom, MAX_FRAME_CHARS, type Person, type RoomConfig, type SeatName, type Snapshot } from "./move-list-room.js";
import { KEEP_MS, WAITING_OPEN_MS } from "./limits.js";
import type { MoveListEnv } from "./env.js";

/** Set ONLY by routes.ts, from the device cookie on the handshake; it always strips any copy a client sent. */
export const GAME_PERSON_HEADER = "x-game-person";
/** Set ONLY by routes.ts: the kind the route names. A game of another kind is a 404. */
export const GAME_KIND_HEADER = "x-game-kind";
/** Set ONLY by routes.ts: "2" when the socket asked with ?v=2, meaning the page understands a game's rules. A game with a rule other than standard is not opened without it (an older page would replay it as standard and stop the game as illegal). */
export const GAME_CAP_HEADER = "x-game-cap";
const PERSON_ID = /^[A-Za-z0-9:_-]{1,200}$/;
function personFrom(raw: string | null): Person | null {
	if (!raw) return null;
	try {
		const p = JSON.parse(raw) as Person;
		return p && typeof p.id === "string" && PERSON_ID.test(p.id) && typeof p.display === "string" && p.display.length <= 40 ? { id: p.id, display: p.display } : null;
	} catch {
		return null;
	}
}
/** A finished game is deleted this long after it ends (its players can come back to see the result until then). */
export const KEEP_FINISHED_MS = 3 * 24 * 60 * 60_000;
/** A game in play with no move for this long is deleted. */
export const IDLE_MS = KEEP_MS;
export { WAITING_OPEN_MS };

type Attachment = { id: string; display: string };

export class MoveListDO extends DurableObject<MoveListEnv> {
	private room: MoveListRoom | null = null;
	/** Alarm changes made while persisting (a synchronous callback): wipe() waits for them, so a cancelled or expired game leaves no orphan alarm. */
	private alarms: Promise<void> = Promise.resolve();

	constructor(ctx: DurableObjectState, env: MoveListEnv) {
		super(ctx, env);
		// A ping is answered without waking the object.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(JSON.stringify({ t: "ping" }), JSON.stringify({ t: "pong" })));
	}

	private hasTables(): boolean {
		return [...this.ctx.storage.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'")].length > 0;
	}
	private meta(k: string): number | null {
		const row = [...this.ctx.storage.sql.exec("SELECT v FROM meta WHERE k = ?", k)][0] as { v: string } | undefined;
		return row ? Number(row.v) : null;
	}
	private setMeta(k: string, v: string | number): void {
		this.ctx.storage.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", k, String(v));
	}

	private load(): Snapshot | null {
		if (!this.hasTables()) return null;
		const row = [...this.ctx.storage.sql.exec("SELECT v FROM meta WHERE k = 'snapshot'")][0] as { v: string } | undefined;
		if (!row) return null;
		const snap = JSON.parse(row.v) as Omit<Snapshot, "moves">;
		const moves = [...this.ctx.storage.sql.exec("SELECT mv, at FROM moves ORDER BY seq")].map((r) => ({ move: r.mv as string, at: r.at as number }));
		return { ...snap, moves };
	}

	/** When this game is to be deleted: an hour after it was made if nobody joined, a day after its last move if in play, KEEP_FINISHED_MS after it ended. */
	private deleteAt(room: MoveListRoom): number {
		if (room.status === "waiting") return room.created + WAITING_OPEN_MS;
		if (room.status === "over") return (this.meta("ended") ?? room.lastMoveAt) + KEEP_FINISHED_MS;
		return room.lastMoveAt + IDLE_MS;
	}

	private async wipe(): Promise<void> {
		await this.alarms;
		for (const ws of this.ctx.getWebSockets()) try { ws.send(JSON.stringify({ t: "gone" })); ws.close(4410, "This game has been cleared away."); } catch { /* already closed */ }
		this.room = null;
		await this.ctx.storage.deleteAlarm();
		await this.ctx.storage.deleteAll();
	}

	private async alarmBy(at: number): Promise<void> {
		const now = await this.ctx.storage.getAlarm();
		if (now === null || now > at || now < Date.now()) await this.ctx.storage.setAlarm(at);
	}

	private ensureRoom(): MoveListRoom | null {
		if (this.room) return this.room;
		const snap = this.load();
		if (!snap) return null;
		const room = new MoveListRoom(snap.config, {
			send: (id, frame) => { for (const ws of this.ctx.getWebSockets(id)) try { ws.send(JSON.stringify(frame)); } catch { /* socket already gone */ } },
			close: (id, code, reason) => { for (const ws of this.ctx.getWebSockets(id)) try { ws.close(code, reason); } catch { /* already closed */ } },
			persist: (s, change) => {
				const { moves, ...meta } = s;
				this.ctx.storage.transactionSync(() => {
					this.setMeta("snapshot", JSON.stringify(meta));
					if (change === "move") {
						const e = moves[moves.length - 1];
						this.ctx.storage.sql.exec("INSERT OR IGNORE INTO moves (seq, mv, at) VALUES (?, ?, ?)", moves.length - 1, e.move, e.at);
					}
				});
				if (s.result && this.meta("ended") === null) {
					const ended = Date.now();
					this.setMeta("ended", ended);
					this.alarms = this.alarms.then(() => this.alarmBy(ended + KEEP_FINISHED_MS)).catch(() => {}); // a failed alarm write never leaves the chain failed (wipe waits on it)
				}
			},
		}, snap);
		for (const ws of this.ctx.getWebSockets()) { // sockets that survived hibernation
			const [id] = this.ctx.getTags(ws);
			const att = ws.deserializeAttachment() as Attachment | null;
			if (att) room.restore(id, { id: att.id, display: att.display });
		}
		this.room = room;
		return room;
	}

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/init" && request.method === "POST") {
			if (this.load()) return new Response("exists", { status: 409 });
			const { config, maker, colour } = (await request.json()) as { config: RoomConfig; maker: Person; colour: SeatName };
			const created = Date.now();
			const snap = MoveListRoom.create(config, maker, colour, created);
			const { moves, ...meta } = snap;
			void moves;
			this.ctx.storage.transactionSync(() => {
				this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
				this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS moves (seq INTEGER PRIMARY KEY, mv TEXT NOT NULL, at INTEGER NOT NULL)");
				this.setMeta("snapshot", JSON.stringify(meta));
			});
			await this.alarmBy(created + WAITING_OPEN_MS);
			return new Response("ok");
		}
		if (url.pathname === "/status" && request.method === "GET") { // for the account limiter (account-do.ts); only the Worker can reach a Durable Object
			const room = this.ensureRoom();
			if (!room) return new Response("none", { status: 404 });
			return Response.json({ status: room.status, createdAt: room.created });
		}
		if (request.headers.get("upgrade") !== "websocket") return new Response("This address speaks WebSocket.", { status: 426 });
		// One answer for "no such game", "expired", and "full and not yours".
		const person = personFrom(request.headers.get(GAME_PERSON_HEADER));
		const room = person ? this.ensureRoom() : null;
		if (!person || !room || room.config.kind !== request.headers.get(GAME_KIND_HEADER) || !room.canOpen(person.id)) return new Response("No such game.", { status: 404 });
		if (room.rules !== "standard" && request.headers.get(GAME_CAP_HEADER) !== "2") return new Response("No such game.", { status: 404 }); // the same one answer, before any seat is taken
		const pair = new WebSocketPair();
		const connId = crypto.randomUUID();
		this.ctx.acceptWebSocket(pair[1], [connId]);
		pair[1].serializeAttachment({ id: person.id, display: person.display } satisfies Attachment);
		room.open(connId, { id: person.id, display: person.display });
		return new Response(null, { status: 101, webSocket: pair[0] });
	}

	async alarm(): Promise<void> {
		const room = this.ensureRoom();
		if (!room) return;
		const deleteAt = this.deleteAt(room);
		if (Date.now() >= deleteAt) {
			if (room.status === "waiting") room.expire(); // tell anyone still waiting
			return this.wipe();
		}
		await this.alarmBy(deleteAt);
	}

	async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
		const room = this.ensureRoom();
		const [id] = this.ctx.getTags(ws);
		if (!room) return ws.close(4404, "No such game.");
		if (typeof message !== "string" || message.length > MAX_FRAME_CHARS) return ws.close(4400, "Messages must be short text.");
		room.receive(id, message);
		if (room.over && room.over.reason === "cancelled") await this.wipe(); // a cancelled game is gone at once
	}

	async webSocketClose(ws: WebSocket, code: number): Promise<void> {
		const [id] = this.ctx.getTags(ws);
		this.ensureRoom()?.close(id);
		try { ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye"); } catch { /* already closed */ }
	}

	async webSocketError(ws: WebSocket): Promise<void> {
		const [id] = this.ctx.getTags(ws);
		this.ensureRoom()?.close(id);
	}
}
