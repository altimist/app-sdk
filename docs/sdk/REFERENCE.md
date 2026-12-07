# The Altimist App SDK: reference

Version 2.1 (draft for review), 4 December 2026. The companion to [`SDK.md`](./SDK.md), which explains why; this file says exactly what. Where they differ, this file is right.

Labels, as in `SDK.md`: **Shell** (the Altimist application enforces it today), **Listing** (a requirement a new entry must meet before signing), **Planned** (part of the contract, not available or enforced yet). A label in a section heading applies to every row of that section.

---

## 1. Words

| Word | Meaning |
|---|---|
| Shell | The Altimist desktop application: the bar, the Space, the permission screen |
| Space | Where an App opens, in a pane |
| Web App | An App that is a web page on its own host; the SDK's `remote` kind |
| Module | An App compiled into the shell. Altimist only |
| Listing | The signed JSON list of web Apps the shell may open |
| Eligible | An entry that is valid **and** passes every rule of section 3.3 |
| Shown | Eligible, not pulled and not already added: it appears in the App Registry |
| Can be added | Shown, `status: "available"`, and fewer than 200 Apps already added on this computer (a `soon` entry is shown without Add) |
| Capability | A declared ability beyond the App's own page, shown to the person before they add it |
| `<id>` | The App's identifier, its path and its host label |
| Staging | Altimist's testing environment, with its own listing and its own hosts |

## 2. Identifier and address

| Rule | Value | Label |
|---|---|---|
| `id` | `^[a-z]{2,12}$`: 2 to 12 lower-case letters (at least two, so every listed id can also be a sign-in client id, section 8.1) | Shell |
| Reserved ids | `settings`, `home` | Shell |
| Ids taken by built-in Apps | `notes`, `ensemble`, `connect` (and any later built-in); an entry with such an id is never offered | Shell |
| Ids that are host names | an `id` that is, or reads as, a reserved label or a look-alike (the rows below) is never offered, in either environment | Shell |
| Production origin | `https://<id>.altimist.app` | Shell |
| Staging origin | `https://<id>-staging.altimist.app` | Shell |
| The page | `<origin>/<id>` | Shell |
| Origin form | exactly `https://<host>`: no path, query, fragment, trailing slash, port, user name, `@`, `*`, `%`, `\` or whitespace; printable ASCII only; at most 120 characters | Shell |
| Host on `altimist.app` | one label matching `^[a-z0-9]([a-z0-9-]{0,40}[a-z0-9])?$`, not starting `xn--` | Shell |
| Reserved labels | `login`, `id`, `www`, `app`, `api`, `mail`, `auth`, `altimist`, `admin`, `account`, `accounts`, `signin`, `staging` | Shell |
| Look-alike labels | the label is read with `0` as o, `1` as l or i, `3` as e, `5` as s; refused if any reading equals a reserved label or starts with `altimist`, if it starts `alti` and a digit, or if it has more than 256 readings | Shell |
| The host label names the App | the label is exactly `<id>` in a production build and `<id>-staging` in a staging build: never another App's host, never the other environment's. An entry that breaks it is never offered or opened, and the tool that signs the listing refuses to sign it | Shell |

The shell also accepts Altimist's shared hosts, `https://app.altimist.com` in a production build and `https://staging.app.altimist.com` in a staging build, but only for a fixed list of Altimist's own Apps that have not yet moved to `altimist.app` (`chess`, and `checkers`, whose listing has already moved to `https://checkers-staging.altimist.app` and which leaves this list in a later shell). They are never given to a new App.

## 3. The listing

```json
{ "schema": 1, "serial": 7, "apps": [ { …entry… } ], "signatures": [ { "kid": "<key id>", "sig": "<base64 Ed25519, 88 characters>" } ] }
```

### 3.1 The whole listing (Shell)

| Rule | Value |
|---|---|
| Size | at most 1,048,576 **JavaScript string characters** (UTF-16 code units, not UTF-8 bytes) and at most 500 entries; more is refused, not cut |
| `schema` | `1` |
| Signatures | at least one is required. `signatures` is a list of at most 16 `{ kid, sig }`: `kid` names one of the keys the shell trusts (a lower-case letter, then at most 31 lower-case letters, digits or `-`), and `sig` is base64 of an Ed25519 signature (86 characters then `==`). The older single field `signature` is still read, as the key from before the list. Signatures are outside the signed text and are verified over it. The listing is valid when at least one signature verifies with the trusted key its `kid` names; a signature by an unknown key, or one that does not verify, counts for nothing |
| Signed text | the canonical JSON of `{ schema, serial, apps }`: object keys sorted (UTF-16 order) at every depth, arrays in order, no whitespace, values as `JSON.stringify` writes them. Re-indenting a listing does not break it; changing anything it says does |
| `serial` | a whole number from 1 to 2⁵³ − 1 |
| Replay | the shell remembers the highest serial it has accepted and one signature of that listing (the first that verified). A lower serial is refused; the **same** serial is accepted only when one of its verified signatures has the **same bytes** as the remembered one (an older record with no signature accepts it and records one) |
| Other top-level fields | not signed, ignored |
| Order of entry checks | each entry is checked on its own and a malformed one is dropped, never repaired; **then** any `id` that appears more than once among the remaining entries is dropped entirely |

### 3.2 An entry (Shell)

| Field | Rule |
|---|---|
| `id` | section 2 |
| `title` | text of 1 to 40 characters. To be eligible it must also be **plain words**: none of the Unicode dashes (U+2012–U+2015) or the minus sign (U+2212), no middle dot or look-alike, no bidirectional, zero-width or blank-drawing character. The ASCII hyphen `-` is allowed. (The shell builds window titles from it) |
| `oneLine` | text, 1 to 120 |
| `description` | text, 0 to 2,000 |
| `category` | text, 1 to 40 |
| `publisher` | text, 1 to 80 |
| `version` | `^\d{1,6}\.\d{1,6}\.\d{1,6}$` |
| `origin` | section 2 |
| `capabilities` | a list of known capability words, no repeats; section 4 says which are offered |
| `status` | `"available"` or `"soon"`; only `available` can be added and opened |
| `pulled` | optional. Absent, `null` or `false`: not pulled. Any other value pulls the App; the person reads `pulled.reason` if it is text of at most 200 characters, otherwise "Altimist has taken this App down." |
| `icon` | section 3.4. A bad icon is replaced by a plain rounded square, never a reason to drop the entry |

"Text" means a string with no control or invisible characters (U+0000–U+001F, U+007F–U+009F, U+200B–U+200F, U+2028–U+202E, U+2060–U+206F, U+FEFF) and no leading or trailing space. Lengths count JavaScript string characters.

### 3.3 Valid is not eligible (Shell)

An entry that passes 3.2 is eligible only if **also**: its `id` is not a built-in App's and does not read as a reserved host name (section 2); its `origin` is its own host for this build (section 2, "The host label names the App"); it declares no capability that is unavailable to web Apps (section 4); its title passes the plain-words rule; and the shell can build a valid pane for it. Otherwise it is silently left out of the App Registry (section 1 defines shown and can be added).

### 3.4 The icon (Shell)

Two filters, both must pass:

1. **The listing's allow-list.** At most 1,500 characters. Each element is one of the elements below, self-closed, with **at least one** of its own attributes, each attribute at most once, each value 1 to 400 characters of digits, letters, space, `.`, `,`, `+`, `-`. Anything else empties the whole icon.

   | Element | Attributes |
   |---|---|
   | `path` | `d` |
   | `rect` | `x`, `y`, `width`, `height`, `rx`, `ry` |
   | `circle` | `cx`, `cy`, `r` |
   | `line` | `x1`, `y1`, `x2`, `y2` |
   | `polyline`, `polygon` | `points` |
   | `ellipse` | `cx`, `cy`, `rx`, `ry` |

2. **The shell's mark rule.** 1 to 12 elements, and every value made only of digits, `-`, `.`, `,`, white space and the SVG path letters `M L H V C S Q T A Z` (either case). So `+` and other letters pass the first filter but fail this one, which also empties the icon.

The shell draws the icon as strokes.

## 4. Capabilities for web Apps

| Word | Permission screen | Status |
|---|---|---|
| *(none)* | that the App asks for nothing beyond its own page | available |
| `window` | "Open in a pane of your Space." | available; added by the shell to every web App; declaring it gives no extra access |
| `account` | "Use your Altimist ID to sign you in." | **Partly**: today it lets the pane navigate to Altimist ID's sign-in page for its environment; per-App tokens and the shell calling the routes of section 8 are Planned |
| `camera` | "Use your camera and microphone when you start a call." | **Not eligible**: a listed entry that declares it is never offered, and every listed App's pane refuses all media and device permissions (Shell) |

Every other capability word (`mic`, `recording`, `terminal`, `browser`, `analytics`, `notify`, `store` and others) is for built-in modules: a listed entry that declares one is never offered (Shell).

## 5. Headers (Listing)

For an App at `/<id>/` served as static files:

```
/<id>/*
  X-Robots-Tag: noindex, nofollow, noarchive, noimageindex
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Permissions-Policy: microphone=(), camera=(), geolocation=()
  X-Frame-Options: DENY

/<id>/
  Content-Security-Policy: <the page's policy, 5.1>

/<id>/sw.js
  Cache-Control: no-cache
  Content-Security-Policy: default-src 'none'; connect-src 'self'
```

`X-Robots-Tag` is Altimist's default while its Apps are on staging; a production App that wants to be found by search engines may leave it out. Keep `Permissions-Policy` as shown: no listed App may use the camera, microphone or location (section 4).

### 5.1 The page's policy

| Directive | Value | Why |
|---|---|---|
| `default-src` | `'none'` | nothing not named below |
| `script-src` | `'self'` and the sha256 of each inline script | no `'unsafe-inline'`, no `'unsafe-eval'` |
| `style-src` | the sha256 of each inline stylesheet (and `'self'` if it has stylesheet files) | no inline `style=""` attributes |
| `img-src` | `data: 'self'` | |
| `font-src` | `'self'` | fonts from its own path |
| `connect-src` | `'self'` | its own server only |
| `manifest-src`, `worker-src` | `'self'` | |
| `media-src` | `data:` only if it plays generated sound | |
| `base-uri`, `form-action`, `object-src`, `frame-ancestors` | `'none'` | |

Compute the policy from the bytes that are served, so it changes whenever an inline script or stylesheet does, and have a test rebuild the page and fail if the headers differ (Listing).

## 6. Hosting

| | |
|---|---|
| One host per App per environment | the App's deployment answers for `<id>.altimist.app` (or `<id>-staging.altimist.app`) only, and for no other host. On it, it serves its page, its own API and, with `account`, the host-root sign-in routes (section 8.3) (Listing) |
| No second address | no platform preview or default subdomain that serves the App outside its host (Listing) |
| Logs | never copy cookies, tokens, addresses or personal data into logs (Listing) |
| For outside Apps | **not decided**: whether Altimist hosts the developer's build or delegates the name (Planned) |

## 7. Server behaviour

| # | Rule | Label |
|---|---|---|
| 1 | App routes under `/<id>/api/`; the sign-in routes at the host root (section 8.3) | Listing |
| 2 | Before any request changes state or upgrades to a WebSocket, check `Origin` against the App's own origin and refuse any other. A missing `Origin` is refused, **except on `POST` and `DELETE /api/native-session` and `DELETE /api/account`** (section 8.3), which are protected as that table says | Listing |
| 3 | CORS answers only for the App's own origin, never `*`, and never with credentials for another origin | Listing |
| 4 | A test sends a state-changing request (and a socket upgrade, if any) from another `*.altimist.app` origin and shows it is refused **and nothing changed** | Listing |
| 5 | Cookies: `__Host-` name, `Path=/`, `Secure`, `HttpOnly`, `SameSite=Lax` or `Strict`, no `Domain`; a test checks every attribute of every cookie the server sets | Listing |

## 8. Sign-in: `@altimist/app-auth`

**Planned.** Version 0.0.0, private and not yet published. It follows Altimist ID's per-App token draft, so the names and numbers below may change until 1.0.0. It is published only once that draft is signed off, and then by Altimist's owner, by hand (`scripts/publish.mjs` in this repository).

### 8.1 The token

| Part | Rule |
|---|---|
| Client id | `urn:altimist:app:<id>` in production, `urn:altimist:app:<id>:staging` on staging; the id part matches `^[a-z][a-z0-9-]{0,38}[a-z0-9]$` (so **at least two characters**), has no `--` and does not end in `-staging` |
| Header | `typ` exactly `at+jwt`; `alg` exactly `ES256`; no `jwk`, `jku`, `x5u` or `x5c`; a non-empty `kid` (at most 1,024 characters) |
| Size | the token is at most 8,192 characters |
| Key | by default from `<issuer>/oauth/jwks.json`: ES256 P-256 public keys only, cached 600 s by default, no redirects followed. An unknown `kid` refetches at most once per 30 s |
| `iss` | the configured issuer |
| `aud` | one string equal to the client id (an array is refused); `client_id` equal to it too |
| `sub`, `jti` | non-empty strings of at most 1,024 characters |
| `iat`, `exp` | positive whole numbers; not expired (60 s skew); `iat` not more than 60 s ahead; lifetime `exp − iat` more than 0 and **at most** 300 s |
| `nbf` | optional; if present, a positive whole number not more than 60 s ahead |
| `scope` | includes every required scope (default `account`) |
| `jti` | spent once, in the App's store, until `exp + 60` |

A refused token is answered `401`. Verification may need the network to fetch keys, and a token that passes every other check is then spent atomically in the replay store. If the keys cannot be read (and no copy is younger than the cache age), or the store fails, the server answers `503`, never `401` and never success.

### 8.2 The App's session

A session ends no later than the newest verified token's `iat` + 900 seconds. Its identifier is an opaque random value (the package makes 32 random bytes in base64url). In the draft the **shell** sets it in the App's pane as the cookie **`__Host-altimist_app`**, expiring at the session's `expiresAt`; the App must read exactly that name (the conformance command has no option to change it). Other attributes as section 7 row 5. The session store, its lookup and its end are the App's own code.

### 8.3 The routes

The first three rows use fixed host-root paths (not under `/<id>/`), fixed by the package and its conformance suite. They are **reserved for sign-in** (decided 7 Dec 2026, D-12): the App serves them only as this contract, built on the package's helpers, and uses the paths `/api/native-session` and `/api/account` for nothing else. Each App has its own host, so they cannot collide between Apps. The listing-gate conformance suite enforces this. The last row is a `GET` on a path chosen by the App. A successful sign-in answers `200`; a successful deletion answers `2xx`.

| Route | What the App's handler does |
|---|---|
| `POST /api/native-session` | Refuses a browser-like request (with `Origin`, `Cookie`, or `Sec-Fetch-Site` other than `none`) with `400` before reading the token. Takes the token only from `Authorization: Bearer`; verifies it (`401` if refused). Starts a session and answers `{ "sessionId", "expiresAt" }` (ISO 8601), `Cache-Control: no-store`, **no** `Set-Cookie`: in the draft the shell sets the cookie in the App's pane |
| `DELETE /api/native-session` | Sent with the session cookie and **no `Origin`**. Refuse a foreign `Origin`. Ends that session: afterwards the protected route answers `401` for it |
| `DELETE /api/account` | Sent with **no `Origin`**, by one of two credentials. **Bearer**: an `Authorization` header names the person by that token alone (verified and spent); an invalid token fails even if a valid cookie is also sent. **Cookie**: without `Authorization`, a live session cookie, refused with `400` if `Origin` is present and not the App's own or `Sec-Fetch-Site` is `cross-site` or `same-site`. Then deletes everything the App keeps about the person, ending their sessions |
| `GET` on one protected route of the App's choosing | `2xx` with a live session, `401` without |

`POST /api/native-session` has its own protection (it refuses any browser-like request). The shell does not call these routes yet (Planned). The paths stay at the host root (D-12).

### 8.4 The package

| Entry point | What |
|---|---|
| `@altimist/app-auth` | `createAppTokenVerifier`; replay stores `d1JtiStore`, `durableObjectJtiStore` (with `spendJtiInStorage` and `sweepJtiStorage`) and `memoryJtiStore` (tests and single processes only); the session helpers; request helpers for `POST /api/native-session` (`verifyNativeSessionRequest`, `nativeSessionAnswer`) and `DELETE /api/account` (`authenticateAccountDeletion`), which take a request and fix no path. There is no helper for `DELETE /api/native-session`. Only the conformance suite fixes the three paths of 8.3, which are reserved for sign-in (D-12) |
| `@altimist/app-auth/testing` | `createFakeIssuer`: valid tokens, key rotation, and 28 hostile tokens each with the refusal it must get |
| `@altimist/app-auth/conformance` | `runConformance(...)`: 47 checks over HTTP or in-process |
| `app-auth-conformance` (Node) | the same suite against a running server; it serves the test issuer's keys on the runner's loopback |

Runs on Cloudflare Workers and Node 22 or later. One dependency (`jose`, pinned).

### 8.5 Running the conformance suite

| Rule | |
|---|---|
| Target | an isolated test instance of the App's release build, configured to trust the suite's test issuer (loopback only, a test-only switch) |
| One process | the test instance runs as one process: each process keeps its own key set cache, and the suite allows at most two key set fetches |
| Account probe | a test-only route that answers 200 or 404 for an account; the deletion checks pass only if the probe first sees the account |
| Session ceiling | a full pass waits about 9.5 minutes for the ceiling check, or the run supplies a clock; a run that skips it does not pass |
| Never deployed | the test issuer's trust and the probe are never in a deployed build |
| Cookies | the suite checks only cookies it receives; the App's own tests check the rest (section 7 row 5) |
| Report | names the package version. Submitting it with a listing request, and a minimum version Altimist will accept, are Planned |

## 9. Security checklist (Listing)

| # | Rule | Shown by |
|---|---|---|
| 1 | Nothing loaded from outside the App's own origin | the App's real-browser tests record every request |
| 2 | The policy of 5.1, from the served bytes | the App's tests |
| 3 | Origin checked before any change or socket upgrade; refused sibling requests change nothing | section 7 rows 2 and 4 |
| 4 | Cookies host-only `__Host-`, never `Domain` | section 7 row 5; the conformance suite for sign-in |
| 5 | CORS only for its own origin, never `*` | the App's tests |
| 6 | No secret in the repository (`.env`, `.dev.vars`, `*.pem`, `*.key`, `*.p8`, private keys, tokens) | a scan of every tracked file |
| 7 | No cookies, tokens, addresses or personal data in logs | review |
| 8 | Served only on its own host; no second address | review of the deployment configuration |
| 9 | Capabilities in the entry match what the code uses | review at listing |

## 10. Children's Apps: checklist (Listing)

| # | Rule | Shown by |
|---|---|---|
| 1 | No play or personal data sent while playing alone or on one screen (loading the App's own files is allowed) | a real-browser suite that records every request during play |
| 2 | Plays with the network cut | a real-browser suite with the server off |
| 3 | No account of the App's own to play alone | a real-browser suite |
| 4 | No word asking an age or a date of birth; no countdown pressing the child; no "game over" | a word check over the strings the page shows, then review |
| 5 | No advertising, purchases or links out | review |
| 6 | A first name at most is asked; names, progress and settings stay on the device under the App's own storage keys, listed in its spec | review |

## 11. Building blocks: `@altimist/app-kit` and `@altimist/game-room`

Both are version 0.1.0, published to npm by Altimist's owner, by hand; their code and tests are in this repository's `packages/`. Neither names a game or carries an Altimist brand asset (a test over every package file fails if one does). The rules they help keep carry their own labels in the sections named.

### 11.1 `@altimist/app-kit`

| Entry point | What | Helps keep |
|---|---|---|
| `./app` | `head(app)`, `manifest(app)`, `cardHtml(app, { mark, palette, css })`, `title(app)`: the head tags, web app manifest and link card page from the App's own data (`id`, `name`, `maker`, `base`, `bg`, `description`, `line`, `tags`, `picture`, `glyph`, `card`) | `SDK.md` section 8 |
| `./icons`, `./make-icons` | `climb`, `stack`, `hallmark`, `glyphSvg`, `masters`, `markFrom`, `NEUTRAL`; `writeIcons(glyph, mark, dir, palette)`: the icons of `SDK.md` section 8, from one glyph and, optionally, the maker's mark (needs `rsvg-convert`) | `SDK.md` section 8 |
| `./csp` | `gameCsp(html)`: the page's policy, from the built page, inline scripts and stylesheet by hash. `gameHeaders(base, csp, more)`: the `_headers` block of section 5 | Section 5 |
| `./build` | `buildGamePage({ app, store, script, style, welcome, look })`: one game page (the kit's neutral theme, the App's `look.css`, the kit's shell, the game's own style; the kit, then the game's script). `gameAssets({ board })`: three.js (MIT) and the 3D board for `<base>3d/`. `swVersion(parts)`: the offline worker's version | Sections 5 and 9 row 1 |
| `./conformance` | `appStandard(app, files)`: the head, icons, lockup, manifest, link card and policy, and every file the page names under its base is served. `kitConformance(game)`: the game is built on the kit, once, through its adapter | `SDK.md` section 11 rows 2 and 4 |
| `./kit/*` | `kit.js` (the shell, `Kit.create(adapter)`, whose optional `three.retryAfterDays` tries 3D again that many days after a device was found unable to draw it; `Kit.people(store, record)`, the names kept on the device, whose `forget(id)` takes a name and its `-grow` record off it), `kit.css` (its look, every colour and font a CSS variable), `theme.css` (the neutral values), `page.src.html`, `board3d.mjs` (the 3D board: `createBoard3d({ files, ranks, colours, font, piece, plan, ownShadows })`; `colours` takes the light's colours too: `sky`, `skyDark`, `sun`, `sunDark`, `fill`, `skyGround`) | |

The look (`buildGamePage({ look })`) is the App's own: `css` may redefine any of the theme's variables and name the App's own fonts under `{{APP_BASE}}`, which the App serves itself; `mark` is the maker's mark, an inline SVG of class `kit-lockup-mark` with no `style` attribute; `palette` (`ground`, `ink`, `halo`) colours the tab icon, the hallmark, which is otherwise neutral. `SDK.md` section 8's branding rule applies (**Listing**).

### 11.2 `@altimist/game-room`

For a Cloudflare Worker. The game registers its kind once (`registerKind(kind, { move, winReasons, drawReasons, rules? })`), exports `MoveListDO` and `GameAccountDO` from its main module, binds them as `MOVE_LIST` and `GAME_ACCOUNT`, and sends `/<kind>/api/` to `gameApi`.

| Route (under `/<kind>/api/`) | Rule |
|---|---|
| `POST device` | 204. Sets the device cookie unless a well-formed one came. Origin: listed, or none with `Sec-Fetch-Site: same-origin`; otherwise 403 |
| `POST games` `{ colour, rules? }` | 201 `{ code, invite }`. Origin listed (403 otherwise). No device cookie: 401. Limits: 429 |
| `GET games/<code>/ws` | WebSocket. Origin listed (403 otherwise). Unknown, expired, full and not yours, or of another kind: one 404 |

| Setting | Value |
|---|---|
| `GAME_ALLOWED_ORIGINS` | the App's own origin; unset or empty refuses every request that would make or join a game. CORS only for it, never `*` |
| Device cookie | `__Host-game_device` (or `GAME_DEVICE_COOKIE`: `__Host-` and 1 to 64 of `A-Z a-z 0-9 _ -`; anything else answers 500), 32 random bytes in base64url, `HttpOnly; Secure; SameSite=Lax; Path=/`, no `Domain`, 400 days. The person is the first 32 hex characters of its SHA-256 |
| Code | 6 characters of `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, each equally likely |
| Limits | 5 open games per device (`GAME_MAX_OPEN`, 1 to 100); 30 games made per address per 10 minutes (IPv6 by its /64); `GAME_JOIN_LIMIT` on socket handshakes per address, **required in every deployment** (without it nothing slows down guessing codes, and the Worker logs a warning once) |
| A move | at most 1,000 per game; a frame at most 512 characters; the shape the kind registered |
| Kept | a game nobody joined: 1 hour; in play: 1 day after its last move; finished: 3 days after it ended. The per-address record: 1 day after its last game was made |
| Logs | one line per request: route, status, a code and the time; never a cookie, a device or an address |

These meet section 7 rows 2 to 5 for the routes they serve (**Listing**).

## 12. Versions

| Version | Date | Change |
|---|---|---|
| 2.0 | 4 Dec 2026 | First public draft (written 2 Dec; brought up to date on 4 Dec: the host label and two-letter ids are enforced by the shell, listings may carry several signatures) |
| 2.1 | 4 Dec 2026 | Section 11: the building blocks `@altimist/app-kit` and `@altimist/game-room` (unpublished); Versions moves to section 12 |
| 2.2 | 7 Dec 2026 | Section 11: both building blocks are version 0.1.0 and published to npm |
