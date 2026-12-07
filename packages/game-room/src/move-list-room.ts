// MoveListRoom: the shared move list of one two-player game, with no Cloudflare types so it can be tested in plain Node (test/move-list-room.test.ts).
// It is GENERIC: it knows two seats ("w" moves first, then "b"), an append-only list of moves (short text in the game's own notation) and a result. It does not know any game:
// the shape of a move and the reasons a game may end with are what the game's kind registered (kinds.ts). The rules live in the pages: the room makes exactly five checks on a move, and nothing else:
//   1. seat: the sender holds a seat;  2. turn: the seat to move is worked out from the length of the list (w when even);
//   3. expected length: the move names the index `n` it expects to be (else refused, and the sender gets the list again);
//   4. append only: moves are added, never changed or removed;  5. server time: the time of a move is `now()` here, never the page's.
// The transport (a Durable Object, or a test) gives it connections by opaque id and hands it frames; it answers through `send` and `close`.

import { allowsRule, kindOf } from "./kinds.js";

export type SeatName = "w" | "b";
export type Person = { id: string; display: string };
export type Move = { move: string; at: number };
export type Result = { winner: SeatName | "draw" | "none"; reason: string };
export type Frame = Record<string, unknown> & { t: string };

export interface RoomConfig {
	code: string;
	/** The game's kind (kinds.ts). Stored; the room reads only the move shape and end reasons the kind registered (the Durable Object refuses a socket whose route names another kind). */
	kind: string;
	/** The account that made the game (the only one who may cancel it while it waits). */
	maker: string;
	/** A rule other than standard that the kind registered (kinds.ts). Absent means standard, so a game stored before this field existed is standard. Set once when the game is made and never changed: no frame can alter it. */
	rules?: string;
}
/** Everything that must survive the object being evicted. */
export interface Snapshot {
	config: RoomConfig;
	seats: { w: Person | null; b: Person | null };
	moves: Move[];
	result: Result | null;
	offer: SeatName | null;
	createdAt: number;
}

export interface RoomDeps {
	send: (connId: string, frame: Frame) => void;
	close: (connId: string, code: number, reason: string) => void;
	now?: () => number;
	/** Called after every change that must be stored: "move" (the last move was added), "meta" (seats, result, offer). */
	persist?: (s: Snapshot, change: "move" | "meta") => void;
}

/** A move of a kind that registered no shape: short plain text. Each kind's own shape is kinds.ts `move`; its end reasons `winReasons` and `drawReasons` (a kind that registered none can end with no reason of a page's). */
export const MOVE = /^[a-z0-9]{2,40}$/;
/** The most moves a game may hold (a runaway page cannot fill the database). */
export const MAX_MOVES = 1000;
export const MAX_FRAME_CHARS = 512;
const other = (s: SeatName): SeatName => (s === "w" ? "b" : "w");

export class MoveListRoom {
	readonly config: RoomConfig;
	private deps: RoomDeps;
	private seats: { w: Person | null; b: Person | null };
	private moves: Move[];
	private result: Result | null;
	private offer: SeatName | null;
	private createdAt: number;
	/** connection -> the person and seat it was opened as. */
	private conns = new Map<string, { id: string; seat: SeatName }>();

	constructor(config: RoomConfig, deps: RoomDeps, snap: Snapshot) {
		this.config = config;
		this.deps = deps;
		this.seats = { w: snap.seats.w, b: snap.seats.b };
		this.moves = [...snap.moves];
		this.result = snap.result;
		this.offer = snap.offer;
		this.createdAt = snap.createdAt;
	}

	/** A new game: the maker in `colour`, the other seat open. */
	static create(config: RoomConfig, maker: Person, colour: SeatName, createdAt: number): Snapshot {
		return { config, seats: { w: colour === "w" ? maker : null, b: colour === "b" ? maker : null }, moves: [], result: null, offer: null, createdAt };
	}

	// ------------------------------------------------------------ views

	get status(): "waiting" | "playing" | "over" {
		if (this.result) return "over";
		return this.seats.w && this.seats.b ? "playing" : "waiting";
	}
	/** The rule of this game: one its kind registered, or "standard" (anything else stored reads as standard). */
	get rules(): string { return allowsRule(this.config.kind, this.config.rules) ? this.config.rules : "standard"; }
	get length(): number { return this.moves.length; }
	get created(): number { return this.createdAt; }
	get lastMoveAt(): number { return this.moves.length ? this.moves[this.moves.length - 1].at : this.createdAt; }
	get over(): Result | null { return this.result; }
	snapshot(): Snapshot { return { config: this.config, seats: { w: this.seats.w, b: this.seats.b }, moves: [...this.moves], result: this.result, offer: this.offer, createdAt: this.createdAt }; }

	/** The seat this account holds, or null. */
	seatOf(id: string): SeatName | null {
		if (this.seats.w?.id === id) return "w";
		if (this.seats.b?.id === id) return "b";
		return null;
	}
	/** May this account open the game? A seat holder always; anyone else only while a seat is open and the game is not over. */
	canOpen(id: string): boolean {
		return this.seatOf(id) !== null || (this.status === "waiting" && !this.result);
	}

	private now(): number { return (this.deps.now ?? Date.now)(); }
	private online(seat: SeatName): boolean {
		for (const c of this.conns.values()) if (c.seat === seat) return true;
		return false;
	}
	private seatsView() {
		const one = (s: Person | null, seat: SeatName) => (s ? { display: s.display, online: this.online(seat) } : null);
		return { w: one(this.seats.w, "w"), b: one(this.seats.b, "b") };
	}
	private broadcast(frame: Frame, except?: string): void {
		for (const id of this.conns.keys()) if (id !== except) this.deps.send(id, frame);
	}
	private save(change: "move" | "meta"): void { this.deps.persist?.(this.snapshot(), change); }

	// ------------------------------------------------------------ connections

	/** A socket the transport has accepted for this person. A seat holder returns to their seat; anyone else takes the open one (the Durable Object has checked canOpen first). */
	open(connId: string, who: Person): SeatName | null {
		let seat = this.seatOf(who.id);
		let joined = false;
		if (!seat) {
			if (!this.canOpen(who.id)) { this.deps.close(connId, 4404, "No such game."); return null; }
			seat = this.seats.w ? "b" : "w";
			this.seats[seat] = who;
			joined = true;
			this.save("meta");
		}
		const wasOnline = this.online(seat);
		this.conns.set(connId, { id: who.id, seat });
		this.deps.send(connId, { t: "hello", you: seat, rules: this.rules, seats: this.seatsView(), moves: this.moves, result: this.result, offer: this.offer });
		if (joined) this.broadcast({ t: "seat", seat, display: who.display }, connId);
		if (!wasOnline) this.broadcast({ t: "presence", seat, online: true }, connId);
		return seat;
	}
	/** The transport restores a connection that survived hibernation, silently. */
	restore(connId: string, who: Person): void {
		const seat = this.seatOf(who.id);
		if (seat) this.conns.set(connId, { id: who.id, seat });
	}
	close(connId: string): void {
		const c = this.conns.get(connId);
		if (!c) return;
		this.conns.delete(connId);
		if (!this.online(c.seat)) this.broadcast({ t: "presence", seat: c.seat, online: false });
	}

	// ------------------------------------------------------------ frames

	receive(connId: string, raw: string): void {
		const c = this.conns.get(connId);
		if (!c) return;
		if (raw.length > MAX_FRAME_CHARS) return this.deps.close(connId, 4400, "Messages must be short.");
		let f: Record<string, unknown>;
		try { f = JSON.parse(raw) as Record<string, unknown>; } catch { return this.deps.close(connId, 4400, "Messages must be JSON."); }
		if (!f || typeof f !== "object" || typeof f.t !== "string") return this.deps.close(connId, 4400, "Messages must be JSON.");
		const refuse = (code: string) => this.deps.send(connId, { t: "refused", code, moves: this.moves });
		const live = this.result === null && this.seats.w !== null && this.seats.b !== null;
		switch (f.t) {
			case "move": {
				if (this.result) return refuse("over");
				if (!this.seats.w || !this.seats.b) return refuse("waiting");
				// 1. seat (the connection's seat was fixed when it opened, from its signed-in account)
				// 2. turn: from the length of the list
				const turn: SeatName = this.moves.length % 2 === 0 ? "w" : "b";
				if (c.seat !== turn) return refuse("not_your_turn");
				// 3. expected length
				if (!Number.isInteger(f.n) || f.n !== this.moves.length) return refuse("bad_index");
				if (typeof f.move !== "string" || !(kindOf(this.config.kind)?.move ?? MOVE).test(f.move) || this.moves.length >= MAX_MOVES) return refuse("bad_move");
				// 4. append only, 5. server time
				const entry: Move = { move: f.move, at: this.now() };
				this.moves.push(entry);
				this.offer = null;
				this.save("move");
				this.broadcast({ t: "moved", n: this.moves.length - 1, move: entry.move, at: entry.at });
				return;
			}
			case "resign":
				if (!live) return refuse(this.result ? "over" : "waiting");
				return this.end({ winner: other(c.seat), reason: "resign" }, c.seat);
			case "offer":
				if (!live) return refuse(this.result ? "over" : "waiting");
				this.offer = c.seat;
				this.save("meta");
				return this.broadcast({ t: "offer", by: c.seat });
			case "accept":
				if (!live || this.offer === null || this.offer === c.seat) return refuse("no_offer");
				return this.end({ winner: "draw", reason: "agreed" }, c.seat);
			case "decline":
				if (!live || this.offer === null || this.offer === c.seat) return refuse("no_offer");
				this.offer = null;
				this.save("meta");
				return this.broadcast({ t: "offer", by: null });
			case "over": {
				// The page that sees the game end by its rules (or a move that was not legal) says so, naming the length it saw: first one wins, the other agrees from the same list.
				// Only the reasons the kind registered: resign, agreed and cancelled are the room's own (from the seat that sends them), never a page's claim.
				if (this.result) return; // already recorded
				if (!live) return refuse("waiting");
				const r = f.result as { winner?: unknown; reason?: unknown } | undefined;
				const kind = kindOf(this.config.kind), won = kind?.winReasons ?? [];
				if (f.n !== this.moves.length || !r || typeof r.reason !== "string" || !(won.includes(r.reason) || (kind?.drawReasons ?? []).includes(r.reason))) return refuse("bad_over");
				if (won.includes(r.reason) ? this.moves.length === 0 || r.winner !== (this.moves.length % 2 === 1 ? "w" : "b") : r.winner !== "draw") return refuse("bad_over");
				return this.end({ winner: r.winner as Result["winner"], reason: r.reason }, c.seat);
			}
			case "cancel":
				if (this.result || (this.seats.w && this.seats.b) || c.id !== this.config.maker) return refuse("no_cancel");
				return this.end({ winner: "none", reason: "cancelled" }, c.seat);
			default:
				return refuse("unknown");
		}
	}

	private end(result: Result, by: SeatName): void {
		if (this.result) return;
		this.result = result;
		this.offer = null;
		this.save("meta");
		this.broadcast({ t: "ended", result, by });
	}

	/** Ends a waiting game that nobody joined in time (the transport calls it from its alarm, then deletes the game). */
	expire(): void { this.end({ winner: "none", reason: "expired" }, this.seats.w ? "w" : "b"); }
}
