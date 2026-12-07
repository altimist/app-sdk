# The Altimist App SDK

How an App is built, hosted and offered in Altimist.

| | |
|---|---|
| Version | 2.1 (draft for review) |
| Date | 4 December 2026 |
| Status | **Preview.** This is the contract web Apps on Altimist are held to. Apps by outside developers **cannot be submitted yet**, and several parts are not available yet: section 12 lists them. |
| Companion | [`REFERENCE.md`](./REFERENCE.md): every field, rule and limit as tables. Where this document and the reference differ, the reference is right and this document has a bug. |
| Licence | Apache-2.0, like everything in this repository: the SDK's packages and these documents. Copyright Altimist Ltd |

Every rule here carries one of three labels, and the reference labels every row the same way:

| Label | Meaning |
|---|---|
| **Shell** | The Altimist application enforces it today: an App that breaks it is not offered or does not open |
| **Listing** | A requirement a new entry must meet before Altimist signs it (section 10), checked by review |
| **Planned** | Part of the contract, not available or not enforced yet |

This document is in two parts. **Part A** is for anyone who wants to understand what an App is and what it may do. **Part B** is for the developer who builds one.

---

# Part A: Apps on Altimist

## 1. Altimist, the shell and Apps

Altimist is a desktop application (Mac first). Its window is **the shell**: a bar of Apps and a **Space** where an App opens. The shell does not do the App's work. It finds Apps, opens them, keeps each one apart from the others, and asks the person before an App may do anything beyond its own page.

| Kind | What it is | Who may make one |
|---|---|---|
| **Built-in module** | Code compiled into the Altimist application (for example Notes). It may be given strong abilities, such as a terminal or the microphone | **Altimist only.** Outside developers cannot make modules |
| **Web App** (the SDK's `remote` kind) | A web page on its own address. The shell opens it in a pane, in a private browser session of its own, with no bridge into the shell | Altimist, and, once submissions open, outside developers |

The rest of this document is about **web Apps**.

## 2. Where an App lives

| | Address |
|---|---|
| Production | `https://<id>.altimist.app/<id>/` |
| Staging (testing) | `https://<id>-staging.altimist.app/<id>/` |

`<id>` is the App's identifier: one short word of 2 to 12 lower-case letters (`REFERENCE.md` section 2 has the exact rule and the names that are taken). The shell opens the signed entry's origin at `/<id>`, and only when that origin is the App's own host for the build: `<id>.altimist.app` in a production build, `<id>-staging.altimist.app` in a staging build, never another App's host and never the other environment's (**Shell**; the tool that signs the listing refuses a mismatch too).

**Why a separate address for every App.** `altimist.com` and `app.altimist.com` carry a person's Altimist session; an App on `altimist.app` cannot reach it. Two different kinds of separation apply, and they are not the same:

- **Storage** (`localStorage`, IndexedDB, the offline cache) belongs to the App's exact origin. No other App can read it. If an App ever moves address, what it kept on devices stays behind at the old one: choose the `<id>` once.
- **Cookies** follow the browser's idea of a *site*. Until `altimist.app` is on the Public Suffix List, every `<id>.altimist.app` is the **same site** as every other one, so a browser may send one App's cookies with a request that another App's page started. Section 9 says how an App with a server defends against that. Listing `altimist.app` on the Public Suffix List is a **precondition for accepting any outside App** (**Planned**).

## 3. How a person gets an App

1. **The listing.** Altimist publishes one **signed listing** of the web Apps the shell may open. The shell opens **only** an address that is in a listing whose signature it verifies (**Shell**). An App cannot add itself, and no address is trusted because an App says so. Today the listing ships inside the Altimist application, so a new or changed listing reaches people with an Altimist update.
2. **Add.** In the App Registry inside the Space, the person sees the App's card (its mark, name and one line) and chooses **Add**.
3. **The permission screen.** The shell shows what the App declares (section 4) in plain words and records the person's agreement. An App cannot start without it (**Shell**). The person is asked again when the App's address changes or it asks for more than they agreed to; a new version alone does not ask again.
4. **When it takes effect.** An added, switched-off or removed App runs, or stops running, from the next time Altimist starts; Home offers a "Restart Altimist now" button (**Shell**). An entry marked `soon` is shown but cannot be added; a pulled or already-added entry is not shown for adding.

| Action | Who | What happens |
|---|---|---|
| Switch off | the person | From the next start the App is hidden and cannot run. Its agreement and its data on this computer are kept |
| Remove | the person | Asks first. At once the App's agreement is deleted and its pin is forgotten; everything its pane kept on this computer is cleared at the next start. **It does not touch anything the App keeps on its own server**: that is section 9's account deletion |
| Pulled | Altimist | A listing marks the App as pulled: it is hidden, its card says why, and it cannot be switched on. Pulling can only switch an App **off**; it never changes what an App does. It takes effect when a listing that says so reaches the person's computer |

**Signing in to Altimist.** Today the shell opens a listed web App only while the person is signed in to Altimist, and closes it if they sign out (**Shell**). This is separate from any account the App itself has.

## 4. What an App may do

A web App runs as a web page and nothing more. It has no access to the shell, the person's files, other Apps, or the Altimist web app. Anything beyond its own page is a **capability**, declared in its listing entry.

| Capability | What the person is told | For a listed web App today |
|---|---|---|
| *(none)* | that the App asks for nothing beyond its own page | **Available.** Most Apps |
| `window` | "Open in a pane of your Space." | **Available.** The shell adds it to every web App. Declaring it gives no extra access, though it is shown on the permission screen |
| `account` | "Use your Altimist ID to sign you in." | **Partly.** Today it only lets the App's pane navigate to Altimist ID's own sign-in page for its environment. Sign-in with per-App tokens (section 9) is planned |
| `camera` | "Use your camera and microphone when you start a call." | **Not available.** A listed App that declares it is never offered, and every App's pane is refused the camera and microphone (**Shell**) |

Any other capability (a terminal, the microphone on its own, notifications, recording and others) belongs to built-in modules and is never available to a web App (**Shell**).

**The data rule.** An App reads and writes only its own storage. Anything more (a person's contacts, notes, files, or data in Altimist's cloud) needs a capability that does not exist for web Apps today, and will always need a permission screen.

## 5. Rules every App keeps

1. **It asks for nothing it does not use.** No capability "for later" (**Listing**).
2. **It loads only its own code.** Scripts and styles from its own address or by hash, nothing else: no third-party scripts, trackers, advertising or analytics libraries (**Listing**; section 7).
3. **It sends nothing about the person anywhere they have not chosen.** A request to the App's own server, when the person uses a feature that needs it, is fine. A request to anyone else is not (**Listing**).
4. **It signs people in only through Altimist ID**, with tokens made for that one App (section 9). An App never asks for an Altimist password (**Planned**: no App can sign in yet).
5. **It can delete what it keeps.** An App with Altimist sign-in exposes the account deletion route of section 9. How a person asks an App **without** accounts to delete what its server keeps (for example, a game played by code) is **not decided yet** (section 12). Until it is, keep such data short-lived and say how long in the listing description.
6. **It looks like its maker's App, not Altimist's** (**Listing**; section 8).

### 5.1 Apps for children

An App whose listing says it is for children keeps these as well (**Listing**):

1. **Nothing about the child or the play leaves the device** unless the child chooses a feature that needs it (for example, playing a friend online), and then only what that feature needs. Loading the App's own files is not "sending".
2. **No game account.** Playing alone, or with someone on the same screen, needs no account of the App's own and no network. (Opening any App in the Space needs the person signed in to Altimist: section 3.)
3. **No ages.** Nothing asks how old anyone is or for a date of birth. A first name at most is asked; it, the child's progress and their settings stay on the device.
4. **Calm.** No red alarms, no countdown pressing the child, no "game over"; a loss is kind. Timers only when the child turns them on.
5. **No advertising, no purchases, no links out** of the App.

---

# Part B: Building a web App

## 6. The shape of an App

An App is **a folder of static files** served from its own host and, only if it needs one, **a server** on the same host.

| Part | What | Required |
|---|---|---|
| The page | `/<id>/index.html` and its files under `/<id>/`: scripts, styles, the offline worker `sw.js`, `manifest.webmanifest`, icons, the link card `og.png` | Yes |
| Headers | the response headers of `REFERENCE.md` section 5, including the Content Security Policy | Yes |
| `/` | redirects to `/<id>/`, so a person who types the bare host lands on the App | Recommended |
| A server | only for what cannot happen on the device: playing with someone else, sign-in, data kept across devices. App routes under `/<id>/api/`; the sign-in routes are fixed at the host root (section 9) | Only if needed |
| The listing entry | the App's proposal for the signed listing (section 10) | Yes |
| Tests | section 11 | Yes |

**Hosting.** The target is one deployment per App per environment, each owning its whole host. Altimist's own Apps are moving to that shape one at a time; until each moves it is served from Altimist's shared host. Only Chess and Checkers may stay there, each on its own environment's shared host, and the shell never offers any other App on it (**Shell**). How an outside developer's App will be hosted at `<id>.altimist.app` is **not decided yet** (section 12).

### 6.1 Building with the SDK's packages

Altimist builds its own games with two packages from this repository, and you may build yours with them too. They name no game and carry no Altimist brand: a page built with nothing else uses a neutral theme and system fonts, and your App supplies its own look, fonts and mark (section 8). Both are Apache-2.0, version 0.0.0, private and **not published yet** (**Planned**: Altimist's owner publishes them by hand, as a separate step). Until then, read them and run their tests in this repository. `REFERENCE.md` section 11 lists what each one exports.

| Package | What it gives you | The rules it helps you keep |
|---|---|---|
| `@altimist/app-kit` | For any App: the head tags, web app manifest, link card and icons from one description of your App (section 8); the page's Content Security Policy computed from the built page, and the `_headers` block (section 7). For a game: one page built from the kit's template and shell (a welcome card, settings with Share and Add to Home Screen, sound, light or dark, 2D or 3D, the tool bar and cards, play by code, the offline worker), a themeable look (every colour and font is a CSS variable), and a 3D board that draws your own pieces through a hook. Its checks (`appStandard`, `kitConformance`) run in your own tests | Sections 7 and 8, and rows 2 and 4 of section 11 (**Listing**). Passing its checks does not list an App: review does (section 10) |
| `@altimist/game-room` | Turn-based online play by a six-character game code, for a Cloudflare Worker: the routes under `/<id>/api/`, two Durable Objects (the game's room and a per-address limiter), the codes and the limits. A person is a device cookie, with no account. Your game registers its own kind: the shape of a move and the reasons a game may end | Section 9's server rules, rows 7 and 8 of section 11 (**Listing**): it refuses any origin but your own (a sibling `*.altimist.app` one included) before anything changes, answers CORS only for your origin, and sets one host-only `__Host-` cookie. Running it on `<id>.altimist.app` depends on hosting for outside Apps (**Planned**, section 12) |

## 7. The page

**One origin, nothing from anywhere else.** The page loads its scripts, styles, fonts, images and any 3D or media files from its own `/<id>/` path: no CDN, no other App's path or host. A change to any other App then cannot break it.

**Content Security Policy.** Every page is served with a policy computed from the built page (`REFERENCE.md` section 5.1):

```
default-src 'none'; script-src 'self' 'sha256-…'; style-src 'sha256-…';
img-src data: 'self'; font-src 'self'; connect-src 'self'; base-uri 'none';
form-action 'none'; object-src 'none'; frame-ancestors 'none';
worker-src 'self'; manifest-src 'self'
```

Inline scripts and styles by hash only: no `'unsafe-inline'`, no `'unsafe-eval'`, no wildcard. Add a directive only for what the page uses (for example `media-src data:` for generated sound).

**Offline.** An App should keep working with the network off for everything that does not need its server. The usual way is an offline worker (`/<id>/sw.js`, scope `/<id>/`) that keeps a versioned copy of the page and its files, answers from it when the network fails, and replaces it when the page changes. Make the version a hash of every file the worker keeps, so any change to any of them makes a new version and nothing else does.

**Updating while open.** When a new version arrives, reload only when the person is idle (between moves, never in the middle of an action).

## 8. Icons, link card and Home Screen

People share Apps as links and keep them on a Home Screen or in the Dock, so every App supplies the same set of files from one drawing of its mark (its **glyph**).

| Where it shows | File | Size |
|---|---|---|
| iPhone and iPad Home Screen, Mac Dock | `apple-touch-icon.png`, `apple-touch-icon-512.png` | 180, 512 |
| Android, Chrome, the manifest | `icon-192.png`, `icon-512.png` (purpose `any`), `icon-512-maskable.png` (purpose `maskable`) | 192, 512, 512 |
| Browser tab | an inline SVG favicon of the glyph | vector |
| A shared link | `og.png`: the mark, the App's name, its one line, and a picture of the App | 1200 × 630 |
| Add to Home Screen | `manifest.webmanifest`: `name`, `short_name`, `id`, `start_url` and `scope` at `/<id>/`, `display: standalone`, the three icons | |
| The page's head | title, description, Open Graph and Twitter card tags, the Home Screen title, the manifest link | |

Inside the App, its first screen shows its mark and offers **Share** (the device's share sheet with the App's link) and **Add to Home Screen** (the browser's own prompt where there is one; otherwise a short line saying where to find it).

**Branding** (**Listing**). Only Apps Altimist builds carry the Altimist shield and use Altimist's brand fonts: Brandon Text is for Altimist's own Apps only. **An outside App must not use the Altimist shield, the Altimist name as its own, or Altimist's brand fonts, Brandon Text included.** Its mark is its own; its listing `publisher` names its maker. The shell draws the App's icon in Altimist's bar from the listing's own simple shapes (`REFERENCE.md` section 3.4).

## 9. A server, sign-in and data

Most Apps need no server. If yours does:

**Where.** On the App's own host. The page calls it with relative URLs, so its policy stays `connect-src 'self'`.

**Cookies.** Host-only and locked down: a name starting `__Host-`, `Secure`, `HttpOnly`, `Path=/`, `SameSite=Lax` or `Strict`, and **never** a `Domain` attribute. A cookie with `Domain=altimist.app` would go to every other App.

**Who may act.** CORS headers only decide who may **read** an answer. A browser can still **send** a request carrying your cookie from another App's page, which is the same site until the Public Suffix List entry is live (section 2). So the server must:

1. check the `Origin` header **before** it changes anything or upgrades a socket, and refuse any origin but its own. A missing `Origin` is refused too, except on the sign-in routes, which `REFERENCE.md` section 8.3 lists one by one with how each is protected instead;
2. answer CORS only for its own origin, never `*`;
3. have a test that sends a changing request from another `*.altimist.app` origin and shows it is refused and nothing changed.

**Sign-in (capability `account`): Planned.** When it is released, an App that needs to know who the person is will get it from Altimist ID as a **per-App access token**: valid for at most 5 minutes, whose audience is that one App, and which no other App or Altimist service accepts. The App's server checks it itself, without asking Altimist ID about each token (it fetches and caches Altimist ID's published keys), with the package `@altimist/app-auth` (Apache-2.0). It is version 0.0.0 and still private: it is not published, and will be only once Altimist ID's per-App token design is signed off (section 12). The package:

- verifies the token against Altimist ID's published keys (its type, algorithm, key, issuer, audience, lifetime and scope; `REFERENCE.md` section 8.1);
- spends the token's identifier in a store **the App provides**, which must be atomic and persistent, so a token cannot be replayed;
- gives helpers for the App's **own** session (at most 15 minutes from the newest fresh token) and its `__Host-` cookie;
- gives request helpers for two of the sign-in routes the shell will call: `POST /api/native-session` and `DELETE /api/account`. The helpers take a request and do not route it, so they fix no path. The conformance suite fixes all three routes **at the host root**: `POST` and `DELETE /api/native-session`, and `DELETE /api/account`.

**The three sign-in routes are reserved** at the root of each App's host (decided 7 Dec 2026, D-12). Each App has its own host, so they cannot collide between Apps. The App serves them only as the sign-in contract, built on the package's helpers, and uses the paths `/api/native-session` and `/api/account` for nothing else. The conformance suite, which an App must pass to be listed, is what enforces this.

The package does not install routes, keep sessions or delete data: **the App** writes the route handlers, keeps and looks up its sessions, enforces their end, and deletes everything it keeps about the person when `/api/account` is called. `REFERENCE.md` section 8 has each route's rules.

Two limits to know now:
- An App's sign-in client id is `urn:altimist:app:<id>`, which needs an `<id>` of **at least two letters**. The shell refuses a one-letter id for every listed App (**Shell**), so any listed `<id>` can sign people in later.
- Today's shell does not call these routes. Sign-in for web Apps needs three things that do not exist yet: per-App tokens at Altimist ID, a published `@altimist/app-auth`, and a shell that calls these routes. No date is set.

**Proving it: the conformance suite.** `@altimist/app-auth/conformance` (and the `app-auth-conformance` command) runs 47 checks over HTTP against the App's server. It plays a **test** Altimist ID on the machine that runs it, so run it against an isolated test instance of your release build that trusts that test issuer and exposes a test-only account probe. Never ship the test issuer's trust or the probe in a deployed build. The suite sees only the cookies it receives, so your own tests must also check every cookie attribute. How a conformance report is submitted with a listing request is **planned**.

**Playing with someone else.** Altimist's own games let two devices play by a six-character game code, with no account, through a small server each game runs for itself: `@altimist/game-room` (section 6.1), which you may use for your own game. Section 5's rule 5 applies to what it keeps: games are deleted on their own (one nobody joined after an hour, one in play a day after its last move, a finished one three days after it ended), and nothing about a device or an address is kept longer than a day after its last game was made.

## 10. The listing entry

The App proposes one entry for the signed listing. Altimist reviews it, signs the listing and ships it; the shell reads nothing else.

| Field | What |
|---|---|
| `id` | the App's identifier; also the path `/<id>` |
| `title` | its name, as a person reads it: at most 40 characters, plain words (ASCII hyphen allowed; see `REFERENCE.md` section 3.2 for the excluded punctuation and invisible characters) |
| `oneLine` | one line for its card (at most 120) |
| `description` | what it is and does (at most 2,000) |
| `icon` | its glyph, as simple shapes from an allow-list (never raw SVG or HTML) |
| `category` | for example "Games" |
| `publisher` | who makes it |
| `version` | `x.y.z` |
| `origin` | `https://<id>.altimist.app` (or `https://<id>-staging.altimist.app` in a staging listing) |
| `capabilities` | section 4; usually `[]` |
| `status` | `available` or `soon` |

Check that **both** hosts, `<id>` and `<id>-staging`, pass the host rules before choosing an id: one can pass while the other does not. An entry can pass every format rule and still never be offered: if its `id` is taken by a built-in App or reads as a reserved host name, if its `origin` is not its own host for the build (section 2), if it declares a capability that is not available (section 4), or if its title breaks the shell's stricter title rule. `REFERENCE.md` section 3 lists every rule and how the shell applies them. A tool that checks an entry against all of them before submission is **planned**.

## 11. What an App must pass

| # | The App must | Shown by | Label |
|---|---|---|---|
| 1 | Load nothing from outside its own origin | its real-browser tests record every request | Listing |
| 2 | Be served with the policy of section 7, computed from the built page | a test rebuilds the page and compares the headers | Listing |
| 3 | Build the same bytes twice from the same commit | a build run twice, hashes compared | Listing |
| 4 | Have the icons, manifest, head tags, link card, Share and Add to Home Screen of section 8 | a check over the built files | Listing |
| 5 | Work offline for everything that does not need its server | a real-browser test with the server switched off | Listing |
| 6 | Declare exactly the capabilities it uses, and only available ones | review of the entry against the code | Listing; Shell for unavailable ones |
| 7 | With a server: refuse other origins before acting (section 9) | its own tests, including a sibling-origin request | Listing |
| 8 | With a server: set only host-only `__Host-` cookies | its own tests; the conformance suite for sign-in | Listing |
| 9 | With `account`: pass `@altimist/app-auth/conformance` | the conformance report, naming the package version | Planned |
| 10 | Keep no secret in its repository | a scan of every tracked file | Listing |
| 11 | For children: keep section 5.1 | its tests (no play or personal data sent while playing alone; offline play) and review | Listing |
| 12 | Keep the branding rule of section 8 | review | Listing |

How an outside developer submits these results will be published with the submission process.

## 12. What is not ready yet

| Missing | Effect |
|---|---|
| Submissions from outside developers | no process yet for an outside App to be reviewed, hosted and listed |
| Hosting for outside Apps | not decided whether Altimist hosts the developer's build or delegates the name |
| `altimist.app` on the Public Suffix List | until it is live, every `<id>.altimist.app` is the same site as the others for cookies (section 2); no outside App is accepted before it |
| A production listing | only a staging listing is signed today; it ships inside the Altimist application, and only staging builds of Altimist for Mac read a listing at all |
| Altimist sign-in for web Apps | per-App tokens are a draft at Altimist ID; `@altimist/app-auth` is 0.0.0, private and unpublished (it is published by hand by Altimist once that draft is signed off); the shell does not call the sign-in routes yet |
| Camera and microphone | not available to listed web Apps |
| Deleting server data of an App without accounts | how a person asks for it is not decided |
| A pre-submission entry check, submitting a conformance report | planned |
| Publishing `@altimist/app-kit` and `@altimist/game-room` | both are 0.0.0, private and unpublished; the first publish is a separate step by Altimist's owner. Until then they are in this repository only |
| Shared storage beyond an App's own, inviting a contact into an App | proposals only, not designed; any such feature would need a permission screen |

This section is updated in every version of this document.

## 13. Versions of this document

| Version | Date | What changed |
|---|---|---|
| 2.0 | 4 Dec 2026 | First public draft (written 2 Dec; brought up to date on 4 Dec: the shell now enforces the App's own host and two-letter ids) |
| 2.1 | 4 Dec 2026 | Section 6.1: the games kit and the game room are now public building blocks in this repository, `@altimist/app-kit` and `@altimist/game-room` (unpublished); section 9 says what the game room keeps and for how long |

A change that tightens a rule is announced before it is enforced at listing. The packages carry their own versions and changelogs.
