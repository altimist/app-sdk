// The bindings and settings the game room reads. A game's Worker binds the two Durable Objects (exported from its own main module) and may leave the rest unset.
import type { MoveListDO } from "./move-list-do.js";
import type { GameAccountDO } from "./account-do.js";

export interface MoveListEnv {
	/** One MoveListDO per game, named by its 6-character code. */
	MOVE_LIST: DurableObjectNamespace<MoveListDO>;
	/** One GameAccountDO per network address (IPv6: per /64), which makes that address's games so the rate and per-device brakes hold. */
	GAME_ACCOUNT: DurableObjectNamespace<GameAccountDO>;
	/** A brake on socket handshakes per address (guessing codes). Checked for presence at runtime. */
	GAME_JOIN_LIMIT?: RateLimit;
	/** Comma-separated origins whose requests may use the game cookie (and get CORS): the game page's own origin. Unset or empty: no device may make or join a game (fails closed). */
	GAME_ALLOWED_ORIGINS?: string;
	/** The open-games limit per device (limits.ts, default 5). */
	GAME_MAX_OPEN?: string;
	/** The device cookie's name (device.ts): `__Host-` and 1 to 64 letters, digits, `_` or `-`. Unset: `__Host-game_device`. Set it once, before the first player: a device whose
	 *  cookie has another name is a new person, who no longer holds the seats of the games they were playing. */
	GAME_DEVICE_COOKIE?: string;
}
