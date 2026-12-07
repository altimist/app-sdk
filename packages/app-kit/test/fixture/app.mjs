// Test fixture: Pebbles' App data (README.md, "An App's data"), the shape every game hands the kit. Pebbles is made by nobody in particular: it has no maker, no mark and no
// look of its own, so it is built with the kit's neutral theme alone, the way an outside developer's first game would be.
export const APP = {
	id: 'pebbles', name: 'Pebbles', base: '/pebbles/', bg: '#202020',
	description: 'Move one pebble about a small grid. A fixture for the kit\'s checks.',
	line: 'Move one pebble about a small grid.',
	tags: ['One pebble', 'Nine squares', 'Flat or 3D'],
	picture: 'a pebble on a three by three grid',
	glyph: { box: [0, 0, 20, 20], paths: [{ d: 'M0 10a10 10 0 1 0 20 0a10 10 0 1 0 -20 0z' }, { d: 'M6 10a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z', cut: true }] },
	card: () => ({ style: '.pic { right: 40px; top: 115px; width: 400px; height: 400px; }', body: '<span class="pebble"></span>', script: '' }),
};

/** A maker's own look, as an App that has one hands it to the kit: a made-up maker ("Stonecraft"), its mark (a plain rounded square, nobody's real logo), its colours for a
 *  few of the theme's variables, and a font it serves itself from its own path. */
export const MAKER = 'Stonecraft';
export const MARK_FILE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40" role="img" aria-label="Stonecraft"><title>Stonecraft</title><path d="M4 0H26A4 4 0 0 1 30 4V36A4 4 0 0 1 26 40H4A4 4 0 0 1 0 36V4A4 4 0 0 1 4 0Z M8 8V32H22V8Z"/></svg>';
export const LOOK = {
	mark: '<svg class="kit-lockup-mark" focusable="false" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 40"><path d="M4 0H26A4 4 0 0 1 30 4V36A4 4 0 0 1 26 40H4A4 4 0 0 1 0 36V4A4 4 0 0 1 4 0Z M8 8V32H22V8Z"/></svg>',
	css: '@font-face { font-family: "Stonecraft Sans"; src: url("{{APP_BASE}}fonts/stonecraft-sans.woff2") format("woff2"); font-weight: 400 500; }\n:root { --font-head: "Stonecraft Sans", system-ui, sans-serif; --ink-accent: #7a5c3a; --sq-dark: #5d4a36; --sq-light: #e4d9c8; }',
	files: ['fonts/stonecraft-sans.woff2'],
};
