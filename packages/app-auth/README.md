# @altimist/app-auth

Sign people in on an Altimist App's server. The desktop app hands the App's server a 5-minute token
made for that App alone (altimist-id F-055); this package checks it offline, spends it once, and mints
the App's own session, which never lasts more than 15 minutes past the token. It also ships a fake
Altimist ID for tests and the conformance suite an App must pass to be listed.

**Status:** 0.0.0, not published. F-055 is a draft; names and numbers follow its r2b. Spec:
[`docs/specs/F-001-app-sdk.md`](../../docs/specs/F-001-app-sdk.md).

Runs on Cloudflare Workers and Node 22+. One dependency: `jose`.

## Verify a token and start a session

```ts
import {
  createAppTokenVerifier, d1JtiStore, verifyNativeSessionRequest, startSession,
  newSessionValue, nativeSessionAnswer, isSessionLive, cookieValue, AppRequestError,
} from "@altimist/app-auth";

const verifier = createAppTokenVerifier({
  issuer: "https://id.staging.altimist.ai",           // production: https://id.altimist.ai
  clientId: "urn:altimist:app:<your listing id>:staging", // production: without :staging
  jtiStore: d1JtiStore(env.DB),                        // or durableObjectJtiStore(env.SPENT_JTI)
});

// POST /api/native-session
try {
  const token = await verifyNativeSessionRequest(request, verifier); // 400 browser-like, 401 bad token
  const session = startSession(token);                                // ends at most iat + 900
  const value = newSessionValue();
  await saveSession(value, session);                                  // yours: keep { sub, newestIat, expiresAt }
  return nativeSessionAnswer(value, session);                         // { sessionId, expiresAt }
} catch (e) {
  if (e instanceof AppRequestError) return new Response(null, { status: e.status });
  return new Response(null, { status: 503 }); // KeySetUnavailableError, or the jti store failed: never "signed out"
}

// Every other route
const session = await loadSession(cookieValue(request) ?? "");
if (!session || !isSessionLive(session)) return new Response(null, { status: 401 });
```

`DELETE /api/account` uses `authenticateAccountDeletion(request, { verifier, sessionFor })`: it takes a
fresh App token (the normal case: the shell removes an App when it is closed) or a live session cookie.

**Reserved paths.** `POST /api/native-session`, `DELETE /api/native-session` and `DELETE /api/account`
are reserved for sign-in at the root of the App's host (decided 7 Dec 2026, D-12). Serve them only as
the sign-in contract, built on these helpers, and use the paths `/api/native-session` and `/api/account`
for nothing else. The conformance suite below, the listing gate, enforces this.

The D1 store needs `CREATE TABLE app_auth_spent_jti (jti TEXT PRIMARY KEY, keep_until INTEGER NOT NULL);`
and a cron calling `sweep()`. The memory store is for tests only: on Workers each isolate has its own.

## Test with a fake Altimist ID

```ts
import { createFakeIssuer } from "@altimist/app-auth/testing";

const issuer = await createFakeIssuer();
const verifier = createAppTokenVerifier({ issuer: issuer.issuer, clientId, jtiStore, fetch: issuer.fetch });
const good = await issuer.appToken({ clientId });
for (const h of await issuer.hostileTokens(clientId)) { /* each must be refused with h.expect */ }
```

## Prove conformance (the listing gate)

In-process, with a fake clock so the 15-minute check does not wait:

```ts
import { runConformance } from "@altimist/app-auth/conformance";
const report = await runConformance({ target: app.fetch, issuer, clientId, protectedPath: "/api/me", now, sleep, accountExists });
```

Over HTTP, for a server in any language: start a **test build** configured with issuer
`http://127.0.0.1:4455` (in JavaScript, with `allowLoopbackIssuer: true`), and a test-only account probe
that answers 200 when an account exists and 404 when not. **Never ship the probe or the loopback issuer
in a production build:** the probe tells anyone whether an account exists, and the loopback issuer
trusts whatever listens on that port. Run it as **one process** (no Node cluster, `gunicorn -w 1`, one
isolate): each process keeps its own key set cache, so several processes fetch the key set more
often than the `key-set-fetches` check allows. Then

```
npx app-auth-conformance --target http://127.0.0.1:8787 --client-id urn:altimist:app:<id>:staging \
  --protected-path /api/me --account-probe 'http://127.0.0.1:8787/test/account/{sub}'
```

It exits 0 only when every check passes. The ceiling check waits about 9.5 minutes.

## Keep it up to date

Add this to the App repo's `.github/dependabot.yml`, so a security release reaches you as a PR the same day:

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule: { interval: weekly }
    groups:
      altimist: { patterns: ["@altimist/*"] }
```

Dependabot security updates (repository settings) raise a fix at once. The listing refuses an App whose
conformance record names a version below the published minimum.
