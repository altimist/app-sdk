// The network address a request comes from, as the key of the per-address brakes (routes.ts, account-do.ts). An IPv6 address is keyed by its /64 prefix (one household or one device owns a whole /64,
// so the low 64 bits are no identity at all); an IPv4 address by itself; none by "unknown". Never logged.

/** The first four 16-bit groups of an IPv6 address as a /64 key, or null when `ip` is not IPv6. An IPv4-mapped address (::ffff:1.2.3.4) is the IPv4 one. */
function v6prefix(ip: string): string | null {
	const bare = ip.split("%")[0].toLowerCase();
	if (!bare.includes(":")) return null;
	const mapped = /^(?:0{0,4}:){0,5}(?:ffff:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(bare);
	if (mapped) return `v4:${mapped[1]}`;
	const halves = bare.split("::");
	if (halves.length > 2) return null;
	const left = halves[0] ? halves[0].split(":") : [];
	const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
	const fill = halves.length === 2 ? 8 - left.length - right.length : 0;
	const groups = [...left, ...Array(Math.max(fill, 0)).fill("0"), ...right];
	if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
	return `v6:${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

export function addressKey(header: string | null): string {
	const ip = (header ?? "").trim();
	if (!ip) return "ip:unknown";
	const v6 = v6prefix(ip);
	if (v6) return `ip:${v6}`;
	if (ip.includes(":")) return "ip:unknown"; // not an address at all
	return `ip:${/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) ? `v4:${ip}` : "unknown"}`;
}
