// @altimist/game-room: the room a two-player game plays by code through, a shared move list (README.md). A game's Worker registers its kind, exports the two Durable Objects from its
// main module, binds them as MOVE_LIST and GAME_ACCOUNT, and sends /<kind>/api/ to gameApi.
export { registerKind, kindOf, allowsRule, type GameKind } from "./kinds.js";
export type { MoveListEnv } from "./env.js";
export { MoveListDO, GameAccountDO, gameApi, gamesPath } from "./routes.js";
export { MoveListRoom, MAX_MOVES, MAX_FRAME_CHARS, MOVE, type Frame, type Move, type Person, type Result, type RoomConfig, type SeatName, type Snapshot } from "./move-list-room.js";
export { GAME_PERSON_HEADER, GAME_KIND_HEADER, GAME_CAP_HEADER, KEEP_FINISHED_MS, IDLE_MS, WAITING_OPEN_MS } from "./move-list-do.js";
export { DEVICE_COOKIE, DEVICE_MAX_AGE, deviceCookieName, deviceValue, devicePerson, deviceSetCookie, newDeviceValue } from "./device.js";
export { addressKey } from "./address.js";
export { ALPHABET, newCode } from "./code.js";
export { KEEP_MS, MAX_OPEN_DEFAULT, GAME_RATE, decideGame, isOpen, maxOpenFrom, type MatchState } from "./limits.js";
export { allowedOrigins, corsHeaders, cookieOriginOk, meOriginOk } from "./origins.js";
export { json, fail } from "./http.js";
