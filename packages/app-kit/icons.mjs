// App icons, drawn from ONE App's glyph and, if the App has one, its maker's mark. Three drawings, each a full-bleed 1024 x 1024 SVG:
//   climb(glyph, mark, palette)     the Apple icon (apple-touch-icon: iPhone, iPad, the Mac Dock): the mark bottom left, the glyph large top right, climbing the diagonal. Mark 390
//                                   high, glyph cell 484; both 0.03 of the tile inside Apple's rounded-square cut. The two meet only at empty corners; a mask from the mark's
//                                   outer contour keeps any glyph ink from showing inside or round the mark (make-icons.mjs checks it hides none).
//   stack(glyph, mark, k, palette)  every other icon (the web app manifest's icons, Android, and k = 0.95 for the maskable icon): the mark on top, the glyph below, all within the
//                                   0.40 circle that Android may crop to. Mark 304 high, glyph slot 376.
//   hallmark(glyph, palette)        below 64 px (the browser tab): the glyph alone, centred.
// With no mark (`null`), climb and stack are the hallmark: the glyph alone.
//
// A glyph: { box: [x, y, w, h], paths: [{ d, cut? }], cell? }. Filled shapes in a box tight to their ink; `cut` paths take the ground's colour. `cell` (optional) shrinks its cell
// in the climb when ink would reach into the mark's clearance (make-icons.mjs refuses an icon whose mask hides any ink).
// A mark: { d, outer, w, h } (markFrom reads it from an SVG file): one path, its outer contour (for the mask), and its viewBox's width and height.

/** The default palette: a dark grey ground, light ink, a grey mark, no halo. An App passes its own (any subset). */
export const NEUTRAL = { ground: '#20242c', ink: '#f4f4f5', mark: '#c8c9cc', halo: null };
const T = 1024;

/** A mark from the text of an SVG file with one path: its path, its outer contour (the path up to its first close, for the mask only), and its viewBox's size. */
export function markFrom(svg) {
	const d = /<path[^>]*\sd="([^"]+)"/.exec(svg)?.[1], box = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(svg);
	if (!d || !box) throw new Error('markFrom: the SVG needs a viewBox and a path');
	const z = d.search(/z/i);
	return { d, outer: z < 0 ? d : d.slice(0, z + 1), w: Number(box[1]), h: Number(box[2]) };
}
const aspect = (g) => g.box[2] / g.box[3];
const markAt = (m, p, x, y, h) => `<path class="mark" transform="translate(${x} ${y}) scale(${h / m.h})" d="${m.d}" fill="${p.mark}"/>`;
const glyphAt = (g, p, x, y, h) => { const [bx, by, , bh] = g.box, s = h / bh; return `<g transform="translate(${x} ${y}) scale(${s}) translate(${-bx} ${-by})">${g.paths.map((q) => `<path d="${q.d}" fill="${q.cut ? p.ground : p.ink}"/>`).join('')}</g>`; };
const tile = (p, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T} ${T}" width="${T}" height="${T}">`
	+ (p.halo ? `<defs><radialGradient id="halo" cx="50%" cy="46%" r="62%"><stop offset="0" stop-color="${p.halo}" stop-opacity=".22"/><stop offset=".46" stop-color="${p.halo}" stop-opacity=".075"/><stop offset=".79" stop-color="${p.halo}" stop-opacity="0"/></radialGradient></defs>` : '')
	+ `<rect width="${T}" height="${T}" fill="${p.ground}"/>${p.halo ? `<rect width="${T}" height="${T}" fill="url(#halo)"/>` : ''}${inner}</svg>\n`;
const r = (n) => Math.round(n * 100) / 100;

/** The Apple icon: the climb. Returns { svg, marks } (marks: boxes in tile units, for the checks). */
export function climb(g, m, palette = {}) {
	if (!m) return hallmark(g, palette);
	const p = { ...NEUTRAL, ...palette };
	const E = 126, mh = 390, c = g.cell ?? 484, k = 16, mx = E, my = T - E - mh, asp = aspect(g);
	const gh = Math.min(c, c / asp), gw = gh * asp, gx = T - E - gw, gy = E;
	const mask = `<defs><mask id="behind" maskUnits="userSpaceOnUse" x="0" y="0" width="${T}" height="${T}"><rect width="${T}" height="${T}" fill="#fff"/><path transform="translate(${mx} ${my}) scale(${mh / m.h})" d="${m.outer}" fill="#000" stroke="#000" stroke-width="${r(2 * k * m.h / mh)}" stroke-linejoin="round"/></mask></defs>`;
	return { svg: tile(p, `${mask}<g mask="url(#behind)">${glyphAt(g, p, r(gx), gy, r(gh))}</g>${markAt(m, p, mx, my, mh)}`), marks: [{ kind: 'mark', x: mx, y: my, w: mh * m.w / m.h, h: mh }, { kind: 'glyph', x: gx, y: gy, w: gw, h: gh }] };
}
/** Every other icon: the stack, scaled by k about the centre (0.95 for the maskable icon). With no mark, the glyph alone, as in the hallmark. */
export function stack(g, m, k = 1, palette = {}) {
	const p = { ...NEUTRAL, ...palette }, asp = aspect(g);
	let inner, boxes;
	if (m) {
		const mh = 304, mw = mh * m.w / m.h, mx = (T - mw) / 2, my = 124;
		const gh = Math.min(376, 432 / asp), gw = gh * asp, gx = (T - gw) / 2, gy = 476 + (376 - gh) / 2;
		inner = `${markAt(m, p, r(mx), my, mh)}${glyphAt(g, p, r(gx), r(gy), r(gh))}`;
		boxes = [{ kind: 'mark', x: mx, y: my, w: mw, h: mh }, { kind: 'glyph', x: gx, y: gy, w: gw, h: gh }];
	} else {
		const b = alone(g);
		inner = glyphAt(g, p, r(b.x), r(b.y), r(b.h));
		boxes = [b];
	}
	const at = (b) => ({ ...b, x: 512 + (b.x - 512) * k, y: 512 + (b.y - 512) * k, w: b.w * k, h: b.h * k });
	return { svg: tile(p, k === 1 ? inner : `<g transform="translate(${r(512 * (1 - k))} ${r(512 * (1 - k))}) scale(${k})">${inner}</g>`), marks: boxes.map(at) };
}
/** The glyph alone, centred: its box in tile units. */
const alone = (g) => { const asp = aspect(g), h = Math.min(536, 600 / asp), w = h * asp; return { kind: 'glyph', x: (T - w) / 2, y: (T - h) / 2, w, h }; };
/** Below 64 px: the glyph alone, centred. */
export function hallmark(g, palette = {}) {
	const p = { ...NEUTRAL, ...palette }, b = alone(g);
	return { svg: tile(p, glyphAt(g, p, r(b.x), r(b.y), r(b.h))), marks: [b] };
}
/** The App's glyph alone, as an inline SVG for a page or a card: ink paths get class "ink", cut paths class "cut", so the page colours them (ink the text colour,
 *  cut its ground). The viewBox is the glyph's box, so its height is the glyph's height. */
export function glyphSvg(g, cls = '') {
	const [x, y, w, h] = g.box;
	return `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" focusable="false" aria-hidden="true">${g.paths.map((p) => `<path class="${p.cut ? 'cut' : 'ink'}" d="${p.d}"/>`).join('')}</svg>`;
}

/** The four SVG masters of one App's icons, as make-icons.mjs writes them and a check compares them. */
export const masters = (g, m, palette = {}) => ({ 'climb.svg': climb(g, m, palette).svg, 'stack.svg': stack(g, m, 1, palette).svg, 'stack-maskable.svg': stack(g, m, 0.95, palette).svg, 'favicon.svg': hallmark(g, palette).svg });
