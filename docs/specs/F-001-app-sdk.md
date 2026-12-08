# Feature Spec: The App SDK repo and `@altimist/app-auth`

> **Purpose:** Define the App SDK repo (which packages it holds, how they are laid out, versioned,
> released and kept up to date in App repos) and its first package, `@altimist/app-auth`, the App
> token verifier that altimist-id F-055 asks every App server to use.
> **Update when:** a package is added or moved in, the release route changes (in particular when
> GitHub Actions is restored), F-055 changes the token or the App server contract, or an open
> question is ruled.
> **Related:** altimist-strategy ADR-103 (Accepted 7 Dec 2026, one App SDK repo); altimist-id F-055 (Draft r2b,
> per-App access tokens) and F-042 r7 (the shared authorization-server core); altimist-app
> `docs/architecture/apps-as-modules/README.md` (Apps in their own repos at `<id>.altimist.app`).

---

## Metadata

| Field | Value |
|---|---|
| Spec ID | F-001 |
| Status | Draft |
| Epic | None |
| Phase | Phase 1 (`app-auth` at 0.0.0, private); release once publishing is unblocked and F-055 is approved |
| Owner | The repo owner |
| Reviewers | a security reviewer, altimist-id's owners (token format) |
| Created | 2026-12-01 |
| Last updated | 2026-12-07 (r6: `@altimist/app-kit` and `@altimist/game-room` made publishable at 0.1.0 for their first publish, approved with ADR-103 accepted; `@altimist/app-auth` stays private; r5: the games kit and the move list move here as public, generic packages, `@altimist/app-kit` and `@altimist/game-room`, replacing r4, decided by the owner on 4 Dec 2026; r4: the games kit and move list stay private in altimist-app, ruled by the owner; r3: licence Apache-2.0 and the interim owner-run publish ruled by the owner; r2: review fixes) |
| Target release | TBD (blocked: F-055 approval; until GitHub Actions runs, the owner publishes by hand, `docs/PUBLISHING.md`) |
| Depends on | F-055 (altimist-id, Draft r2b): the token and the App server contract. ADR-103 (Accepted). GitHub Actions running for altimist repos, for release only. |

---

## Where this fits

Theme **T-001 AIOS as Consumer Product** (altimist-strategy): the desktop app is the shell, and
optional Apps move into their own repos at `<id>.altimist.app` (decided by the owner and an officer, 30 Nov
2026). Apps need shared code they can depend on by version: today the sign-in verifier (F-055), later
a page kit. The owner decided on 1 Dec 2026 that this code lives in
**one App SDK repo publishing small, independently versioned public npm packages under
`@altimist/*`** (ADR-103 records why). On 4 Dec 2026 the owner decided that the games kit and the
move list move here too, as generic public packages, `@altimist/app-kit` and `@altimist/game-room`, so
that outside developers can build web Apps and games with the same kit Altimist's own games use. This
replaced the 2 Dec 2026 ruling that kept them private in altimist-app. Only Altimist's brand fonts and
brand assets (the design system's shield, wordmark, colour and type tokens) stay private: Altimist's own
games supply them, as any App supplies its own. This spec is that repo's contract.

---

## Summary

`altimist/app-sdk` is an npm workspaces repo. Each folder under `packages/` is one public package
with its own version, changelog and owners. The first is `@altimist/app-auth`: it verifies a
5-minute F-055 App token offline, spends its `jti`, mints the App's own 15-minute session, refuses
every other Altimist token, and ships two more entry points: `/testing` (a fake Altimist ID that
mints valid and hostile tokens of every type) and `/conformance` (the F-055 AC-25 suite, run over
HTTP against an App's real server, whose pass is a listing gate). Two more packages are the building blocks Altimist's own games use, with
no game and no brand in them: `@altimist/app-kit` (an App's page, policy, icons and checks, and a game
shell with a themeable look and a 3D board) and `@altimist/game-room` (play by game code on a Worker).
Packages are released from CI with
npm provenance through Changesets; App repos get automatic update PRs, and the listing refuses an App
whose conformance record names a version below a published minimum.

---

## User Stories

### US-1: One small, trusted package for sign-in

As **the developer of an App's server**, I want **to install one small package that does every
F-055 check for me**, so that **my App gets sign-in right without me re-reading F-055 and writing my
own verifier**.

**Why this matters:** three hand-written verifiers for one token family already check different
things, and that is how the sync token replay gap arose (ADR-103 context).

### US-2: Prove my server complies, whatever it is written in

As **the developer of an App's server** (JavaScript or not), I want **a suite I can point at my
running server that tells me exactly which F-055 rule it breaks**, so that **I can pass the listing
gate (F-055 AC-30) without guessing**.

### US-3: Test my App without Altimist ID

As **the developer of an App**, I want **a fake issuer that makes valid tokens and every hostile
token**, so that **my own tests cover sign-in without a network or real keys**.

### US-4: A security fix reaches every App quickly

As **Altimist**, we want **a verifier fix to be published from CI within hours, raised in every App
repo by an automatic PR, and enforced by the listing**, so that **no listed App keeps running a
verifier with a known hole**.

### US-5: Packages that do not drag each other along

As **a maintainer of the SDK**, I want **each package versioned and released on its own**, so that
**a games kit change never bumps the verifier, and a verifier security release never waits on UI
work**.

### US-6: A token format change cannot outrun the verifier

As **altimist-id's owners**, we want **altimist-id's CI to run real tokens through the pinned
verifier**, so that **a change to the token format fails our build before it fails every App**.

### US-7: Build a game with the kit Altimist's games use

As **an outside developer**, I want **the same page kit, 3D board and play-by-code server that
Altimist's own games use, with no Altimist brand in them**, so that **my game is quick to build, keeps
the App SDK's rules, and looks like mine**.

---

## Goals & Non-Goals

**Goals**
- Every App server can satisfy F-055's App server contract with one dependency and the conformance
  suite, and an App in any language can prove it with the suite alone.
- A verifier fix goes from merge to a published, provenance-signed release without anyone publishing
  from a laptop, and reaches App repos as an automatic PR.
- Packages stay small and independent: separate versions, changelogs and owners.
- `@altimist/app-auth` runs unchanged on Cloudflare Workers and Node 22+.

**Non-Goals**
- Issuing tokens, the exchange, grants or anything else on altimist-id's side (F-055).
- The shell's side of F-055 (altimist-app).
- The design system and brand assets: they stay copy-in under ADR-033.
- Naming or special-casing any App in package code. Apps depend on the SDK, never the reverse.
- A hosted verification service (rejected in ADR-103, option E).

---

## Packages and boundaries

| Package | Status | What it is | Runtime |
|---|---|---|---|
| `@altimist/app-auth` | **This spec**, 0.0.0, `private: true` | The F-055 App token verifier, session helper, request helpers, `jti` store adapters; `/testing`; `/conformance` (and the `app-auth-conformance` CLI) | Workers and Node 22+ (the CLI: Node only) |
| `@altimist/app-kit` | 0.1.0, publishable (7 Dec 2026; moved here 4 Dec 2026, was altimist-app's `@altimist/games-kit` 0.1.0) | For any App: head, manifest, link card, icons, the page's policy and headers, `appStandard`. For a game: the page build, the shell (`kit.js`, `kit.css`, a neutral `theme.css`), the 3D board with `piece` and `plan` hooks, three.js (MIT, vendored), `kitConformance`. No brand, no font | Browser, and Node 22+ at build time |
| `@altimist/game-room` | 0.1.0, publishable (7 Dec 2026; moved here 4 Dec 2026, was altimist-app's `@altimist/move-list` 0.1.0) | Turn-based play by game code: `registerKind`, `gameApi` and its routes, `MoveListDO` and `GameAccountDO`, codes, limits, the device cookie (`__Host-game_device`, or the Worker's own name) | Workers (`./room`: plain Node too) |
| `@altimist/app-page-kit` | Later, unscoped | The page kit Apps use to sit in the shell | Browser |

Rules:
- A package depends on another only through its published name and a version range, never by a
  relative path into its source.
- No package names a specific App (Checkers, Chess, Starsmith or any other) in its code or README.
- No package carries Altimist's brand assets: its commercial brand fonts, the design system's
  logos, stylesheet or tokens, or its palette. An App supplies its own look; Altimist's games supply
  Altimist's. `scripts/packages-scan.test.mjs` checks every package file (AC-20).
- Server and browser code are never in the same package: a security release of a server package must
  never be tied to a UI change (ADR-103).
- A package added later gets its own CODEOWNERS line and its own row in this table, by a change to this
  spec.

## Workspace layout

```
app-sdk/
  package.json            npm workspaces ("packages/*"), shared dev tools (TypeScript, Vitest, Changesets)
  tsconfig.base.json      shared compiler settings (strict)
  .changeset/             pending changesets and the Changesets config (access: public)
  packages/
    app-auth/
      package.json        name, version, exports (".", "./testing", "./conformance"), bin, the one dependency (jose, pinned)
      src/                index.ts, verify.ts, jwks.ts, stores.ts, session.ts, request.ts, errors.ts,
                          testing.ts, conformance.ts, version.ts, cli.ts (Node only)
      test/               Vitest suites, an example App server, the runtime guard
      scripts/            mutation-check.mjs (the falsifier check)
    app-kit/
      package.json        exports ./build, ./csp, ./app, ./icons, ./make-icons, ./conformance, ./kit/*, ./vendor/three/*; no dependency
      *.mjs, kit/         the build, policy, head, icons and checks; the shell, its theme and the 3D board
      vendor/three/       three.js 0.186.1 (MIT, its LICENSE kept), named in NOTICE
      test/               node:test suites, a fixture game (Pebbles), an outside developer's App; an opt-in real-browser check of the 3D board
    game-room/
      package.json        exports "." and "./room" (dist/); dev only: @cloudflare/vitest-plugin and wrangler, pinned (Vitest is the root's)
      src/                kinds, routes, the two Durable Objects, the room, device, address, code, limits, origins
      test/               Vitest in the Workers runtime, a fixture Worker (worker.ts, wrangler.jsonc)
  scripts/                publish.mjs and its tests, packages-scan.test.mjs (AC-20), examples.test.mjs
  docs/sdk/               SDK.md, REFERENCE.md, examples/ (a game's own 3D hooks)
  docs/specs/             this spec and later ones
```

Root commands run across every workspace: `npm ci`, `npm run typecheck`, `npm test`, `npm run build`.

## Runtime targets

- **Library entry points** (`.`, `/testing`, `/conformance`) use only web standards available on both
  Workers and Node 22+: `fetch`, `Request`, `Response`, `crypto.subtle`, `crypto.getRandomValues`,
  `TextEncoder`, `btoa`/`atob`, `AbortSignal.timeout`. They are compiled with **no Node types**, and a
  test fails if any of them imports anything but `jose` and its own files, or uses `Buffer`,
  `process`, `require` or `__dirname`.
- **The one runtime dependency is `jose`**, pinned to an exact version (it is built on WebCrypto and
  runs on Workers).
- **The CLI** (`app-auth-conformance`) is Node only: it serves the fake issuer's key set over HTTP.
  The library never imports it.
- Storage adapters are written against small structural interfaces (`D1Like`,
  `DurableObjectStorageLike`, `DurableObjectNamespaceLike`), so no Workers types are needed to build
  or use the package.

## `@altimist/app-auth`

### The verifier (F-055 decision 12, AC-19 to AC-22)

`createAppTokenVerifier({ issuer, clientId, jtiStore, requiredScopes?, jwksUrl?, fetch?, now? })`
returns `verify(token)`, which checks, in this order, and refuses with an `AppTokenError` code:

1. A compact JWS of at most 8 KiB (`malformed`).
2. Header `typ` is exactly `at+jwt`, compared case-sensitively (`typ`). This refuses an F-039 session
   token (`altimist-session+jwt`) and an F-025 id_token (`JWT`) even when signed with a key in the App
   key set. It also refuses `application/at+jwt`, which RFC 9068 allows: stricter than the RFC, and
   fine for the one issuer, which sends `at+jwt`.
3. Header `alg` is `ES256` (`alg`), checked again by jose's `algorithms` option.
4. No `jwk`, `jku`, `x5u` or `x5c` in the header (`embedded_key`); a `kid` is present (`kid`).
5. The key comes only from the issuer's key set at `<issuer>/oauth/jwks.json`: ES256 P-256 public
   keys only (a key with `d` is ignored), cached 600 s, fetched without following redirects. An
   unknown `kid` causes at most one refetch per 30 s, then `unknown_key`; a request that arrives while
   that refetch is in flight waits for it (so concurrent tokens after a rotation are all accepted).
   A key set that cannot be read, with no copy younger than 600 s, is an outage, not a refusal: the
   verifier throws `KeySetUnavailableError` (not an `AppTokenError`), and the App answers 503.
6. The signature (`signature`).
7. `iss`, `sub`, `jti`, `scope`, `iat`, `exp` present and well typed (`claims`).
8. `iss` equals the configured issuer (`iss`); `aud` is **one string** equal to the configured client
   id (`aud`; an array is refused, which also refuses an F-042 MCP token and a token for another App
   or the other environment); `client_id` equals it too (`client_id`).
9. Not expired, with 60 s skew (`expired`); `iat` not more than 60 s ahead (`iat`); `0 < exp - iat <=
   300` (`lifetime`); an `nbf`, if present (F-055 issues none), not more than 60 s ahead (`nbf`).
10. Every required scope present, default `account` (`scope`).
11. Last, the `jti` is spent in the App's store until `exp + 60` (`replay` if already spent). A token
    refused earlier never spends its `jti`; a store failure rejects (never accepts).

Configuration is refused at start-up when the issuer is not `https` (plain `http` is allowed only on
loopback **and** only with `allowLoopbackIssuer: true`, which a deployed App never sets), when the client id does not match F-055 decision 1, when there is
no `jti` store, or when `requiredScopes` is empty.

Every refusal is answered by the App with the same `401`; the code is for the App's logs and tests.
The library logs nothing.

### `jti` stores (F-055 AC-22)

One interface, `spend(jti, keepUntil): Promise<boolean>`, atomic. Adapters: `d1JtiStore` (one upsert
statement; `sweep()` for a cron), `durableObjectJtiStore` with `spendJtiInStorage` and
`sweepJtiStorage` for the App's own Durable Object class (optionally sharded by `jti`), and
`memoryJtiStore` for tests and single processes only.

### The session helper (F-055 AC-23, decisions 11 and 15)

`startSession`, `renewSession` (same `sub` only), `extendSession`, `isSessionLive`: a session never
ends later than `newestIat + 900`, and a stored record claiming otherwise is treated as ended.
`sessionCookie` builds a `__Host-` cookie (`Path=/; Secure; HttpOnly; SameSite`, `Max-Age` to the
session's end) and refuses, at run time as well as by type, a `Domain` attribute, `SameSite` other
than `Strict` or `Lax`, a name without `__Host-`, and a value that could inject attributes.
`startSession` refuses a lifetime that is not a positive integer. `newSessionValue` makes 32 random bytes in base64url.

### Request helpers (F-055 AC-24, decision 14)

`verifyNativeSessionRequest` refuses a browser-like request (`Origin`, `Cookie`, or `Sec-Fetch-Site`
other than `none`) with 400 before reading the token, takes the token only from
`Authorization: Bearer`, and verifies it (401). `authenticateAccountDeletion` names the person for
`DELETE /api/account` by a fresh App token (verified and spent) or, without an `Authorization`
header, by a live session cookie on a request that is not cross-site or same-site (an `Origin` other
than the request's own, or `Sec-Fetch-Site` `cross-site` or `same-site`, is refused with 400: every
`<id>.altimist.app` is same-site until the Public Suffix List entry is live, F-055 decision 15). A key
set outage or a store failure is passed through, never turned into a 401. `nativeSessionAnswer` answers `{ sessionId, expiresAt }` (ISO 8601),
`Cache-Control: no-store`, no `Set-Cookie`: today's contract (altimist-app
`desktop/src/app-session.ts`).

### `/testing`

`createFakeIssuer({ issuer?, now? })` gives an in-memory Altimist ID: `appToken(options)` (valid, with
any field overridden or removed), `mcpAccessToken()` (F-042), `sessionToken()` (F-039 D15),
`idToken()` (F-025), `rotateKey()`, `jwks()`, a `fetch` that serves the key set, and
`hostileTokens(clientId)`: 28 hostile shapes, each with the code the verifier must refuse it with
(malformed, `alg: none`, HS256 keyed with the public JWK, embedded `jwk`, `jku`, `x5u`, `x5c`, no
`kid`, unknown key, wrong key under a known `kid`, tampered claims, `typ` `JWT` or missing, the three
other Altimist token types, another App, the other environment, `aud` as an array, a mismatched
`client_id`, another issuer, expired, future `iat`, a life over 300 s, a future `nbf`, no scope, no
`jti`, no `sub`).

### `/conformance`

`runConformance({ target, issuer, clientId, protectedPath, now?, sleep?, ceiling?, accountExists? })`
runs the F-055 AC-25 checks against the App's real routes (`POST` and `DELETE /api/native-session`,
`DELETE /api/account`, and one protected route the App names), over HTTP or in-process through a
fetch handler, and returns a report: each check's id, the F-055 criterion it proves, pass, fail or
skipped, and the library version. The report passes only when every check passes; a skipped check is
not a pass. There are 47 checks, in a fixed order (pinned by a test): the native session and the
protected route, three browser-like refusals, the token only from `Authorization`, a key rotation, a
refusal per hostile shape (28), the key set fetched at most twice across the rotation and the hostile
burst (so the App under test runs as one process: each process keeps its own key set cache, and an
App run as several fails this check even when each process caches correctly), replay (four concurrent presentations, exactly one accepted, which catches a store that is not
atomic), replay across routes (a token spent at the native session refused by `DELETE /api/account`
for a live account), ending a session, account deletion by cookie and by token, a replayed deletion
token, a cross-site deletion by cookie, deletion with no credential, the 15-minute ceiling, and no
`Domain` cookie.

Deletion is observed through `accountExists(sub)` (the CLI's `--account-probe`, a test-only route
that answers 200 or 404 and must never ship in a production build). Each deletion check first
requires the probe to **see** the account (`accountExists(sub) === true`) and fails with "the probe
does not see the account" otherwise, so a broken probe cannot pass an App that keeps data. The CLI
fails on any probe status other than 200 or 404. The CLI does the same for a running server in any language:

```
app-auth-conformance --target http://127.0.0.1:8787 --client-id urn:altimist:app:<id>:staging \
  --protected-path /api/me [--issuer-port 4455] [--account-probe '<url with {sub}>'] [--skip-ceiling] [--json]
```

The App under test is configured with the fake issuer `http://127.0.0.1:<issuer-port>` and
`allowLoopbackIssuer: true` (its test build only). The ceiling
check waits for real (about 9.5 minutes) unless the run supplies a clock.

## Versioning and release

- **Semver per package**, starting at 0.x while F-055 is a draft. `@altimist/app-auth` reaches 1.0.0
  when F-055 is approved and the first App passes the suite on staging. Any change to what a verifier
  accepts is at least a minor while 0.x and a major from 1.0; a change that only refuses more is a
  patch when it closes a security hole.
- **Changesets.** Every PR that changes a package's published files adds a changeset naming the
  package, the bump and one changelog line. The release job runs `changeset version` (versions and
  `CHANGELOG.md` per package) in a "Version packages" PR, and on its merge to `main` runs
  `changeset publish`.
- **Publishing is from CI** (the designed route), on `main`, through npm trusted publishing (OIDC) with provenance, so
  no long-lived npm token exists and each version can be traced to its commit. Once this route runs,
  nobody publishes from a laptop; a package still `private: true` is never published.
- **Interim, until GitHub Actions runs** (the owner, 1 Dec 2026, Open Question 1): the owner publishes
  from their own machine with `node scripts/publish.mjs`, to registry.npmjs.org only: a fresh clone of a
  named `main` commit, the full suite, the version PR already merged, a typed confirmation, then
  `npm publish` with **no provenance**. An annotated `<name>@<version>` tag and a release record in
  `releases/` (with the tarball's sha512 integrity, checked against npm) stand in for provenance. See
  `docs/PUBLISHING.md`. AC-16 stays pending until the CI route replaces this.
- **Security releases.** Reported privately (a GitHub security advisory on this repo). The fix is a
  patch on every supported line, released the same day, with the advisory published after Altimist's
  own Apps have taken it. The listing minimum is raised in the same change.
- **Deprecations.** A version with a known hole is marked with `npm deprecate` from the release job,
  with a message naming the fixed version. A removed export is deprecated for at least one minor first.

## Supported versions and the listing minimum

- Supported: the latest minor of the current major, and the previous major for 6 months after a new
  major. Only supported lines get security patches.
- **Listing minimum:** the repo publishes `minimum-versions.json` (package name to minimum version)
  with each release. The F-055 AC-30 conformance record names the `@altimist/app-auth` version the App
  ran (the report carries it), and altimist-app's listing build refuses a record below the minimum.
  This is a proposed addition to F-055 and to altimist-app; neither has it today.
- **Automatic updates.** Every App repo runs Dependabot (or Renovate) for `@altimist/*`, with security
  updates raised at once and grouped version updates weekly. The README gives the configuration.

## The contract test with altimist-id

altimist-id's CI installs a pinned `@altimist/app-auth` and runs tokens from its **real signers**
through it: an F-055 App token (accepted by a verifier configured for that App, refused by one for
another App and by one for the other environment), and an F-042 MCP token, a session token and an
id_token (each refused with the code F-055 AC-21 names). A change to altimist-id's token formats that
the verifier does not agree with fails altimist-id's build. Raising the pin is part of the
altimist-id PR that changes a format. This lives in altimist-id and is built with F-055.

---

## User Flows

### Flow 1: An App server signs a person in (US-1)

1. The shell posts an App token to `POST <origin>/api/native-session`.
2. The App calls `verifyNativeSessionRequest(request, verifier)`; on success it finds or creates its
   account for `sub`, calls `startSession`, stores the session under `newSessionValue()`, and answers
   `nativeSessionAnswer(value, session)`.
3. On every request it reads the cookie and checks `isSessionLive`; otherwise `401`.

### Flow 2: An App proves conformance (US-2)

1. In CI, the App starts its server configured with the fake issuer's address and its client id.
2. It runs `app-auth-conformance` (or `runConformance` in-process with a fake clock).
3. The report lists each check; a pass, with the commit and the library version, is the conformance
   record the listing requires (F-055 AC-30).

### Flow 3: A security fix (US-4)

1. A fix merges with a patch changeset; the release job publishes it with provenance.
2. The same change raises `minimum-versions.json`.
3. Dependabot opens a PR in every App repo; the App's CI runs the suite; the App merges and records
   a new conformance run.
4. An App still below the minimum is refused at the next listing build.

---

## Acceptance Criteria

Each criterion names its falsifier: a change that must turn it red. "Built" means met by this PR;
"pending" names what it waits for.

### The repo

- **AC-1 (US-5)** Built. The root `npm ci`, `npm run typecheck`, `npm test` and `npm run build` run
  every workspace and pass. Falsifier: a type error or failing test in any package fails the root
  command.
- **AC-2 (US-5)** Built. No file under any package's `src/` names a specific App (`checkers`, `chess`,
  `starsmith`), and no library entry point logs (`console.`). Falsifier: adding either fails
  `test/runtime.test.ts`.
- **AC-3 (US-1)** Built. `@altimist/app-auth` stays `private: true` and at 0.0.0 until publishing is
  unblocked and F-055 is approved, and can never be made public while its licence is `UNLICENSED`
  (it is Apache-2.0 since 1 Dec 2026, Open Question 2). Falsifier: setting `private: false` fails the
  runtime test; setting the licence back to `UNLICENSED` makes the publish script refuse.

### The verifier

- **AC-4 (US-1)** Built. The verifier accepts a valid App token and returns `sub` and `scope`, and
  refuses every token `hostileTokens()` makes, each with its own code (the 28 shapes under
  `/testing`). Falsifier: removing any one check changes a refusal's code or accepts the token, and
  that case goes red (AC-6 shows it for each check, including `x5c` and `nbf` on their own).
- **AC-5 (US-1)** Built. F-055 AC-21: an F-042 MCP token is refused on `aud`, an F-039 session token
  signed with a key in the App key set on `typ`, an F-025 id_token on `typ`. F-055 AC-19: a token for
  App A is refused by App B, a staging token by production. Falsifiers: removing the `aud` check, or
  the `typ` check, turns the matching test red.
- **AC-6 (US-1)** Built. **Falsifier check:** `npm run mutation` first runs the unmutated suite and
  stops (exit 2) unless it is green. It then applies 29 library mutations (each security check in
  `verify.ts`, `jwks.ts`, `session.ts`, `request.ts`, the D1 store and the CLI's account probe removed or weakened, among them
  typ, alg in both layers, all four embedded-key headers and `x5c` alone, iss, aud, client_id, expiry,
  future iat and nbf, lifetime, scope, the `jti` spend, the loopback opt-in, the unknown-`kid` limit,
  the wait for a refetch in flight, private keys, redirects, the outage-is-not-a-refusal rule, the
  session caps, the renewal subject check, `Domain`, `SameSite`, the browser-like refusal, the cookie
  deletion site check, the D1 spend condition, the probe's 200-or-404 rule) and 94 suite mutations (AC-13). A mutation counts as
  killed only when Vitest ran and reported at least one failed test (its JSON report); a run that did
  not start or failed without a failed test is an ERROR (exit 2), and a surviving mutation fails the
  command (exit 1). Requires Node 22.18 or later.
- **AC-7 (US-1)** Built. Key set: fetched once and cached 600 s; an unknown `kid` refetches at most
  once per 30 s, including under a concurrent burst; a rotated key is accepted after one refetch, and
  three concurrent tokens with it are all accepted; private keys and non-ES256 keys are ignored; a
  redirect is not followed; a set older than 600 s is never used, and its loss is a
  `KeySetUnavailableError` (503), not a refusal. Falsifiers: removing the cooldown makes the
  refetch-count test red; removing the wait for a refetch in flight makes the concurrent-rotation test
  red.
- **AC-8 (US-1)** Built. `jti`: spent until `exp + 60`; a replay is refused; a refused token does not
  spend; a failing store rejects. The memory and D1 (tested on SQLite) stores each pass the same
  contract, including twenty concurrent spends of one `jti` with exactly one winner. The Durable Object
  function passes the contract run through a queue that stands in for the object's input gates; its
  atomicity in a real object rests on those gates and is **not tested** until a workerd run (AC-11).
  Falsifier: removing the D1 upsert's `WHERE` makes the D1 contract red.
- **AC-9 (US-1)** Built. Session: never past `newestIat + 900` (start, renew, extend), renewal only for
  the same `sub`, a stored record past its ceiling is not live, the cookie is `__Host-`, host-only,
  `Max-Age` to the end, a `Domain` attribute and a `SameSite` other than `Strict` or `Lax` are refused
  at run time, and a lifetime that is not a positive integer is refused. Falsifier: removing the
  extension cap makes "extending without a new token past iat + 900 is refused" red.
- **AC-10 (US-1)** Built. Requests: a browser-like request is refused with 400 before its token is
  verified (its `jti` is not spent); the token is read only from `Authorization: Bearer`; a key set
  outage reaches the App as an error, not a 401; account deletion accepts a fresh token or a live
  cookie, refuses a replayed token, an expired or unknown cookie and no credential, and refuses the
  cookie path from another origin or with `Sec-Fetch-Site` `cross-site` or `same-site` (a browser's
  `Sec-Fetch-Site: same-origin` outranks comparing `Origin` with the request URL, which is `http://` on
  Node behind a TLS-terminating proxy). Falsifier: removing the browser-like refusal makes 37 tests red.
- **AC-11 (US-1)** Built for the static check; pending for a real Workers run. Library entry points
  import only `jose` and their own files, use no Node globals, and compile with no Node types; `jose`
  is the one dependency, pinned exactly. Pending: a `wrangler deploy --dry-run` bundle of an example
  App in CI once Actions runs. Falsifier: importing `node:crypto` in `src/verify.ts` fails the runtime
  test and the build.

### `/testing` and `/conformance`

- **AC-12 (US-3)** Built. The fake issuer makes valid App tokens with any field overridden or removed,
  the F-042, F-039 and F-025 token types, a rotated key, and the 28 hostile shapes listed above, in a
  fixed order. Falsifier: a test pins the exact list of shape names, so removing or reordering one is
  red.
- **AC-13 (US-2)** Built. The suite passes an App built on the library (an example App in
  `test/example-app.ts`), and its checks are exactly the 47 pinned ids in order. It fails each of 33
  planted faults on exactly the checks meant to catch it: 17 App faults (no `jti` spend, a store that
  is not atomic, a 12-hour session, a route that ignores the session's end, a protected route that
  refuses everyone, one that admits no cookie at all, a `Domain` cookie, accepting browser-like
  requests, reading `?access_token=`, a key set that never refreshes, a verifier built per request,
  ignoring `DELETE /api/native-session`, sessions kept after deletion, deletion by cookie only, data
  kept after deletion, deletion with no credential, cross-site deletion by cookie) and 16 verifier
  faults (`ignore:<code>`, one for each of the 17 refusal codes but `replay`, which the App fault
  "no `jti` spend" covers; a hand-written verifier skipping that check). A test
  asserts every check is failed by at least one fault. A probe that never sees the account fails the
  deletion checks. A skipped check (the ceiling, or deletion that cannot be observed) means the report
  does not pass. **Falsifier**, shown by AC-6's run: removing any one of the 47 checks, or making it
  always pass, turns a test red (94 mutations, all killed).
- **AC-14 (US-2, US-4)** Built. The report names the library version, which a test keeps equal to
  `package.json`. The CLI runs the same suite against a server over HTTP and exits non-zero unless
  every check passes; its account probe must answer 200 or 404, and any other status fails the check. Falsifiers: bumping `package.json` without `src/version.ts` fails the runtime test; reading any status but 200 as "does not exist" fails the probe test (`test/probe.test.ts`, a mutation in `npm run mutation`).

### Release and reach (pending: GitHub Actions)

- **AC-15 (US-5)** Pending. CI refuses a PR that changes a package's published files without a
  changeset. Falsifier: such a PR fails the check.
- **AC-16 (US-4)** Pending. Publishing happens only from the release job on `main`, through npm trusted
  publishing with provenance; `npm view @altimist/app-auth --json` shows provenance for every version;
  the npm package settings refuse token publishing. Falsifier: a version published by hand has no
  provenance attestation, and the check over the version list fails.
- **AC-17 (US-4)** Pending. `minimum-versions.json` is published with each release; altimist-app's
  listing build refuses a conformance record whose `@altimist/app-auth` version is below it.
  Falsifier: a record naming 0.0.0 after the minimum is raised to 0.1.0 is refused.
- **AC-18 (US-4)** Pending, per App repo. Each App repo has Dependabot or Renovate for `@altimist/*`
  with security updates raised at once. Falsifier: a published patch with no PR in an App repo within
  a day.
- **AC-19 (US-6)** Pending, in altimist-id with F-055. altimist-id's CI runs its real signers' tokens
  through the pinned verifier as above. Falsifier: changing the App token's `typ` in altimist-id fails
  its CI.

### The games packages (r5)

- **AC-20 (US-7)** Built. No file of any package names one of Altimist's games (app-auth's own tests
  aside, which use one as a sample App id), and none carries Altimist's brand assets: no font file, no
  file named like a design-system file, no brand font family, and no file, logo path or colour whose
  SHA-256 is one of the brand's (fingerprints taken from the design system's files and the private kit's
  colours, so the test carries no brand itself); app-kit's and game-room's shipped code does not name
  Altimist. Each package's `LICENSE` is the root one. Falsifier: the scan's own test feeds it each kind
  of finding (with made-up fingerprints) and each goes red. Colours are read as hex, `rgb()`, `0x`, bare
  channels, and `hsl()`, `hwb()`, `oklab()` and `oklch()` (matched within one step per channel, since a
  conversion rounds); a font embedded as a `data:` URL or as base64 of a font file is flagged. The byte,
  colour, logo-path and embedded-font checks cover every file in the repository, `docs/` and `scripts/`
  included; the name rules apply to the packages. Run by hand on 4 Dec 2026 over the old private kit, it
  flagged its brand stylesheet, font families, colours, game names and the shield; a real brand colour
  planted as `hsl()` in a package and as `0x…` in `docs/`, and a real brand font planted as base64, each
  turned it red.
- **AC-21 (US-7)** Built. A game built with app-kit and no look of its own is complete: the neutral
  theme defines every variable the shell reads, the page names no font and no file it does not serve,
  and every conformance check passes for an outside developer's App built only through the package's
  exports (`test/outsider.test.mjs`), whose served files never name Altimist. A look (`css`, `mark`)
  sits between the theme and the shell. Falsifier: removing the theme from the page, or a look naming
  a font that is not served, turns a check red.
- **AC-22 (US-7)** Built for its logic; the 3D drawing is checked in real Chrome by an opt-in suite
  (`npm run test:browser` in app-kit), not in `npm test`. The 3D board takes a game's pieces through
  `piece` and its moves through `plan`; a glide carries a piece through every stop of its path, fades
  what each leg takes, moves `with` pieces alongside, and `finish()` lands a move whole. The disc game's
  hooks are a documented example (`docs/sdk/examples/discs3d.mjs`), tested against three.js in Node.
  Falsifier: carrying only the first leg of a path turns the browser suite red.
- **AC-23 (US-7)** Built. game-room's routes and both Durable Objects run in the Workers runtime
  through a fixture Worker: the device cookie is `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`,
  `Path=/`, no `Domain`; a foreign, sibling `*.altimist.app`, opaque or missing Origin is refused before
  anything changes, on the device route too (no Origin passes only with `Sec-Fetch-Site: same-origin`);
  CORS answers only the App's own origin; a move flows between two devices. With two kinds on the fixture
  Worker, a game of one kind is the same 404 as no game through the other kind's route, and a client's own
  `x-game-kind` or `x-game-person` changes nothing. Every limit holds: five open games per device, 30
  games per address in ten minutes, the join brake, all keyed by IPv6 /64. Adds the dev dependencies
  `@cloudflare/vitest-plugin` 1.10.3 (which pins a miniflare beta) and `wrangler` 4.171.0 to game-room
  only; it runs on the root's Vitest 5.1.0. Falsifiers (each run on 4 Dec 2026, each red): accepting any
  real Origin; accepting a missing Origin or any Origin on the device route; dropping the room's kind
  check; trusting a client's `x-game-kind` or `x-game-person`; removing the join brake, the address
  window, the open-games limit or the /64 keying; widening the `GAME_DEVICE_COOKIE` name rule.
- **AC-24 (US-7)** Pending, the owner's step: publishing both packages (approved 7 Dec 2026; both are
  0.1.0 and publishable, `docs/PUBLISHING.md`), and Altimist's games moving onto them in their own repos.

### Non-functional

- **AC-N1 Security:** no token, session value or key appears in any error message the library throws
  (codes only) or in anything it logs (it logs nothing). The fake issuer is only in `/testing`, never
  imported by the main entry point.
- **AC-N2 Size:** the main entry point adds no dependency beyond `jose`.

---

## Edge Cases & Error Handling

- **Altimist ID unreachable:** keys cached under 600 s keep working; after that, the verifier throws
  `KeySetUnavailableError` and the App answers 503, never "signed out" (F-055 accepts that people are
  signed out of Apps after about 5 minutes of outage, as sessions reach their ceiling).
- **A flood of made-up `kid`s:** one refetch per 30 s, whatever the rate.
- **The `jti` store is down:** the verify rejects with the store's error, never accepts; the App
  answers 5xx, not "signed out".
- **Clock skew:** 60 s on `iat` and `exp` (F-039 D10).
- **Workers isolates:** the memory store does not see replays across isolates; the README and the
  adapter's comment say to use D1 or a Durable Object.
- **The ceiling check in CI** takes about 9.5 minutes over HTTP; in-process runs pass a fake clock.

---

## Strategic Implications

### Theme updates needed
- `T-001`: add the App SDK (this repo) once an epic for Apps in their own repos exists.

### Decisions worth recording
- One App SDK repo with independently versioned packages: ADR-103 (Accepted).

### Cross-repo impacts
- `altimist-id`: the contract test (AC-19); F-055 open question 3 is answered by ADR-103.
- `altimist-app`: the listing build reads `minimum-versions.json` (AC-17); Altimist's games move
  from altimist-app's private `packages/games-kit` and `packages/move-list` to
  `@altimist/app-kit` and `@altimist/game-room`, supplying Altimist's look, fonts and shield themselves
  (the migration is in this change's PR); the shell's `nativeSessionAnswer` contract stays as today.
- Each App repo: depends on `@altimist/app-auth`, runs the suite in CI, runs Dependabot (AC-18).
- Secrets and environment: none. This repo holds no secrets and needs no environment variables.
  npm trusted publishing is configured on npm, not in a secret.

### Open questions for leadership
- See Open Questions 1 and 2.

---

## Open Questions

- [x] **1. How do we publish while GitHub Actions does not start for altimist repos?** **Ruled
  1 Dec 2026 by the owner: (c), the owner publishes by hand** (`docs/PUBLISHING.md`), until (a) is
  possible. Recent runs
  end in `startup_failure`, probably org billing or settings (not diagnosed). Options: (a) restore
  Actions and publish with provenance as designed (recommended); (b) publish from a self-hosted CI
  without provenance, with a signed tag and a recorded checksum; (c) the owner publishes by hand from a
  clean clone of a tagged commit (`npm publish` with no provenance), recorded in the release notes;
  (d) wait. Owner: the repo owner.
- [x] **2. Which licence for the public packages?** **Ruled 1 Dec 2026 by the owner: Apache-2.0**
  (`LICENSE`, copyright Altimist Ltd., shipped in each package's tarball). The template's `UNLICENSED` cannot apply to a
  public npm package (nobody could lawfully use it). Recommended: **Apache-2.0**, for its explicit
  patent grant, which matters for security code third parties build on; MIT is the simpler
  alternative. Owner: the repo owner, with an officer.
- [ ] **3. Should the repo itself be public?** It is private today. Third-party developers can read
  the published package code either way, but a public repo lets them read tests, the suite and
  advisories, and file issues. Recommended: public when the first package is published. Owner:
  the repo owner.
- [ ] **4. CODEOWNERS:** who owns `packages/app-auth` (altimist-id's token-format owners are proposed),
  `packages/app-kit` and `packages/game-room` (the games' maintainers are proposed). The repo has no
  CODEOWNERS file yet. Owner: the repo owner.
- [ ] **5. How does the suite observe deletion over HTTP?** F-055 AC-25 says `DELETE /api/account`
  deletes the account but not how a suite can see it. Today the suite requires an `accountExists`
  probe (the CLI's `--account-probe`, a test-only route answering 200 or 404), which must first see
  the account before the DELETE, and a report without it does not pass. Recommended: keep the probe
  mandatory now; define a standard test-only endpoint in F-055 later. Owner: F-055's owner.
- [ ] **6. F-055 is Draft r2b.** Names and numbers here (`at+jwt`, 300 s, 900 s, the client id rule,
  `account`, the `{ sessionId, expiresAt }` answer) follow r2b and change with it. The code marks this
  with `TODO(F-055 …)`. Owner: F-055's owner.

---

## Out of Scope (this iteration)

- Publishing from CI (blocked on GitHub Actions, Open Question 1).
- Publishing `@altimist/app-kit` and `@altimist/game-room` (a separate owner step), moving Altimist's
  games onto them (their own repos' changes), and the page kit (a later package).
- The release workflow file itself: designed above, added when Actions runs.
- altimist-id's contract test and altimist-app's listing minimum (their repos).
- DPoP checking in the library (F-055 decision 7: the App token is a bearer token).

---

## References

- altimist-id F-055 r2b (decisions 1, 7, 9, 11, 12, 14, 15; AC-19 to AC-25, AC-30; App server
  contract), F-042 r7, F-039 (D10, D15), F-025.
- altimist-strategy ADR-103 (Accepted), ADR-101 (Proposed), ADR-033.
- altimist-app `docs/architecture/apps-as-modules/README.md`, `desktop/src/app-session.ts`.
- RFC 9068 (JWT access tokens), RFC 8725 (JWT best practice), RFC 7515.
- [Changesets](https://github.com/changesets/changesets),
  [npm trusted publishing and provenance](https://docs.npmjs.com/generating-provenance-statements).
