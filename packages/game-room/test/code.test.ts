import { afterEach, describe, expect, it, vi } from "vitest";
import { ALPHABET, newCode } from "../src/code.js";

// A game's code (src/code.ts newCode): 6 letters of ALPHABET, each equally likely. `b % 31` over a byte (0-255) would make the first 8 letters a little more
// likely (9/256 against 8/256), so bytes from 248 up are dropped and fresh ones drawn.

afterEach(() => { vi.restoreAllMocks(); });

/** Makes crypto.getRandomValues hand out these bytes, in order, across calls. */
function bytes(...values: number[]) {
	const queue = [...values];
	vi.spyOn(crypto, "getRandomValues").mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
		const view = array as unknown as Uint8Array;
		for (let i = 0; i < view.length; i++) view[i] = queue.length ? (queue.shift() as number) : 0;
		return array;
	});
}

describe("newCode", () => {
	it("is 6 letters of the alphabet", () => {
		for (let i = 0; i < 200; i++) expect(newCode()).toMatch(new RegExp(`^[${ALPHABET}]{6}$`));
	});

	it("drops a byte of 248 or more instead of folding it onto the first letters (no modulo bias)", () => {
		bytes(248, 255, 250, 0, 1, 2, 3, 4, 5);
		expect(newCode()).toBe(ALPHABET.slice(0, 6));
	});

	it("keeps 247, the last byte that maps evenly (247 % 31 = 30, the last letter)", () => {
		bytes(247, 0, 0, 0, 0, 0);
		expect(newCode()).toBe(ALPHABET[30] + ALPHABET[0].repeat(5));
	});

	it("draws again when a whole draw is dropped", () => {
		bytes(...Array(8).fill(255), 30, 29, 28, 27, 26, 25);
		expect(newCode()).toBe([30, 29, 28, 27, 26, 25].map((i) => ALPHABET[i]).join(""));
	});
});
