// A worked example of the 3D board's two hooks (packages/app-kit/README.md, "The 3D board"): what a game of discs supplies itself. These are the pieces and the
// multi-jump of Altimist's Checkers, which used to be drawn inside the kit's board and now live with the game, as every game's own pieces do.
//
// The game serves this file at <base>3d/discs3d.js, and a module of its own that hands the hooks to the kit's board:
//
//   // <base>3d/game3d.js
//   import { createBoard3d as board } from './board3d.js';
//   import { piece, plan } from './discs3d.js';
//   export const createBoard3d = (o) => board({ ...o, piece, plan });
//
// and names that module in its adapter: Kit.create({ …, three: { module: '<base>3d/game3d.js', … } }).

/** One piece: a "man" is one turned disc, a "king" two stacked. The second player's discs carry a rim in the board's rim colour, as their edge on the flat board. */
export function piece(type, colour, { THREE, materials }) {
	const { disc, rim } = shapes(THREE);
	const g = new THREE.Group(), m = colour === 'w' ? materials.first : materials.second;
	for (let i = 0; i < (type === 'king' ? 2 : 1); i++) {
		const d = new THREE.Mesh(disc, m); d.position.y = i * 0.145; g.add(d);
		if (colour === 'b') { const r = new THREE.Mesh(rim, materials.rim); r.rotation.x = Math.PI / 2; r.position.y = i * 0.145 + 0.07; g.add(r); }
	}
	return g;
}

/** The game's move, { from, path: [each landing], captures: [the square taken on each leg, or null] }, as the board's glide plan: the piece is carried from its square through
 *  every landing, one leg after the other, and the piece each leg takes fades as it arrives. A simple move is one leg. */
export const plan = (mv) => ({ path: [mv.from, ...mv.path], takes: mv.captures || [] });

const made = new WeakMap(); // the shapes, made once for each copy of three.js
function shapes(THREE) {
	if (!made.has(THREE)) {
		const outline = [[0, 0], [0.37, 0], [0.39, 0.025], [0.39, 0.115], [0.37, 0.14], [0.31, 0.14], [0.29, 0.125], [0.23, 0.125], [0.21, 0.14], [0, 0.14]];
		made.set(THREE, { disc: new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 64), rim: new THREE.TorusGeometry(0.385, 0.014, 10, 64) });
	}
	return made.get(THREE);
}
