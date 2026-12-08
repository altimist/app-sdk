# `.github/`

GitHub configuration for this repository.

| File / folder | Purpose |
|---|---|
| [`PULL_REQUEST_TEMPLATE.md`](./PULL_REQUEST_TEMPLATE.md) | Fills new PR descriptions: summary, test plan, and the checks [`AGENTS.md`](../AGENTS.md) asks for. |
| [`workflows/ci.yml`](./workflows/ci.yml) | CI: `npm ci`, typecheck, test and build on every pull request and every push to `main`. |

CI needs no secrets, and none belong in this repo. Run the same checks locally before asking for a review (`AGENTS.md`).
