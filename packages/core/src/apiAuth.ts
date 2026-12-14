// One sign-in: the shapes the site and the relay share. One Google consent covers who the advocate is and, when they
// choose it, the hidden app folder of their own Drive. See docs/ONE_SIGN_IN.md.

export const AUTH_CONFIG_PATH = '/v1/auth/config'
export const AUTH_CODE_PATH = '/v1/auth/code'
export const AUTH_RENEW_PATH = '/v1/auth/renew'
export const AUTH_DISCONNECT_PATH = '/v1/auth/disconnect'

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const IDENTITY_SCOPES = 'openid email profile'

/** GET /v1/auth/config, no sign-in. false: a secret is missing, so the site uses the older button. */
export interface AuthConfigResponse { oneSignIn: boolean }

/** POST /v1/auth/code, no sign-in. The relay takes the redirect address from the Origin header, never from the body. */
export interface AuthCodeRequest { code: string; codeVerifier: string }

/** 'granted': Google says the token really carries the Drive scope. 'off': it does not, or nothing is stored. */
export type DriveAnswer = { state: 'granted'; accessToken: string; expiresInSeconds: number } | { state: 'off' }

/**
 * The answer of /code and /renew. idToken is null only from /renew, when Google sent no new one or nothing is stored:
 * the session in hand then simply runs to its end. needsConsent: nothing is stored that could renew this session, so
 * the next visible sign-in should ask Google for the consent screen.
 */
export interface AuthAnswer { idToken: string | null; drive: DriveAnswer; needsConsent: boolean }

/** POST /v1/auth/disconnect, signed in: Google is told to withdraw the permission and the stored grant is deleted. */
export interface AuthDisconnectResponse { disconnected: true }
