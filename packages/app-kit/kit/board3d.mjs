// The kit's 3D board (@altimist/app-kit): a square grid of squares in three.js 0.186.1 (vendor/three, MIT), loaded only when 3D is switched on, from the App's own <base>3d/
// beside three.js. It draws; the page decides. The page keeps the game, the rules and the flat board's buttons (still there, unseen, for the keyboard and screen readers), and
// tells the board what to show with update(); a tap or a hold on the 3D board comes back as onTap(square) or onHold(square).
// It knows no game. A game hands it, through two hooks, what is its own: `piece(type, colour, kit)` draws one piece, and `plan(move)` turns the game's move into the legs a
// glide carries (README.md, "The 3D board"). With neither, a piece is a plain turned token and a move is already a plan. It draws only while something moves.
import * as THREE from "./three.module.js";
import { OrbitControls } from "./OrbitControls.js";

/** The board's default colours: plain greys, so a game with no look of its own still reads. A game passes its own as `colours` (any subset). */
export const NEUTRAL = {
	slab: 0x2a2d33, inlay: 0x9a9ca1, light: 0xd5d7db, dark: 0x6b7079,
	first: 0xf2f2f0, second: 0x2b2e34, rim: 0x9a9ca1,
	markOnLight: 0x1d1f23, markOnDark: 0xfafafa, alert: 0xbe2828, alertSoft: 0xf5aaaa, focus: 0x7d9cc8,
	label: "rgba(220,221,224,.85)",
	// the light: the sky's colour (light and dark), the sun's (light and dark) and the fill's; skyGround is the sky's colour from below (null: the slab's)
	sky: 0xffffff, skyDark: 0xc4ccd8, sun: 0xfff6ea, sunDark: 0xeef1f8, fill: 0xe6ecf4, skyGround: null,
};
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const TOP = 0.05; // the squares' top face

/** Throws when this device cannot draw WebGL: the page then stays on the flat board.
 *  `files`, `ranks`: the board's size (8 x 8 by default; at most 26 files). A square is named by its file's letter and its rank's number, "a1" to the far corner; a1 is dark.
 *  `colours`: any of NEUTRAL's keys, the light's among them. `font`: the CSS font family of the letters and numbers round the rim.
 *  `piece(type, colour, kit)`: returns a THREE.Object3D for one piece standing at the origin; `kit` is { THREE, mat, materials: { first, second, rim } }. `colour` is "w" (first
 *  player) or "b" (second). Without it, every piece is a plain token. Every mesh of a piece casts and takes shadows, unless `ownShadows` is true: then each keeps what `piece` set
 *  (three.js's default is neither).
 *  `plan(move)`: turns the game's own move into a glide plan, { path: [square, …], takes?: [square | null per leg], with?: [[from, to], …] } (glide below). Without it, glide is given a plan. */
export function createBoard3d({ onTap, onHold, dark = true, reduce: reduceAtStart = false, files = 8, ranks = 8, colours = {}, font = "system-ui, sans-serif", piece = null, plan = null, ownShadows = false }) {
	for (const [k, v] of Object.entries(colours)) {
		if (!(k in NEUTRAL)) throw new Error(`createBoard3d: colours.${k} is not one of the board's colours`);
		if (k === "label" ? typeof v !== "string" : !(Number.isInteger(v) && v >= 0 && v <= 0xffffff) && !(k === "skyGround" && v === null)) throw new Error(`createBoard3d: colours.${k} must be ${k === "label" ? "a CSS colour" : "a number from 0 to 0xffffff"}`);
	}
	if (typeof ownShadows !== "boolean") throw new Error("createBoard3d: ownShadows must be true or false");
	const C = { ...NEUTRAL, ...colours };
	const FILES = LETTERS.slice(0, files);
	const parse = (sq) => [FILES.indexOf(sq[0]), Number(sq.slice(1))];
	const at = (sq) => { const [f, r] = parse(sq); return new THREE.Vector3(f - (files - 1) / 2, TOP, (ranks + 1) / 2 - r); };
	const isDarkSq = (sq) => { const [f, r] = parse(sq); return (f + r) % 2 === 1; }; // a1 is dark
	const markColour = (sq) => (isDarkSq(sq) ? C.markOnDark : C.markOnLight);
	const HALF = Math.max(files, ranks) / 2 + 0.6; // half the slab's width, in squares

	let reduce = reduceAtStart;
	const canvas = document.createElement("canvas");
	canvas.className = "kit-3d";
	canvas.setAttribute("aria-hidden", "true"); // the flat board's buttons underneath carry the names and the keyboard
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
	renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
	const controls = new OrbitControls(camera, canvas);
	controls.enableDamping = !reduce; controls.dampingFactor = 0.08; controls.enablePan = false; controls.rotateSpeed = 0.7;
	controls.minPolarAngle = 0.08; controls.maxPolarAngle = 1.3; // never under the table, never upside down
	controls.target.set(0, 0, 0);

	/* light: a sky and a sun from behind, a fill from the front */
	const hemi = new THREE.HemisphereLight(C.sky, C.skyGround ?? C.slab, 1.1); scene.add(hemi);
	const sun = new THREE.DirectionalLight(C.sun, 2.6); sun.position.set(-5, 13, -7); sun.castShadow = true;
	const reach = HALF + 1.4;
	sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 2, far: 40 }); sun.shadow.bias = -0.0005;
	scene.add(sun);
	const fill = new THREE.DirectionalLight(C.fill, 0.7); fill.position.set(6, 6, 9); scene.add(fill);
	function setDark(d) {
		hemi.color.set(d ? C.skyDark : C.sky); hemi.intensity = d ? 0.8 : 1.1;
		sun.color.set(d ? C.sunDark : C.sun); sun.intensity = d ? 2.2 : 2.6; fill.intensity = d ? 0.5 : 0.7;
		frame();
	}

	/* the board */
	const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, ...o });
	const slab = new THREE.Mesh(new THREE.BoxGeometry(files + 1.2, 0.42, ranks + 1.2), mat(C.slab, { roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 }));
	slab.position.y = -0.27; scene.add(slab);
	const inlay = new THREE.Mesh(new THREE.BoxGeometry(files + 0.3, 0.06, ranks + 0.3), mat(C.inlay, { roughness: 0.6 })); inlay.position.y = -0.05; scene.add(inlay);
	const squares = [], sqGeo = new THREE.BoxGeometry(1, 0.1, 1);
	const lightSq = mat(C.light, { roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 }), darkSq = mat(C.dark, { roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.5 });
	for (let r = 1; r <= ranks; r++) for (let f = 0; f < files; f++) {
		const sq = FILES[f] + r, m = new THREE.Mesh(sqGeo, isDarkSq(sq) ? darkSq : lightSq);
		m.position.copy(at(sq)); m.position.y = 0; m.receiveShadow = true; m.userData.sq = sq; scene.add(m); squares.push(m);
	}
	function label(text, x, z) { // the letters and numbers round the rim
		const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
		g.fillStyle = C.label; g.font = `500 40px ${font}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 32, 34);
		const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
		const p = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
		p.rotation.x = -Math.PI / 2; p.position.set(x, -0.055, z); scene.add(p);
	}
	(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
		for (let i = 0; i < files; i++) label(FILES[i], i - (files - 1) / 2, ranks / 2 + 0.3);
		for (let i = 1; i <= ranks; i++) label(String(i), -files / 2 - 0.3, (ranks + 1) / 2 - i);
		frame();
	});

	/* the pieces: the game's own (`piece`), or a plain turned token */
	const materials = {
		first: mat(C.first, { roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2, sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }),
		second: mat(C.second, { roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.15 }),
		rim: mat(C.rim, { roughness: 0.4, metalness: 0.1 }),
	};
	const TOKEN = new THREE.LatheGeometry([[0, 0], [0.36, 0], [0.38, 0.03], [0.38, 0.12], [0.33, 0.16], [0.22, 0.2], [0.18, 0.34], [0.2, 0.42], [0, 0.44]].map(([r, y]) => new THREE.Vector2(r, y)), 48);
	function token(type, colour) { const g = new THREE.Group(), m = new THREE.Mesh(TOKEN, colour === "w" ? materials.first : materials.second); m.castShadow = m.receiveShadow = true; g.add(m); return g; }
	function makePiece(type, colour) {
		const g = (piece ?? token)(type, colour, { THREE, mat, materials });
		if (!ownShadows) g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
		g.userData = { ...g.userData, type, color: colour, lift: 0 };
		return g;
	}

	/* the marks: the flat board's, laid on the squares */
	const marks = new THREE.Group(); scene.add(marks);
	const shown = []; // for the tests: [{ kind, sq }]
	const matCache = new Map();
	const flatMat = (color, opacity) => { const k = color + ":" + opacity; if (!matCache.has(k)) matCache.set(k, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); return matCache.get(k); };
	const flat = (kind, geom, color, opacity, sq, y = TOP + 0.004) => { const m = new THREE.Mesh(geom, flatMat(color, opacity)); m.rotation.x = -Math.PI / 2; const p = at(sq); m.position.set(p.x, y, p.z); marks.add(m); shown.push({ kind, sq }); return m; };
	const frameGeo = (w) => { const s = new THREE.Shape(); s.moveTo(-0.5, -0.5); s.lineTo(0.5, -0.5); s.lineTo(0.5, 0.5); s.lineTo(-0.5, 0.5); const h = new THREE.Path(); h.moveTo(-0.5 + w, -0.5 + w); h.lineTo(-0.5 + w, 0.5 - w); h.lineTo(0.5 - w, 0.5 - w); h.lineTo(0.5 - w, -0.5 + w); s.holes.push(h); return new THREE.ShapeGeometry(s); };
	const FRAME_THIN = frameGeo(0.045), FRAME = frameGeo(0.075), DOT = new THREE.CircleGeometry(0.14, 40), RING = new THREE.RingGeometry(0.33, 0.42, 48), SOFT = new THREE.CircleGeometry(0.37, 48);
	const CORNERS = (() => { const s = []; for (const [x, y, dx, dy] of [[-0.5, -0.5, 1, 1], [0.5, -0.5, -1, 1], [0.5, 0.5, -1, -1], [-0.5, 0.5, 1, -1]]) { const t = new THREE.Shape(); t.moveTo(x, y); t.lineTo(x + dx * 0.2, y); t.lineTo(x, y + dy * 0.2); s.push(t); } return new THREE.ShapeGeometry(s); })();
	const STAR = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.11 : 0.26; const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? s.lineTo(x, y) : s.moveTo(x, y); } return new THREE.ShapeGeometry(s); })();
	const rgba = (hex, a) => `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a})`;
	const GLOW = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, rgba(C.alertSoft, 0.95)); r.addColorStop(0.46, rgba(C.alert, 0.42)); r.addColorStop(0.75, rgba(C.alert, 0)); g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
	const GLOW_MAT = new THREE.MeshBasicMaterial({ map: GLOW, transparent: true, depthWrite: false }), GLOW_GEO = new THREE.PlaneGeometry(1.5, 1.5);

	/* the game as last told: board is rows of { square, type, color } or null; sel the picked square; targets [{ sq, take }]; last { from, to }; alert a square in danger;
	   hint { from, to }; star and goal a lesson's marks; side "w" or "b" (whose seat the camera takes); focus the square the keyboard is on */
	let st = { board: [], sel: null, targets: [], last: null, alert: null, hint: null, star: null, goal: null, side: "w", focus: null };
	const pieces = new Map(); // square -> group
	let leaving = []; // pieces taken off by the last update: kept a moment, so a glide can fade them as the mover arrives
	let glides = [], fades = [];
	const paths = new Set(); // the glides in flight, so finish() can land each whole

	function sync(board) {
		const want = new Map();
		for (const row of board) for (const p of row) if (p) want.set(p.square, p);
		for (const [sq, g] of pieces) { const p = want.get(sq); if (!p || p.type !== g.userData.type || p.color !== g.userData.color) { pieces.delete(sq); leaving.push({ sq, group: g }); } }
		for (const [sq, p] of want) if (!pieces.has(sq)) { const g = makePiece(p.type, p.color); g.position.copy(at(sq)); scene.add(g); pieces.set(sq, g); }
		if (leaving.length) requestAnimationFrame(() => { for (const l of leaving) scene.remove(l.group); leaving = []; frame(); }); // nothing claimed them: gone (a new game, a take-back)
	}
	function drawMarks() {
		marks.clear(); shown.length = 0;
		if (st.last) for (const sq of [st.last.from, st.last.to]) flat("last", FRAME_THIN, markColour(sq), 0.55, sq);
		if (st.alert) { const m = new THREE.Mesh(GLOW_GEO, GLOW_MAT); m.rotation.x = -Math.PI / 2; const p = at(st.alert); m.position.set(p.x, TOP + 0.006, p.z); marks.add(m); flat("alert", FRAME_THIN, C.alert, 0.75, st.alert, TOP + 0.007); }
		if (st.star) { flat("star-glow", SOFT, markColour(st.star), 0.18, st.star); flat("star", STAR, markColour(st.star), 1, st.star, TOP + 0.006); }
		if (st.goal) flat("goal", RING, markColour(st.goal), 1, st.goal);
		if (st.hint) { flat("hint-from", FRAME, markColour(st.hint.from), 1, st.hint.from, TOP + 0.008); flat("hint-to", RING, markColour(st.hint.to), 1, st.hint.to); }
		if (st.sel) flat("pick", FRAME, markColour(st.sel), 1, st.sel, TOP + 0.008);
		for (const t of st.targets) t.take ? flat("take", CORNERS, markColour(t.sq), 0.8, t.sq) : flat("dot", DOT, markColour(t.sq), 0.6, t.sq);
		if (st.focus) flat("focus", FRAME_THIN, C.focus, 1, st.focus, TOP + 0.009);
	}

	/* the camera: the whole board in view from the player's side, fitted to the box it is drawn in */
	const SEAT_DIR = new THREE.Vector3(0, 12, 8.2).normalize(); // high enough that the board fills its square, low enough to see the pieces stand
	let seatDist = 18, side = null, fly = null;
	const seatFor = (s) => SEAT_DIR.clone().multiply(new THREE.Vector3(1, 1, s === "b" ? -1 : 1)).multiplyScalar(seatDist);
	function flyTo(pos) { if (reduce) { camera.position.copy(pos); controls.update(); frame(); return; } fly = { from: camera.position.clone(), to: pos, t0: performance.now(), ms: 1100 }; frame(); }
	// The canvas fills the screen; the board is drawn as wide as the screen allows, centred where the flat board's box is, so the header, the player rows and the tools stay
	// where they are and the board never moves when they change.
	let boxKey = "";
	function resize() {
		const W = canvas.clientWidth, H = canvas.clientHeight; if (!W || !H) return;
		renderer.setSize(W, H, false); camera.aspect = W / H;
		const b = st.box || { x: 0, y: 0, w: W, h: H }, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
		camera.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H); // the board's centre drawn at the box's centre
		camera.updateProjectionMatrix();
		const band = (b.bottom ?? H) - (b.top ?? 0); // the free height between the glass above and below
		const tw = Math.max(200, Math.min(W - 12, b.w * 1.25 + 40, b.h * 1.5, band / 0.8)); // how wide the board may be drawn, in pixels: never under the bars
		const hHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
		const before = seatDist; seatDist = Math.max(HALF * 1.12 / (hHalf * (tw / W)), 9);
		controls.minDistance = seatDist * 0.5; controls.maxDistance = seatDist * 1.4;
		if (side === null) { side = st.side; camera.position.copy(seatFor(side)); controls.update(); }
		else if (Math.abs(before - seatDist) > 0.01) { camera.position.multiplyScalar(seatDist / before); if (fly) fly.to.multiplyScalar(seatDist / before); }
		frame();
	}
	new ResizeObserver(resize).observe(canvas);

	/* taps and holds: a tap picks, a drag turns the board, a pinch zooms */
	const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
	// One finger: a tap picks or moves, a hold shows what a piece does (if the page takes it), a drag turns the board. Two fingers (or a palm on the glass): a pinch, never a tap.
	function squareAt(x, y) {
		const r = canvas.getBoundingClientRect(); ptr.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
		ray.setFromCamera(ptr, camera);
		for (const h of ray.intersectObjects([...pieces.values(), ...squares], true)) { let o = h.object; while (o && !o.userData.sq && !pieces.has(sqOf(o))) o = o.parent; if (o) return o.userData.sq || sqOf(o); }
		return null;
	}
	const sqOf = (g) => { for (const [sq, p] of pieces) if (p === g) return sq; return undefined; };
	const fingers = new Set();
	let down = null, holdTimer = null;
	canvas.addEventListener("pointerdown", (e) => {
		fingers.add(e.pointerId); clearTimeout(holdTimer);
		if (fingers.size > 1) { if (down) down.many = true; return; }
		down = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, held: false, many: false };
		const sq = squareAt(e.clientX, e.clientY);
		if (sq && pieces.has(sq)) holdTimer = setTimeout(() => { if (down && !down.moved && !down.many) down.held = onHold?.(sq) === true; }, 700); // a hold the page does not take leaves the tap to happen
	});
	canvas.addEventListener("pointermove", (e) => { if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) { down.moved = true; clearTimeout(holdTimer); } });
	const up = (e) => {
		fingers.delete(e.pointerId);
		if (!down || e.pointerId !== down.id) return;
		clearTimeout(holdTimer);
		const d = down; down = null;
		if (d.moved || d.held || d.many || e.type === "pointercancel") return;
		const sq = squareAt(e.clientX, e.clientY);
		if (sq) onTap?.(sq); // however long the press: a slow tap is still a tap
	};
	canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
	canvas.addEventListener("webglcontextlost", (e) => e.preventDefault()); // iOS drops it in the background; three.js restores it
	canvas.addEventListener("webglcontextrestored", () => frame());

	/* drawing, only while something moves */
	let queued = false;
	function frame() { if (!queued) { queued = true; requestAnimationFrame(tick); } }
	const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
	function tick(now) {
		queued = false; let more = false;
		for (const gl of glides) {
			const t = Math.max(0, Math.min(1, (now - gl.t0) / gl.ms)); // a leg that starts later waits on its square, never below the board
			gl.group.position.lerpVectors(gl.from, gl.to, ease(t)); gl.group.position.y = TOP + Math.sin(Math.PI * t) * gl.arc;
			if (t >= 1) { gl.group.position.copy(gl.to); gl.end = true; gl.done(); } else more = true;
		}
		glides = glides.filter((g) => !g.end);
		for (const f of fades) {
			const t = Math.max(0, Math.min(1, (now - f.t0) / f.ms));
			f.group.scale.setScalar(1 - 0.25 * t); for (const m of f.mats) m.opacity = 1 - t;
			if (t >= 1) { scene.remove(f.group); for (const m of f.mats) m.dispose(); f.end = true; f.done(); } else more = true;
		}
		fades = fades.filter((f) => !f.end);
		for (const [sq, g] of pieces) {
			if (glides.some((gl) => gl.group === g)) continue;
			const want = sq === st.sel ? 0.28 : 0, d = want - g.userData.lift;
			if (Math.abs(d) > 0.002 && !reduce) { g.userData.lift += d * 0.2; more = true; } else g.userData.lift = want;
			g.position.y = TOP + g.userData.lift;
		}
		if (fly) { const t = Math.min(1, (now - fly.t0) / fly.ms); camera.position.lerpVectors(fly.from, fly.to, ease(t)); if (t >= 1) fly = null; else more = true; }
		if (controls.update()) more = true;
		renderer.render(scene, camera);
		if (more) frame();
	}
	controls.addEventListener("change", frame);

	const dist = (a, b) => { const [fa, ra] = parse(a), [fb, rb] = parse(b); return Math.max(Math.abs(fa - fb), Math.abs(ra - rb)); };
	const fade = (group, t0, ms) => { const mats = []; group.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; mats.push(o.material); } }); return new Promise((resolve) => fades.push({ group, mats, t0, ms, done: resolve })); };

	setDark(dark);
	return {
		canvas,
		/** What to show now (the page calls it after every redraw). */
		update(next) {
			st = { ...st, ...next };
			if (next.box) { const k = JSON.stringify(next.box); if (k !== boxKey) { boxKey = k; resize(); } }
			sync(st.board); drawMarks();
			if (side !== null && st.side !== side) { side = st.side; flyTo(seatFor(side)); } // Turn board, or playing the second seat
			frame();
		},
		/** Carries a move that is already made (the board already shows its result) from where it started; resolves once it has landed. `move` is the game's own, turned
		 *  into a plan by the `plan` hook, or a plan itself: { path, takes?, with? }.
		 *  path: the squares one piece visits, first to last (two for a plain move; more for a piece that stops on the way). The piece now standing on the last square is carried
		 *        along them, one leg after another.
		 *  takes: for each leg, the square of the piece it takes (faded as the mover arrives), or null.
		 *  with: other pieces that move at the same time, each [from, to] (they start a little after the first leg and land with it). */
		glide(move, ms) {
			const p = plan ? plan(move) : move;
			const stops = p.path, g = pieces.get(stops[stops.length - 1]), legs = stops.length - 1, caps = p.takes || [];
			const takes = caps.map((sq) => (sq ? leaving.find((l) => l.sq === sq) : null));
			for (const t of takes) if (t) leaving = leaving.filter((l) => l !== t);
			if (reduce || !ms || !g) { for (const t of takes) if (t) scene.remove(t.group); frame(); return Promise.resolve(); }
			g.position.copy(at(stops[0]));
			const leg = ms / legs, path = { g, last: at(stops[stops.length - 1]), takes, skip: false };
			paths.add(path);
			const others = [];
			for (const [from, to] of p.with || []) { // started at once, so they wait on their first square
				const o = pieces.get(to); if (!o) continue;
				o.position.copy(at(from));
				others.push(new Promise((resolve) => glides.push({ group: o, from: at(from), to: at(to), t0: performance.now() + leg * 0.35, ms: leg * 0.8, arc: Math.min(0.9, 0.45 + 0.07 * dist(from, to)), done: resolve })));
			}
			let chain = Promise.resolve();
			stops.slice(1).forEach((to, i) => {
				chain = chain.then(() => {
					if (path.skip) return null; // finish() has landed the whole move
					const from = stops[i], t0 = performance.now();
					const run = [new Promise((resolve) => glides.push({ group: g, from: at(from), to: at(to), t0, ms: leg, arc: legs === 1 ? Math.min(0.9, 0.45 + 0.07 * dist(from, to)) : 0.4, done: resolve }))];
					if (takes[i]) run.push(fade(takes[i].group, t0 + leg * (legs === 1 ? 0.55 : 0.5), leg * (legs === 1 ? 0.45 : 0.5)));
					frame();
					return Promise.all(run);
				});
			});
			frame();
			return Promise.all([chain, ...others]).then(() => { paths.delete(path); });
		},
		/** Lands every glide at once (a tap during a glide, a new game, a take-back): each move whole, every leg at once, and what it took is gone. */
		finish() {
			for (const gl of glides) { gl.group.position.copy(gl.to); gl.done(); } glides = [];
			for (const f of fades) { scene.remove(f.group); f.done(); } fades = [];
			for (const p of paths) { p.skip = true; p.g.position.copy(p.last); for (const t of p.takes) if (t) scene.remove(t.group); } paths.clear();
			frame();
		},
		setDark,
		/** Back to the player's own side. */
		seat() { flyTo(seatFor(st.side)); },
		/** For the tests: where a square's centre (or the piece on it) is on screen, and the marks shown. */
		screenOf(sq) { const p = at(sq); if (pieces.has(sq)) p.y += 0.45; p.project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height }; },
		marks: () => shown.slice(),
		lifted: () => [...pieces].filter(([, g]) => g.userData.lift > 0.2).map(([sq]) => sq),
		moving: () => glides.length + fades.length,
		count: () => pieces.size,
		where: (sq) => { const g = pieces.get(sq); return g ? { x: g.position.x, y: g.position.y, z: g.position.z } : null; }, // for the tests: where the piece on a square is, in the board's own units
		lit: () => ({ sky: hemi.color.getHex(), skyGround: hemi.groundColor.getHex(), sun: sun.color.getHex(), fill: fill.color.getHex() }), // for the tests: the light's colours now
		shadows: (sq) => { const out = []; pieces.get(sq)?.traverse((o) => { if (o.isMesh) out.push([o.castShadow, o.receiveShadow]); }); return out; }, // for the tests: each mesh's [casts, takes]
		kinds: () => [...pieces.values()].map((g) => g.userData.type + ":" + g.userData.color).sort(), // for the tests: what is drawn, piece by piece
		lowest: () => Math.min(...[...pieces.values()].map((g) => g.position.y)) - TOP, // never below the squares' top
		/** For the tests and the page: Reduce Motion now (it can change while the page is open). */
		setReduce(r) { reduce = r; controls.enableDamping = !r; },
	};
}
