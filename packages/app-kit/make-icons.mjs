// Writes ONE App's icons from its glyph and, if it has one, its maker's mark (icons.mjs): apple-touch-icon.png (180, the climb) and apple-touch-icon-512.png (the climb, for the Mac Dock), icon-192.png and
// icon-512.png (the stack), icon-512-maskable.png (the stack at 0.95), favicon.svg (the hallmark), and the SVG masters beside them (*.svg), which a check compares.
// Needs rsvg-convert (librsvg) on the PATH. An App's own script calls writeIcons for itself (and writes its manifest, app.mjs manifest(), where it keeps it).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { climb, masters } from './icons.mjs';

/** Writes the icons of the App whose glyph is `g` into `out`, with the mark `m` (icons.mjs markFrom, or null) and the palette (icons.mjs NEUTRAL's keys). Returns how many pixels
 *  of glyph ink the climb's mask hides (0, or the App needs a smaller `cell`). */
export function writeIcons(g, m, out, palette = {}) {
	mkdirSync(out, { recursive: true });
	for (const [f, svg] of Object.entries(masters(g, m, palette))) writeFileSync(join(out, f), svg);
	const png = (svg, n, name) => execFileSync('rsvg-convert', ['-w', String(n), '-h', String(n), '-o', join(out, name), join(out, svg)]);
	png('climb.svg', 180, 'apple-touch-icon.png'); png('climb.svg', 512, 'apple-touch-icon-512.png');
	png('stack.svg', 192, 'icon-192.png'); png('stack.svg', 512, 'icon-512.png'); png('stack-maskable.svg', 512, 'icon-512-maskable.png');
	return m ? bitten(g, m, palette) : 0;
}

// The pixels of an 8-bit RGB or RGBA PNG (what rsvg-convert writes), as one luminance-ish byte (the sum of R, G and B over 3) per pixel.
function pixels(file) {
	const b = readFileSync(file); let i = 8, w = 0, h = 0, bpp = 4; const idat = [];
	while (i < b.length) { const n = b.readUInt32BE(i), t = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bpp = { 2: 3, 6: 4 }[d[9]]; if (d[8] !== 8 || !bpp || d[12]) throw new Error(`${file}: not 8-bit RGB or RGBA`); } if (t === 'IDAT') idat.push(d); i += 12 + n; }
	const raw = inflateSync(Buffer.concat(idat)), row = w * bpp, out = Buffer.alloc(row * h);
	for (let y = 0; y < h; y++) {
		const f = raw[y * (row + 1)], src = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)), cur = out.subarray(y * row, (y + 1) * row), up = y ? out.subarray((y - 1) * row, y * row) : Buffer.alloc(row);
		for (let x = 0; x < row; x++) {
			const a = x >= bpp ? cur[x - bpp] : 0, u = up[x], c = x >= bpp ? up[x - bpp] : 0, p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
			cur[x] = (src[x] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f]) & 255;
		}
	}
	return Array.from({ length: w * h }, (_, k) => (out[k * bpp] + out[k * bpp + 1] + out[k * bpp + 2]) / 3);
}
// How many pixels of glyph ink the climb's mask hides: the glyph drawn with and without the mask, the mark left out of both.
function bitten(g, m, palette) {
	const glyphOnly = climb(g, m, palette).svg.replace(/<path class="mark" [^>]*\/>/, ''), tmp = join(tmpdir(), `bite-${process.pid}`); mkdirSync(tmp, { recursive: true });
	const [masked, bare] = [glyphOnly, glyphOnly.replace(' mask="url(#behind)"', '')].map((svg, k) => { writeFileSync(join(tmp, `${k}.svg`), svg); execFileSync('rsvg-convert', ['-w', '1024', '-h', '1024', '-o', join(tmp, `${k}.png`), join(tmp, `${k}.svg`)]); return pixels(join(tmp, `${k}.png`)); });
	rmSync(tmp, { recursive: true, force: true });
	return masked.reduce((sum, v, k) => sum + (Math.abs(v - bare[k]) > 8 ? 1 : 0), 0);
}
