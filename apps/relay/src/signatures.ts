import type { MonthKey, UsageRecord, Limits, UsageKind } from '@arzi/core/types';
import type { Env } from './env';
export interface Jwk { kty: 'RSA'; kid: string; n: string; e: string; alg?: string; use?: string }
export interface VerifiedIdentity { email: string; sub: string }   // email lowercased
// keys_unavailable: Google's keys could not be fetched (fetchJwks threw). The router answers 503 upstream_unavailable,
// never 401, and the site must not sign the user out on it. Every other failure is 401 unauthenticated.
export type VerifyFailure = 'missing' | 'malformed' | 'bad_signature' | 'unknown_kid' | 'expired' | 'wrong_audience' | 'wrong_issuer'
  | 'email_unverified' | 'keys_unavailable';
export type VerifyResult = { ok: true; identity: VerifiedIdentity } | { ok: false; reason: VerifyFailure };
export interface VerifyDeps { clientId: string; nowMs(): number; fetchJwks(): Promise<Jwk[]> }
export type VerifyGoogleIdToken = (token: string | null, deps: VerifyDeps) => Promise<VerifyResult>; // auth.ts: verifyGoogleIdToken
export type FetchGoogleJwks = () => Promise<Jwk[]>;                                                 // auth.ts: fetchGoogleJwks
export interface RelayStore {
  isAllowed(email: string): Promise<boolean>;
  getUsage(email: string, month: MonthKey): Promise<UsageRecord>;          // missing key gives an empty record
  recordDraft(email: string, month: MonthKey, matterId: string): Promise<UsageRecord>; // idempotent per matterId
  releaseDraft(email: string, month: MonthKey, matterId: string): Promise<UsageRecord>; // undo recordDraft for a call that produced no text; no-op if absent
  recordSummaryReview(email: string, month: MonthKey): Promise<UsageRecord>;
  addIkSpend(email: string, month: MonthKey, microUsd: number): Promise<UsageRecord>;
}
export interface SpendReservation { id: string; month: MonthKey; microUsd: number }
// The global monthly model spend ledger. Needs strongly consistent storage (KV is not); implemented in stage 2.
// reserve is atomic: it adds microUsd to the month only if the total stays within ceilingMicroUsd, else returns null.
// settle replaces the reserved amount with the actual cost; release removes it. Both are idempotent.
// A reservation that is never settled or released stays counted at its reserved amount.
// release is only for a call known not to have been billed (for example the request never left the relay).
export interface SpendLedger {
  reserve(month: MonthKey, microUsd: number, ceilingMicroUsd: number): Promise<SpendReservation | null>;
  settle(r: SpendReservation, actualMicroUsd: number): Promise<void>;
  release(r: SpendReservation): Promise<void>;
  total(month: MonthKey): Promise<number>;
}
export type CreateKvStore = (kv: KVNamespace) => RelayStore;                // store.ts: createKvStore
// ledger null (stage 1): every request that needs spend is refused with 429 spend_ceiling_reached (fail closed).
export interface RouterDeps { verify: VerifyGoogleIdToken; fetchJwks: FetchGoogleJwks; store: RelayStore; ledger: SpendLedger | null; now(): Date }
// matterId is the draft's DraftMeta.id, an opaque UUID, never a title or a name; anything else gives 400 bad_request.
export type UsageNeed = { kind: Extract<UsageKind, 'draft'>; matterId: string; estimatedCostMicroUsd: number }
  | { kind: Extract<UsageKind, 'summaryReview'>; estimatedCostMicroUsd: number };
// ok: countsNew is true when this call uses up a new unit of the allowance (always false without need);
// reservation is the spend reserved for the call (null without need). The caller settles or releases it.
export type AuthorizeResult = { ok: true; email: string; month: MonthKey; record: UsageRecord; limits: Limits; countsNew: boolean;
  reservation: SpendReservation | null } | { ok: false; response: Response };
// Order: sign-in, allow-list, need validation, quota (evaluateQuota), then the spend reservation last, so a quota
// refusal reserves nothing.
export type Authorize = (req: Request, env: Env, deps: RouterDeps, need?: UsageNeed) => Promise<AuthorizeResult>; // router.ts: authorize
export type HandleRequest = (req: Request, env: Env, deps: RouterDeps) => Promise<Response>;          // router.ts: handleRequest
