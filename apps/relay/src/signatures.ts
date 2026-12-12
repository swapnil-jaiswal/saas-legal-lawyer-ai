import type { MonthKey, UsageRecord, Limits, UsageKind } from '@arzi/core/types';
import type { Env } from './env';
export interface Jwk { kty: 'RSA'; kid: string; n: string; e: string; alg?: string; use?: string }
export interface VerifiedIdentity { email: string; sub: string }   // email lowercased
export type VerifyFailure = 'missing' | 'malformed' | 'bad_signature' | 'unknown_kid' | 'expired' | 'wrong_audience' | 'wrong_issuer' | 'email_unverified';
export type VerifyResult = { ok: true; identity: VerifiedIdentity } | { ok: false; reason: VerifyFailure };
export interface VerifyDeps { clientId: string; nowMs(): number; fetchJwks(): Promise<Jwk[]> }
export type VerifyGoogleIdToken = (token: string | null, deps: VerifyDeps) => Promise<VerifyResult>; // auth.ts: verifyGoogleIdToken
export type FetchGoogleJwks = () => Promise<Jwk[]>;                                                 // auth.ts: fetchGoogleJwks
export interface RelayStore {
  isAllowed(email: string): Promise<boolean>;
  getUsage(email: string, month: MonthKey): Promise<UsageRecord>;          // missing key gives an empty record
  recordDraft(email: string, month: MonthKey, matterId: string): Promise<UsageRecord>; // idempotent per matterId
  recordSummaryReview(email: string, month: MonthKey): Promise<UsageRecord>;
  addIkSpend(email: string, month: MonthKey, microUsd: number): Promise<UsageRecord>;
  getModelSpend(month: MonthKey): Promise<number>;
  addModelSpend(month: MonthKey, microUsd: number): Promise<number>;
}
export type CreateKvStore = (kv: KVNamespace) => RelayStore;                // store.ts: createKvStore
export interface RouterDeps { verify: VerifyGoogleIdToken; fetchJwks: FetchGoogleJwks; store: RelayStore; now(): Date }
export type AuthorizeResult = { ok: true; email: string; month: MonthKey; record: UsageRecord; limits: Limits } | { ok: false; response: Response };
export type Authorize = (req: Request, env: Env, deps: RouterDeps, need?: { kind: UsageKind; matterId?: string; estimatedCostMicroUsd: number }) => Promise<AuthorizeResult>; // router.ts: authorize
export type HandleRequest = (req: Request, env: Env, deps: RouterDeps) => Promise<Response>;          // router.ts: handleRequest
