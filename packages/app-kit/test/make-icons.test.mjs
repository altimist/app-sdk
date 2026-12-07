// make-icons.mjs writeIcons, with a stand-in for rsvg-convert on the PATH (it writes a plain PNG of the size asked for), so the writer's own work runs without librsvg: every
// master and PNG lands under its name, the masters are icons.mjs's, and the mask check decodes both drawings and counts no hidden ink when they are the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { masters, markFrom } from '../icons.mjs';
import { APP, MARK_FILE } from './fixture/app.mjs';

const FAKE = `#!/usr/bin/env node
// rsvg-convert -w N -h N -o out in: a black N x N 8-bit RGB PNG
const { writeFileSync } = require('node:fs'), { deflateSync } = require('node:zlib');
const a = process.argv.slice(2), n = Number(a[a.indexOf('-w') + 1]), out = a[a.indexOf('-o') + 1];
const crcT = Array.from({ length: 256 }, (_, k) => { let c = k; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const len = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t, 'latin1'), d]), c = Buffer.alloc(4); len.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 2;
const raw = Buffer.alloc((n * 3 + 1) * n);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
`;

test('writeIcons writes the four masters and the five PNGs, with or without a mark, and reports no hidden ink when the mask hides none', async () => {
	const bin = mkdtempSync(join(tmpdir(), 'fake-rsvg-')), out = mkdtempSync(join(tmpdir(), 'icons-'));
	writeFileSync(join(bin, 'rsvg-convert'), FAKE); chmodSync(join(bin, 'rsvg-convert'), 0o755);
	const path = process.env.PATH; process.env.PATH = `${bin}:${path}`;
	try {
		const { writeIcons } = await import('../make-icons.mjs');
		const mark = markFrom(MARK_FILE);
		assert.equal(writeIcons(APP.glyph, mark, out), 0);
		assert.deepEqual(readdirSync(out).sort(), ['apple-touch-icon-512.png', 'apple-touch-icon.png', 'climb.svg', 'favicon.svg', 'icon-192.png', 'icon-512-maskable.png', 'icon-512.png', 'stack-maskable.svg', 'stack.svg']);
		for (const [f, svg] of Object.entries(masters(APP.glyph, mark))) assert.equal(readFileSync(join(out, f), 'utf8'), svg, f);
		assert.equal(readFileSync(join(out, 'icon-192.png')).readUInt32BE(16), 192);
		assert.equal(writeIcons(APP.glyph, null, join(out, 'plain')), 0, 'no mark: nothing to hide');
		assert.equal(readFileSync(join(out, 'plain', 'climb.svg'), 'utf8'), masters(APP.glyph, null)['climb.svg']);
	} finally {
		process.env.PATH = path;
		rmSync(bin, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true });
	}
});
