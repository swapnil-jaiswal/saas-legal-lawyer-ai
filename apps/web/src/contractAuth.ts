// One sign-in, site side: exact signatures of the pieces. docs/ONE_SIGN_IN.md holds the rules they keep.
import type { AuthCodeAnswer, AuthRenewAnswer } from '@arzi/core/apiAuth';
import type { DriveTokenSource, GoogleAuth } from './contract';

// ---- auth/oauthRedirect.ts ------------------------------------------------------------------------------------

/** 'choose': Google's account list. 'consent': the full permission screen. 'silent': no screen at all (prompt=none). */
export type RedirectKind = 'normal' | 'choose' | 'consent' | 'silent';
export interface RedirectRequest { drive: boolean; kind: RedirectKind; /** Google's account id (sub), never the email. */ accountHint?: string; /** The present value of 'arzi.signout' when the request left, kept with it and never sent to Google. */ mark?: string }

/** What came back in the address bar. 'none': this load is not a return from Google. 'quiet': a silent try that Google
 *  could not answer without a screen. 'refused': the advocate or Google said no. 'mismatch': not a return we started. */
export type RedirectReturn =
  | { kind: 'none' }
  | { kind: 'code'; code: string; codeVerifier: string; drive: boolean; asked: RedirectKind; /** The mark the request left with, when it had one. */ mark?: string }
  | { kind: 'quiet' }
  | { kind: 'refused' }
  | { kind: 'mismatch' };

export interface OauthRedirect {
  /** Makes state and PKCE verifier, keeps them in sessionStorage and leaves the page through `go`. Rejects with an
   *  Error whose message is 'storage_blocked', without leaving, when the request can't be stored and read back. */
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

export type AuthResult<T> = { ok: true; data: T } | { ok: false; reason: 'refused' | 'not_allowed' | 'unavailable' | 'changed' };
/** 'changed': the relay has no one sign-in any more (404, or 503 not_configured), so only a new load of the page helps. */
export interface AuthClient {
  /** null: the relay did not answer, so nothing is known. */
  oneSignIn(): Promise<boolean | null>;
  code(o: { code: string; codeVerifier: string; drive: boolean; browser: string }): Promise<AuthResult<AuthCodeAnswer>>;
  /** 'refused': this session can't be renewed any more (401). 'unavailable': try again later. */
  renew(o: { sub: string; renewKey: string }): Promise<AuthResult<AuthRenewAnswer>>;
  /** Best effort, with keepalive, never throws and nobody waits for it. */
  signOut(o: { sub: string; renewKey: string }): Promise<void>;
  /** data: whether Google confirmed the withdrawal. */
  disconnect(idToken: string, driveToken: string | null): Promise<AuthResult<boolean>>;
}
export type CreateAuthClient = (d: { baseUrl: string; fetchImpl?: typeof fetch; timeoutMs?: number /* 20000 */ }) => AuthClient;

// ---- auth/oneSignIn.ts ----------------------------------------------------------------------------------------

export type SignInNotice = 'refused' | 'mismatch' | 'unavailable' | 'not_allowed' | 'storage_blocked' | null;

/**
 * A GoogleAuth the rest of the app already understands, with the one-button way in. init() decides the mode:
 * 'redirect' when the relay offers one sign-in, else 'button', where every call goes to the older GoogleAuth.
 */
export interface OneSignIn extends GoogleAuth {
  mode(): 'redirect' | 'button';
  notice(): SignInNotice;
  /** true: this session has ended or will end and can't be renewed, so the app shows the "Sign in again" bar. The
   *  session object stays (current() goes on answering it) so the open draft stays on the screen. */
  needsSignIn(): boolean;
  /** Calls back when needsSignIn(), driveGranted() or notice() may have changed. Returns the way to stop. */
  onState(run: () => void): () => void;
  /** The button on the sign-in screen, Connect Google Drive and Sign in again. The app saves an open draft first. */
  begin(o: { drive: boolean; choose?: boolean }): void;
  /** Whether Google granted the Drive folder to this session. Always false in 'button' mode. */
  driveGranted(): boolean;
  /** The Drive token of this session, renewed through the relay. revoke() only forgets it here. */
  driveTokens(): DriveTokenSource;
  /** Withdraws the permission at Google for every device. true only when Google confirmed it. */
  disconnectDrive(): Promise<boolean>;
}
export type CreateOneSignIn = (d: {
  older: GoogleAuth;
  redirect: OauthRedirect;
  client: AuthClient;
  /** localStorage: key 'arzi.signin', value {"sub":string,"drive":boolean} after a sign-in (drive: what Google last
   *  granted AND the advocate chose), or {"choose":true} after a sign-out. No token, key or email, ever. */
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  nowMs(): number;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  /** Calls back when the page is shown again or the connection returns. */
  onWake(run: () => void): () => void;
  isOnline(): boolean;
  /** Loads the page again: the way back when the relay has changed. */
  reload(): void;
  /** A new random browser id of 22 to 64 characters, kept in localStorage under 'arzi.browser' when that works. */
  newBrowserId(): string;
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

/** components/SignInAgainBar.tsx: one quiet line at the top, role="status": "Your Google sign-in has ended. Your draft
 *  stays open." with a "Sign in again" button. The app saves the open draft first, then calls begin(). */
export interface SignInAgainBarProps { onSignIn(): void; /** Saving failed or Google can't be opened. */ problem: string | null }

/** Extra, optional prop of SyncStatus. true: the small line of docs/ONE_SIGN_IN.md. Absent: exactly what it was. */
export interface SyncLineProps { line?: boolean }

/** features/settings/DisconnectDrive.tsx: asks once in the page itself (no browser dialog), then calls onDisconnect. */
export interface DisconnectDriveProps { onDisconnect(): Promise<boolean> }
