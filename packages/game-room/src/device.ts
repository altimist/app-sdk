// The person in a game played by code is a DEVICE, not an account (README.md): a random value in an HttpOnly cookie, whose SHA-256 names the person.
// The cookie value and the id are never logged.
import type { Person } from "./move-list-room.js";

// `__Host-` : the browser only keeps it if it is Secure, Path=/ and has no Domain, and a sibling subdomain cannot set or overwrite it.
/** The device cookie's name unless the Worker names its own (GAME_DEVICE_COOKIE). */
export const DEVICE_COOKIE = "__Host-game_device";
const COOKIE_NAME = /^__Host-[A-Za-z0-9_-]{1,64}$/;

/** The device cookie's name for this Worker: GAME_DEVICE_COOKIE, or DEVICE_COOKIE when it is unset. A name that is not `__Host-` and 1 to 64 letters, digits, `_` or `-` is a
 *  mistake in the Worker's settings, and throws (the request is answered 500) rather than quietly using another name. */
export function deviceCookieName(env: { GAME_DEVICE_COOKIE?: string }): string {
	const name = env.GAME_DEVICE_COOKIE;
	if (name === undefined || name === "") return DEVICE_COOKIE;
	if (!COOKIE_NAME.test(name)) throw new Error("GAME_DEVICE_COOKIE must be __Host- and 1 to 64 letters, digits, _ or -");
	return name;
}
export const DEVICE_MAX_AGE = 34_560_000; // 400 days
const VALUE = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes, base64url, unpadded

const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** A fresh device value. */
export const newDeviceValue = (): string => b64url(crypto.getRandomValues(new Uint8Array(32)));

/** The Set-Cookie header that issues `value`, under the cookie `name`. */
export const deviceSetCookie = (value: string, name: string = DEVICE_COOKIE): string => `${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${DEVICE_MAX_AGE}`;

/** The device cookie's value from a Cookie header: the first well-formed copy. A malformed copy ahead of a good one cannot lock the device out; a cookie of any other name (a planted un-prefixed one) is never read. */
export function deviceValue(cookie: string | null, name: string = DEVICE_COOKIE): string | null {
	if (!cookie) return null;
	for (const part of cookie.split(";")) {
		const i = part.indexOf("=");
		if (i < 0 || part.slice(0, i).trim() !== name) continue;
		const v = part.slice(i + 1).trim();
		if (VALUE.test(v)) return v;
	}
	return null;
}

/** The person a device value is: "dev:" and the first 32 hex characters of its SHA-256; no name. */
export async function devicePerson(value: string): Promise<Person> {
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
	return { id: "dev:" + [...hash].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32), display: "" };
}
