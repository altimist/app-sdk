// Builds a game page on the kit, and lists the files a game serves beside it. The page every game is: ONE inline stylesheet (the kit's neutral theme, kit/theme.css, then the
// App's own look if it has one, then the kit's shell, kit/kit.css, then the game's own) and ONE inline module script (the kit, kit/kit.js, then the game's rules and page), the
// page's head from the App's data (app.mjs), the welcome card and the settings pill from one template (kit/page.src.html). The policy is computed from what is built
// (csp.mjs gameCsp), so a game page has nothing but its own hashed script and style.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { head, title } from './app.mjs';
import { glyphSvg, hallmark } from './icons.mjs';

/** A file of the kit, as an absolute path. */
export const kitPath = (f) => fileURLToPath(new URL(f, import.meta.url));
const kit = (f) => readFileSync(kitPath(`./kit/${f}`), 'utf8').trim();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The kit's files a game serves under its own path, so it loads nothing from another App's (each App lives at its own origin): three.js and, with `board`, the kit's 3D board,
 *  at <base>3d/, loaded only when 3D is on. The kit ships no font and no brand: an App that uses its own fonts serves them itself, beside these (README.md, "The App's look").
 *  `read` reads every file (a check passes one that changes a file). Keys are paths under the App's base, in a fixed order: three.js, then the board. */
export function gameAssets({ board = true, read = readFileSync } = {}) {
	const kitFile = (f) => read(kitPath(f));
	const three = { '3d/three.core.js': kitFile('./vendor/three/three.core.js'), '3d/three.module.js': kitFile('./vendor/three/three.module.js'), '3d/OrbitControls.js': kitFile('./vendor/three/OrbitControls.js') };
	return board ? { ...three, '3d/board3d.js': kitFile('./kit/board3d.mjs') } : three;
}

/** An offline worker's VERSION: the first 16 hex characters of the SHA-256 of everything it keeps, so a change to any of them installs a new copy. */
export const swVersion = (parts) => createHash('sha256').update(Buffer.concat(parts)).digest('hex').slice(0, 16);

/** The game page. `app` is the App's own data (app.mjs); `store` the prefix of its keys on the device; `script` and `style` the game's own; `welcome` the line on the welcome
 *  card (a game with no opponent says its own). `look` is the App's own look, all of it optional: `css` (inlined after the kit's neutral theme and before its shell, so it may
 *  redefine any of the theme's variables; it may name files under the App's base as {{APP_BASE}}, for example its fonts, which the App then serves itself), and `mark` (the
 *  maker's mark, an inline SVG of class "kit-lockup-mark", drawn left of the App's glyph on the welcome card), and `palette` (the colours of the browser tab's icon, the
 *  hallmark: any of ground, ink and halo, each #rgb or #rrggbb; halo may be null, for none). With no look, the page uses the kit's neutral theme and system fonts, its lockup is the App's glyph alone,
 *  and its tab icon is drawn in the neutral palette. */
export function buildGamePage({ app, store, script, style, welcome = 'Your move, whenever you’re ready.', look = {} }) {
	const name = app.name;
	let html = readFileSync(kitPath('./kit/page.src.html'), 'utf8');
	script = [kit('kit.js'), script].join('\n');
	style = [kit('theme.css'), look.css ?? '', kit('kit.css'), style].filter(Boolean).join('\n').split('{{APP_BASE}}').join(app.base);
	if (/<\/script/i.test(script) || /<\/style/i.test(style)) throw new Error(`the ${name} script or stylesheet contains a closing tag`);
	if (!/^[a-z0-9_-]{1,40}$/i.test(store)) throw new Error('store must be 1 to 40 letters, digits, "-" or "_" (it is written into the page\'s head script)');
	if (look.mark !== undefined && !/^<svg\b[^>]*\bclass="kit-lockup-mark"/.test(look.mark)) throw new Error('look.mark must be an inline SVG of class "kit-lockup-mark"');
	if (look.mark && /\sstyle=/.test(look.mark)) throw new Error('look.mark has an inline style attribute, which the page\'s policy refuses: style it with a class');
	for (const [k, v] of Object.entries(look.palette ?? {})) {
		if (!['ground', 'ink', 'halo'].includes(k)) throw new Error(`look.palette.${k}: the tab icon takes only ground, ink and halo`);
		if (!(typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) && !(k === 'halo' && v === null)) throw new Error(`look.palette.${k} must be a colour as #rgb or #rrggbb${k === 'halo' ? ', or null for no halo' : ''}`);
	}
	const palette = Object.fromEntries(Object.entries(look.palette ?? {}).map(([k, v]) => [k, v === null ? null : esc(v)]));
	const put = (marker, value) => {
		if (!html.includes(marker)) throw new Error('marker missing from kit/page.src.html: ' + marker);
		html = html.split(marker).join(value);
	};
	// its own icons: the hallmark in the tab, the mark on the Home Screen and the Dock
	put('{{FAVICON}}', `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(hallmark(app.glyph, palette).svg.trim())}">`
		+ `<link rel="apple-touch-icon" href="${app.base}apple-touch-icon.png"><link rel="apple-touch-icon" sizes="512x512" href="${app.base}apple-touch-icon-512.png">`);
	put('{{APP_HEAD}}', head(app)); // the head from the App's data
	put('{{THEME_COLOR}}', esc(app.bg)); // the browser's bar until the kit sets it from the theme
	const glyph = glyphSvg(app.glyph, 'kit-lockup-glyph'); // the App's own mark, from its glyph
	put('{{LOCKUP}}', look.mark ? `${look.mark}<span class="kit-lockup-rule"></span>${glyph}` : glyph); // the maker's mark, never redrawn by the kit: mark | rule | the App's glyph
	put('{{MAKER_LINE}}', app.maker ? `<p class="kit-welcome-brand">${esc(app.maker)}</p>` : '');
	put('{{TITLE}}', esc(title(app)));
	put('{{NAME}}', esc(name));
	put('{{WELCOME}}', esc(welcome));
	put('{{STORE}}', store);
	put('{{STYLE}}', style);
	put('{{SCRIPT}}', script);
	if (/\{\{[A-Z_]+\}\}/.test(html)) throw new Error(`unreplaced placeholder left in the ${name} page`);
	return html;
}
