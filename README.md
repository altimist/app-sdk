# app-sdk

Altimist's App SDK: small, independently versioned packages for building Apps on Altimist:

- `@altimist/app-auth`: verify Altimist App tokens on an App's server, and prove it with a conformance suite;
- `@altimist/app-kit`: an App's page, policy, icons and checks, and a game shell with a themeable look and a 3D board;
- `@altimist/game-room`: turn-based play by game code on a Cloudflare Worker.

They name no game and carry no Altimist brand: an App brings its own look.

## Install

`@altimist/app-kit` and `@altimist/game-room` are on npm at 0.1.0:

```bash
npm install @altimist/app-kit
npm install @altimist/game-room
```

`@altimist/app-auth` is private and not published yet (version 0.0.0), so it cannot be installed from npm.

## Usage

See each package's own README under `packages/`.

## Development

Needs Node 22.18 or later. `npm test` runs every package's tests (game-room's inside the Workers runtime, through `@cloudflare/vitest-plugin`) and the repository's own: the publish script, a scan that fails if any package names a game or carries an Altimist brand asset, and the worked examples. app-kit's 3D board also has a real-browser check, run on its own with Chrome: `npm run test:browser --workspace @altimist/app-kit`.

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## Deployment

Packages are published publicly to npm under `@altimist/*`, each with its own version. The owner publishes from their own machine with `node scripts/publish.mjs` (a fresh clone of a named `main` commit, the full suite, then confirm and publish); see [`docs/PUBLISHING.md`](./docs/PUBLISHING.md). Each release has a git tag (`<name>@<version>`) and a release record in [`releases/`](./releases/).

## Documentation

- [`docs/sdk/SDK.md`](./docs/sdk/SDK.md) — **the App SDK** (Preview): what an App on Altimist is and may do, and how to build one
- [`docs/sdk/REFERENCE.md`](./docs/sdk/REFERENCE.md) — the SDK reference: every field, rule and limit
- [`docs/sdk/examples/`](./docs/sdk/examples/) — worked examples (a game's own 3D pieces and moves)
- [`AGENTS.md`](./AGENTS.md) — how to work in this repo: checks, package rules, commits and merges
- [`docs/`](./docs/README.md) — architecture, design, specs, epics, runbooks
- [`docs/architecture.md`](./docs/architecture.md) — system architecture overview
- [`docs/specs/`](./docs/specs/README.md) — feature specifications
- [`docs/epics/`](./docs/epics/README.md) — epic briefs (multi-feature deliveries)

## Licence

Apache License 2.0, copyright Altimist Ltd. See [`LICENSE`](./LICENSE). Each package ships its own copy. `@altimist/app-kit` also includes three.js under the MIT licence (its `NOTICE`).
