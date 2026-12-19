// Admin page v1, site side: exact signatures of the pieces (contract A0). Wire shapes: @arzi/core/apiAdmin.
// The admin page is its own Vite input (admin.html) and shares nothing with the advocate's sign-in or storage.
import type { ReactNode } from 'react';
import type { ErrorCode } from '@arzi/core/api';
import type {
  AdminAllowRequest, AdminAllowResponse, AdminAuditRequest, AdminAuditResponse, AdminBonusRequest, AdminGiveBonusRequest,
  AdminGiveBonusResponse, AdminNonceResponse, AdminOverviewResponse, AdminPauseRequest, AdminPauseResponse,
  AdminPreviewBonusResponse, AdvocateRow,
} from '@arzi/core/apiAdmin';

// ---- admin/adminSignIn.ts (W1) ----------------------------------------------------------------------------------

export interface AdminSignInStart {
  /** VITE_ADMIN_GOOGLE_CLIENT_ID. */
  clientId: string;
  /** `<site>/admin.html`, the admin client's only redirect. */
  redirectUri: string;
  /** From POST /v1/admin/nonce. */
  nonce: string;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; // sessionStorage
  /** Leaves the page for Google: response_type=id_token, prompt=select_account, scope openid email, state, nonce. */
  go(url: string): void;
  /** A new random state; crypto by default. */
  randomState?: () => string;
}
/** Keeps nonce and state in sessionStorage and leaves the page. */
export type StartAdminSignIn = (o: AdminSignInStart) => void;

export interface AdminSignInFinish {
  location: { hash: string };
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  /** Strips the fragment from the address bar at once. The page passes '' for this: W1's point is that
   *  replaceUrl('') means "strip the fragment and keep the path and query"; main.tsx (W1) maps '' to
   *  location.pathname + location.search before calling history.replaceState. */
  replaceUrl(url: string): void;
}
/** 'none': this load is not a return from Google. 'mismatch': the state is not the stored one. 'refused': Google sent
 *  an error. The token is kept in memory only, never in storage. */
export type AdminSignInReturn =
  | { kind: 'token'; idToken: string }
  | { kind: 'none' }
  | { kind: 'mismatch' }
  | { kind: 'refused' };
export type FinishAdminSignIn = (o: AdminSignInFinish) => AdminSignInReturn;

// ---- admin/adminClient.ts (W1) ----------------------------------------------------------------------------------

/** gone: any 404, which means "This page is not available"; the client calls onGone and the page clears the token.
 *  W1's point: a call made while no token is held in memory (getToken() returns null after sign-out) is also
 *  'gone', answered without a request and without calling onGone. */
export type AdminCall<T> =
  | { ok: true; value: T }
  | { ok: false; kind: 'gone' }
  | { ok: false; kind: 'refused'; status: number; code: ErrorCode }
  | { ok: false; kind: 'network' };

export interface AdminClient {
  nonce(): Promise<AdminCall<AdminNonceResponse>>;
  overview(): Promise<AdminCall<AdminOverviewResponse>>;
  previewBonus(req: AdminBonusRequest): Promise<AdminCall<AdminPreviewBonusResponse>>;
  giveBonus(req: AdminGiveBonusRequest): Promise<AdminCall<AdminGiveBonusResponse>>;
  pause(req: AdminPauseRequest): Promise<AdminCall<AdminPauseResponse>>;
  allowAdd(req: AdminAllowRequest): Promise<AdminCall<AdminAllowResponse>>;
  allowRemove(req: AdminAllowRequest): Promise<AdminCall<AdminAllowResponse>>;
  audit(req: AdminAuditRequest): Promise<AdminCall<AdminAuditResponse>>;
  /** POST /v1/admin/sign-out with the token; every error is ignored and it never calls onGone. */
  signOut(): Promise<void>;
}
export interface AdminClientDeps {
  /** The relay's origin, VITE_RELAY_URL. */
  relayUrl: string;
  /** The ID token in memory, or null (then every call but nonce is 'gone' without a request). */
  getToken(): string | null;
  fetchImpl: typeof fetch;
  onGone(): void;
}
/** Every call is POST JSON with Authorization: Bearer <token> (nonce: no token), credentials omitted, no cache. */
export type CreateAdminClient = (d: AdminClientDeps) => AdminClient;

// ---- admin/AdminApp.tsx (W2) and the W3 advocates section as main.tsx (W1) wires it ------------------------------

/** What W2's AdminApp hands the advocates slot: the count-only rows and reload, which fetches the overview again
 *  after any change. */
export interface AdminAdvocatesSlot {
  rows: AdvocateRow[];
  reload(): void;
}

/** The exact props of AdminApp (W2). main.tsx (W1) renders AdminApp only when signed in, with these props; the
 *  signed-out state is main.tsx's own sign-in button and never renders AdminApp. W3's AdvocateTable, AddAdvocate
 *  and AdvocateDrawer are rendered by main.tsx through renderAdvocates, given the same client and reload. */
export interface AdminAppProps {
  client: AdminClient;
  /** Clears the token in memory and returns to the sign-in screen. */
  onSignOut(): void;
  /** The clock for the "refreshed" line; Date.now by default. */
  now?(): number;
  /** W3: the table, add form and drawer. reload fetches the overview again after a change. */
  renderAdvocates?(o: AdminAdvocatesSlot): ReactNode;
}
