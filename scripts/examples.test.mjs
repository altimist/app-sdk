// The SDK's worked examples run (docs/sdk/examples/): the disc game's 3D hooks (discs3d.mjs) against the kit's own copy of three.js, in Node (three.js builds meshes without a
// screen), and against the board's contract: a piece is an Object3D standing at the origin, and a plan is { path, takes } for the board's glide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../packages/app-kit/vendor/three/three.module.js';
import { piece, plan } from '../docs/sdk/examples/discs3d.mjs';

const mat = (color) => new THREE.MeshPhysicalMaterial({ color });
const kit = { THREE, mat, materials: { first: mat(0xeeeeee), second: mat(0x222222), rim: mat(0x999999) } };
const meshes = (g) => { const out = []; g.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };

test('the disc game\'s pieces: a man is one disc, a king two stacked; the second player\'s carry a rim; each stands at the origin in the board\'s own materials', () => {
	const man = piece('man', 'w', kit), king = piece('king', 'b', kit);
	assert.ok(man instanceof THREE.Object3D && king instanceof THREE.Object3D);
	assert.equal(meshes(man).length, 1);
	assert.equal(meshes(man)[0].material, kit.materials.first);
	assert.equal(meshes(king).length, 4, 'two discs and two rims');
	assert.deepEqual(meshes(king).filter((m) => m.material === kit.materials.rim).map((m) => m.position.y), [0.07, 0.215]);
	assert.deepEqual(meshes(king).filter((m) => m.material === kit.materials.second).map((m) => m.position.y), [0, 0.145]);
	const box = new THREE.Box3().setFromObject(king);
	assert.ok(box.min.y >= 0 && Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) <= 0.5, 'within its square, standing on it');
	assert.equal(meshes(piece('man', 'w', kit))[0].geometry, meshes(man)[0].geometry, 'its shapes are made once');
});

test('the disc game\'s plan: a multi-jump is carried through every landing, taking a piece on each leg; a simple move is one leg', () => {
	assert.deepEqual(plan({ from: 'c3', path: ['e5', 'g7'], captures: ['d4', 'f6'] }), { path: ['c3', 'e5', 'g7'], takes: ['d4', 'f6'] });
	assert.deepEqual(plan({ from: 'c3', path: ['d4'] }), { path: ['c3', 'd4'], takes: [] });
});
