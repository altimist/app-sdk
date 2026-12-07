// The pinned shape of the hostile-token list and of the conformance suite. Removing a shape or a check,
// or reordering them, turns a test red (F-001 AC-12, AC-13). The mutation script reads CHECK_IDS too.
export const HOSTILE_SHAPES = [
  "malformed", "alg-none", "alg-hs256-public-key", "embedded-jwk", "jku", "x5u", "x5c", "no-kid", "unknown-key",
  "wrong-key-known-kid", "tampered", "typ-jwt", "typ-missing", "session-token", "id-token", "mcp-access-token",
  "other-app", "other-environment", "aud-array", "client-id-mismatch", "wrong-issuer", "expired", "future-iat",
  "too-long", "future-nbf", "no-scope", "no-jti", "no-sub",
];

export const CHECK_IDS = [
  "native-session-mint", "session-usable", "no-session-401", "browser-origin", "browser-cookie", "browser-fetch-site",
  "bearer-only-from-header", "key-rotation",
  ...HOSTILE_SHAPES.map((n) => `refuse-${n}`),
  "key-set-fetches", "replay", "replay-across-routes", "end-session", "account-delete-cookie", "account-delete-token",
  "account-delete-replay", "account-delete-cross-site", "account-delete-no-credential", "session-ceiling", "no-domain-cookie",
];
