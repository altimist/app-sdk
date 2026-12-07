// The public packages carry no game's name and no Altimist brand asset (the owner's ruling of 4 Dec 2026: the games kit and the game room are public and generic; only
// Altimist's brand fonts and brand assets stay private, and Altimist's own games supply them). Scans every file of every package under packages/ (node_modules, dist and
// generated files aside) for:
//   - a game's name (Altimist's games, by name) in a path or a file, in any package (app-auth's own tests aside: they use "checkers" as a sample App id, and app-auth's
//     runtime test already keeps its source free of game names);
//   - a font file, or a file named like the design system's own (its logos, altimist.css, tokens.json, the chassis);
//   - the brand's type (its font families by name);
//   - the exact bytes of a brand file, a path of the brand's logos, or a colour of the brand's palette: these are matched by SHA-256 fingerprints (below), so this test
//     does not itself carry the logos or the palette. They were taken from the design system's files (its logos, tokens and stylesheet, and its fonts) and from every colour
//     the private games kit used, white and black aside;
//   - in the games packages' shipped code (app-kit, game-room: not their tests, READMEs, package.json, LICENSE or NOTICE), the name Altimist itself, except as the npm
//     scope @altimist/ and the altimist.app host, so nothing these packages draw names Altimist.
// It also checks each package's LICENSE is the root one (the publish script checks the same, but only for a package it is about to publish).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const sha = (b) => createHash('sha256').update(b).digest('hex');

const FILE_PRINTS = new Set([
	'0a9a2c878a8c4573ecc9dda8aedad0c108fba6c8937687fb1e10607180898362', '1f6426c6c9f76fd9ccbeb56ef2069065c0cabe3f96ca7331c6740a39c624c6b7',
	'4543027b56fc556393b4325e6626e226142f96739becf393d5cf87728e3a63eb', '5062376e8a74f8e2a4eac7764592d2904fd0310a19868745d38b88f8cf2ad51b',
	'54d53c8cba3fef2afda96a9cbb5e6558ec1b9fac881482101f5c202a093d317a', '6ea200adb3230c52de2726fbeaa15a6842921fb82bf91c9fa32e0694fc7fdbf6',
	'ac623c28e1d2dba1003fc1d520005d7875bb08301ffe0f3fb3798dc7095502ea', 'ad1fde797da9b4d29bee04b46b8aadd2ce7031a71c0c61a4833cf0f95784ff46',
	'bdf136d08e5f3db4cafb304b26c4054ed5ddd2ca1fae82d002d52907dcc68554', 'c675f9dba540d4c12e3df4cc9bcdbe612da880d87dd4721ccfd67be8fedac9c8',
	'c70fd5add72a7c0601decbe838d9ef9f43d213fbf860f614df041aea686ee5ee', 'c8d9d752e109d7e98acadfcbdccc71f484fb8a82308b7af770987e61d7140e09',
	'd35085fb7b395d9657f07dd309e09e47a538684c75c5687e488ec83058c25d6c', 'df50cb13e0466905a014b989a576caf7ade0c63719e8450cca35292914bdf002',
]);
const PATH_PRINTS = new Set([
	'11742db2ec4b250b4a11cf3c79a8457fd62920de1bc2b75c3307daab6775186b', '19327c3d99f8cff281860acd2fd78fda800622e6da38748c72351917c95041ee',
	'1e98cf23213d8466815953d4d8f03f27cfea771ca0ec65909897a8cd5209f05b', '2565e735d4eef831ec81ea466f5889018e71a1ff72118320bf558107a7e4a94c',
	'5196cd29804e5ab581ed66d1cb103b7e6b263866c5557a3ff4c2a00393057175', '54433c5946c6f807077903acae0ef9f56caf95f9daca634c933a6b0ac2ec5a45',
	'6bbe8824c9e845fb3156dc081e38abdd7c8610e293987c8953ad3bc855f08f65', '7faf91e841d11b9b44a0d7434f065822b22456c4f94ad366aeb6af87e82ddbcd',
	'911aa99435647a4fe06a89de6439c1f7e8794a084fb4d91732d6118d9d7fcd26', '98a05e3db94015600254c30e85d5fa982545a18c7768df6b78284e32f739adca',
	'a4470d36a2a7c09421c02b57258fbe698e97e5079522c6c32b54e9f361eab4cd', 'a8008f3f8883076b275a5b1539f2c254b1bba56158341ef69f23ae5408395076',
	'aa6b27c1c9f63a7764fffb870a967b58300e23374e03cc8625ae6feeb6a1f116', 'bb1e2f3135c8df183a79f1a4da5994c3bbb2f04af87a2a375505e4b61d14d082',
	'c16689a8a09c4b0e2dc42d9b1c3022c1303c01165aa65c1b84ea8b4d42d26961', 'cb99c4a53cfe62978b914a7cc0eec61de4c9b6f315a264f0ee184648fb4ed9de',
	'd35549e656847126cc5074ecb506eb28b2bfe53d2965fa3de8b16984cb1e771d', 'dbff24b798056567e1be5fedd7a150cc75002a502952c8bf567d32ab68406388',
	'e13dc0940813d541bdf16e9ea58e78cf9e686e6621cc4c5d2a87099242904791',
]);
const COLOUR_PRINTS = new Set([
	'005341fb1a07edb158bdbd7afdd36f2a409e5afa1f6f1168405c1587256556e6', '00f7c7e340f1fabe830589ff7af604582a455cbe7a8bb4cdba4d0b6990141778',
	'01f5e97fedc51f55ea1ce7077c39c800e91bb1f9a6f2bf091c0875a0963bdd46', '05652c92d5a3b7dfbf184e6d6a8448f11b20d86dec046ade24375a02165531ee',
	'05b15e29f892e80200e8620cd9c22094cd035316df580d3b5be87ba8232f7b99', '05e7ca2ad4282392993b28e50428d131e3d019b4d47d9c666007b2c47b67e082',
	'065d767de6e04d68d0818546947f754c8ee950bd0081527760580ce0929f8bef', '0d4e9d8c4900f23c2ed0c159212b3799dcf02290a5375fc58f52bedac3a7a5fb',
	'0e0d67eaf8335f89aca47ff1c57a23ab8bb657ea3ab6950f648f4abd6acba21f', '1145e5f80a439cb53decc53a3b67cb3d388b4c9bb60637712015fe6a76bdb0bc',
	'1406d0649f8a36896038d22a446ea20a76a0c0cd4dd640c775be7c6e9ded4445', '14314d3b9f965e800415bdad9740ecb4c7e67dbdbaab9f8684c045b6868bd6ba',
	'16fcff52205d4a283a0a712ce1a5a0b5e1cd91a4bff94d587da0b69a191b38d0', '17348fa2dac06380676aab0af74bbfac8a303407f7a1b206ab03f103aac7f059',
	'1de58a289cc198465889ffb803d0a7b787db880aa2945223c9392d6c292a14a8', '1f0112e8b98b9c03c27117d59d5664146c7e68fbd5a52e30763123c823d36c51',
	'2097a383efe5f3260898d7d2f4d2cd47bd9cfde14dbe67cb54b906e8df0d088c', '21fcadb28a90d436df0d8aa62a8c96799dc30950a17711b8bdfb5e6fcd5d8330',
	'23ecb2715df3c2edca734021dbf1fe135fb3ee57c1d8d332e06e772b33d929a8', '240250afb526c3f1404f917c6fb03177ac98b9c94d72f4e252a79250bb5fec6e',
	'2c7468dc7404871e471ec0cd167bbea04a87d7bd101e360a2988597b4bd11ea2', '3392a34b4c06dc2d4239aebe1b54167e94a90e27e26e7e9b225a830e53c97f69',
	'3457597bed45735369832d62782197915e745a3c5bac363cd4e488ec3cd85cc5', '352e5386ae80078de0969d0b4037b618b013ff55e073825e7eb50cabcc1dc830',
	'36e8d1eb374d8b4b9c8bc1ee0de8f79902468351339ef1a31dc136c4891acbaf', '3780b5a11ef83505a0ad81c8265d1106e98ad920894a804304309c196df77894',
	'38ab30950c03862aabbfb55e46898cd74d7e8723009c6ffcb9c0eca71912ded3', '3b875c084583f5683ae96a9a1ed2fb73526748e9129a1205955edfd9be25ec7b',
	'3c5afb84987d7a710fc78dea98cd2be1b3977d0aba1e2e300ce1bde98475469b', '3f2452d1f5ecdce758031647f159a2c393d21e63b15ecf40628a301104e2047e',
	'3fdf6a1349c5a81deef5d16a3f4ec64ba3bdbe2cedb55376185db6439c3cedfc', '41939a89c767a4f2db40617ea9d45cf1ffa734986b85869580f7a339479b548a',
	'48ee03830580a6aa7f56ee528b4f607af02d9517303d9639865b1bf07a405948', '4e2b32bbffb302a21f3cf71c37e17879111a234cefdd76c3270ed9173cf11126',
	'4e5ac68c3c138fa787799655b27afa8b360856e497a69dbede4bee034cf2a95c', '58c9542afe02b41bd9557da6214e5d7a343c0cd82806c12bb526581c5504d195',
	'6265ec469c5ca3699dbf2ca5d2ce23961e26288846bfac4258ae8f70e29776dd', '62f248e38a0ecf2077c32a63f38a8cee033956de2602ab8b0f93c230568a825d',
	'68273fd0f2b488825c19c0c984d080102251d7fa2d761cec059c6aa2b848661f', '6d638550ef01e9ff3046ed0c39dc598321d37682a074a3dbc55a239fba6fbaf7',
	'6e7852ad9b386986ffcec7585b6623071e5f73b53263368279935252680ff5de', '6e99d0331bbcbf9fe984975bb0e472b2cc6a43f2b96213b710f8e0b87d2d8541',
	'6f413df6e4942c6a4cb4574a3bebf4c54dfca1007b61626f40c860f32fd2ff09', '72c85062273d0ee633ae917bbcf1ea2bdb1901782000757455fb83c5ceedde12',
	'7931544a8879fa3bc437861f199df84795351bfe71bfb02b229dbc25e33f074d', '798c65fe52f9e6c0695e9440d57d1d222df16b13850c10f9b4560a6c85387179',
	'7c4b3672288718c6ab9a28c1130c55fb3a4ff3cb6691c8e0b1385facd45d73fa', '868c1c0c8bbd26f0e6c9557afce2c80d116d48844ab619e5955db72fe5ce51b3',
	'883188f6117b5c62336603aa8862ae17b1c3bd0d000d4e92a107def9acda6596', '88d533765c2b26e6423d5317eebb41b9adbb223777d7c809c8da65c5390d7e72',
	'88dacdac9603c3a50396593cbdead22f32e5d07228a9d1246a91912015c5695e', '8b878a4de51cb85839994d592fa343b55a9141ad3ba1b795b433bf8bb42a91aa',
	'8fa07569fefae122d2eece0da2144fea0fbd32b2d78fba7480448f45ffc08d9d', '94ed367571157c2f8e0e7ffe0c5c0b8872edd3813bb6dc2fe859d7d267bef28d',
	'96dd68ee0340384ebe8e65b1044250148920600fbed4c865e5fb940d28ce65f3', '975cbe608ff52e0ea9fd98395c319b7497aadd18146577632046106765bbe395',
	'a3978370c84ccc4ab1200813b16ebf13ea17cd455059a878d92e48004d7a5538', 'a42761ca791cb40f1392befe2aa0583f36a2235bde5475e432cdc2ac0b9fc09a',
	'a69015d849ef0f6df89c7d7958e87feba193ab60a6a846e6b56a3ee18024eeca', 'a82f66ccf448c9686e766743cd91c8e7fc924224bf97f386211e80f5d85ca061',
	'aa2f4c9fff9b5f31e3de1249c33739e9df8e5afde46b6af37e8461a17da088d0', 'aa86cdae9c80eea133c83973e894e479c7f7338251178b5ac6e82836a15fca62',
	'acf60714e2d9d9d62b1f10923d296380aa5b18e70b9ab299847c7cea939fa4b7', 'ad06448dc73e5a566471029b313313e35f440db8088865d8d733af17e5199196',
	'addd46f7dc47a64ab766c9f0ab52ca03b0117150180a6854e498d7b178f640da', 'b188cbd8b1407b9075311e580f3617d284100cc26664d75e71d7c7c969bab4c9',
	'b24b48456e4e3df1aa708c267e05cf91a44fada7307bb072fd412413c87fb85a', 'b69b91b5af11012cd2f35746d6a30c64202c710ecf7f60c388ec1cd5c81578ea',
	'b8fee4b7b7289a826ceb951ac548fa8000988b1f6df070440650eee6fa12cee4', 'bdcefe37c0cfd05c7f57d7a5b7f239f5855e6027fccd45d343572bcba8c1dfa4',
	'c225773a84d04351479c27993119975f2f16e2e66abd6b7ff7c56e5a2a1b260c', 'c53f3a6e9f80390ea2e1401219c7f7d3b462cd794ad5d7b8206190c3f32fcace',
	'cf8a133cb88af99cb49963c9eeeba58a6c81fcc79950a9b6f72c4659d111491c', 'd138c87bc11dd7470aff4ebb446533f04894b446819a6572dbec9231325804c9',
	'd1d563507d7533450eaf549e9dde6b7b188ecdb86a8952aed72e93e5f9888e49', 'd5d0289ec7063e4b02e190a5e035853e7eb887c068c59779f2da0c97cfb60f6c',
	'd6821e1b990345de066185031b6cbd680487b18c57bae2c0d39ffd63795fa058', 'd7eebbed13e335f4faa536b393021b87bee1b33d6d063263769bc6bf83adcb6b',
	'd91575e2844af882373b1cbd4a1dccf170ec53db4281da55a5f4076e91b8fd93', 'e10246a05314f22218478262fdd707b0becd56011945ca1b6df26d20c40dc4eb',
	'e5a81febf6b359f2135276ce45f2c45b95f92133a9c859e13d4810a7cc278488', 'e885d1128e8f99d9d08df5b51f3254b77f0858ff653fa8f3ec1f754bb7a0e531',
	'eac1169b22ae8db743e11e2d631486d171a854d6624f533e163d3b2381e5a5d8', 'ead8253ac8b34916d35608167fba7843f72939570aa57b8edc09ca8afddb24f9',
	'ed4c5f142c7f3ea8b238be7802ebcecb0066bc6dc130ca6aeba229a7e682b390', 'eeed015ff87fc64842420c892823b976d3c131768ea2028560cea6561a85e4e5',
	'ef61f04500f835bcc699386de728729152077a8fa6a18a894960af74478b1900', 'f1f48552f024cd6424b5072aa9a0a3fa6f5a207bf83018d310b48e1680c3dbe8',
	'f2db8592eb841d0a7f36be32e20ac7bfe7518708f1f6cecf80fb377bef66392d', 'f3436e7108f75683084ac29c0abd40009d69772a44e202aff91434feaf28558b',
	'f6dcb208520ca9ab2b3bc119afad715a1f6958c13e9095c1a8955cf5462ea867', 'f8dc05f81eb15fc0e9b45011706f65b127bc0d7f16c693e6805899481feebddb',
	'fe73728705e1eb7c6766daad117d70bae640a9417308acaf59d8c5b813472b37',
]);

export const GAME_NAMES = /chess|checkers|draughts|starsmith/i;
const FONT_FILE = /\.(woff2?|ttf|otf|eot)$/i;
const BRAND_FILE = /logo-(symbol|horizontal|stacked)|altimist\.css$|tokens\.json$|chassis/i;
const BRAND_TYPE = /brandon|bell\s*mt/i;
const GAMES_PACKAGES = /^packages\/(app-kit|game-room)\//, NOT_DRAWN = /\/test\/|\.md$|package\.json$|\/(LICENSE|NOTICE)$/;
const NAMES_ALLOWED = /^packages\/app-auth\/test\//;
const SKIP = /(^|\/)(node_modules|dist|\.git|\.wrangler)(\/|$)|worker-configuration\.d\.ts$/;

/** Colours in a text, as six lower-case hex digits: #rgb, #rrggbb, #rrggbbaa, rgb(r g b) and rgb(r, g, b), 0xrrggbb, and a bare "r g b" custom property (`--x: 1 2 3;`). */
export function colours(text) {
	const out = new Set(), hex = (ns) => ns.map((n) => Number(n).toString(16).padStart(2, '0')).join('');
	for (const m of text.matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) { let h = m[1].toLowerCase(); if (h.length === 3) h = [...h].map((c) => c + c).join(''); out.add(h.slice(0, 6)); }
	for (const m of text.matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/g)) out.add(hex(m.slice(1, 4)));
	for (const m of text.matchAll(/0x([0-9a-fA-F]{6})\b/g)) out.add(m[1].toLowerCase());
	for (const m of text.matchAll(/--[\w-]+:\s*(\d{1,3}) (\d{1,3}) (\d{1,3})\s*[;}]/g)) out.add(hex(m.slice(1, 4)));
	return out;
}
/** Colours written as hsl(), hwb(), oklab() or oklch(), converted to sRGB 0-255. A conversion rounds, so the scan matches these within one step on each channel. */
export function convertedColours(text) {
	const out = [], num = (x, scale = 1) => (x.endsWith('%') ? (parseFloat(x) / 100) * scale : parseFloat(x));
	const clamp = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
	const hsl = (h, s, l) => { const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))); };
	const fromLinear = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
	const oklab = (L, a, b) => { const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
		return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(fromLinear); };
	for (const m of text.matchAll(/\b(hsla?|hwb|oklab|oklch)\(\s*([-\d.]+(?:deg|%)?)[\s,]+([-\d.]+%?)[\s,]+([-\d.]+%?)/gi)) {
		const [f, x, y, z] = [m[1].toLowerCase(), m[2], m[3], m[4]];
		let rgb;
		if (f.startsWith('hsl')) rgb = hsl(parseFloat(x), num(y, 1) > 1 ? num(y) / 100 : num(y, 1), num(z, 1) > 1 ? num(z) / 100 : num(z, 1));
		else if (f === 'hwb') { const w = num(y, 1), bl = num(z, 1); rgb = hsl(parseFloat(x), 1, 0.5).map((c) => c * (1 - w - bl) + w); }
		else if (f === 'oklab') rgb = oklab(num(x, 1), num(y, 0.4), num(z, 0.4));
		else { const h = (parseFloat(z) * Math.PI) / 180, C = num(y, 0.4); rgb = oklab(num(x, 1), C * Math.cos(h), C * Math.sin(h)); }
		out.push(rgb.map(clamp));
	}
	return out;
}
const near = ([r, g, b]) => { const out = []; for (const dr of [-1, 0, 1]) for (const dg of [-1, 0, 1]) for (const db of [-1, 0, 1]) out.push([r + dr, g + dg, b + db].map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')).join('')); return out; };
/** A font carried inside a text file: a data: URL of a font type, or base64 that starts like a font file (WOFF2 "wOF2" and WOFF "wOFF" encode as d09GM… and d09GR…,
 *  OpenType "OTTO" as T1RUTw, TrueType 00 01 00 00 as AAEAAA). */
const EMBEDDED_FONT = /data:(?:font\/|application\/(?:x-)?font)|;base64,\s*(?:d09G[MR]|T1RUTw|AAEAAA)|\bd09G[MR][A-Za-z0-9+/]{40}/;
/** Every quoted string of 12 characters or more, and every SVG `d` attribute: where a logo's path would be. */
const strings = (text) => [...text.matchAll(/\sd="([^"]+)"|'([^'\n]{12,})'|"([^"\n]{12,})"|`([^`]{12,})`/g)].map((m) => (m[1] ?? m[2] ?? m[3] ?? m[4]).trim());

/** What is wrong with one file, as a list of reasons. `path` is relative to the repository; `prints` are the fingerprints to match. */
export function findings(path, bytes, prints = { files: FILE_PRINTS, paths: PATH_PRINTS, colours: COLOUR_PRINTS }) {
	const out = [], text = bytes.toString('utf8'), vendored = /\/vendor\/three\//.test(path), inPackage = path.startsWith('packages/');
	if (inPackage && GAME_NAMES.test(path)) out.push(`its path names a game`);
	if (FONT_FILE.test(path)) out.push('it is a font file');
	if (BRAND_FILE.test(path)) out.push('it is named like a design-system file');
	if (prints.files.has(sha(bytes))) out.push('its bytes are a brand file\'s');
	if (vendored) return out; // three.js: pinned by its hashes in app-kit's own tests
	if (EMBEDDED_FONT.test(text)) out.push('it carries an embedded font');
	for (const s of strings(text)) if (prints.paths.has(sha(s))) out.push('it carries a path of the brand\'s logos');
	for (const c of colours(text)) if (prints.colours.has(sha(c))) out.push(`it uses a colour of the brand's palette (fingerprint ${sha(c).slice(0, 12)})`);
	for (const c of convertedColours(text)) if (near(c).some((h) => prints.colours.has(sha(h)))) out.push('it uses a colour of the brand\'s palette, in another notation');
	if (!inPackage) return out; // the rest of the repository: bytes, embedded fonts, logo paths and colours only (its documents may name the games and the brand's fonts)
	const name = GAME_NAMES.exec(text); if (name && !NAMES_ALLOWED.test(path)) out.push(`it names a game: "${name[0]}"`);
	const type = BRAND_TYPE.exec(text); if (type) out.push(`it names the brand's type: "${type[0]}"`);
	if (GAMES_PACKAGES.test(path) && !NOT_DRAWN.test(path) && /altimist/i.test(text.replace(/@altimist\/|altimist\.app/gi, ''))) out.push('it names Altimist');
	return out;
}

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => { const p = join(dir, e.name); if (SKIP.test(relative(ROOT, p))) return []; return e.isDirectory() ? walk(p) : [p]; });

test('no package carries a game\'s name or an Altimist brand asset, and no file anywhere in the repository carries a brand asset', () => {
	const files = walk(ROOT);
	assert.ok(files.length > 80 && files.some((f) => f.endsWith('kit/board3d.mjs')) && files.some((f) => f.endsWith('game-room/src/routes.ts')) && files.some((f) => f.endsWith('docs/sdk/examples/discs3d.mjs')), `the repository was found (${files.length} files)`);
	const bad = files.map((f) => [relative(ROOT, f), findings(relative(ROOT, f), readFileSync(f))]).filter(([, r]) => r.length);
	assert.deepEqual(bad, []);
});

test('every package\'s LICENSE is the root LICENSE', () => {
	const root = readFileSync(join(ROOT, 'LICENSE'));
	for (const p of readdirSync(join(ROOT, 'packages'))) assert.ok(readFileSync(join(ROOT, 'packages', p, 'LICENSE')).equals(root), `packages/${p}/LICENSE`);
});

test('the scan goes red on each thing it looks for (made-up fingerprints, so the test carries no brand)', () => {
	const fake = { files: new Set([sha('brand file bytes')]), paths: new Set([sha('M0 0H10V12L5 14L0 12Z')]), colours: new Set([sha('0a0b0c')]) };
	const one = (path, text) => findings(path, Buffer.from(text), fake);
	assert.deepEqual(one('packages/app-kit/kit/x.js', 'const ok = 1;'), []);
	assert.match(one('packages/app-auth/src/x.ts', '// the Checkers board').join(), /names a game/);
	assert.match(one('packages/app-kit/chess.mjs', '').join(), /path names a game/);
	assert.match(one('packages/app-kit/kit/fonts/x.woff2', '').join(), /font file/);
	assert.match(one('packages/app-kit/kit/logo-symbol.svg', '').join(), /design-system file/);
	assert.match(one('packages/app-kit/kit/x.css', 'font-family: "Brandon Text";').join(), /brand's type/);
	assert.match(one('packages/app-kit/kit/x.bin', 'brand file bytes').join(), /bytes are a brand file/);
	assert.match(one('packages/app-kit/kit/x.svg', '<path d="M0 0H10V12L5 14L0 12Z"/>').join(), /path of the brand's logos/);
	assert.match(one('packages/app-kit/kit/x.js', "const shield = { d: 'M0 0H10V12L5 14L0 12Z' };").join(), /path of the brand's logos/);
	for (const c of ['#0a0b0c', '#0A0B0Ccc', 'rgb(10 11 12)', 'rgba(10, 11, 12, .5)', '0x0a0b0c', '--x: 10 11 12;']) assert.match(one('packages/app-kit/kit/x.css', `a { b: ${c} }`).join(), /palette/, c);
	assert.match(one('packages/game-room/src/x.ts', 'const DEVICE_COOKIE = "__Host-altimist_game_device";').join(), /names Altimist/);
	assert.deepEqual(one('packages/game-room/src/x.ts', 'import "@altimist/game-room"; // https://example.altimist.app'), []);
	assert.deepEqual(one('packages/app-kit/README.md', 'For Altimist.'), [], 'a README may say what the package is for');
	assert.deepEqual(one('packages/app-kit/LICENSE', 'Copyright Altimist Ltd.'), [], 'the licence names its copyright holder');
	assert.match(one('packages/app-auth/src/x.ts', 'urn:altimist:app:checkers').join(), /names a game/);
	assert.deepEqual(one('packages/app-auth/test/x.ts', 'urn:altimist:app:checkers'), [], 'app-auth\'s tests keep their sample App id');
	assert.deepEqual(one('packages/app-kit/vendor/three/three.module.js', 'chess #0a0b0c'), [], 'three.js is pinned by its hashes instead');
	// other notations, near the print (a conversion rounds); the made-up print is rgb(10 11 12)
	const hsl = 'hsl(210 9.0909% 4.3137%)', ok = 'oklch(0.1489 0.0027 248.1)';
	for (const c of [hsl, 'hsla(210, 9.09%, 4.31%, .5)', ok, 'hwb(210 3.9% 95.3%)']) assert.match(one('packages/app-kit/kit/x.css', `a { b: ${c} }`).join(), /another notation/, c);
	assert.deepEqual(one('packages/app-kit/kit/x.css', 'a { b: hsl(120 60% 50%) }'), [], 'another colour is fine');
	// embedded fonts
	const D = 'data' + ':', W2 = 'd09G' + 'Mg'; // built here, so this file does not itself look like it carries a font
	for (const t of [`src: url("${D}font/woff2;base64,AAAA")`, `src: url(${D}application/font-woff;base64,AAAA)`, `url("${D}application/octet-stream;base64,${W2}ABAAAA")`, `const f = "${W2}ABAAAAA${'A'.repeat(60)}";`, `url("${D}application/octet-stream;base64,${'d09G' + 'Mk9UVE8'}AAA")`, `url(${D}x;base64,${'T1RU' + 'TwAB'})`]) assert.match(one('packages/app-kit/kit/x.css', t).join(), /embedded font/, t);
	// outside the packages: bytes, colours, logo paths and embedded fonts, never names
	assert.match(one('docs/sdk/examples/x.mjs', 'const c = 0x0a0b0c;').join(), /palette/);
	assert.match(one('docs/x.md', `colour ${hsl}`).join(), /another notation/);
	assert.match(one('scripts/x.mjs', '"M0 0H10V12L5 14L0 12Z"').join(), /logos/);
	assert.match(one('docs/x.md', `${D}font/woff2;base64,AAAA`).join(), /embedded font/);
	assert.deepEqual(one('docs/x.md', 'Checkers uses Brandon Text, by Altimist.'), [], 'documents may name the games, the brand and its fonts');
});
