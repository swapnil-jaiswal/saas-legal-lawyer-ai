// One sign-in, site side: exact signatures of the pieces. docs/ONE_SIGN_IN.md holds the rules they keep.
import type { AuthAnswer } from '@arzi/core/apiAuth';
import type { DriveTokenSource, GoogleAuth } from './contract';

// ---- auth/oauthRedirect.ts ------------------------------------------------------------------------------------

/** 'choose': Google's account list. 'consent': the full permission screen. 'silent': no screen at all (prompt=none). */
export type RedirectKind = 'normal' | 'choose' | 'consent' | 'silent';
export interface RedirectRequest { drive: boolean; kind: RedirectKind; /** Google's account id (sub), never the email. */ accountHint?: string }

/** What came back in the address bar. 'none': this load is not a return from Google. 'quiet': a silent try that Google
 *  could not answer without a screen. 'refused': the advocate or Google said no. 'mismatch': not a return we started. */
export type RedirectReturn =
  | { kind: 'none' }
  | { kind: 'code'; code: string; codeVerifier: string; drive: boolean; asked: RedirectKind }
  | { kind: 'quiet' }
  | { kind: 'refused' }
  | { kind: 'mismatch' };

export interface OauthRedirect {
  /** Makes state and PKCE verifier, keeps them in sessionStorage and leaves the page through `go`. */
  start(request: RedirectRequest): Promise<void>;
  /** Reads the address ONCE, removes code, state, scope and error from it at once and forgets the stored request. */
  finish(): RedirectReturn;
}
export type CreateOauthRedirect = (d: {
  clientId: string;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; // sessionStorage
  location: { origin: string; pathname: string; search: string; hash: string };
  replaceUrl(url: string): void; // history.replaceState
  go(url: string): void; // location.assign
  nowMs(): number;
}) => OauthRedirect;

// ---- auth/authClient.ts ---------------------------------------------------------------------------------------

export type AuthResult<T> = { ok: true; data: T } | { ok: false; reason: 'refused' | 'not_allowed' | 'unavailable' };
export interface AuthClient {
  /** null: the relay did not answer, so nothing is known. */
  oneSignIn(): Promise<boolean | null>;
  code(code: string, codeVerifier: string): Promise<AuthResult<AuthAnswer>>;
  renew(idToken: string): Promise<AuthResult<AuthAnswer>>;
  disconnect(idToken: string): Promise<AuthResult<null>>;
}
export type CreateAuthClient = (d: { baseUrl: string; fetchImpl?: typeof fetch; timeoutMs?: number /* 20000 */ }) => AuthClient;

// ---- auth/oneSignIn.ts ----------------------------------------------------------------------------------------

export type SignInNotice = 'refused' | 'mismatch' | 'unavailable' | 'not_allowed' | null;

/**
 * A GoogleAuth the rest of the app already understands, with the one-button way in. init() decides the mode:
 * 'redirect' when the relay offers one sign-in, else 'button', where every call goes to the older GoogleAuth.
 */
export interface OneSignIn extends GoogleAuth {
  mode(): 'redirect' | 'button';
  notice(): SignInNotice;
  /** The button on the sign-in screen, and Connect Google Drive later. */
  begin(o: { drive: boolean; choose?: boolean }): void;
  /** Whether Google granted the Drive folder to this session. Always false in 'button' mode. */
  driveGranted(): boolean;
  /** The Drive token of this session, renewed through the relay. revoke() only forgets it here. */
  driveTokens(): DriveTokenSource;
  /** Withdraws the permission at Google for every device. true when the relay confirmed it. */
  disconnectDrive(): Promise<boolean>;
}
export type CreateOneSignIn = (d: {
  older: GoogleAuth;
  redirect: OauthRedirect;
  client: AuthClient;
  /** localStorage: key 'arzi.signin', value {"sub":string,"drive":boolean}. No token and no email, ever. */
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  nowMs(): number;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  /** Calls back when the page is shown again or the connection returns. */
  onWake(run: () => void): () => void;
  isOnline(): boolean;
}) => OneSignIn;

// ---- screens ----------------------------------------------------------------------------------------------------

/** Extra, optional props of SignInScreen. Absent: the screen is exactly what it was. */
export interface OneSignInScreenProps {
  oneSignIn?: {
    notice: SignInNotice;
    /** Continue with Google (true) or Save on this device only (false). */
    onBegin(drive: boolean): void;
    /** Use another Google account: only on the not-allowed screen. */
    onChoose(): void;
  };
  /** Only with status 'error': a Try again button. */
  onRetry?: () => void;
}

/** Extra, optional prop of SyncStatus. true: the small line of docs/ONE_SIGN_IN.md. Absent: exactly what it was. */
export interface SyncLineProps { line?: boolean }

/** features/settings/DisconnectDrive.tsx: asks once in the page itself (no browser dialog), then calls onDisconnect. */
export interface DisconnectDriveProps { onDisconnect(): Promise<boolean> }
