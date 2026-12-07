# @altimist/game-room

Turn-based online play by game code, for a Cloudflare Worker. Two people on two devices play one game: one makes it and gets a six-character code, the other types the code and joins. The room holds two seats, an append-only list of moves and a result, and checks the seat, the turn, the expected length and append-only. It does not know any game: the rules are in the game's page, and each game registers the few facts the server needs (the shape of a move, the reasons a game may end with, and any rule the maker may choose).

The person is a device, not an account: a random value in an `HttpOnly` cookie (`__Host-game_device` unless the Worker names its own), whose SHA-256 names the person. No sign-in.

Version 0.0.0, `private: true`: not published yet. Apache-2.0 (`LICENSE`). The page side is `@altimist/app-kit`'s shell (`Kit.create({ api })`).

## What a game's Worker does

```ts
// src/worker.ts of a game called "example" (served at /example/)
import { registerKind, gameApi, gamesPath } from "@altimist/game-room";
export { MoveListDO, GameAccountDO } from "@altimist/game-room"; // a Durable Object class is exported by the Worker that binds it

registerKind("example", {
  move: /^[a-h][1-8][a-h][1-8]$/,        // the SHAPE of a move in the game's notation, never checked for being legal
  winReasons: ["nomoves"],               // reasons a page may end a game with, won by whoever made the last move
  drawReasons: ["draw", "illegal"],      // reasons that are a draw
  rules: ["casual"],                     // optional: rules other than standard the maker may choose when the game is made
});

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const rest = gamesPath("example", new URL(request.url).pathname);
    if (rest) return gameApi("example", request, env, rest);
    return env.ASSETS.fetch(request);
  },
};
```

Register before the first request (at the top of the main module): a Durable Object runs in the module of the Worker that exports it, so it sees the same registrations. `gameApi` answers 404 on every route for a kind that was never registered, so a forgotten `registerKind` fails loudly. (Inside the room, a game stored under a kind that is not registered keeps the generic move shape, `MOVE`, with no end reasons a page may claim and no rules choice.)

`wrangler.jsonc` of that Worker binds the classes and gives them a fresh SQLite migration:

```jsonc
"durable_objects": { "bindings": [
  { "name": "MOVE_LIST", "class_name": "MoveListDO" },
  { "name": "GAME_ACCOUNT", "class_name": "GameAccountDO" }
] },
"migrations": [{ "tag": "game-room-v1", "new_sqlite_classes": ["MoveListDO", "GameAccountDO"] }],
"ratelimits": [{ "name": "GAME_JOIN_LIMIT", "namespace_id": "<its own>", "simple": { "limit": 30, "period": 60 } }],
"vars": { "GAME_ALLOWED_ORIGINS": "https://example.altimist.app" }
```

Its `Env` must satisfy `MoveListEnv`:

| Binding or variable | What |
|---|---|
| `MOVE_LIST` | One `MoveListDO` per game, named by its code. |
| `GAME_ACCOUNT` | One `GameAccountDO` per network address (IPv6: per /64), which makes that address's games so the limits hold. |
| `GAME_JOIN_LIMIT` | A rate limit on socket handshakes per address. **Bind it in every deployment:** a code is one of about 890 million and lives up to a day, and without the brake nothing slows down guessing codes (the Worker logs a warning once). Only tests leave it out. |
| `GAME_ALLOWED_ORIGINS` | The App's own origin (comma-separated if more than one). Unset or empty: nobody may make or join a game (it fails closed). |
| `GAME_MAX_OPEN` | Optional: how many games one device may have open at once (default 5). |
| `GAME_DEVICE_COOKIE` | Optional: the device cookie's name, `__Host-` and 1 to 64 letters, digits, `_` or `-` (default `__Host-game_device`). Any other value answers 500. Choose it before the first player: a device whose cookie has another name is a new person, who no longer holds the seats of the games they were playing. |

## Routes (under `/<kind>/api/`)

| Route | What |
|---|---|
| `POST device` | 204; sets the device cookie unless a well-formed one came (`x-device: new` or `known`). A listed Origin, or no Origin with `Sec-Fetch-Site: same-origin`; anything else 403. |
| `POST games {colour, rules?}` | 201 `{code, invite}`. A listed Origin only (403 `bad_origin` otherwise, a sibling `*.altimist.app` included). No device cookie: 401 `no_device`. Limits per device and per address (429). |
| `GET games/:code/ws` | WebSocket. A listed Origin only. Unknown, expired, full and not yours, or of another kind: one 404. A game with a rule other than standard opens only for a page that asks with `?v=2`. |

CORS is pinned to `GAME_ALLOWED_ORIGINS`, never `*`. The cookie is `HttpOnly; Secure; SameSite=Lax; Path=/`, with no `Domain`. One log line per request (route, status, code, time), never a cookie, a device or an address. These keep the server rules of the App SDK (`docs/sdk/REFERENCE.md` section 7).

## The room's frames

The page talks to the room in short JSON frames over the socket (at most 512 characters). It sends `move {n, move}`, `resign`, `offer`, `accept`, `decline`, `over {n, result: {winner, reason}}` (the page that sees the game end by its rules says so) and `cancel` (the maker, before anyone joins); it receives `hello`, `seat`, `presence`, `moved`, `offer`, `ended`, `refused {code, moves}` and `gone`. `ping` is answered `pong` without waking the room.

Games are deleted on their own: one nobody joined after an hour, one in play a day after its last move, a finished one three days after it ended. Nothing about a device or an address is kept longer than a day after its last game was made.

## Exports

`.`: `registerKind`, `kindOf`, `allowsRule`, `MoveListDO`, `GameAccountDO`, `gameApi`, `gamesPath`, `MoveListRoom` and its types, and the device, address, code, limits, origins and JSON helpers. `./room`: the room alone (`MoveListRoom`), with no Cloudflare types, for plain Node.

Built to `dist/` by `npm run build` (which first writes the Workers types for the fixture with `wrangler types`).

## Tests

`npm test` in this folder (or at the repository root) runs Vitest inside the Workers runtime (`@cloudflare/vitest-plugin`), importing the TypeScript source: the room's rules with two made-up kinds (`test/fixture-kinds.ts`), the game code, and the routes and both Durable Objects end to end through a fixture Worker that mounts two kinds as a game would (`test/worker.ts`, `test/wrangler.jsonc`). They cover the device cookie's attributes and name rule; the refusal of other origins (a sibling `*.altimist.app` one included) on every route before anything changes; a move flowing between two devices; one kind unable to reach another's games, whatever `x-game-kind` or `x-game-person` a client sends; and every limit (open games per device, games per address, the join brake), keyed by IPv6 /64.
