// @altimist/app-auth: verify Altimist App tokens (altimist-id F-055) on an App's server.
// TODO(F-055 Status): F-055 is Draft r2b and not approved; names and numbers here follow r2b and move with it.
export { AppTokenError, KeySetUnavailableError, SessionError, AppRequestError, type AppTokenErrorCode, type SessionErrorCode } from "./errors.js";
export {
  createAppTokenVerifier,
  isAppClientId,
  APP_TOKEN_TYP,
  CLOCK_SKEW_SECONDS,
  MAX_TOKEN_LIFETIME_SECONDS,
  type AppTokenVerifier,
  type AppTokenVerifierConfig,
  type VerifiedAppToken,
} from "./verify.js";
export {
  memoryJtiStore,
  d1JtiStore,
  durableObjectJtiStore,
  spendJtiInStorage,
  sweepJtiStorage,
  type JtiStore,
  type D1Like,
  type D1JtiStoreOptions,
  type DurableObjectStorageLike,
  type DurableObjectNamespaceLike,
} from "./stores.js";
export {
  startSession,
  renewSession,
  extendSession,
  isSessionLive,
  newSessionValue,
  sessionCookie,
  SESSION_CEILING_SECONDS,
  APP_SESSION_COOKIE,
  type AppSession,
  type SessionCookieOptions,
} from "./session.js";
export {
  isBrowserLike,
  bearerToken,
  cookieValue,
  verifyNativeSessionRequest,
  authenticateAccountDeletion,
  nativeSessionAnswer,
  type AccountDeletionOptions,
} from "./request.js";
export type { Fetch } from "./jwks.js";
