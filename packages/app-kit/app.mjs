// What every App needs so that it can be shared as a link and kept on a Home Screen or in the Dock (the App SDK, SDK.md section 8), made from ONE App's own data. Its icons
// come from icons.mjs; this adds, from the same glyph and the same words:
//   head(app)                   the page's head tags: title, description, the link card's tags (og: and twitter:), the Home Screen title and the manifest link
//   manifest(app)               its web app manifest (any and maskable icons as separate entries)
//   cardHtml(app, options)      its link card (og.png, 1200 x 630): the lockup (the maker's mark, if any | rule | glyph), the maker, the App's name, one line, three small words,
//                               and a picture of the App itself
//
// An App (README.md, "An App's data"): { id, name, maker?, base, bg, description, line, tags: [3], picture, glyph, card() }. `base` is its path, '/<id>/'; `maker` (optional) the
// name of whoever makes it, which leads its title ("<maker> <name>"); `card()` returns { style, body, script }: the picture on its link card, drawn with the App's own code.
import { NEUTRAL, glyphSvg } from './icons.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cleanSvg = (svg) => svg.replace(/<title>[\s\S]*?<\/title>\s*/, '').replace(/\s*role="img"|\s*aria-label="[^"]*"/g, '');

/** The App's name as people read it: "<maker> <name>", or its name alone. */
export const title = (a) => (a.maker ? `${a.maker} ${a.name}` : a.name);

/** The head tags every App's page carries (beside its icons, {{FAVICON}}). */
export function head(a) {
	const n = a.name, t = title(a);
	return [
		'<meta name="mobile-web-app-capable" content="yes">',
		'<meta name="apple-mobile-web-app-capable" content="yes">',
		`<meta name="apple-mobile-web-app-title" content="${esc(n)}">`,
		'<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
		`<title>${esc(t)}</title>`,
		`<meta name="description" content="${esc(a.description)}">`,
		'<meta property="og:type" content="website">',
		`<meta property="og:site_name" content="${esc(a.maker ?? n)}">`,
		`<meta property="og:title" content="${esc(t)}">`,
		`<meta property="og:description" content="${esc(a.line)}">`,
		`<meta property="og:image" content="${a.base}og.png">`,
		'<meta property="og:image:width" content="1200">',
		'<meta property="og:image:height" content="630">',
		`<meta property="og:image:alt" content="${esc(t)}: the ${esc(n)} mark beside ${esc(a.picture)}.">`,
		'<meta name="twitter:card" content="summary_large_image">',
		`<link rel="manifest" href="${a.base}manifest.webmanifest">`,
	].join('\n');
}

/** The App's web app manifest, as the text the App keeps in its manifest.webmanifest. */
export function manifest(a) {
	const s = a.base;
	return JSON.stringify({
		name: title(a), short_name: a.name, description: a.description, id: s, start_url: s, scope: s, display: 'standalone', orientation: 'any',
		background_color: a.bg, theme_color: a.bg,
		icons: [
			{ src: `${s}icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
			{ src: `${s}icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
			{ src: `${s}icon-512-maskable.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
		],
	}, null, 2) + '\n';
}

/** The link card's page (1200 x 630), to be drawn in a real browser and saved as the App's og.png; the picture's files come from the App's built site. Options, all optional:
 *  `mark` (the text of the maker's mark as an SVG file, drawn left of the glyph), `palette` (icons.mjs NEUTRAL's keys: ground, ink, mark), and `css` (appended to the card's
 *  stylesheet: the App's own @font-face rules and font families, for example; the card uses system fonts otherwise). The page sets body[data-ready] once its fonts are in. */
export function cardHtml(a, { mark = null, palette = {}, css = '' } = {}) {
	const n = a.name, pic = a.card(), P = { ...NEUTRAL, ...palette };
	const lockup = mark ? `${cleanSvg(mark).replace('<svg', '<svg class="mark"')}<span class="rule"></span>${glyphSvg(a.glyph, 'glyph')}` : glyphSvg(a.glyph, 'glyph');
	return `<!doctype html><html><head><meta charset="utf-8">
<style>
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
body { position: relative; color: ${P.ink}; background: ${P.ground}; font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; -webkit-font-smoothing: antialiased; }
.copy { position: absolute; left: 76px; top: 0; bottom: 0; width: 520px; display: flex; flex-direction: column; justify-content: center; z-index: 1; }
.lockup { display: flex; align-items: center; gap: 26px; height: 78px; margin-bottom: 40px; }
.lockup .mark { height: 78px; width: auto; color: ${P.mark}; fill: currentColor; }
.lockup .rule { width: 1.5px; height: 78px; background: ${P.mark}; opacity: .5; }
.lockup .glyph { height: 78px; width: auto; }
.lockup .glyph .ink { fill: ${P.ink}; } .lockup .glyph .cut { fill: ${P.ground}; }
.eyebrow { font-size: 17px; letter-spacing: .34em; text-transform: uppercase; color: ${P.mark}; margin: 0 0 10px; }
h1 { margin: 0; font-size: 82px; line-height: .98; font-weight: 500; }
.line { margin: 22px 0 0; font-family: Georgia, "Times New Roman", serif; font-size: 29px; line-height: 1.3; opacity: .9; text-wrap: balance; }
.small { margin: 18px 0 0; font-size: 17px; letter-spacing: .12em; text-transform: uppercase; opacity: .82; }
.pic { position: absolute; }
${css}
${pic.style}
</style></head><body>
<div class="copy">
  <div class="lockup">${lockup}</div>
  ${a.maker ? `<p class="eyebrow">${esc(a.maker)}</p>` : ''}
  <h1>${esc(n)}</h1>
  <p class="line">${esc(a.line)}</p>
  <p class="small">${a.tags.map(esc).join(' &nbsp;·&nbsp; ')}</p>
</div>
<div class="pic">${pic.body}</div>
<script type="module">
${pic.script}
await document.fonts.ready; document.body.dataset.ready = "1";
</script>
</body></html>
`;
}
