# Architecture

> **Purpose:** High-level system structure — components, how they communicate,
> where data lives, key dependencies. The "what is this thing made of" doc.
> **Update when:** Adding a component, changing a dependency, altering data
> flow, removing a major piece, or making a significant trade-off worth recording.
> **Related:** [`design/`](./design/README.md) for UX, [`specs/`](./specs/README.md)
> for per-feature contracts, [`epics/`](./epics/README.md) for multi-feature deliveries.

---

## System Overview

`app-sdk` is a library repo, not a service. It publishes small, independently versioned public npm packages under `@altimist/*` that Apps on Altimist depend on (ADR-103, Proposed). Nothing here is deployed; App repos install the packages. The contract is [`specs/F-001-app-sdk.md`](./specs/F-001-app-sdk.md).

---

## Components


### `@altimist/app-auth` (`packages/app-auth`)

- **Purpose:** verify altimist-id F-055 App tokens on an App's server, mint the App's own session, and prove an App complies (the conformance suite).
- **Tech:** TypeScript, `jose`; Workers and Node 22+.
- **Owns:** the App server's side of F-055: token checks, `jti` spending (D1, Durable Object, memory), the 15-minute session ceiling, the `__Host-` cookie rule.
- **Talks to:** Altimist ID's key set (`<issuer>/oauth/jwks.json`) only. The App supplies the `jti` store.

### `@altimist/app-kit` (`packages/app-kit`)

- **Purpose:** what an App's page needs (head, manifest, link card, icons, its policy and headers, the checks of the App SDK's page rules), and for a game the page build, the shell and a 3D board.
- **Tech:** plain ES modules; build-time helpers on Node 22+, the shell and board in the browser; three.js 0.186.1 (MIT) vendored.
- **Owns:** no brand. Every colour and font of the shell is a CSS variable with a neutral default (`kit/theme.css`); the App's look, fonts and mark are its own (`buildGamePage({ look })`). The 3D board draws a game's own pieces and moves through `piece` and `plan` hooks.
- **Talks to:** nothing. The shell's only request is play by code, to the App's own `@altimist/game-room` routes.

### `@altimist/game-room` (`packages/game-room`)

- **Purpose:** turn-based play by a six-character game code, for a Cloudflare Worker.
- **Tech:** TypeScript, two SQLite-backed Durable Objects (`MoveListDO` per game, `GameAccountDO` per address), WebSocket hibernation; tested inside the Workers runtime.
- **Owns:** the room's five checks on a move (seat, turn, expected length, append-only, server time), the device cookie (no account), the limits, and deleting games on their own. It knows no game: each game registers its kind.
- **Talks to:** the game's page only, on the App's own origin.

---

## Data Flow

<Describe the main paths data takes through the system. ASCII diagrams
welcome — they survive Git diffs better than image attachments.>

```
[User]
   │
   ▼
[Component A] ──► [Component B]
                      │
                      ▼
                  [Database]
```

---

## External Dependencies

| Dependency | Purpose | Failure mode |
|---|---|---|
| <e.g. Vercel Postgres> | Primary data store | Reads/writes fail; app shows error state |
| <e.g. SharePoint Graph API> | Document indexing | Indexing pauses; existing data still served |

---

## Key Trade-offs

<Decisions made deliberately, with the alternative considered and the reason.
This is the "why" record. Examples:>

- **Polling, not WebSockets.** Vercel serverless functions don't support
  persistent WebSockets. Polling at 2s intervals is the right primitive
  for this constraint.
- **Hashed tokens, not encrypted.** SHA-256 hash means we can verify but
  never recover; lost tokens require regeneration. Cost: re-onboard. Benefit:
  zero exposure even if DB leaks.

---

## Future / Open

<What's planned that would change this architecture? Pending decisions?
Known limitations?>

- ...
