// The kit's checks, for ONE game (README.md, "Checking a game"): kitConformance, the seam (the game is built on the one kit, carries no second copy of it, hands it the adapter the
// kit reads, and uses only what the kit returns); and appStandard, the App SDK's page rules for any App (SDK.md section 8 and REFERENCE.md section 5: head, icons, lockup, manifest,
// link card, policy, and nothing loaded from its own path that it does not serve). Each check is a [title, fn] pair that throws (node:assert) when it fails, so a game's own test
// file registers them with its runner:  for (const [t, fn] of kitConformance(game)) test(`${game.name}: ${t}`, fn);
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { head, manifest } from './app.mjs';
import { kitPath } from './build.mjs';

export const KIT = readFileSync(kitPath('./kit/kit.js'), 'utf8');
export const KIT_CSS = readFileSync(kitPath('./kit/kit.css'), 'utf8');
export const THEME_CSS = readFileSync(kitPath('./kit/theme.css'), 'utf8');
const count = (text, part) => text.split(part).length - 1;

/** The names the kit declares (at its module level and inside create), less the plain ones a game may reasonably use for something else. */
export function kitOwnedNames() {
	const owned = new Set([...KIT.matchAll(/^\t{0,2}(?:async )?function (\w+)\(/gm)].map((m) => m[1]).concat([...KIT.matchAll(/^\t{0,2}const (\w+) = /gm)].map((m) => m[1])));
	for (const own of ['a', 'S', 'app', 'root', 'store', 'T', 'o', 'f', 'r', 'p', 'b', 't', 'g', 'e', 's', 'i', 'k', 'w', 'x', 'm', 'n', 'd', 'c', 'h', 'l', 'u', 'v', 'y', 'z']) owned.delete(own);
	for (const local of ['T', 'THREE_KEY', 'SHARE', 'SOUND_KEY', 'THEME_KEY', 'closed', 'hit', 'save', 'all', 'id', 'name', 'record', 'API']) owned.delete(local); // create's own locals
	return owned;
}
/** The adapter fields the kit reads (`a.x`), and those a game may leave out. */
export const adapterFields = () => [...new Set([...KIT.matchAll(/\ba\.(\w+)/g)].map((m) => m[1]))];
export const OPTIONAL_FIELDS = new Set(['onSoundOff', 'onSoundChange']);
/** What Kit returns, and what Kit.create returns. */
export function kitReturns() {
	const statics = new Set(/\nreturn \{ ([^}]+) \};\n\}\)\(\);/.exec(KIT)[1].split(',').map((x) => x.trim()));
	const created = new Set(/\n\treturn \{\n([\s\S]*?)\n\t\};\n\}\n/.exec(KIT)[1].split(/[\n,]/).map((x) => x.trim().replace(/:.*$/, '')).filter(Boolean));
	return { statics, created };
}

// A copy of the kit's code with its names changed and its lines indented differently is still a copy: compare the code as a stream of tokens, names, strings and numbers made alike.
const KEYWORDS = /^(function|const|let|var|return|if|else|for|of|in|try|catch|new|await|async|typeof|throw|null|true|false|this|break|continue|switch|case|default)$/;
const NOISE = /(`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g; // left to right: one regex whose alternatives are the strings, `/* */` and `//`, so whichever starts first wins (a "//" or "/*" inside a string is not a comment); a string is one word, a comment is nothing
const tokens = (text) => (text.replace(NOISE, (m, str) => (str ? ' S ' : ' ')).replace(/\b\d[\w.]*/g, ' N ').match(/[A-Za-z_$][\w$]*|[^\s\w$]/g) || []).map((x) => (/^[A-Za-z_$]/.test(x) && !KEYWORDS.test(x) ? 'I' : x));
export const SHINGLE = 40, ALLOWED = 8; // the games and the kit share 3 runs of 40 tokens by the plainness of the language (a try/catch round a storage call); a copied function shares dozens
const shingles = (text) => { const t = tokens(text), out = new Set(); for (let i = 0; i + SHINGLE <= t.length; i++) out.add(t.slice(i, i + SHINGLE).join(' ')); return out; };
export const sharedWithKit = (text) => { const k = shingles(KIT); return [...shingles(text)].filter((x) => k.has(x)).length; };

/** The "Cannot find name" errors of each page's built module script, type-checked as plain JavaScript by `tsc` (a path to the TypeScript compiler). A name that moved into the kit but is still
 *  used bare throws at run time, inside a try that hides it. */
export function undeclaredNames(htmls, tsc) {
	const dir = mkdtempSync(join(tmpdir(), 'kit-names-'));
	try {
		const files = htmls.map((html, i) => { const f = join(dir, `page${i}.js`); writeFileSync(f, /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1]); return f; });
		let out = '';
		try { execFileSync(tsc, ['--ignoreConfig', '--allowJs', '--checkJs', '--noEmit', '--target', 'es2022', '--lib', 'es2022,dom,dom.iterable', '--module', 'esnext', '--skipLibCheck', '--types', '', '--pretty', 'false', ...files], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
		return out.split('\n').filter((l) => /error TS2304: Cannot find name/.test(l)).map((l) => l.replace(/^.*[\\/]/, ''));
	} finally { rmSync(dir, { recursive: true, force: true }); }
}

/** The kit's checks for one game. `game`: { name, html (the built page), source (the game's own page script), css (its own stylesheet), tsc (path to the TypeScript compiler; omit to skip the
 *  name check) }. A game with no play by code passes `online: null` to the kit, and is then not asked for the online adapter. */
export function kitConformance({ html, source, css, tsc }) {
	const block = () => source.slice(source.indexOf('Kit.create({'), source.indexOf('});', source.indexOf('Kit.create({')));
	const checks = [
		['built on the kit: one inline module script that holds the kit once and starts it once, one stylesheet that holds the kit\'s shell once, its theme with it', () => {
			assert.equal(count(html, '<script type="module">'), 1, 'one module script');
			assert.equal(count(html, '<style>'), 1, 'one stylesheet');
			assert.equal(count(html, 'const Kit = (() => {'), 1, 'the kit, once');
			assert.equal(count(html, '= Kit.create({'), 1, 'the kit is started once');
			assert.ok(html.indexOf('const Kit = (() => {') < html.indexOf('= Kit.create({'), 'the kit is defined before it is started');
			assert.equal(count(html, KIT_CSS.split('\n')[0]), 1, 'the kit\'s shell styles, once');
			assert.equal(count(html, THEME_CSS.split('\n')[0]), 1, 'the kit\'s neutral theme, once');
			assert.ok(html.indexOf(THEME_CSS.split('\n')[0]) < html.indexOf(KIT_CSS.split('\n')[0]), 'the theme comes before the shell, so a look between them can redefine it');
		}],
		['no line of the kit\'s code (80 characters or more) is also in the game\'s own source', () => {
			const lines = new Set(KIT.split('\n').map((l) => l.trim()).filter((l) => l.length >= 80 && !l.startsWith('//') && !l.startsWith('/*')));
			assert.deepEqual(source.split('\n').map((l) => l.trim()).filter((l) => lines.has(l)), [], 'it repeats the kit\'s code');
		}],
		['the game declares none of the names the kit owns', () => {
			const owned = kitOwnedNames();
			assert.ok(owned.size > 25, `the kit's names were found (${owned.size})`);
			const redeclared = [...owned].filter((n) => new RegExp(`^(?:async )?function ${n}\\(|^const ${n} = |^let ${n}\\b`, 'm').test(source));
			assert.deepEqual(redeclared, [], `it declares again: ${redeclared.join(', ')}`);
		}],
		[`no renamed or re-indented copy of the kit: at most ${ALLOWED} runs of ${SHINGLE} tokens shared with it, names aside`, () => {
			assert.ok(sharedWithKit(source) <= ALLOWED, `it shares ${sharedWithKit(source)} runs of ${SHINGLE} tokens with the kit`);
		}],
		['the copy check sees a copy: the kit\'s connect and onmessage, renamed and indented, appended to the game, is found', () => {
			const connect = KIT.slice(KIT.indexOf('function connect(code) {'), KIT.indexOf('function retrySoon()')).replace(/\bsock\b/g, 'conn').replace(/\bopened\b/g, 'wasOpen').replace(/\bpingTimer\b/g, 'beat').replace(/\n/g, '\n\t\t');
			assert.ok(connect.length > 800);
			assert.ok(sharedWithKit(source + '\n' + connect) > ALLOWED, 'the copy went unseen');
		}],
		['the game hands the kit its whole adapter: every field the kit reads, the 3D adapter, and the online one unless it has no play by code', () => {
			const used = adapterFields(), b = block();
			assert.ok(used.length >= 12, `the adapter's fields were found (${used.length})`);
			for (const key of used) if (!OPTIONAL_FIELDS.has(key)) assert.ok(new RegExp(`\\b${key}\\b`).test(b), `it gives no ${key}`);
			for (const key of ['module', 'handle', 'state', 'onTap', 'onHold']) assert.ok(new RegExp(`\\b${key}\\b`).test(b), `its 3D adapter gives no ${key}`);
			if (!/\bonline:\s*null\b/.test(b)) for (const key of ['onFrame', 'onClosed']) assert.ok(new RegExp(`\\b${key}\\b`).test(b), `its online adapter gives no ${key}`);
		}],
		['everything the game takes from the kit is there: each Kit.x and each K.x it uses is something the kit returns', () => {
			const { statics, created } = kitReturns();
			assert.ok(statics.size > 6 && created.size > 30, `the kit's returned names were found (${statics.size}, ${created.size})`);
			const fromKit = [...new Set([...source.matchAll(/\bKit\.(\w+)/g)].map((m) => m[1]))], fromK = [...new Set([...source.matchAll(/(?<![A-Za-z])K\.(\w+)/g)].map((m) => m[1]))];
			assert.deepEqual(fromKit.filter((n) => !statics.has(n)), [], 'it uses Kit.x that Kit does not return');
			assert.deepEqual(fromK.filter((n) => !created.has(n)), [], 'it uses K.x that Kit.create does not return');
			const taken = /\nconst \{ ([^}]+) \} = K;/.exec(source)[1].split(',').map((x) => x.trim());
			assert.deepEqual(taken.filter((n) => !created.has(n)), [], 'it takes from K what Kit.create does not return');
			const fromStatic = /\nconst \{ ([^}]+) \} = Kit;/.exec(source)[1].split(',').map((x) => x.trim());
			assert.deepEqual(fromStatic.filter((n) => !statics.has(n)), [], 'it takes from Kit what Kit does not return');
		}],
		['the page declares the kit\'s 3D switch: a visible, enabled button (the kit\'s 3D rule)', () => {
			const tag = (html.match(/<button\b[^>]*>/g) || []).find((t) => /\bid="three"/.test(t));
			assert.ok(tag, 'no 3D switch (id="three") in the page');
			assert.ok(/\bdata-act="three"/.test(tag), 'the 3D switch has no data-act="three"');
			assert.ok(!/\bhidden\b|\bdisabled\b|display:\s*none/.test(tag), 'the 3D switch is hidden or disabled');
		}],
		['the game keeps only its own styles: its stylesheet restyles none of the kit\'s cards, tool bar, top bar, welcome or toast', () => {
			for (const shell of ['.kit-end-card', '.kit-tool {', '.kit-welcome {', '.kit-setup-card {', '.kit-toast {', '.kit-topbar {']) assert.ok(!css.includes(shell), `its CSS restyles the shell: ${shell}`);
		}],
	];
	if (tsc) checks.push(['no name is used that nothing declares: the built module script type-checks with no "Cannot find name"', () => assert.deepEqual(undeclaredNames([html], tsc), [])]);
	return checks;
}

/** The App SDK's page rules for one App's built page and files. `app`: its data (app.mjs); `files`: { html (the built page), manifest (the text the App keeps as its
 *  manifest.webmanifest), published(name) (the bytes of a file the App serves under its base, or null), headers (its _headers text), mark (optional: the maker's mark the page
 *  was built with, buildGamePage({ look: { mark } })) }. */
export function appStandard(app, { html, manifest: kept, published, headers, mark = null }) {
	const pngSize = (name) => { const b = published(name); assert.ok(b, `${app.base}${name} is published`); assert.equal(b.toString('latin1', 1, 4), 'PNG', name); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
	return [
		['its page carries the head from its data, its icons and its lockup (its own glyph, and its maker\'s mark if it has one), and Share and +', () => {
			assert.ok(html.includes(head(app)), 'the page carries head(app) ({{APP_HEAD}})');
			assert.ok(html.includes('<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,'), 'the hallmark favicon ({{FAVICON}})');
			assert.ok(html.includes(`<link rel="apple-touch-icon" href="${app.base}apple-touch-icon.png">`), 'the climb for the Home Screen');
			for (const p of app.glyph.paths) assert.ok(html.includes(`d="${p.d}"`), 'the lockup draws the App\'s own glyph');
			if (mark) assert.ok(html.includes(mark), 'the lockup has the maker\'s mark it was built with');
			assert.ok(html.includes('id="share"') && html.includes('id="install"'), 'Share and + are in the page');
		}],
		['its manifest is manifest(app), kept and published', () => {
			assert.equal(kept, manifest(app), 'its manifest is manifest(app)');
			assert.equal(published('manifest.webmanifest')?.toString('utf8'), manifest(app), 'and it is published');
		}],
		['its icons and its link card are published at their sizes', () => {
			for (const [f, n] of [['apple-touch-icon.png', 180], ['apple-touch-icon-512.png', 512], ['icon-192.png', 192], ['icon-512.png', 512], ['icon-512-maskable.png', 512]]) assert.deepEqual(pngSize(f), [n, n], app.base + f);
			assert.deepEqual(pngSize('og.png'), [1200, 630], 'the link card is 1200 x 630');
		}],
		['its policy allows the manifest', () => {
			const block = headers.split(/\n(?=\/)/).find((b) => b.startsWith(`${app.base}\n`));
			assert.ok(block && /manifest-src 'self'/.test(block), 'its policy allows the manifest');
		}],
		['every file its page names under its own path is one it serves (a look that names fonts it does not serve is caught here)', () => {
			const named = [...new Set([...html.matchAll(/\burl\(\s*["']?([^"')\s]+)/g), ...html.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]).filter((u) => u.startsWith(app.base)))];
			assert.ok(named.length >= 2, `the page's own files were found (${named.length})`);
			const missing = named.map((u) => u.slice(app.base.length).split(/[?#]/)[0]).filter((f) => f && !published(f));
			assert.deepEqual(missing, [], `the page names files under ${app.base} that are not served`);
		}],
	];
}
