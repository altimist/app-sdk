# AGENTS.md

Guidance for coding agents and human contributors working in this repository.

## What this is

Altimist's App SDK: small, independently versioned packages for building Apps on Altimist, in npm workspaces under `packages/`:

- `@altimist/app-kit`: an App's page, policy, icons and checks, and a game shell with a themeable look and a 3D board. Plain ES modules. Published.
- `@altimist/game-room`: turn-based play by game code on a Cloudflare Worker. TypeScript. Published.
- `@altimist/app-auth`: verifies Altimist App tokens on an App's server, with a conformance suite. TypeScript. **Private and unpublished** (`"private": true`, version `0.0.0`); `packages/app-auth/test/runtime.test.ts` asserts that.

The design is in `docs/specs/F-001-app-sdk.md`; the developer docs are `docs/sdk/SDK.md` and `docs/sdk/REFERENCE.md`.

## Set up and check

Needs Node 22.18 or later (`node:sqlite` in tests, type stripping in the mutation script).

```bash
npm ci             # install every workspace
npm run typecheck  # every package
npm test           # every package's tests, then the publish script's, the packages scan and the worked examples
npm run mutation   # app-auth's falsifier check: each weakened check must make its tests fail
npm run build      # every package to dist/
```

Run typecheck, test and mutation before asking for a review. game-room's tests run inside the Workers runtime (`@cloudflare/vitest-plugin`). app-kit's 3D board has a real-browser check, run on its own with Chrome: `npm run test:browser --workspace @altimist/app-kit`.

Keep changes small and to the point. A substantial new feature gets a spec in `docs/specs/` first (see `docs/specs/README.md`).

## Rules for the packages

- **No brand assets.** No package carries an Altimist brand asset: no fonts or font files, no logo, shield or wordmark, no brand colour or type tokens. An App brings its own look.
- **No game names.** No package names a game, in a path or a file. `scripts/packages-scan.test.mjs` (part of `npm test`) fails if a game name or a brand asset appears.
- **Licence.** Everything is Apache-2.0, copyright Altimist Ltd. Each package keeps an exact copy of the root `LICENSE` in its own folder (npm ships only the package folder), and its `package.json` says `"license": "Apache-2.0"`. `npm test` checks the copies.
- **Versions.** A change to a published package adds a changeset (`npm run changeset`). Versions and changelogs are bumped in a separate version PR with `npx changeset version` (`docs/PUBLISHING.md`).
- **No secrets.** The repo needs no environment variables, keys or npm tokens, and none belong in it.

## Commits and merges

The history names no person.

- **Identity:** every commit's author and committer is `Altimist <noreply@altimist.com>`. Set it per command (`git -c user.name=Altimist -c user.email=noreply@altimist.com commit …`) or in the clone's local config, never globally. To fix a branch with another identity: `git rebase --exec 'git -c user.name=Altimist -c user.email=noreply@altimist.com commit --amend --no-edit --reset-author' origin/main`.
- **Content:** commit messages, PR descriptions and files name no people and hold no links to agent sessions. An agent's commit may end with a single `Co-Authored-By:` line for the agent, and nothing else.
- **Merges:** never with GitHub's merge button or `gh pr merge`: a GitHub merge makes whoever clicks it the committer. Instead, fast-forward `main` to the reviewed head:
  1. Review the PR, then check its head from a fresh clone: `npm ci`, `npm run typecheck`, `npm test`, `npm run mutation`.
  2. `git fetch origin pull/<n>/head && git push origin <verified-sha>:main`, with the full sha you checked. The commits keep their Altimist identity and GitHub marks the PR as merged.
  3. If `main` has moved, the push is refused. Rebase the branch onto `origin/main` with the Altimist identity (`git -c user.name=Altimist -c user.email=noreply@altimist.com rebase origin/main`), push it to the PR branch, check the new head from a fresh clone again, then push that sha to `main`.

  Never force-push `main`.

## Publishing

Only the owner publishes, from their own machine, with `node scripts/publish.mjs`, following `docs/PUBLISHING.md`. An agent never publishes, never logs in to npm, and never handles an npm token or one-time code. An agent may run `node scripts/publish.mjs --commit <sha> --dry-run`, which publishes nothing, and the publish integration test described in `docs/PUBLISHING.md`.
