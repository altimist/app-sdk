import { describe, expect, it } from "vitest";
import { MoveListRoom, type Frame, type Person, type SeatName, type Snapshot } from "../src/move-list-room.js";
import { registerKind } from "../src/kinds.js";
import { FIXTURE_KINDS } from "./fixture-kinds.js";

for (const [kind, spec] of Object.entries(FIXTURE_KINDS)) registerKind(kind, spec);

// The shared move list's rules (src/move-list-room.ts, with the fixture kinds), in plain Node: the five checks, append-only, resign / draw / over / cancel, presence. 

const ALICE: Person = { id: "web:alice", display: "alice" };
const BOB: Person = { id: "web:bob", display: "bob" };
const ZED: Person = { id: "web:zed", display: "zed" };

function make(colour: SeatName = "w", kind = "promote") {
	const sent = new Map<string, Frame[]>();
	const closed: Array<[string, number]> = [];
	const saved: Array<{ s: Snapshot; change: string }> = [];
	let clock = 1000;
	const snap = MoveListRoom.create({ code: "ABC234", kind, maker: ALICE.id }, ALICE, colour, clock);
	const room = new MoveListRoom(snap.config, {
		send: (id, f) => { sent.set(id, [...(sent.get(id) ?? []), f]); },
		close: (id, code) => { closed.push([id, code]); },
		now: () => (clock += 7),
		persist: (s, change) => saved.push({ s, change }),
	}, snap);
	const got = (id: string, t: string) => (sent.get(id) ?? []).filter((f) => f.t === t);
	const last = (id: string) => (sent.get(id) ?? []).at(-1)!;
	const move = (id: string, n: number, m: string) => room.receive(id, JSON.stringify({ t: "move", n, move: m }));
	const send = (id: string, f: object) => room.receive(id, JSON.stringify(f));
	return { room, sent, closed, saved, got, last, move, send };
}
function playing(colour: SeatName = "w", kind = "promote") {
	const g = make(colour, kind);
	g.room.open("a", ALICE);
	g.room.open("b", BOB);
	return g;
}

describe("seats", () => {
	it("the maker takes the seat they chose and the first stranger takes the other; both are told", () => {
		const g = make("b");
		expect(g.room.open("a", ALICE)).toBe("b");
		expect(g.room.status).toBe("waiting");
		expect(g.room.open("b", BOB)).toBe("w");
		expect(g.room.status).toBe("playing");
		expect(g.got("a", "seat")).toEqual([{ t: "seat", seat: "w", display: "bob" }]);
		expect(g.got("b", "hello")[0]).toMatchObject({ you: "w", seats: { b: { display: "alice", online: true }, w: { display: "bob", online: true } }, moves: [], result: null });
	});
	it("a third person cannot open a full game (canOpen false), and an owner can always come back", () => {
		const g = playing();
		expect(g.room.canOpen(ZED.id)).toBe(false);
		expect(g.room.open("z", ZED)).toBeNull();
		expect(g.closed).toContainEqual(["z", 4404]);
		expect(g.room.canOpen(ALICE.id)).toBe(true);
	});
	it("a finished game cannot be joined by a stranger either", () => {
		const g = make();
		g.room.open("a", ALICE);
		g.send("a", { t: "cancel" });
		expect(g.room.canOpen(BOB.id)).toBe(false);
	});
	it("presence: told when a player's last socket goes and when one comes back", () => {
		const g = playing();
		g.room.close("b");
		expect(g.got("a", "presence").at(-1)).toEqual({ t: "presence", seat: "b", online: false });
		g.room.open("b2", BOB);
		expect(g.got("a", "presence").at(-1)).toEqual({ t: "presence", seat: "b", online: true });
	});
	it("a second tab of a player is not a new presence, and closing one tab leaves them online", () => {
		const g = playing();
		const before = g.got("a", "presence").length;
		g.room.open("b2", BOB);
		g.room.close("b");
		expect(g.got("a", "presence").length).toBe(before);
	});
});

describe("the five checks", () => {
	it("1 seat: a connection that holds no seat cannot move (it cannot even be opened)", () => {
		const g = playing();
		g.move("z", 0, "e2e4"); // unknown connection: ignored, nothing added
		expect(g.room.length).toBe(0);
		g.room.open("z", ZED);
		g.move("z", 0, "e2e4");
		expect(g.room.length).toBe(0);
	});
	it("2 turn: Black cannot move first; White cannot move twice", () => {
		const g = playing();
		g.move("b", 0, "e7e5");
		expect(g.last("b")).toMatchObject({ t: "refused", code: "not_your_turn" });
		g.move("a", 0, "e2e4");
		g.move("a", 1, "d2d4");
		expect(g.last("a")).toMatchObject({ t: "refused", code: "not_your_turn", moves: [{ move: "e2e4" }] });
		expect(g.room.length).toBe(1);
	});
	it("3 expected length: a stale or doubled index is refused and the sender gets the list again", () => {
		const g = playing();
		g.move("a", 0, "e2e4");
		g.move("b", 0, "e7e5"); // stale: the list is already 1 long
		expect(g.last("b")).toMatchObject({ t: "refused", code: "bad_index", moves: [{ move: "e2e4" }] });
		g.move("b", 5, "e7e5"); // ahead
		expect(g.last("b")).toMatchObject({ code: "bad_index" });
		g.send("b", { t: "move", move: "e7e5" }); // no index at all
		expect(g.last("b")).toMatchObject({ code: "bad_index" });
		g.send("b", { t: "move", n: "1", move: "e7e5" }); // a string is not an index
		expect(g.last("b")).toMatchObject({ code: "bad_index" });
		expect(g.room.length).toBe(1);
	});
	it("4 append only: a move is only ever added; the list a hello shows keeps every earlier move as it was", () => {
		const g = playing();
		g.move("a", 0, "e2e4");
		g.move("b", 1, "e7e5");
		const before = JSON.stringify(g.room.snapshot().moves);
		g.send("a", { t: "move", n: 0, move: "a2a3", at: 1 }); // trying to overwrite index 0
		g.send("a", { t: "undo" });
		g.send("a", { t: "set", moves: [] });
		expect(JSON.stringify(g.room.snapshot().moves)).toBe(before);
		g.move("a", 2, "g1f3");
		expect(g.room.snapshot().moves.slice(0, 2)).toEqual(JSON.parse(before));
		g.room.open("a2", ALICE);
		expect(g.got("a2", "hello")[0].moves).toHaveLength(3);
	});
	it("5 server time: the time of a move is the database's; a time sent by the page is ignored", () => {
		const g = playing();
		g.send("a", { t: "move", n: 0, move: "e2e4", at: 5 });
		const [m] = g.room.snapshot().moves;
		expect(m.at).toBeGreaterThan(1000);
		expect(g.got("b", "moved")[0]).toEqual({ t: "moved", n: 0, move: "e2e4", at: m.at });
	});
	it("a move must be short plain text; a game does not grow without end", () => {
		const g = playing();
		for (const bad of ["", "e2-e4", "E2E4", "x".repeat(41), "e2 e4"]) { g.move("a", 0, bad); expect(g.last("a"), bad).toMatchObject({ code: "bad_move" }); }
		g.send("a", { t: "move", n: 0, move: 5 });
		expect(g.last("a")).toMatchObject({ code: "bad_move" });
		expect(g.room.length).toBe(0);
	});
	it("no move while waiting for a friend, nor after the game is over", () => {
		const w = make();
		w.room.open("a", ALICE);
		w.move("a", 0, "e2e4");
		expect(w.last("a")).toMatchObject({ code: "waiting" });
		const g = playing();
		g.send("a", { t: "resign" });
		g.move("b", 0, "e7e5");
		expect(g.last("b")).toMatchObject({ code: "over" });
	});
	it("garbage is closed: not JSON, no t, too long", () => {
		const g = playing();
		g.room.receive("a", "nope");
		g.room.receive("a", JSON.stringify({ x: 1 }));
		g.room.receive("a", "x".repeat(600));
		expect(g.closed.filter(([id, c]) => id === "a" && c === 4400)).toHaveLength(3);
	});
});

describe("ending", () => {
	it("resign: the other seat wins, both are told once", () => {
		const g = playing();
		g.send("b", { t: "resign" });
		expect(g.got("a", "ended")).toEqual([{ t: "ended", result: { winner: "w", reason: "resign" }, by: "b" }]);
		expect(g.got("b", "ended")).toHaveLength(1);
		g.send("a", { t: "resign" });
		expect(g.got("a", "ended")).toHaveLength(1);
		expect(g.room.over).toEqual({ winner: "w", reason: "resign" });
	});
	it("draw: offered, shown to the friend, accepted by the friend only", () => {
		const g = playing();
		g.send("a", { t: "offer" });
		expect(g.got("b", "offer")).toEqual([{ t: "offer", by: "w" }]);
		g.send("a", { t: "accept" }); // not your own offer
		expect(g.last("a")).toMatchObject({ code: "no_offer" });
		g.send("b", { t: "accept" });
		expect(g.room.over).toEqual({ winner: "draw", reason: "agreed" });
	});
	it("declining clears the offer; a move also clears it; accept without an offer is refused", () => {
		const g = playing();
		g.send("b", { t: "accept" });
		expect(g.last("b")).toMatchObject({ code: "no_offer" });
		g.send("a", { t: "offer" });
		g.send("b", { t: "decline" });
		expect(g.last("a")).toEqual({ t: "offer", by: null });
		g.send("b", { t: "accept" });
		expect(g.last("b")).toMatchObject({ code: "no_offer" });
		g.send("a", { t: "offer" });
		g.move("a", 0, "e2e4");
		expect(g.room.snapshot().offer).toBeNull();
	});
	it("over: the page that sees mate says so naming the length; the first wins and the second is ignored; a wrong length is refused", () => {
		const g = playing();
		g.move("a", 0, "f2f3"); g.move("b", 1, "e7e5"); g.move("a", 2, "g2g4"); g.move("b", 3, "d8h4");
		g.send("a", { t: "over", n: 3, result: { winner: "b", reason: "checkmate" } });
		expect(g.last("a")).toMatchObject({ code: "bad_over" });
		g.send("b", { t: "over", n: 4, result: { winner: "b", reason: "checkmate" } });
		g.send("a", { t: "over", n: 4, result: { winner: "draw", reason: "stalemate" } });
		expect(g.room.over).toEqual({ winner: "b", reason: "checkmate" });
		expect(g.got("a", "ended")).toHaveLength(1);
	});
	it("over: odd results are refused", () => {
		const g = playing();
		for (const result of [{ winner: "x", reason: "checkmate" }, { winner: "w", reason: "Bad Reason" }, { winner: "w" }, undefined]) {
			g.send("a", { t: "over", n: 0, result });
			expect(g.last("a"), JSON.stringify(result)).toMatchObject({ code: "bad_over" });
		}
		expect(g.room.over).toBeNull();
	});
	it("an illegal move found by a page stops the game for both, as a draw named illegal", () => {
		const g = playing();
		g.send("b", { t: "over", n: 0, result: { winner: "draw", reason: "illegal" } });
		expect(g.got("a", "ended")[0]).toMatchObject({ result: { winner: "draw", reason: "illegal" } });
	});
	it("cancel: only the maker, only while waiting; the game is over for them", () => {
		const g = make();
		g.room.open("a", ALICE);
		g.send("a", { t: "cancel" });
		expect(g.room.over).toEqual({ winner: "none", reason: "cancelled" });
		const p = playing();
		p.send("a", { t: "cancel" });
		expect(p.last("a")).toMatchObject({ code: "no_cancel" });
		const q = make();
		q.room.open("b", ALICE);
		q.room.open("c", BOB); // Bob joins: now playing
		q.send("c", { t: "cancel" });
		expect(q.last("c")).toMatchObject({ code: "no_cancel" });
	});
	it("a friend who joins a waiting game can be told it expired", () => {
		const g = make();
		g.room.open("a", ALICE);
		g.room.expire();
		expect(g.got("a", "ended")[0]).toMatchObject({ result: { reason: "expired" } });
	});
});

describe("over: what a page may claim", () => {
	it("a move the room already appended but a page finds illegal: the honest page says over at the room's length (the illegal move included), and it is recorded as illegal", () => {
		const g = playing();
		g.move("a", 0, "e2e4");
		g.move("b", 1, "a8a1"); // the room checks only seat, turn and length: it appends this, and the pages find it illegal
		expect(g.room.length).toBe(2);
		g.send("a", { t: "over", n: 1, result: { winner: "draw", reason: "illegal" } }); // the old page's off-by-one: the list it counted without the rejected move
		expect(g.last("a")).toMatchObject({ code: "bad_over" });
		expect(g.room.over).toBeNull();
		g.send("a", { t: "over", n: 2, result: { winner: "draw", reason: "illegal" } });
		expect(g.got("b", "ended")).toEqual([{ t: "ended", result: { winner: "draw", reason: "illegal" }, by: "w" }]);
		expect(g.room.status).toBe("over");
	});
	it("a page cannot end a game as resigned, agreed, cancelled or expired, whoever it says won", () => {
		for (const reason of ["resign", "agreed", "cancelled", "expired", "other"]) {
			const g = playing();
			g.send("a", { t: "over", n: 0, result: { winner: "b", reason } });
			expect(g.last("a"), reason).toMatchObject({ code: "bad_over" });
			expect(g.room.over, reason).toBeNull();
		}
	});
	it("a claimed cancel cannot wipe a live game, and the maker-only rule still stands", () => {
		const g = playing();
		g.send("b", { t: "over", n: 0, result: { winner: "draw", reason: "cancelled" } });
		expect(g.room.over).toBeNull();
		g.send("b", { t: "cancel" });
		expect(g.last("b")).toMatchObject({ code: "no_cancel" });
	});
	it("checkmate is won by the side that made the last move, and never with no moves", () => {
		const g = playing();
		g.send("a", { t: "over", n: 0, result: { winner: "w", reason: "checkmate" } });
		expect(g.last("a")).toMatchObject({ code: "bad_over" });
		g.move("a", 0, "f2f3"); g.move("b", 1, "e7e5"); g.move("a", 2, "g2g4"); g.move("b", 3, "d8h4");
		g.send("a", { t: "over", n: 4, result: { winner: "w", reason: "checkmate" } }); // White did not make the last move
		expect(g.last("a")).toMatchObject({ code: "bad_over" });
		expect(g.room.over).toBeNull();
		g.send("a", { t: "over", n: 4, result: { winner: "b", reason: "checkmate" } });
		expect(g.room.over).toEqual({ winner: "b", reason: "checkmate" });
	});
	it("nomoves (the jumps kind's loss: the side to move has no piece or no legal move) is won by the side that made the last move, never with no moves", () => {
		const g = playing("w", "jumps");
		g.send("a", { t: "over", n: 0, result: { winner: "w", reason: "nomoves" } });
		expect(g.last("a")).toMatchObject({ code: "bad_over" });
		g.move("a", 0, "c3d4"); g.move("b", 1, "f6e5"); g.move("a", 2, "d4f6");
		g.send("b", { t: "over", n: 3, result: { winner: "b", reason: "nomoves" } }); // Black did not make the last move
		expect(g.last("b")).toMatchObject({ code: "bad_over" });
		g.send("b", { t: "over", n: 3, result: { winner: "draw", reason: "nomoves" } });
		expect(g.last("b")).toMatchObject({ code: "bad_over" });
		g.send("b", { t: "over", n: 3, result: { winner: "w", reason: "nomoves" } });
		expect(g.room.over).toEqual({ winner: "w", reason: "nomoves" });
	});
	it("a jumps game refuses checkmate and stalemate, whoever it names (a forged result)", () => {
		const g = playing("w", "jumps");
		g.move("a", 0, "c3d4");
		for (const reason of ["checkmate", "stalemate"]) for (const winner of ["w", "b", "draw"]) { g.send("b", { t: "over", n: 1, result: { winner, reason } }); expect(g.last("b"), reason + winner).toMatchObject({ code: "bad_over" }); }
		expect(g.room.over).toBeNull();
		g.send("b", { t: "over", n: 1, result: { winner: "draw", reason: "draw" } });
		expect(g.room.over).toEqual({ winner: "draw", reason: "draw" });
	});
	it("a promote game refuses nomoves (a page of another game cannot end it that way), whoever it names", () => {
		const g = playing("w", "promote");
		g.move("a", 0, "e2e4");
		for (const winner of ["w", "b", "draw"]) { g.send("b", { t: "over", n: 1, result: { winner, reason: "nomoves" } }); expect(g.last("b")).toMatchObject({ code: "bad_over" }); }
		expect(g.room.over).toBeNull();
	});
	it("promote moves have their kind's shape: a square, a square, and perhaps q r b n; nothing else is kept", () => {
		const g = playing("w", "promote");
		g.move("a", 0, "e2e4"); g.move("b", 1, "e7e8q");
		expect(g.room.length).toBe(2);
		for (const bad of ["hellokidwhereareyou", "c3e5g7", "e2e4e6", "i2i4", "e2e9", "e7e8k", "e2", "E2E4", "e2e4 "]) { g.move("a", 2, bad); expect(g.last("a"), bad).toMatchObject({ code: "bad_move" }); }
		expect(g.room.length).toBe(2);
	});
	it("jumps moves are the squares a piece visits, 2 to 20 of them (a multi-jump is kept); anything else is bad_move", () => {
		const g = playing("w", "jumps");
		g.move("a", 0, "c3e5g7");
		g.move("b", 1, "a1".repeat(20)); // 20 squares
		expect(g.room.length).toBe(2);
		for (const bad of ["a1".repeat(21), "c3", "e7e8q", "hello", "i1a2", "a9b2", "C3D4", "c3 d4"]) { g.move("a", 2, bad); expect(g.last("a"), bad).toMatchObject({ code: "bad_move" }); }
		expect(g.room.length).toBe(2);
	});
	it("a kind with no shape of its own keeps the generic rule (2 to 40 lowercase letters and digits)", () => {
		const g = playing("w", "other");
		g.move("a", 0, "hello1"); g.move("b", 1, "a".repeat(41));
		expect(g.room.length).toBe(1);
		expect(g.last("b")).toMatchObject({ code: "bad_move" });
	});
	it("stalemate and the other draws are draws, never a win", () => {
		const g = playing();
		g.send("a", { t: "over", n: 0, result: { winner: "w", reason: "stalemate" } });
		expect(g.last("a")).toMatchObject({ code: "bad_over" });
		g.send("a", { t: "over", n: 0, result: { winner: "b", reason: "illegal" } });
		expect(g.last("a")).toMatchObject({ code: "bad_over" });
		expect(g.room.over).toBeNull();
	});
});

describe("storage", () => {
	it("persists each move and each change of seats, result or offer; a rebuilt room has the same list", () => {
		const g = playing();
		g.move("a", 0, "e2e4");
		expect(g.saved.at(-1)!.change).toBe("move");
		g.send("b", { t: "offer" });
		expect(g.saved.at(-1)!.change).toBe("meta");
		const snap = g.saved.at(-1)!.s;
		const again = new MoveListRoom(snap.config, { send: () => {}, close: () => {} }, snap);
		expect(again.length).toBe(1);
		expect(again.snapshot().offer).toBe("b");
		expect(again.seatOf(BOB.id)).toBe("b");
	});
});

describe("the rule of a game (the jumps kind's casual rule)", () => {
	const build = (rules?: "casual", snapRules?: unknown) => {
		const cfg = { code: "ABC234", kind: "jumps", maker: ALICE.id, ...(rules ? { rules } : {}) };
		const snap = MoveListRoom.create(cfg, ALICE, "w", 1000);
		if (snapRules !== undefined) (snap.config as unknown as Record<string, unknown>).rules = snapRules;
		const sent: Frame[] = [];
		const room = new MoveListRoom(snap.config, { send: (_id, f) => { sent.push(f); }, close: () => {} }, snap);
		return { room, sent, snap };
	};
	it("a casual game says so in every hello, to both seats, and an ordinary one says standard", () => {
		const c = build("casual");
		c.room.open("a", ALICE); c.room.open("b", BOB);
		expect(c.sent.filter((f) => f.t === "hello").map((f) => f.rules)).toEqual(["casual", "casual"]);
		const n = build();
		n.room.open("a", ALICE);
		expect(n.sent[0]).toMatchObject({ t: "hello", rules: "standard" });
	});
	it("a record from before the field (no rules) is standard; an unknown value is standard too", () => {
		const old = build();
		expect("rules" in old.snap.config).toBe(false);
		old.room.open("a", ALICE);
		expect(old.sent[0].rules).toBe("standard");
		const odd = build(undefined, "wild");
		odd.room.open("a", ALICE);
		expect(odd.sent[0].rules).toBe("standard");
	});
	it("no frame a client sends can change the rule: a 'rules' frame is refused and the snapshot keeps its rule", () => {
		const c = build("casual");
		c.room.open("a", ALICE); c.room.open("b", BOB);
		c.room.receive("a", JSON.stringify({ t: "rules", rules: "standard" }));
		c.room.receive("a", JSON.stringify({ t: "move", n: 0, move: "c3d4", rules: "standard" }));
		expect(c.sent.find((f) => f.t === "refused")).toMatchObject({ code: "unknown" });
		expect(c.sent.filter((f) => f.t === "refused")).toHaveLength(1); // the move with the extra field was accepted, not refused
		expect(c.room.length).toBe(1);
		expect(c.room.snapshot().moves[0]).toEqual({ move: "c3d4", at: expect.any(Number) }); // the extra field is not stored
		expect(Object.keys(c.room.snapshot().moves[0]).sort()).toEqual(["at", "move"]);
		expect(c.room.snapshot().config.rules).toBe("casual");
		expect(c.room.rules).toBe("casual");
	});
});
