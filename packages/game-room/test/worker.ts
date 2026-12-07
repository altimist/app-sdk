// The fixture Worker: two made-up games, "pebbles" and "stones", whose Worker serves the game room exactly as the README says a game's Worker does (register each kind first,
// export the two Durable Objects, send /<kind>/api/ to gameApi). Two kinds on one Worker share the Durable Objects, so the tests can show one kind cannot reach the other's
// games. Its pages would be served from static assets; the fixture answers 404 instead.
import { registerKind, gameApi, gamesPath, type MoveListEnv } from "../src/index.js";
export { MoveListDO, GameAccountDO } from "../src/index.js";

registerKind("pebbles", { move: /^[a-c][1-3][a-c][1-3]$/, winReasons: ["stuck"], drawReasons: ["draw", "illegal"], rules: ["quick"] });
registerKind("stones", { move: /^[a-c][1-3]$/, winReasons: ["line"], drawReasons: ["draw"] });

export default {
	async fetch(request: Request, env: MoveListEnv): Promise<Response> {
		const path = new URL(request.url).pathname;
		for (const kind of ["pebbles", "stones"]) {
			const rest = gamesPath(kind, path);
			if (rest) return gameApi(kind, request, env, rest);
		}
		return new Response("not found", { status: 404 });
	},
};
