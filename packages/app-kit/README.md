# @altimist/app-kit

Build a web App or a game for Altimist: the page build, its Content Security Policy and headers, the head, web app manifest, icons and link card, the checks that a page keeps the App SDK's rules, and a game shell (welcome card, settings, sound, light or dark, share and Add to Home Screen, the tool bar and cards, play by code, the offline worker) with a themeable look and a 3D board.

Version 0.1.0. Apache-2.0 (`LICENSE`); it includes three.js 0.186.1 under the MIT licence (`NOTICE`, `vendor/three/LICENSE`).

**It names no game and carries no brand.** A page built with nothing but the kit uses its neutral theme (plain greys, system fonts) and is complete. Your App brings its own look: its colours, its fonts (served from its own path), and its maker's mark (section "The App's look"). The rules every App on Altimist keeps are in the App SDK, [`docs/sdk/SDK.md`](https://github.com/altimist/app-sdk/blob/main/docs/sdk/SDK.md) and [`REFERENCE.md`](https://github.com/altimist/app-sdk/blob/main/docs/sdk/REFERENCE.md); the checks here (`./conformance`) encode the page rules among them.

Two layers, usable apart:

- **Any App** (a game or not): `./app` (head, manifest, link card), `./icons` and `./make-icons` (icons from one glyph), `./csp` (policy and headers), `./conformance` `appStandard`.
- **A game**: `./build` `buildGamePage` (one page from the kit's template, shell and theme, plus the game's own script and style), the shell in `kit/`, the 3D board, and `./conformance` `kitConformance`. The shell is shaped for board games: its settings carry a 2D or 3D switch.

## What is here

| Export | File | What |
|---|---|---|
| `./build` | `build.mjs` | `buildGamePage({ app, store, script, style, welcome, look })`: the page, one inline module script (the kit, then the game's) and one stylesheet (the kit's neutral theme, the App's look, the kit's shell, then the game's). `gameAssets({ board, read })`: the kit's files the game serves under its own path (three.js and the 3D board at `<base>3d/`). `swVersion(parts)`: an offline worker's version. `kitPath(f)`. |
| `./csp` | `csp.mjs` | `gameCsp(html)`: a game page's Content Security Policy, its two inline scripts and its stylesheet by hash. `gameHeaders(base, csp, more)`: a game's block of a static-assets `_headers` file (REFERENCE.md section 5). |
| `./app` | `app.mjs` | `head(app)`, `manifest(app)`, `cardHtml(app, { mark, palette, css })`, `title(app)`: the head tags, web app manifest and link card (SDK.md section 8). |
| `./icons` | `icons.mjs` | `climb`, `stack`, `hallmark`, `glyphSvg`, `masters`, `markFrom`, `NEUTRAL`: the App's icons from one glyph and, optionally, its maker's mark. |
| `./make-icons` | `make-icons.mjs` | `writeIcons(glyph, mark, dir, palette)`: writes one App's PNG and SVG icons (needs `rsvg-convert` from librsvg on the PATH). |
| `./conformance` | `conformance.mjs` | `kitConformance(game)` and `appStandard(app, files)`: the checks for one game, as `[title, fn]` pairs for a test runner. |
| `./kit/*` | `kit/` | `kit.js` (the shell), `kit.css` (its look, all colours and fonts as CSS variables), `theme.css` (the neutral theme that defines them), `page.src.html` (the template), `board3d.mjs` (the 3D board): inlined or served as they are. |
| `./vendor/three/*` | `vendor/three/` | three.js 0.186.1 (MIT): see its README. |

The kit's files are inlined into, or served beside, every game page byte for byte, so a change to one (even to a comment) changes every game's page, its policy hash and its worker's version.

## An App's data

Each App supplies its own:

```js
export const APP = {
  id: 'example', name: 'Example', base: '/example/', bg: '#111111',
  maker: 'Your studio',            // optional: leads its title ("Your studio Example") and is shown above its name
  description: 'The meta description and the manifest\'s.',
  line: 'The one line on its link card.',
  tags: ['Three', 'small', 'words'],
  picture: 'what the card\'s picture shows, for its alt text',
  glyph: { box: [x, y, w, h], paths: [{ d: '…' }, { d: '…', cut: true }], cell: 440 /* optional */ },
  card: () => ({ style: '…', body: '…', script: '…' }), // the picture on its link card, drawn with its own code
};
```

## Building a game

```js
import { buildGamePage, gameAssets, swVersion } from '@altimist/app-kit/build';
import { gameCsp, gameHeaders } from '@altimist/app-kit/csp';

const html = buildGamePage({ app: APP, store: 'example', script: gameScript, style: gameStyle }); // add look: { css, mark } for your own look
const files = gameAssets({ board: true }); // serve each at `${APP.base}${path}`, with your own files (fonts, icons, manifest, og.png, sw.js)
const version = swVersion([Buffer.from(html), ...Object.values(files)]); // stamp the offline worker with it
const headers = gameHeaders(APP.base, gameCsp(html));
```

`store` is the prefix of every key the page keeps on the device (letters, digits, `-` and `_`).

## The App's look

The kit's `theme.css` defines every variable `kit.css` reads, in neutral greys, for light and dark (`:root`, `@media (prefers-color-scheme: dark)` and `:root[data-theme="dark"], .kit-night`). Your look redefines any of them, with the same three selectors for dark:

```js
buildGamePage({ …, look: {
  palette: { ground: '#13579b', ink: '#fdb975', halo: '#2468ac' },
  css: `@font-face { font-family: "Your Sans"; src: url("{{APP_BASE}}fonts/your-sans.woff2") format("woff2"); }
        :root { --font-head: "Your Sans", system-ui, sans-serif; --ink-accent: #7a5c3a; --sq-dark: #5d4a36; }`,
  mark: '<svg class="kit-lockup-mark" aria-hidden="true" viewBox="…"><path d="…"/></svg>',
} });
```

- `css` is inlined after the theme and before the shell. `{{APP_BASE}}` becomes the App's base path. Serve every file it names yourself: `appStandard` fails a page that names a file under its base that is not served.
- `palette` colours the browser tab's icon (the hallmark: your glyph alone, centred): `ground`, `ink` and `halo` (any subset, each `#rgb` or `#rrggbb`; `halo` may be `null`, for none), as `writeIcons` takes them for your `favicon.svg`. Any other key or value throws. Without it, the tab icon is drawn in the neutral greys.
- `mark` is your maker's mark, an inline SVG of class `kit-lockup-mark` and no `style` attribute (the policy refuses inline styles). The welcome card draws it, a fine rule, then the App's glyph. Shapes with no fill of their own take `--ink-accent`. Without a mark, the lockup is the glyph alone.
- **Fonts and brand are yours to supply and to license.** The kit ships no font. Never use another maker's mark, name or fonts (SDK.md section 8: an App by an outside developer must not use the Altimist shield, the Altimist name as its own, or Altimist's brand fonts).

The variables: `--tx`, `--tx2`, `--tx3` (text), `--ink-accent`, `--page`, `--hairline`, `--chip`, `--on-chip`, `--focus-ring`, `--field`, `--field-b`, `--card`, `--card-b`, `--stage`, `--stage-centred`, `--glass`, `--glass-b`, `--glass-edge`, `--glass-sh`, `--glass-blur`, `--glass-solid`, `--blur`, `--shadow`, `--grain`, `--grain-img`, `--halo`, `--font-head`, `--font-serif`; the board's `--sq-dark`, `--sq-light`, `--pick`, `--pw-fill`, `--pw-edge`, `--pb-fill`, `--pb-edge`; `--live` (a friend is here); and, as `r g b` channels the shell gives its own alpha, `--kit-shade`, `--kit-deep`, `--kit-veil`, `--kit-mark-on-light`, `--kit-mark-on-dark`, `--kit-alert`, `--kit-alert-soft`, `--kit-warm`, `--kit-accent`, `--kit-cool`. `theme.css` says what each is for.

The page starts dark on every launch, and light only once the person chooses it (kept on the device). The browser's bar takes the theme's `--page`.

## The adapter (`Kit.create(a)`)

| Field | What |
|---|---|
| `S` | The game's one state object. The kit reads and writes only `S.three`, `S.sheet`, `S.screen`, `S.mode`, `S.ending` and `S.on` (the online state: `code`, `link`, `failed`, `phase`). A game with no play by code gives `on` an empty record. |
| `app` | The `<main id="app">` element. The game redraws it; the kit prepends the 3D canvas to it. |
| `name` | The App's name as people read it (its title): the share title and the install sheet's heading. |
| `store` | The prefix of every key the kit keeps: `<store>-sound`, `-theme`, `-3d`, `-people`, `-grow`, and `-3d-retry` only with `three.retryAfterDays`. |
| `scope` | The page's path, `"/example/"`: the share link and the worker's scope. |
| `api` | The game room's route, `"/example/api"` (`<api>/device`, `<api>/games/<code>/ws`; `@altimist/game-room`), or `null` with no play by code. |
| `installNote` | The line under the Home Screen steps. |
| `welcomeReturns` | `true` when the first menu's Back brings the welcome card back, `false` when it is taken out once faded. |
| `render` | The game's redraw; the kit calls it after a 3D load, a switch and a worker event. |
| `finishGlides` | Ends any piece in flight; the kit calls it before it changes 2D or 3D. |
| `three` | `{ module, handle, state(), onTap(sq), onHold(sq) }`: the URL of the module that exports `createBoard3d` (the kit's board, or the game's own module that wraps it with its hooks), the `window` name tests read the board from, what it shows (`update`'s fields, below), and the taps. Optional, `retryAfterDays`: a device found unable to draw 3D is remembered as such for good; with a positive number of days, 3D is tried again that many days after the kit first saw that (a new browser, a new graphics driver). |
| `online` | `{ onFrame(f), onClosed(opened, code) }`, or `null` with no play by code. |
| `onSoundOff`, `onSoundChange` | optional: called when sound is switched off, and after either way. |

`Kit.people(store, record)` keeps the names on this device (at most four) and each one's record, under `<store>-people` and `<store>-grow`: `people()`, `savePeople(p)`, `learnerId()`, `learnerName()`, `nameOf(id)`, `growAll()`, `growOf(id)` (through `record`, which turns a kept value, or `null`, into the game's record), `saveGrow(rec, id)`, and `forget(id)`, which takes the name, what they finished and their `-grow` record off the device. Keys the game keeps for them itself (`Kit.keep`) are the game's to clear.

`K.tock(kind)` plays one of `"move"`, `"capture"`, `"double"` (two pieces moving at once), `"alert"` (a warning chime) or `"win"`, made on the device.

## The 3D board

`kit/board3d.mjs`, served at `<base>3d/board3d.js` beside three.js, exports `createBoard3d(options)`. The kit calls it with `{ onTap, onHold, dark, reduce }`; it knows no game. A game hands it what is its own by serving a small module of its own that wraps it, and naming that module in its adapter (`three.module`):

```js
// <base>3d/game3d.js, served by the game beside the kit's files
import { createBoard3d as board } from './board3d.js';
import { piece, plan } from './pieces.js'; // the game's own
export const createBoard3d = (o) => board({ ...o, files: 8, ranks: 8, colours: { dark: 0x5d4a36 }, font: '"Your Sans", sans-serif', piece, plan });
```

| Option | What |
|---|---|
| `files`, `ranks` | The board's size, 8 by 8 by default (at most 26 files). Squares are named `a1` and on; `a1` is dark. |
| `colours` | Any of `NEUTRAL`'s keys, as numbers: `slab`, `inlay`, `light`, `dark`, `first`, `second`, `rim`, `markOnLight`, `markOnDark`, `alert`, `alertSoft`, `focus`; `label` (a CSS colour for the rim's letters); and the light's colours: `sky` and `skyDark` (the sky, in light and in dark), `sun` and `sunDark` (the sun from behind, in light and in dark), `fill` (the light from the front, both), and `skyGround` (the sky's colour from below; `null`, the default, takes the slab's). The light's strengths are the kit's own. Every key but `label` is a whole number from `0` to `0xffffff` (`skyGround` may be `null`); anything else, or a key the board does not know, throws. |
| `font` | The CSS font family of the rim's letters and numbers (system fonts by default). |
| `piece(type, colour, kit)` | Draws one piece: returns a `THREE.Object3D` standing at the origin, about 1 unit across at most. `colour` is `"w"` (the first player) or `"b"`; `kit` is `{ THREE, mat(colour, options), materials: { first, second, rim } }`. Without it, every piece is a plain turned token. |
| `plan(move)` | Turns the game's own move into a glide plan (below). Without it, `glide` is given a plan. |
| `ownShadows` | A boolean (anything else throws). `false` (the default): every mesh of a piece casts and takes shadows. `true`: each keeps the `castShadow` and `receiveShadow` that `piece` set (three.js's default is neither), so a thin rim, say, casts none. |

What the page tells it, with `update({ … })` (each field optional; `three.state()` returns them): `board` (rows of `{ square, type, color }` or `null`), `sel` (the picked square), `targets` (`[{ sq, take }]`), `last` (`{ from, to }`), `alert` (a square in danger), `hint` (`{ from, to }`), `star` and `goal` (a lesson's marks), `side` (`"w"` or `"b"`: whose seat the camera takes), `focus` (the keyboard's square), and `box` (where the flat board is, which the kit fills in).

**The glide plan.** `glide(move, ms)` carries a move that is already made, so the board already shows its result: `{ path, takes, with }`. `path` is the squares one piece visits, first to last (two for a plain move); the piece now on the last square is carried along them, one leg after another. `takes` gives, for each leg, the square of the piece it takes (faded as the mover arrives), or `null`. `with` lists other pieces that move at the same time, each `[from, to]`. `finish()` lands every glide at once, each move whole.

A worked example, a game of discs with jumps that take, is in [`docs/sdk/examples/discs3d.mjs`](https://github.com/altimist/app-sdk/blob/main/docs/sdk/examples/discs3d.mjs): its `piece` draws one disc, or two stacked for a crowned piece, and its `plan` carries a multi-jump along every landing.

## Checking a game

```js
import { test } from 'node:test';
import { kitConformance, appStandard } from '@altimist/app-kit/conformance';
for (const [t, fn] of kitConformance({ html, source, css, tsc })) test(`Example: ${t}`, fn);
for (const [t, fn] of appStandard(APP, { html, manifest, published, headers, mark })) test(`Example: ${t}`, fn);
```

`tsc` is the path to the TypeScript compiler (the built module script is type-checked for names nothing declares); leave it out to skip that check. `typescript` is an optional peer dependency for that reason. `appStandard` checks the head, icons, lockup, manifest, link card and policy, and that every file the page names under its base is served.

## Tests

`npm test` in this folder (or at the repository root): `node --test` over `test/*.test.mjs`. They run the checks against a fixture game (`test/fixture/`, Pebbles), built with the kit alone and with a made-up maker's look, including that each check goes red when a game breaks it, and build a whole App through the package's own exports with no brand at all (`test/outsider.test.mjs`). One check type-checks the fixture's built script, so `typescript` must be installed where the package can resolve it.
