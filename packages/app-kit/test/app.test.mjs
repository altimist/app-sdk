// The App's head, manifest, link card and icons (app.mjs, icons.mjs) and the App SDK's page rules (conformance.mjs appStandard) for ONE App, against the fixture
// (test/fixture/app.mjs): its head, manifest and link card come from its own data; its icons are the standard drawings of its glyph, with or without a maker's mark; and
// appStandard passes for its built page and goes red when a part is missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { head, manifest, cardHtml, title } from '../app.mjs';
import { climb, stack, hallmark, glyphSvg, masters, markFrom, NEUTRAL } from '../icons.mjs';
import { buildGamePage } from '../build.mjs';
import { gameCsp, gameHeaders } from '../csp.mjs';
import { appStandard } from '../conformance.mjs';
import { APP, LOOK, MAKER, MARK_FILE } from './fixture/app.mjs';

const script = readFileSync(new URL('./fixture/pebbles.js', import.meta.url), 'utf8');
const html = buildGamePage({ app: APP, store: 'pebbles', script, style: '' });
const png = (w, h) => { const b = Buffer.alloc(24); b.write('\x89PNG', 0, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const SIZES = { 'apple-touch-icon.png': [180, 180], 'apple-touch-icon-512.png': [512, 512], 'icon-192.png': [192, 192], 'icon-512.png': [512, 512], 'icon-512-maskable.png': [512, 512], 'og.png': [1200, 630] };
const site = { ...Object.fromEntries(Object.entries(SIZES).map(([f, [w, h]]) => [f, png(w, h)])), 'manifest.webmanifest': Buffer.from(manifest(APP)) };
const files = (o = {}) => ({ html, manifest: manifest(APP), published: (name) => site[name] ?? null, headers: `/other/\n  X: y\n\n${gameHeaders(APP.base, gameCsp(html))}`, ...o });
const M = markFrom(MARK_FILE);

for (const [t, fn] of appStandard(APP, files())) test(`the fixture App: ${t}`, fn);

test('appStandard passes for an App with a maker and a look, when it serves the look\'s files, and goes red when it does not', () => {
	const app = { ...APP, maker: MAKER }, page = buildGamePage({ app, store: 'pebbles', script, style: '', look: LOOK });
	const own = { ...site, 'manifest.webmanifest': Buffer.from(manifest(app)), 'fonts/stonecraft-sans.woff2': Buffer.from('font') };
	const f = (o = {}) => ({ html: page, manifest: manifest(app), published: (n) => own[n] ?? null, headers: gameHeaders(app.base, gameCsp(page)), mark: LOOK.mark, ...o });
	for (const [t, fn] of appStandard(app, f())) assert.doesNotThrow(fn, t);
	const red = (o, part) => { const c = appStandard(app, f(o)).find(([t]) => t.includes(part)); assert.throws(c[1], undefined, part); };
	red({ published: (n) => (n.startsWith('fonts/') ? null : own[n] ?? null) }, 'every file its page names'); // a look naming fonts it does not serve
	red({ mark: '<svg class="kit-lockup-mark">another</svg>' }, 'head');
});

test('appStandard goes red when a part is missing', () => {
	const red = (f, part) => { const c = appStandard(APP, f).find(([t]) => t.includes(part)); assert.throws(c[1], undefined, part); };
	red(files({ html: html.replace(head(APP), '') }), 'head');
	red(files({ html: html.replace('id="share"', 'id="nope"') }), 'head');
	red(files({ manifest: '{}' }), 'manifest');
	red(files({ published: (name) => (name === 'og.png' ? png(600, 315) : site[name] ?? null) }), 'published at their sizes');
	red(files({ published: (name) => (name === 'icon-192.png' ? null : site[name] ?? null) }), 'published at their sizes');
	red(files({ headers: gameHeaders(APP.base, 'default-src \'none\'') }), 'policy');
	red(files({ published: (name) => (name === 'manifest.webmanifest' ? null : site[name] ?? null) }), 'every file its page names');
});

test('head, manifest and link card come from the App\'s own data and its base path; with no maker the title is its name, with one it leads', () => {
	const h = head(APP);
	assert.ok(h.includes('<title>Pebbles</title>') && h.includes('<meta property="og:site_name" content="Pebbles">') && h.includes(`content="${APP.description}"`));
	assert.ok(h.includes('<meta property="og:image" content="/pebbles/og.png">') && h.includes('<link rel="manifest" href="/pebbles/manifest.webmanifest">'));
	assert.ok(h.includes(`the Pebbles mark beside ${APP.picture}`));
	const m = JSON.parse(manifest(APP));
	assert.deepEqual([m.name, m.short_name, m.id, m.start_url, m.scope, m.background_color], ['Pebbles', 'Pebbles', '/pebbles/', '/pebbles/', '/pebbles/', APP.bg]);
	assert.deepEqual(m.icons.map((i) => i.purpose), ['any', 'any', 'maskable'], 'any and maskable are separate images');
	const made = { ...APP, maker: MAKER };
	assert.equal(title(made), 'Stonecraft Pebbles');
	assert.ok(head(made).includes('<title>Stonecraft Pebbles</title>') && head(made).includes('<meta property="og:site_name" content="Stonecraft">'));
	assert.equal(JSON.parse(manifest(made)).name, 'Stonecraft Pebbles');
	const card = cardHtml(APP);
	assert.ok(card.includes('<h1>Pebbles</h1>') && card.includes('One pebble &nbsp;·&nbsp; Nine squares') && !card.includes('class="eyebrow"') && !card.includes('@font-face'));
	assert.ok(card.includes('<span class="pebble"></span>') && card.includes(glyphSvg(APP.glyph, 'glyph')) && card.includes(`background: ${NEUTRAL.ground}`), 'its own picture and glyph, on the neutral ground');
	const branded = cardHtml(made, { mark: MARK_FILE, palette: { ground: '#101820' }, css: '.x { font-family: "Stonecraft Sans"; }' });
	assert.ok(branded.includes('<svg class="mark" xmlns=') && !branded.includes('<title>') && !branded.includes('aria-label="Stonecraft"'), 'the maker\'s mark, its title and label taken out');
	assert.ok(branded.includes('<p class="eyebrow">Stonecraft</p>') && branded.includes('background: #101820') && branded.includes('"Stonecraft Sans"'));
});

test('its icons are the standard drawings of its glyph: with a mark, the mark once in the climb and the stack and none in the hallmark; with none, the glyph alone', () => {
	for (const svg of [climb(APP.glyph, M).svg, stack(APP.glyph, M).svg, stack(APP.glyph, M, 0.95).svg]) assert.equal(svg.split(`d="${M.d}" fill="${NEUTRAL.mark}"`).length - 1, 1);
	assert.ok(!hallmark(APP.glyph).svg.includes(M.d));
	assert.deepEqual(Object.keys(masters(APP.glyph, M)), ['climb.svg', 'stack.svg', 'stack-maskable.svg', 'favicon.svg']);
	assert.equal(masters(APP.glyph, M)['favicon.svg'], hallmark(APP.glyph).svg);
	assert.equal(climb(APP.glyph, null).svg, hallmark(APP.glyph).svg, 'no mark: the climb is the glyph alone');
	assert.equal(stack(APP.glyph, null).svg, hallmark(APP.glyph).svg, 'and so is the stack');
	assert.ok(stack(APP.glyph, null, 0.95).svg.includes('scale(0.95)'), 'the maskable one is scaled in');
	assert.ok(climb(APP.glyph, M, { ground: '#101820', halo: '#8090a0' }).svg.includes('<rect width="1024" height="1024" fill="#101820"/>') && climb(APP.glyph, M, { halo: '#8090a0' }).svg.includes('radialGradient'), 'the palette is the App\'s');
	assert.ok(!climb(APP.glyph, M).svg.includes('radialGradient'), 'no halo by default');
	assert.deepEqual([M.w, M.h], [30, 40]);
	assert.throws(() => markFrom('<svg><path d="M0 0"/></svg>'), /viewBox/);
	assert.ok(html.includes(encodeURIComponent(hallmark(APP.glyph).svg.trim())), 'the page\'s tab icon is the hallmark');
});
