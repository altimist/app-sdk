// A game's code: 6 letters, the same shape for every game (test/code.test.ts).

// No 0/O, 1/I/L, so a code read aloud or typed from a screenshot is not misread.
export const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** The largest multiple of the alphabet's length that fits in a byte (248 for 31): bytes at or above it are dropped, so every letter is equally likely (`b % 31` over 0-255 would favour the first 8). */
const UNBIASED_BELOW = 256 - (256 % ALPHABET.length);
export const newCode = (): string => {
	let code = "";
	while (code.length < 6) for (const b of crypto.getRandomValues(new Uint8Array(8))) if (b < UNBIASED_BELOW && code.length < 6) code += ALPHABET[b % ALPHABET.length];
	return code;
};
