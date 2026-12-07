// The games a game room serves. The room knows no game: each game's Worker registers its own kind once, at the top of its main module, before any request is served
// (a Durable Object runs in the same module as the Worker that exports it, so it sees the same registrations).

export interface GameKind {
	/** The SHAPE of one move in the game's own notation, never checked for being legal (the rules are in the page). */
	move: RegExp;
	/** The reasons a page may end a game of this kind with that are WON by whoever made the last move (for example: the side to move has no legal move and loses). */
	winReasons: readonly string[];
	/** The reasons a page may end a game of this kind with that are a DRAW (including a move that was not legal). A page of one game cannot end another's with its own words. */
	drawReasons: readonly string[];
	/** Rules other than standard that the maker may choose, once, when the game is made (for example a rule where a capture is optional). None: the game has no rules choice. */
	rules?: readonly string[];
}

const KINDS = new Map<string, GameKind>();

/** Registers (or replaces) a game kind. The kind is the first part of the game's API path, /<kind>/api/. */
export function registerKind(kind: string, spec: GameKind): void {
	KINDS.set(kind, spec);
}

/** The registered kind, or undefined. */
export const kindOf = (kind: string): GameKind | undefined => KINDS.get(kind);

/** Is `rule` a rule other than standard that this kind lets the maker choose? */
export const allowsRule = (kind: string, rule: unknown): rule is string => typeof rule === "string" && rule !== "standard" && (KINDS.get(kind)?.rules ?? []).includes(rule);
