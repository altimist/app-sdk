// What the kit keeps on the device, run for real: the kit's shell (kit/kit.js) is evaluated with a stand-in localStorage and the least of a page it needs, so these checks
// read and write keys as a game page would. Kit.people(...).forget takes a name and their -grow record off the device; three.retryAfterDays (off by default) tries 3D again after "unsupported".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { KIT } from '../conformance.mjs';

const storage = (kept = {}) => {
	const m = new Map(Object.entries(kept));
	return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), get all() { return Object.fromEntries(m); } };
};
const quiet = { addEventListener() {} };
function kit(localStorage) {
	const document = { ...quiet, documentElement: { dataset: {} }, hidden: false, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
	return runInNewContext(`${KIT}\nKit`, {
		localStorage, document, window: { ...quiet }, location: { protocol: 'http:', hostname: 'example.com', origin: 'http://example.com' }, navigator: { platform: '', maxTouchPoints: 0 },
		matchMedia: () => ({ matches: false, ...quiet }), getComputedStyle: () => ({ getPropertyValue: () => '' }), URL, setTimeout, clearTimeout, setInterval, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
	});
}
const start = (ls, three = {}) => {
	const S = { three: true, screen: 'home', sheet: null, mode: 'play', ending: false, on: {} };
	kit(ls).create({ S, app: { ...quiet }, name: 'Example', store: 'ex', scope: '/ex/', api: null, installNote: '', welcomeReturns: false, render() {}, finishGlides() {}, online: null, three: { module: '/ex/3d/board3d.js', handle: '__ex3d', state: () => ({}), onTap() {}, onHold() {}, ...three } });
	return S;
};
const DAY = 86400e3;
const plain = (v) => JSON.parse(JSON.stringify(v)); // the kit's objects come from its own realm

test('forget takes the name, what they finished and their -grow record off the device, and leaves everyone else as kept', () => {
	const ls = storage({
		'ex-people': JSON.stringify({ current: 'a', list: [{ id: 'a', name: 'Ann', done: ['1'] }, { id: 'b', name: 'Bo', done: [] }] }),
		'ex-grow': JSON.stringify({ a: { points: 3 }, b: { points: 5 } }),
		'ex-names': JSON.stringify({ a: { x: 'mine' } }),
	});
	const kept = kit(ls).people('ex', (r) => r);
	kept.forget('a');
	assert.deepEqual(plain(kept.people()), { current: null, list: [{ id: 'b', name: 'Bo', done: [] }] });
	assert.deepEqual(plain(kept.growAll()), { b: { points: 5 } });
	assert.equal(kept.learnerId(), '_');
	assert.equal(ls.all['ex-names'], JSON.stringify({ a: { x: 'mine' } }), 'a game\'s own key is the game\'s to clear');
	kept.forget('b');
	assert.deepEqual(plain(kept.people().list), []);
	assert.deepEqual(plain(kept.growAll()), {});
});

test('forget leaves the one playing chosen when another is forgotten, and does nothing when storage is off', () => {
	const ls = storage({ 'ex-people': JSON.stringify({ current: 'b', list: [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bo' }] }), 'ex-grow': JSON.stringify({ a: 1, b: 2 }) });
	const kept = kit(ls).people('ex', (r) => r);
	kept.forget('a');
	assert.equal(kept.learnerId(), 'b');
	assert.deepEqual(plain(kept.growAll()), { b: 2 });
	const off = { getItem() { throw new Error('off'); }, setItem() { throw new Error('off'); }, removeItem() { throw new Error('off'); } };
	assert.doesNotThrow(() => kit(off).people('ex', (r) => r).forget('a'));
});

test('three.retryAfterDays: without it (the default) "unsupported" stays for good and no -3d-retry day is kept; with it, the day "unsupported" is first seen is kept, 3D stays off until that many days have passed, then it is tried again', () => {
	const long = String(Date.now() - 365 * DAY), old = storage({ 'ex-3d': 'unsupported', 'ex-3d-retry': long });
	assert.equal(start(old).three, false);
	assert.equal(start(old, { retryAfterDays: 0 }).three, false);
	assert.deepEqual(old.all, { 'ex-3d': 'unsupported', 'ex-3d-retry': long }, 'by default the kit leaves both keys as they are');
	assert.equal(start(old, { retryAfterDays: 7 }).three, true, 'the same device, opted in, tries again');
	const ls = storage({ 'ex-3d': 'unsupported' });
	assert.equal(start(ls).three, false);
	assert.deepEqual(ls.all, { 'ex-3d': 'unsupported' }, 'no -3d-retry day by default');
	assert.equal(start(ls, { retryAfterDays: 7 }).three, false);
	const since = Number(ls.all['ex-3d-retry']);
	assert.ok(since > 0 && Date.now() - since < 60e3, 'the first day it was seen is kept');
	ls.setItem('ex-3d-retry', String(Date.now() - 6 * DAY));
	assert.equal(start(ls, { retryAfterDays: 7 }).three, false, 'not yet');
	assert.equal(ls.all['ex-3d'], 'unsupported');
	ls.setItem('ex-3d-retry', String(Date.now() - 8 * DAY));
	assert.equal(start(ls, { retryAfterDays: 7 }).three, true, 'tried again');
	assert.deepEqual(ls.all, {});
});

test('three.retryAfterDays: a device whose 3D is not "unsupported" keeps no -3d-retry day, and the person\'s own 2D choice is untouched', () => {
	const ls = storage({ 'ex-3d': 'off', 'ex-3d-retry': '1' });
	assert.equal(start(ls, { retryAfterDays: 7 }).three, false);
	assert.deepEqual(ls.all, { 'ex-3d': 'off' });
});
