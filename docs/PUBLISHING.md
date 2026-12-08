# Publishing packages (owner-run)

> **Status:** the interim route, decided by the owner on 1 Dec 2026 while GitHub Actions does not start
> for altimist repos (F-001 open question 1, option (c); ADR-103 "Neutral / requires follow-up").
> The designed route, a CI release job with npm provenance (F-001 "Versioning and release"), replaces
> this once Actions runs.
> **Update when:** the release route changes, or `scripts/publish.mjs` changes what it checks.

Packages are published by the **owner, from their own machine** (macOS or Linux), with
`node scripts/publish.mjs`, to the public registry `https://registry.npmjs.org/` only. An assistant
never runs a real publish, never logs in to npm, and never sees an npm token or 2FA code.

## The flow

1. **Feature PRs** add a changeset each (`npm run changeset`), as today.
2. **Version PR.** When a release is wanted, someone runs `npx changeset version` on a branch from
   `main`. It bumps each changed package's `version`, writes its `CHANGELOG.md`, and deletes the
   consumed changesets. Review it and merge it to `main`. The script never runs `changeset version`
   itself and refuses a commit that still has unreleased changesets in `.changeset/`.
3. **Publish.** The owner runs the script against the merged commit (below). It publishes every
   workspace package that is not `private` and whose `<name>@<version>` has no git tag yet. (This
   differs from `changeset publish`, which asks the registry instead: here the tag is the record of a
   release, and a version on npm with no tag is an anomaly the script stops on.)
4. **Release record PR.** A real run pushes a branch `release-record/<short sha>` with one
   `releases/<name>@<version>.json` per package published, and prints the link to open its PR. Merge
   it.

## What the script does, in order

It stops at the first refusal. Until the publish step nothing has left your machine.

1. Refuses to run under `npm run`, and refuses when `NODE_OPTIONS` or any `npm_config_*` variable
   (in any case) is set: `npm run` hands the checkout's `.npmrc` and `node_modules/.bin` to
   everything the script starts, and npm's `node-options` setting reaches every Node process npm
   starts, so code from outside the reviewed commit could run in the build. On top of that, every
   npm command run in the clone (`npm ci`, the suite, `npm query`, `npm pack`) runs with no
   `npm_config_*` or `GIT_*` variable and with `NPM_CONFIG_USERCONFIG` and `NPM_CONFIG_GLOBALCONFIG`
   pointed at two empty files (in a fresh `/tmp/app-sdk-npmrc-*` folder, removed afterwards), so
   nothing in your `~/.npmrc` or global npm config (a `node-options=`
   line above all) applies there; only the clone's own `.npmrc` does. Because npm lets a project
   `.npmrc` pick the global config file, which would undo this, the script asks npm itself in the
   clone (`npm config get globalconfig` and `userconfig`) and refuses unless they are the two empty
   files. The registry
   calls (`view`, `whoami`, `publish`) keep your config, because your npm login lives there, and are
   pinned to the registry (below). **Proxy and certificates:** a proxy, `cafile` or `strict-ssl` set
   only in your `~/.npmrc` no longer reaches `npm ci` in the clone (it fails closed with `npm ci
   failed`); set `HTTPS_PROXY` / `HTTP_PROXY` and `NODE_EXTRA_CA_CERTS` in the environment instead,
   which still apply.
   **Git is isolated the same way.** The script reads your git identity (name and email) once from
   your own config, in your checkout, with `user.useConfigOnly=true`: git may not guess one from your
   account name and host, so a real run refuses unless `user.name` and `user.email` are set. Every
   git command after that (reading `origin` from your checkout, the clone, checks, checkout, status,
   tag, the record commit and the pushes) runs with no `GIT_*` variable from your shell, an empty
   global config (`GIT_CONFIG_GLOBAL`), no system config (`GIT_CONFIG_NOSYSTEM=1`), no hooks
   (`core.hooksPath=/dev/null`), no fsmonitor, and no attributes or ignore file of yours
   (`core.attributesFile` and `core.excludesFile` set to `/dev/null`; both otherwise default to files
   under `~/.config/git`). So none of your hooks, filters, attributes (`eol=crlf` would change the
   bytes packed) or ignore rules can change or hide the files that are built and packed. Credentials for an `https://` origin come from GitHub
   CLI's helper (`-c credential.helper=!gh auth git-credential`): be logged in with `gh auth login`.
   An `ssh` origin uses ssh as usual (a `core.sshCommand` or `GIT_SSH_COMMAND` of yours is not
   used). Your identity is passed by name and email only, so tags are annotated but not signed,
   whatever your `tag.gpgSign` says.
2. Needs npm 11 or later.
3. Makes a **fresh clone** of `origin` in a temporary folder. It never publishes the folder you are
   standing in. It refuses an `origin` other than `https://github.com/altimist/app-sdk` or
   `git@github.com:altimist/app-sdk` (with or without `.git`), read without your git config, so no
   `insteadOf` or `GIT_DIR` can point it elsewhere.
4. Refuses a commit that does not exist, or that is not on `origin/main`. A real run needs the full
   40-character sha (a short one could name a different commit somewhere else). It checks out exactly
   that commit (it notes if `main` has moved on).
5. Refuses if your local `scripts/publish.mjs` differs from the one at that commit. This catches a
   stale or edited copy of the script; it does not make your machine trustworthy.
6. Refuses unreleased changesets (step 2 of the flow has not happened).
7. Refuses an unclean tree: after checkout (counting ignored files too, since a fresh checkout has
   none and `dist/` is ignored), and again after `npm ci`, `npm run typecheck`, `npm test`
   (every package's tests, including the conformance suite, and this script's own tests),
   `npm run build` and `npm run mutation` (the falsifier check). Any failing step stops the run.
   (The second check cannot count ignored files, because `node_modules/` and `dist/` now exist; only
   the repo's own `.gitignore` decides what is ignored, since your `core.excludesFile` is off.)
8. Picks the packages: `"private": true` ones are skipped (logged), and so are versions that already
   have their tag. It refuses a `private` that is set to anything else truthy (`"true"`, `1`), and a
   package that depends on a skipped private workspace package (nobody could install it). For each
   remaining package, before anything is packed, it refuses:
   - the placeholder version `0.0.0`;
   - a `license` that is missing, empty or `UNLICENSED`;
   - a package folder whose `LICENSE` is missing or differs from the root `LICENSE` (npm ships a
     LICENSE only from the package's own folder, so each package keeps a copy);
   - a version already on npm with no tag. A published version is never published again. If an
     earlier run published it but did not tag it, check its integrity against the release record and
     tag the commit by hand (the refusal prints the commands);
   - npm that cannot be asked (it fails closed).
9. A real run refuses if you are not logged in to `https://registry.npmjs.org/` (`npm whoami`). Log in
   yourself; the script never does.
10. For each package: `npm pack` from the clone. It refuses if the integrity `npm pack` reports is not
    the file's own sha512, or if the tarball has no `LICENSE`. It prints the file list and the
    **sha512 integrity** and asks you to **type the package name** to go on. Straight after, it hashes
    the file again and refuses if it changed while it waited for you.
11. `npm publish <tarball> --access public --provenance=false`. npm itself asks for your 2FA code on
    your terminal; the script never reads, stores or prints it.
12. Checks that `npm view <name>@<version> dist.integrity` equals the local tarball's integrity
    (retrying briefly). If it does not, it stops without tagging: treat that as an incident (do not
    publish anything else; `npm deprecate` the version once understood). If it does, it prints the
    release record at once, then creates an annotated tag `<name>@<version>` on the published commit
    (with the integrity, registry and origin in its message), pushes it, and prints the record again
    as "final", now with its `tag` set.
13. Pushes the release record branch (flow step 4). If the run stops for any reason after a package
    was published (a later confirmation, a failed tag push, an unexpected error), it names every
    package published, says which have no record (published, but the integrity was not confirmed),
    and pushes the records it has, or tells you to commit the last printed copy of each by hand if it
    cannot.

**The registry is pinned.** Every npm call that talks to a registry (`view`, `whoami`, `publish`)
passes `--registry=https://registry.npmjs.org/` and `--@altimist:registry=https://registry.npmjs.org/`
(a scope setting would otherwise win over `--registry`). A mirror or a local test registry in an
`.npmrc` or the environment cannot receive the publish or answer the checks. The registry and the
origin are written into the release record and the tag.

`--dry-run` does steps 1 to 10 for real, including `npm view` and `npm pack`, then prints what it
would publish, tag and record. It publishes nothing, creates no tag, and pushes nothing.

## Commands

```bash
git switch main && git pull      # the script you run must match the one at the commit
sha=$(git rev-parse origin/main)  # the full 40-character sha; a real run refuses a short one
node scripts/publish.mjs --commit "$sha" --dry-run
npm login --registry=https://registry.npmjs.org/   # yourself, if `npm whoami` fails
node scripts/publish.mjs --commit "$sha"
```

No `npm ci` is needed in your checkout: the script uses Node's built-ins only, and the clone installs
its own dependencies. Then open the release record PR from the link it prints, check it, and merge it
by fast-forwarding `main` to its head (`git fetch origin pull/<n>/head && git push origin <sha>:main`),
not with GitHub's merge button, which would make you the committer (`AGENTS.md`, "Commits and merges").

The tag and the release record commit carry the git identity read from your checkout. This repo's
history names no person (`AGENTS.md`, "Commits and merges"), so before a real run set that
checkout's local identity, not your global one:
`git config user.name Altimist && git config user.email noreply@altimist.com`.

## No npm provenance

A publish from a laptop has **no npm provenance attestation**: npm cannot vouch that the tarball was
built from a given commit. (`publishConfig.provenance` is `true` in the packages for the future CI
route. The script passes `--provenance=false`, which overrides it from npm 10.6 on, because provenance
only works from a supported CI.) The substitute is:

- the **annotated git tag** `<name>@<version>` on the exact commit that was cloned, tested and packed,
  with the integrity in its message;
- the **release record** in `releases/`, with the package, version, commit, sha512 integrity,
  registry, origin, timestamp and who published it (git identity and npm user);
- the integrity check against the registry straight after publishing.

Anyone with access to this repo can check a version: `npm view <name>@<version> dist.integrity` must
equal the record's `integrity`, and `npm pack` at the tagged commit should give the same tarball.
**The tags and records are evidence only to those who can read this repo** (everyone, once it is
public). Without them, users of a package can see only npm's own `dist.integrity`. This is weaker than provenance (it trusts the
owner's machine), which is why the CI route stays the plan.

## Before the first publish

- **Licence: decided.** Apache-2.0 (the owner, 1 Dec 2026). `LICENSE` at the root, with copyright held
  by Altimist Ltd., and a copy in each package folder so it ships in the tarball (a test in each
  package and the script both check the copy is identical). Every publishable `package.json` says
  `"license": "Apache-2.0"`. The script still refuses `UNLICENSED` as a guard and has no way to
  override it.
- **What is publishable.** `@altimist/app-kit` and `@altimist/game-room` (approved 7 Dec 2026: ADR-103
  accepted). Both were published at 0.1.0 on 8 Dec 2026 (tags on `eced699`, records in `releases/`),
  so the script skips them as released until a version PR bumps them. It always skips
  `@altimist/app-auth` (below).
- **`private: true`: still blocks `@altimist/app-auth`.** It stays private until F-055 is approved
  (F-001 AC-3), and `packages/app-auth/test/runtime.test.ts` asserts it; the script skips it until
  then. Making it publishable is a reviewed PR that removes `private` and updates that test, together
  with a version PR (the script refuses `0.0.0`).
- **The owner makes the repo public** now that the first packages are live on npm (F-001 open
  question 3).

## Testing the script

- `node --test scripts/publish.test.mjs` (part of `npm test`): each refusal, each failure during or
  after publishing, the registry pin, a dry run and full runs, with real git against a throwaway repo
  (your own git config is ignored) and a stubbed npm.
- `node scripts/publish.integration.mjs --branch <branch> --commit <sha>` (by hand): a real dry run
  against `origin` and the npm registry. Run 1, the packages as they are, must skip the private ones
  (`@altimist/app-auth`) and every package whose version already has a release tag on `origin` (the
  test reads the tags itself with `git ls-remote`), reach the step before `npm publish` for every
  other one, and publish nothing; when every publishable version is released, run 1 expects "nothing
  to publish". Run 2 uses a test-only override (`"private": false`, version 0.0.1; not a command-line
  flag) to reach the step before `npm publish` for every package, answering each confirmation with
  the name of the package just shown, and must produce one record per package.
