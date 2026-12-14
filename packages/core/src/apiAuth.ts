// One sign-in: the shapes the site and the relay share. One Google consent covers who the advocate is and, when they
// choose it, the hidden app folder of their own Drive. See docs/ONE_SIGN_IN.md.

export const AUTH_CONFIG_PATH = '/v1/auth/config'
export const AUTH_CODE_PATH = '/v1/auth/code'
export const AUTH_RENEW_PATH = '/v1/auth/renew'
export const AUTH_SIGN_OUT_PATH = '/v1/auth/signout'
export const AUTH_DISCONNECT_PATH = '/v1/auth/disconnect'

/** How long one sign-in can be renewed without Google's page: 7 days from the sign-in, however often it is renewed. */
export const RENEWAL_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const IDENTITY_SCOPES = 'openid email profile'

/** GET /v1/auth/config, no sign-in. false: a secret is missing, so the site uses the older button. */
export interface AuthConfigResponse { oneSignIn: boolean }

/** POST /v1/auth/code, no sign-in. The relay takes the redirect address from the Origin header, never from the body. */
export interface AuthCodeRequest { code: string; codeVerifier: string; /** What the advocate chose for THIS browser. */ drive: boolean;
  /** A random id this browser made up once, 22 to 64 characters of A-Z a-z 0-9 _ -. Not a secret and worth nothing by
   *  itself: it only ties the tabs and reloads of one browser together, so that one sign-out ends them all. */
  browser: string }

/**
 * POST /v1/auth/renew and /v1/auth/signout: no Authorization header. sub is the account id of the session; renewKey is
 * the secret /code gave this one tab. It goes to these two addresses only, so an ID token that leaks from another
 * request can renew nothing.
 */
export interface AuthSessionRequest { sub: string; renewKey: string }

/** 'granted': Google says the token really carries the Drive scope. 'off': it does not, or nothing is stored. */
export type DriveAnswer = { state: 'granted'; accessToken: string; expiresInSeconds: number } | { state: 'off' }

/**
 * The answer of /code. renewKey: 43 characters of base64url (32 random bytes), or null when this session can't be
 * renewed. needsConsent: Google gave no refresh token and none is stored, so a visible sign-in should ask for the
 * consent screen. A storage that failed gives renewKey null and needsConsent FALSE: consent would not repair it.
 */
export interface AuthCodeAnswer { idToken: string; drive: DriveAnswer; renewKey: string | null; needsConsent: boolean }

/** The answer of /renew. drive is 'off' for a session that chose "Save on this device only", whatever is stored. */
export interface AuthRenewAnswer { idToken: string; drive: DriveAnswer }

/** POST /v1/auth/signout: no session of this browser can be renewed any more. Always 200 when the request is well formed. */
export interface AuthSignOutResponse { signedOut: true }

/** Body of /disconnect. driveToken: the Drive token the site holds, for when nothing usable is stored. */
export interface AuthDisconnectRequest { driveToken: string | null }

/** POST /v1/auth/disconnect, signed in. true: Google confirmed the withdrawal. false: there was nothing to withdraw with. */
export interface AuthDisconnectResponse { disconnected: boolean }
