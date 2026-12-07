// The kit's own checks, against a fixture game (test/fixture/: Pebbles), so they need no real game: the kit's conformance passes for a game built the way every game is, and goes
// red when a game breaks the seam; the kit makes no request but the device pass and keeps 3D on unless switched off; its adapter is the one README.md documents; three.js is the
// release named in vendor/three/README.md; the policy and the served files a game gets; a page built with no look is complete, and a look is placed where it can redefine the theme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { buildGamePage, gameAssets, swVersion, kitPath } from '../build.mjs';
import { gameCsp, gameHeaders } from '../csp.mjs';
import { kitConformance, adapterFields, OPTIONAL_FIELDS, KIT, KIT_CSS, THEME_CSS } from '../conformance.mjs';
import { hallmark, NEUTRAL } from '../icons.mjs';
import { APP, LOOK, MAKER } from './fixture/app.mjs';

// Every colour CSS can write, other than a variable: hex, the colour functions, and the named colours (transparent, currentColor and inherit are not colours of its own).
const NAMED = 'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(' ');
const declarations = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|[;{])\s*([a-z-]+)\s*:\s*([^;{}]+)/gi)].map((m) => [m[1].toLowerCase(), m[2].trim()]).filter(([p]) => !p.startsWith('--'));
function ownColours(css) {
	const out = [];
	for (const [p, v] of declarations(css)) {
		const bare = v.replace(/\brgba?\(\s*var\(--[a-z0-9-]+\)\s*(\/\s*[\d.]+\s*)?\)/gi, ' ').replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, ' ').replace(/url\([^)]*\)/g, ' ');
		if (/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(bare) || bare.toLowerCase().split(/[^a-z]+/).some((w) => NAMED.includes(w))) out.push(`${p}: ${v}`);
	}
	return out;
}
function ownFonts(css) {
	return declarations(css).filter(([p, v]) => (p === 'font-family' && !/^(inherit|var\(--font-[a-z-]+\))$/.test(v)) || (p === 'font' && v !== 'inherit' && !/^[^,"']*var\(--font-[a-z-]+\)$/.test(v.replace(/\b(clamp|calc|min|max)\([^()]*\)/g, 'N')))).map(([p, v]) => `${p}: ${v}`);
}
const fixture = (f) => readFileSync(new URL(`./fixture/${f}`, import.meta.url), 'utf8');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
// the TypeScript compiler of whatever repo the kit sits in (its tests use it to type-check a built page)
const tsc = (() => { try { return join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin', 'tsc'); } catch { return null; } })();
const build = (o = {}) => buildGamePage({ app: APP, store: 'pebbles', script: fixture('pebbles.js'), style: fixture('pebbles.css'), welcome: 'Move the pebble.', ...o });
const game = { html: build(), source: fixture('pebbles.js'), css: fixture('pebbles.css'), tsc };

for (const [title, fn] of kitConformance(game)) test(`the fixture game: ${title}`, fn);

test('the TypeScript compiler was found, so the name check above ran', () => assert.ok(tsc, 'typescript is not installed where the kit can find it'));

const red = (g, part) => { const check = kitConformance(g).find(([t]) => t.includes(part)); assert.ok(check, part); assert.throws(check[1], undefined, `"${part}" did not go red`); };
test('conformance goes red when a game breaks the seam', () => {
	const kitLine = KIT.split('\n').map((l) => l.trim()).find((l) => l.length >= 80 && !l.startsWith('//') && !l.startsWith('/*'));
	red({ ...game, source: game.source + '\n' + kitLine }, 'no line of the kit');
	red({ ...game, source: game.source + '\nfunction ensureDevice() {}' }, 'declares none of the names');
	red({ ...game, source: game.source.replace('installNote:', 'note:') }, 'whole adapter');
	red({ ...game, source: game.source.replace('online: null,', 'online: {},') }, 'whole adapter');
	red({ ...game, source: game.source.replace('const { tock, on3d } = K;', 'const { tock, on3d, nothing } = K;') }, 'takes from the kit');
	red({ ...game, html: game.html.replace('id="three"', 'id="three" hidden') }, '3D switch');
	red({ ...game, css: game.css + '\n.kit-toast { color: red; }' }, 'own styles');
	red({ ...game, html: game.html.replace('<style>', '<style></style><style>') }, 'built on the kit');
	red({ ...game, html: game.html.replace(THEME_CSS.split('\n')[0], '') }, 'built on the kit');
	if (tsc) red({ ...game, html: game.html.replace('const { tock, on3d } = K;', 'const { tock, on3d } = K; notDeclaredAnywhere();') }, 'no name is used');
});

test('the page is the one template, with the App\'s name, welcome line, store and base filled in, and nothing left unfilled', () => {
	const html = game.html;
	assert.ok(html.includes('aria-label="Pebbles. Tap to start."') && html.includes('<p class="kit-welcome-line">Move the pebble.</p>'));
	assert.ok(html.includes('localStorage.getItem("pebbles-theme")'));
	assert.ok(html.includes('<meta name="theme-color" content="#202020">'), 'the browser bar starts at the App\'s own background');
	assert.ok(!/\{\{[A-Z_]+\}\}/.test(html));
	assert.throws(() => build({ script: '</script>' }), /closing tag/);
	assert.throws(() => build({ store: 'a"b' }), /store must be/);
	const odd = build({ app: { ...APP, name: 'Pe<b>bles & "co"', maker: 'A<i>' }, welcome: 'Move <the> pebble.' });
	assert.ok(odd.includes('<p class="kit-welcome-name">Pe&lt;b&gt;bles &amp; &quot;co&quot;</p>') && odd.includes('<p class="kit-welcome-brand">A&lt;i&gt;</p>') && odd.includes('Move &lt;the&gt; pebble.'), 'the name, the maker and the welcome line are escaped');
	assert.ok(!/<b>|<i>|<the>/.test(odd.slice(0, odd.indexOf('<script type="module">'))), 'no markup from the App\'s words reaches the page');
});

test('with no look, the page is complete on the kit\'s neutral theme: no maker, no mark, its lockup the glyph alone, system fonts and no font file', () => {
	const html = game.html;
	assert.ok(html.includes('<div class="kit-lockup" role="img" aria-label="Pebbles"><svg class="kit-lockup-glyph"'), 'the lockup is the App\'s glyph alone');
	const body = html.slice(html.indexOf('<body>'), html.indexOf('<script type="module">'));
	assert.ok(!body.includes('kit-lockup-rule') && !body.includes('kit-welcome-brand') && !body.includes('kit-lockup-mark'), 'no mark, no rule, no maker line');
	assert.ok(!html.includes('@font-face') && !/url\(/.test(html.replace(/url\(#|url\("data:/g, '')), 'no font and no file named in the styles');
	assert.ok(html.includes('--font-head: system-ui,'), 'system fonts');
	for (const v of new Set([...KIT_CSS.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]))) { // a variable read with a fallback of its own (var(--x, …)) needs no definition
		const set = THEME_CSS.includes(`${v}:`) || KIT_CSS.includes(`${v}:`) || ['--surface', '--settings-w'].includes(v); // --settings-w is set by kit.js; --surface is read unset (border-color falls back to the text colour)
		assert.ok(set, `kit.css reads ${v}, which neither the theme nor kit.css defines`);
	}
	assert.deepEqual(ownColours(KIT_CSS), [], 'kit.css has no colour of its own: every colour is a variable of the theme');
	assert.deepEqual(ownFonts(KIT_CSS), [], 'kit.css names no font of its own: every font is var(--font-*) or inherited');
});

test('the colour and font checks over kit.css see a colour in any notation and a font named outright', () => {
	for (const c of ['#123456', '#abc', 'rgb(1 2 3)', 'rgba(1, 2, 3, .5)', 'hsl(210 40% 30%)', 'hsla(210, 40%, 30%, .5)', 'oklch(0.5 0.1 200)', 'lab(50% 20 30)', 'color(display-p3 1 0 0)', 'navy', 'Tomato'])
		assert.equal(ownColours(`.x { border: 1px solid ${c}; }`).length, 1, c);
	assert.deepEqual(ownColours('.x { color: var(--tx); background: transparent; border-color: currentColor; fill: inherit; box-shadow: 0 0 2px rgb(var(--kit-shade) / 0.4); }'), []);
	assert.equal(ownColours('.x { box-shadow: 0 0 2px rgb(var(--kit-shade) / 0.4), 0 0 1px rgb(1 2 3); }').length, 1, 'a channel variable beside a colour of its own');
	for (const f of ['.x { font-family: "Foo Sans"; }', '.x { font: 500 14px Foo, sans-serif; }', '.x { font-family: var(--font-head), "Foo"; }']) assert.equal(ownFonts(f).length, 1, f);
	assert.deepEqual(ownFonts('.x { font: inherit; font-family: var(--font-serif); font: 500 14px var(--font-head); font-weight: 500; font-size: 2px; }'), []);
});

test('a look is placed after the theme and before the shell, its {{APP_BASE}} filled in, its mark drawn left of the glyph with the rule, and the maker named', () => {
	const html = build({ app: { ...APP, maker: MAKER }, look: LOOK });
	const at = (s) => html.indexOf(s);
	assert.ok(at(THEME_CSS.split('\n')[0]) < at('@font-face { font-family: "Stonecraft Sans"') && at('@font-face { font-family: "Stonecraft Sans"') < at(KIT_CSS.split('\n')[0]), 'theme, then the look, then the shell');
	assert.ok(html.includes('url("/pebbles/fonts/stonecraft-sans.woff2")'), 'the look\'s files are under the App\'s own path');
	assert.ok(html.includes(`${LOOK.mark}<span class="kit-lockup-rule"></span><svg class="kit-lockup-glyph"`), 'mark | rule | glyph');
	assert.ok(html.includes('<p class="kit-welcome-brand">Stonecraft</p>') && html.includes('aria-label="Stonecraft Pebbles. Tap to start."') && html.includes('<title>Stonecraft Pebbles</title>'));
	assert.throws(() => build({ look: { mark: '<svg class="shield"></svg>' } }), /kit-lockup-mark/);
	assert.throws(() => build({ look: { mark: '<svg class="kit-lockup-mark"><path style="fill:red"/></svg>' } }), /inline style/);
	for (const [title, fn] of kitConformance({ ...game, html })) assert.doesNotThrow(fn, title);
});

test('the tab icon is the hallmark in the neutral palette, or in the look\'s own palette', () => {
	const icon = (html) => decodeURIComponent(/<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,([^"]+)">/.exec(html)[1]);
	assert.equal(icon(game.html), hallmark(APP.glyph).svg.trim(), 'with no look: the neutral hallmark');
	const palette = { ground: '#13579b', ink: '#fdb975', halo: '#2468ac' };
	const own = icon(build({ look: { palette } }));
	assert.equal(own, hallmark(APP.glyph, palette).svg.trim(), 'with a palette: the hallmark in its colours');
	assert.ok(own.includes('fill="#13579b"') && own.includes('fill="#fdb975"') && own.includes('stop-color="#2468ac"'), 'its ground, ink and halo');
	assert.ok(!own.includes(NEUTRAL.ground) && !own.includes(NEUTRAL.ink), 'and none of the neutral ones');
	assert.equal(icon(build({ look: { palette: { ink: '#fdb975' } } })), hallmark(APP.glyph, { ink: '#fdb975' }).svg.trim(), 'any subset: the rest neutral');
	assert.equal(icon(build({ look: { palette: { ink: '#abc', halo: null } } })), hallmark(APP.glyph, { ink: '#abc', halo: null }).svg.trim(), '#rgb, and halo null for none');
	for (const palette of [{ ground: '"><script>alert(1)</script>' }, { ink: '#fff"/><image href="https://example.com/x.png"/>' }, { ink: undefined }, { ground: null }, { ground: 'not-a-colour' }, { ground: 12 }, { ground: '#12345' }, { mark: '#123456' }]) {
		assert.throws(() => build({ look: { palette } }), /look\.palette\./, JSON.stringify(palette) ?? String(palette));
	}
});

test('the kit makes no request of its own but play by code: the only fetch is the device pass', () => {
	assert.equal(KIT.split('fetch(').length - 1, 1);
	assert.ok(/fetch\(`\$\{API\}\/device`/.test(KIT));
	assert.ok(!/XMLHttpRequest|sendBeacon|navigator\.geolocation/.test(KIT));
});

test('the kit keeps 3D on unless switched off, and its shell styles the shared cards', () => {
	assert.ok(/S\.three = v !== "off" && v !== "unsupported"/.test(KIT), 'the kit no longer leaves 3D on by default');
	for (const shell of ['.kit-end-card', '.kit-tool', '.kit-settings', '.kit-welcome', '.kit-setup-card', '.kit-toast']) assert.ok(KIT_CSS.includes(shell), `the kit's shell has ${shell}`);
});

test('the adapter is the one README.md documents: every field the kit reads is named there, and the optional ones are marked', () => {
	const used = adapterFields();
	assert.ok(used.length >= 12, `the adapter's fields were found (${used.length})`);
	for (const key of used) assert.ok(readme.includes('`' + key + '`'), `README.md does not document the adapter's ${key}`);
	for (const key of OPTIONAL_FIELDS) assert.ok(new RegExp('`' + key + '`[^\\n]*optional').test(readme), `README.md does not say ${key} is optional`);
});

test("three.js is the 0.186.1 release, copied in unchanged but for OrbitControls' one import (vendor/three/README.md), with its MIT licence kept and named in NOTICE", () => {
	const file = (f) => readFileSync(kitPath(`./vendor/three/${f}`));
	const sha = (b) => createHash('sha256').update(b).digest('hex');
	assert.equal(sha(file('three.core.js')), '9edde002b066a9a05676a6127f67735b62baf399bdea529f2f7e31657da769e6');
	assert.equal(sha(file('three.module.js')), '9052042d676cb0fdc1ddfefe193053f34b7ac0513a616fdac4535d49987812ea');
	const release = file('OrbitControls.js').toString('utf8').split('\n').slice(2).join('\n').replace("} from './three.module.js';", "} from 'three';");
	assert.equal(sha(release), '3d79d07ecb686b4e5d93232eedab255331c1beef711e13164eaa1f68655a5f2b', 'OrbitControls: only its import of three changed');
	assert.match(file('LICENSE').toString('utf8'), /^The MIT License\n\nCopyright © 2010-2026 three\.js authors\n/);
	const notice = readFileSync(kitPath('./NOTICE'), 'utf8');
	assert.ok(/three\.js 0\.186\.1/.test(notice) && /MIT License: see vendor\/three\/LICENSE/.test(notice) && /Apache License, Version 2\.0/.test(notice));
	const pkg = JSON.parse(readFileSync(kitPath('./package.json'), 'utf8'));
	assert.ok(pkg.files.includes('NOTICE') && pkg.files.includes('vendor'), 'NOTICE and the vendored licence are packed');
});

test('a game page\'s policy: its two scripts and its stylesheet by hash, its own files, its worker and manifest, the silent sound; and its headers block', () => {
	const csp = gameCsp(game.html);
	assert.match(csp, /^default-src 'none'; script-src 'self' 'sha256-[^']+' 'sha256-[^']+'; style-src 'sha256-[^']+'; img-src data: 'self'; font-src 'self'; connect-src 'self';/);
	assert.ok(csp.endsWith("; worker-src 'self'; manifest-src 'self'; media-src data:"));
	assert.throws(() => gameCsp(game.html.replace('<script>', '<script></script><script>')), /inline scripts/);
	assert.notEqual(gameCsp(build({ look: LOOK })), csp, 'a look changes the stylesheet, so the policy');
	const block = gameHeaders('/pebbles/', csp);
	assert.ok(block.startsWith('/pebbles/*\n  X-Robots-Tag: noindex'));
	assert.ok(block.includes(`\n/pebbles/\n  Content-Security-Policy: ${csp}\n`));
	assert.ok(block.endsWith("\n/pebbles/sw.js\n  Cache-Control: no-cache\n  Content-Security-Policy: default-src 'none'; connect-src 'self'\n"));
});

test('the files a game serves beside its page: three.js, then the 3D board unless it has none; no font; the worker\'s version changes with any of them', () => {
	const all = gameAssets(), noBoard = gameAssets({ board: false });
	assert.deepEqual(Object.keys(all), ['3d/three.core.js', '3d/three.module.js', '3d/OrbitControls.js', '3d/board3d.js']);
	assert.deepEqual(Object.keys(noBoard), ['3d/three.core.js', '3d/three.module.js', '3d/OrbitControls.js']);
	assert.deepEqual(all['3d/board3d.js'], readFileSync(kitPath('./kit/board3d.mjs')));
	const seen = []; gameAssets({ read: (f) => (seen.push(String(f)), Buffer.from('x')) });
	assert.equal(seen.length, 4, 'every file is read through `read`');
	const v = swVersion(Object.values(all));
	assert.match(v, /^[0-9a-f]{16}$/);
	assert.notEqual(swVersion([...Object.values(all), Buffer.from('x')]), v);
	const files = readdirSync(kitPath('.'), { recursive: true }).map(String);
	assert.deepEqual(files.filter((f) => /\.(woff2?|ttf|otf|eot)$/i.test(f)), [], 'no font file in the package');
});
