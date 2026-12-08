# Changesets

Every pull request that changes a published package adds a changeset (`npm run changeset`): the package, the bump (patch, minor or major) and one line for its changelog. A version PR (`npx changeset version`) turns them into versions and changelogs. See `docs/PUBLISHING.md`.
