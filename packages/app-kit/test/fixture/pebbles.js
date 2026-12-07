// Test fixture: Pebbles, the smallest game on the kit: one pebble to move about a 3 x 3 grid, alone, no play by code. It is not a real game: it exists so the kit's own checks
// (test/kit.test.mjs) have a game to run against, built the way every game is (build.mjs buildGamePage) and handing the kit its whole adapter.

const app = document.getElementById("app");
const STORE = "pebbles";
const S = { three: true, screen: "game", sheet: null, ending: false, mode: "play", on: { code: null, link: "down", phase: "none", failed: 0 }, at: 4 };

function render() {
	const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<button type="button" class="pb-cell" data-sq="${i}" aria-label="Square ${i + 1}${i === S.at ? ", the pebble" : ""}">${i === S.at ? "<span class=\"pb-pebble\"></span>" : ""}</button>`);
	app.innerHTML = `<h1 class="pb-title">${esc("Pebbles")}</h1><div id="board" class="pb-board">${cells.join("")}</div>`;
	if (on3d()) K.mount3d();
}
function step(to) {
	if (to === S.at || to < 0 || to > 8) return;
	S.at = to; tock("move"); render();
}

const K = Kit.create({
	S, app, name: "Pebbles", store: STORE, scope: "/pebbles/", api: null, // no play by code
	installNote: "It opens like an app, full screen, and works with no signal.",
	welcomeReturns: false,
	render: () => render(), finishGlides: () => {},
	three: { module: "/pebbles/3d/board3d.js", handle: "__pb3d", state: () => ({ board: [], side: "w" }), onTap: (sq) => step(Number(sq)), onHold: () => false },
	online: null,
});
const { esc } = Kit;
const { tock, on3d } = K;
K.wakeOnTap();
app.addEventListener("click", (e) => { const b = e.target.closest("[data-sq]"); if (b) step(Number(b.dataset.sq)); });
render();
