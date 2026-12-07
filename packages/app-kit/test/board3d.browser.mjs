// The 3D board (kit/board3d.mjs) in real Chrome: OPT-IN, not part of `npm test` (it needs Chrome with WebGL). Run: npm run test:browser (CHROME names the browser; default
// google-chrome). It serves the board, three.js and the disc game's hooks (docs/sdk/examples/discs3d.mjs) on a loopback port, opens a page that drives the board, and checks
// what it reports: the pieces drawn through the `piece` hook, a multi-jump carried through every landing by the `plan` hook and taking a piece on each leg, a piece moving
// `with` the main one, finish() landing a move whole, the marks, a 3 x 3 board with the default token, the light's colours (the neutral ones, or a game's own), and
// a piece's shadows (every mesh, or as the game's `piece` set them with `ownShadows`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const own = (f) => readFileSync(new URL(f, import.meta.url));
const PAGE = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><script type="module">
const out = {};
try {
  const { createBoard3d } = await import('./3d/board3d.js');
  const { piece, plan } = await import('./3d/discs3d.js');
  const b = createBoard3d({ onTap() {}, onHold() {}, dark: true, reduce: false, piece, plan });
  b.canvas.style.width = '800px'; b.canvas.style.height = '600px'; document.getElementById('host').append(b.canvas);
  b.update({ board: [[{ square: 'c3', type: 'man', color: 'w' }, { square: 'd4', type: 'man', color: 'b' }, { square: 'f6', type: 'king', color: 'b' }]], side: 'w', box: { x: 100, y: 0, w: 600, h: 600, top: 0, bottom: 600 } });
  out.before = b.kinds();
  out.litDefault = { dark: b.lit(), shadows: b.shadows('d4') }; b.setDark(false); out.litDefault.light = b.lit(); b.setDark(true);
  const LIGHT = { sky: 0x123456, skyDark: 0x234567, sun: 0x345678, sunDark: 0x456789, fill: 0x56789a, skyGround: 0x6789ab };
  const discOnly = (t, c, k) => { const g = piece(t, c, k); g.children[0].castShadow = g.children[0].receiveShadow = true; return g; }; // the disc casts and takes, its rim neither
  const own = createBoard3d({ dark: true, colours: LIGHT, piece: discOnly, plan, ownShadows: true });
  own.update({ board: [[{ square: 'd4', type: 'man', color: 'b' }]] });
  out.litOwn = { dark: own.lit(), shadows: own.shadows('d4') }; own.setDark(false); out.litOwn.light = own.lit();
  out.refused = [{ ownShadows: 'false' }, { ownShadows: 1 }, { colours: { sky: 'red' } }, { colours: { sun: 0x1000000 } }, { colours: { fill: -1 } }, { colours: { dark: 1.5 } }, { colours: { skyGround: undefined } }, { colours: { label: 0x123456 } }, { colours: { glow: 0x123456 } }]
    .map((o) => { try { createBoard3d(o); return 'drawn: ' + JSON.stringify(o); } catch (e) { return /^createBoard3d: /.test(e.message) ? 'refused' : String(e); } });
  out.allowed = (() => { try { createBoard3d({ colours: { skyGround: null, label: 'rgba(1,2,3,.5)', sky: 0 }, ownShadows: false }); return 'drawn'; } catch (e) { return String(e); } })();
  b.update({ board: [[{ square: 'g7', type: 'man', color: 'w' }]] });
  const p = b.glide({ from: 'c3', path: ['e5', 'g7'], captures: ['d4', 'f6'] }, 600);
  await new Promise((r) => setTimeout(r, 150));
  out.midWhere = b.where('g7'); out.midMoving = b.moving();
  await p;
  out.after = b.kinds(); out.where = b.where('g7'); out.moving = b.moving(); out.lowest = b.lowest();
  // a glide landed at once by finish(), with a piece moving with it
  const c = createBoard3d({});
  c.update({ board: [[{ square: 'g7', type: 'k', color: 'w' }, { square: 'h8', type: 'r', color: 'w' }, { square: 'f6', type: 'p', color: 'b' }]], side: 'w' });
  c.update({ board: [[{ square: 'f6', type: 'k', color: 'w' }, { square: 'h6', type: 'r', color: 'w' }]] });
  const q = c.glide({ path: ['g7', 'f6'], takes: ['f6'], with: [['h8', 'h6']] }, 2000);
  await new Promise((r) => setTimeout(r, 100));
  out.midWith = { f6: c.where('f6'), h6: c.where('h6'), moving: c.moving() };
  c.finish(); await q;
  out.finished = { f6: c.where('f6'), h6: c.where('h6'), moving: c.moving(), kinds: c.kinds() };
  b.update({ alert: 'e5', sel: 'e5', targets: [{ sq: 'f6', take: false }, { sq: 'd6', take: true }], last: { from: 'g7', to: 'e5' } });
  out.marks = b.marks().map((m) => m.kind + ':' + m.sq);
  b.update({ side: 'b' }); b.seat();
  const t = createBoard3d({ files: 3, ranks: 3 });
  t.update({ board: [[{ square: 'b2', type: 'pebble', color: 'w' }, { square: 'c3', type: 'pebble', color: 'b' }]] });
  out.small = { kinds: t.kinds(), b2: t.where('b2'), c3: t.where('c3') };
  await new Promise((r) => setTimeout(r, 300));
} catch (e) { out.error = String(e && e.stack || e); }
document.body.dataset.out = JSON.stringify(out);
document.title = 'DONE';
</script></body></html>`;
const FILES = {
	'/page.html': [Buffer.from(PAGE), 'text/html'], '/3d/board3d.js': [own('../kit/board3d.mjs'), 'text/javascript'], '/3d/discs3d.js': [own('../../../docs/sdk/examples/discs3d.mjs'), 'text/javascript'],
	'/3d/three.core.js': [own('../vendor/three/three.core.js'), 'text/javascript'], '/3d/three.module.js': [own('../vendor/three/three.module.js'), 'text/javascript'], '/3d/OrbitControls.js': [own('../vendor/three/OrbitControls.js'), 'text/javascript'],
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('the 3D board draws a game\'s own pieces, glides its moves through its plan, and lands them whole', async () => {
	const server = createServer((req, res) => { const f = FILES[req.url]; res.writeHead(f ? 200 : 404, { 'content-type': f?.[1] ?? 'text/plain' }); res.end(f?.[0] ?? ''); });
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const profile = mkdtempSync(join(tmpdir(), 'board3d-')), debug = 9300 + Math.floor(Math.random() * 600);
	const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-first-run', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', `--remote-debugging-port=${debug}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
	try {
		let target;
		for (let i = 0; i < 80 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ } }
		assert.ok(target, 'Chrome started');
		const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
		let id = 0; const pending = new Map();
		ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); };
		const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
		await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/page.html` });
		let out = null;
		for (let i = 0; i < 80 && !out; i++) { await sleep(250); out = (await send('Runtime.evaluate', { expression: 'document.title === "DONE" ? document.body.dataset.out : null', returnByValue: true })).result?.result?.value ?? null; }
		ws.close();
		assert.ok(out, 'the page finished');
		const r = JSON.parse(out);
		assert.equal(r.error, undefined, r.error);
		assert.deepEqual(r.before, ['king:b', 'man:b', 'man:w'], 'the pieces drawn through the piece hook');
		assert.equal(r.midMoving, 2, 'mid-jump: the mover and the piece it takes');
		assert.ok(Math.abs(r.midWhere.x + r.midWhere.z) < 1e-6 && r.midWhere.x > -1.5 && r.midWhere.x < 2.5, 'mid-jump the piece is on its diagonal, between its first square and its last');
		assert.deepEqual([r.after, r.where, r.moving, r.lowest], [['man:w'], { x: 2.5, y: 0.05, z: -2.5 }, 0, 0], 'it lands on g7, both pieces it took are gone, never below the board');
		assert.deepEqual(r.midWith.h6, { x: 3.5, y: 0.05, z: -3.5 }, 'a piece moving with it waits on its first square a moment');
		assert.deepEqual(r.finished, { f6: { x: 1.5, y: 0.05, z: -1.5 }, h6: { x: 3.5, y: 0.05, z: -1.5 }, moving: 0, kinds: ['k:w', 'r:w'] }, 'finish() lands both and removes what was taken');
		assert.deepEqual(r.marks, ['last:g7', 'last:e5', 'alert:e5', 'pick:e5', 'dot:f6', 'take:d6']);
		const hex = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.toString(16).padStart(6, '0')]));
		assert.deepEqual([hex(r.litDefault.dark), hex(r.litDefault.light)], [{ sky: 'c4ccd8', skyGround: '2a2d33', sun: 'eef1f8', fill: 'e6ecf4' }, { sky: 'ffffff', skyGround: '2a2d33', sun: 'fff6ea', fill: 'e6ecf4' }], 'the neutral light, its sky lit from below in the slab\'s colour');
		assert.deepEqual([hex(r.litOwn.dark), hex(r.litOwn.light)], [{ sky: '234567', skyGround: '6789ab', sun: '456789', fill: '56789a' }, { sky: '123456', skyGround: '6789ab', sun: '345678', fill: '56789a' }], 'a game\'s own light, dark and light');
		assert.deepEqual(r.litDefault.shadows, [[true, true], [true, true]], 'by default every mesh of a piece, its rim too, casts and takes shadows');
		assert.deepEqual(r.litOwn.shadows, [[true, true], [false, false]], 'with ownShadows, each mesh keeps what the piece hook set: the disc casts and takes, its rim neither');
		assert.deepEqual(r.refused, Array(9).fill('refused'), 'a string ownShadows, a colour that is not a whole number from 0 to 0xffffff, a label that is not a string, an unknown key: each refused');
		assert.equal(r.allowed, 'drawn', 'skyGround null, a CSS label, black as 0, and ownShadows false are taken');
		assert.deepEqual(r.small, { kinds: ['pebble:b', 'pebble:w'], b2: { x: 0, y: 0.05, z: 0 }, c3: { x: 1, y: 0.05, z: -1 } }, 'a 3 x 3 board, centred on b2, with the default token');
	} finally {
		chrome.kill('SIGKILL'); server.close(); rmSync(profile, { recursive: true, force: true });
	}
});
