// An outside developer's App, built the way one would build it: through the package's public exports only (`@altimist/app-kit/...`, never a relative path into it), with no
// maker, no mark, no look and no font of its own. Every file the App serves is made here (the page, its policy and headers, its manifest, its icons' masters, its link card's
// page, the kit's 3D files), and every check the kit has passes for it. Nothing it serves names Altimist or loads anything from outside its own path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGamePage, gameAssets, swVersion } from '@altimist/app-kit/build';
import { gameCsp, gameHeaders } from '@altimist/app-kit/csp';
import { head, manifest, cardHtml } from '@altimist/app-kit/app';
import { masters } from '@altimist/app-kit/icons';
import { kitConformance, appStandard } from '@altimist/app-kit/conformance';
import { APP } from './fixture/app.mjs';

const own = (f) => readFileSync(new URL(`./fixture/${f}`, import.meta.url), 'utf8');
const html = buildGamePage({ app: APP, store: 'pebbles', script: own('pebbles.js'), style: own('pebbles.css') });
const csp = gameCsp(html), headers = gameHeaders(APP.base, csp);
const icons = masters(APP.glyph, null);
const png = (w, h) => { const b = Buffer.alloc(24); b.write('\x89PNG', 0, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; }; // stand-ins for the PNGs a browser draws from the masters
const served = {
	'index.html': Buffer.from(html), 'manifest.webmanifest': Buffer.from(manifest(APP)), _headers: Buffer.from(headers),
	...Object.fromEntries(Object.entries(icons).map(([f, svg]) => [f, Buffer.from(svg)])),
	'apple-touch-icon.png': png(180, 180), 'apple-touch-icon-512.png': png(512, 512), 'icon-192.png': png(192, 192), 'icon-512.png': png(512, 512), 'icon-512-maskable.png': png(512, 512), 'og.png': png(1200, 630),
	...gameAssets(),
};
const text = (b) => b.toString('utf8');

for (const [t, fn] of kitConformance({ html, source: own('pebbles.js'), css: own('pebbles.css') })) test(`an outsider's game: ${t}`, fn);
for (const [t, fn] of appStandard(APP, { html, manifest: manifest(APP), published: (f) => served[f] ?? null, headers })) test(`an outsider's App: ${t}`, fn);

test('nothing an outsider\'s App serves names Altimist, and its page loads nothing from outside its own path', () => {
	const ours = [html, manifest(APP), headers, ...Object.values(icons), cardHtml(APP), head(APP), text(served['3d/board3d.js'])];
	for (const t of ours) assert.ok(!/altimist/i.test(t.replace(/@altimist\/(app-kit|game-room)/g, '')), 'it names Altimist');
	assert.ok(!/https?:\/\//.test(html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), 'the page names no address outside its own origin');
	assert.match(csp, /^default-src 'none'; script-src 'self' 'sha256-/);
	assert.match(swVersion(Object.values(served)), /^[0-9a-f]{16}$/);
});
