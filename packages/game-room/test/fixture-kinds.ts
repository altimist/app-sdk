// Test fixture: two made-up game kinds, registered by the tests the way a game's Worker registers its own: "promote", whose move is two squares and perhaps a piece letter, and
// "jumps", whose move is the squares one piece visits (with a rules choice). The game room itself names no game.
import type { GameKind } from "../src/index.js";

export const FIXTURE_KINDS: Record<string, GameKind> = {
	promote: { move: /^[a-h][1-8][a-h][1-8][qrbn]?$/, winReasons: ["checkmate"], drawReasons: ["stalemate", "draw", "illegal"] },
	jumps: { move: /^([a-h][1-8]){2,20}$/, winReasons: ["nomoves"], drawReasons: ["draw", "illegal"], rules: ["casual"] },
};
