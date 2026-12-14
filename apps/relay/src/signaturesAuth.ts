// One sign-in, relay side: exact signatures of the pieces. docs/ONE_SIGN_IN.md holds the rules they keep.
import type { AccountId, RouteDepsBase } from './signatures'
import type { Env } from './env'

// ---- upstream/googleOAuth.ts ----------------------------------------------------------------------------------

export interface GoogleTokens {
  accessToken: string
  expiresInSeconds: number
  /** Only when Google sent one. */
  refreshToken: string | null
  idToken: string | null
  /** The scopes Google says this token carries, split on spaces. Never what was asked for. */
  scopes: readonly string[]
}

/** 'refused': Google answered that this code or refresh token is no good (HTTP 400 with error invalid_grant).
 *  'unavailable': everything else - network, timeout, another status, an unreadable body, invalid_client. */
export type GoogleTokenResult = { ok: true; tokens: GoogleTokens } | { ok: false; reason: 'refused' | 'unavailable' }

export type RevokeResult = 'withdrawn' | 'gone' | 'unknown'

export interface GoogleOAuth {
  exchangeCode(o: { code: string; codeVerifier: string; redirectUri: string }): Promise<GoogleTokenResult>
  refresh(refreshToken: string): Promise<GoogleTokenResult>
  /** 'withdrawn': Google ended the permission. 'gone': Google does not know this token any more, which for a refresh
   *  token means the permission is over and for an access token only that it has ended. 'unknown': no clear answer.
   *  Never throws. */
  revoke(token: string): Promise<RevokeResult>
}
export type CreateGoogleOAuth = (d: {
  clientId: string; clientSecret: string; fetchImpl: typeof fetch; timeoutMs?: number /* default 10000 */
}) => GoogleOAuth

// ---- grantCipher.ts -------------------------------------------------------------------------------------------

/** What storage holds: never a readable token. id is new for every put. iv and data are base64. */
export interface SealedGrant { v: 1; id: string; iv: string; data: string; savedAt: string }
/** What is inside the seal. */
export interface Grant { refreshToken: string; scopes: string[] }

export interface GrantCipher {
  seal(account: AccountId, grant: Grant, savedAt: string): Promise<SealedGrant>
  /** null: wrong key, another account's seal, or a damaged or unknown value. Never throws. */
  open(account: AccountId, sealed: unknown): Promise<Grant | null>
}
/** rawKey: GRANT_KEY, base64 of exactly 32 bytes. null for anything else. */
export type CreateGrantCipher = (rawKey: string | undefined) => Promise<GrantCipher | null>

// ---- grantStore.ts --------------------------------------------------------------------------------------------

/** One renewable sign-in. hash: SHA-256 of the renewal key as 64 hex characters; the key itself is never stored. */
export interface RenewableSession { hash: string; drive: boolean; endsAtMs: number; browser: string }

export type GrantOp =
  | { op: 'grantGet'; account: AccountId }
  /** ifId given: writes only while the stored grant still has that id, so a newer sign-in's grant is never lost. */
  | { op: 'grantPut'; account: AccountId; sealed: SealedGrant; ifId?: string }
  /** A sign-in in one step, so a grant never stays without its session. Result true: done. false: the stored grant is
   *  not the one the caller read (expectId null: none was there), nothing was written and the caller reads again.
   *  sealed null keeps the stored grant. Keeps the 10 newest sessions of each browser and the 20 newest of the account;
   *  ended ones are dropped. */
  | { op: 'signIn'; account: AccountId; sealed: SealedGrant | null; expectId: string | null; session: RenewableSession; nowMs: number }
  /** The session of this hash while it has not ended, else null. Changes nothing. */
  | { op: 'sessionFind'; account: AccountId; hash: string; nowMs: number }
  /** hash null: every session of the account. */
  | { op: 'sessionRemove'; account: AccountId; hash: string | null }
  /** Sign-out: removes this session and every other one of the same browser. When no session of the account is left that
   *  has not ended, the stored grant is deleted in the same step. A hash that is not there changes nothing. */
  | { op: 'sessionEnd'; account: AccountId; hash: string; nowMs: number }
  /** Deletes only while the stored grant still has this id, so a newer one is never lost. null: whatever is there. */
  | { op: 'grantDelete'; account: AccountId; id: string | null }

export interface GrantStore {
  get(account: AccountId): Promise<SealedGrant | null>
  put(account: AccountId, sealed: SealedGrant, ifId?: string): Promise<void>
  remove(account: AccountId, id: string | null): Promise<void>
  signIn(account: AccountId, o: { sealed: SealedGrant | null; expectId: string | null; session: RenewableSession; nowMs: number }): Promise<boolean>
  findSession(account: AccountId, hash: string, nowMs: number): Promise<RenewableSession | null>
  removeSession(account: AccountId, hash: string | null): Promise<void>
  endSession(account: AccountId, hash: string, nowMs: number): Promise<void>
}
/** Its own instance ('google-grants') of the UsageLedgerDO class, so sign-in never waits in the money queue. */
export type CreateGrantStore = (ns: DurableObjectNamespace) => GrantStore

// ---- routes/auth.ts -------------------------------------------------------------------------------------------

export interface AuthRouteDeps extends RouteDepsBase {
  /** null when GOOGLE_CLIENT_SECRET is missing. */
  oauth: GoogleOAuth | null
  /** null when GRANT_KEY is missing or not 32 bytes. */
  cipher: GrantCipher | null
  grants: GrantStore | null
}
export type AuthOperation = 'config' | 'code' | 'renew' | 'signout' | 'disconnect'
export type HandleAuth = (req: Request, env: Env, deps: AuthRouteDeps, op: AuthOperation) => Promise<Response>
