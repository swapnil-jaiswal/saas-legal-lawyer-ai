// Admin page v1, relay side: exact signatures of the pieces (contract A0). The shapes on the wire are in
// packages/core/src/apiAdmin.ts. Nothing here is mounted until P5 mounts routes/admin.ts in router.ts.
//
// Decision (A0, trust on first use): KV `admin:<email>` may hold `{"sub":null}`, meaning "pin the sub at the first
// successful fresh admin sign-in". checkAdmin then lets the first token through that passes every other check and says
// so (pinSub true). The DO pins the owner inside its own transaction (adminOwner:<email> = sub, written once); a later
// different sub for that email is 404. The route mirrors `{"sub":"<sub>"}` to KV only on the request where the DO
// itself wrote that pin (answer pinnedNow true, fix round AF5, ARV3 M1) and only while KV still reads `{"sub":null}`;
// from then on the sub must match. Any other shape, or a KV error, is 404.
//
// Decision (fix round AF2, stateless nonce): /v1/admin/nonce signs the issue time with ADMIN_NONCE_SECRET and writes
// nothing. checkAdmin verifies the signature and hands the DO the verified {nonceHash, issuedAtMs}; the DO binds
// adminNonce:<nonceHash> to {issuedAtMs, sub, tokenHash, expMs} on the first admin call.
import type { Limits, MonthKey } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type {
  AdminActResponse, AdminAuditResponse, AdminOverviewResponse, AdminPath, AdminPreviewBonusResponse, AdminService,
  AdvocateCounts, AdvocateRefusals, AuditOutcome, AuditRow, BonusKind, PauseFlags, RefusedBy,
} from '@arzi/core/apiAdmin'
import type { AccountId, FetchGoogleJwks, RouteDepsBase, VerifyGoogleIdToken } from './signatures'
import type { Env } from './env'

// ---- stored keys and shapes (the one ledger object) -------------------------------------------------------------
// `bonus:<month>:<account>`       {drafts, summaryReview, ikMicroUsd}, non-negative safe integers   (ledgerBonus.ts)
// `dictation:<day>:bonus:<account>` seconds, a non-negative safe integer; swept with its day           (ledgerBonus.ts)
// `bonusAccounts:<month>`         AccountId[], at most BONUS_ACCOUNTS_MAX                             (ledgerBonus.ts)
// `admin:pause`                   PauseFlags; missing reads as nothing paused                         (ledgerBonus.ts)
// `adminNonce:<sha256>`           {issuedAtMs, sub, tokenHash, expMs, ended?}                          (ledgerAdminGate.ts)
// `adminOwner:<email>`            the pinned sub of a {"sub":null} admin, written once                 (ledgerAdminGate.ts)
// `audit:<month>:<seq>`, `auditSeq`, `adminDone:<idempotencyId>`,
// `adminRate:<sub>:<hour>`, `adminAdds:<sub>:<day>`                                                    (ledgerAdminGate.ts)
// A stored value of the wrong shape, negative or not a safe integer makes the op throw and write nothing, as in ledger.ts.

/** The bonus of one account: the month's three and the day's dictation seconds. Missing keys read as 0. */
export interface Bonus { drafts: number; summaryReview: number; ikMicroUsd: number; dictationSeconds: number }

// ---- ledgerBonus.ts (P1) ----------------------------------------------------------------------------------------

/** Limits become limit + bonus for the per-account limits only (draftsPerMonth, summaryReviewPerMonth,
 *  ikSpendCapMicroUsdPerAccount, secondsPerDayPerAccount). Ceilings and totals never change. Pure. */
export interface EffectiveLimits {
  (limits: Limits, bonus: Bonus): Limits
  (limits: DictationLimits, bonus: Bonus): DictationLimits
}
/** Reads `admin:pause` from the values an op read. Missing: false. Unreadable: throws. Pure. */
export type PausedFor = (values: ReadonlyMap<string, unknown>, service: AdminService) => boolean
/** Reads the bonus keys of this account, month and day from the values. Missing: 0. Unreadable: throws. Pure. */
export type ReadBonus = (values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey, day: string) => Bonus
// Claims: claim, claimIk, claimDoc, claimDictation and dictationLeft also read the bonus keys and `admin:pause`.
// A paused service refuses first with reason 'service_paused' (signatures.ts ServicePaused) and writes nothing; a paused
// dictation claim answers { ok: false, secondsLeft, reason: 'service_paused' } (P2 widens DictationClaimResult in
// ledgerDictation.ts). Services: claim and claimDoc → 'drafting', claimIk → 'ik', claimDictation and dictationLeft →
// 'dictation'. Settle and release do not change.

// ---- the admin session (ledgerAdminGate.ts, P3) -----------------------------------------------------------------

/** What the gate proved about the caller, handed to every DO admin op. tokenHash: SHA-256 hex of the whole ID token.
 *  issuedAtMs: the issue time carried and verified inside the stateless nonce (fix round AF2). pinSub: true when
 *  KV `admin:<email>` is {"sub":null}, so the DO pins adminOwner:<email> inside its own transaction. */
export interface AdminSessionClaim {
  email: string; sub: string; nonceHash: string; tokenHash: string; iatSec: number; expMs: number
  issuedAtMs: number; pinSub: boolean
}
/** 'read' counts nothing; 'act' counts one change (ADMIN_ACTS_PER_HOUR); 'add' counts a change and an add
 *  (ADMIN_ADDS_PER_DAY). */
export type GateUse = 'read' | 'act' | 'add'
/** no_session: the nonce record is unknown, expired or ended, bound to another token, older than ADMIN_NONCE_TTL_MS
 *  at bind, the token's iat is older than the nonce issue time minus ADMIN_IAT_SKEW_MS, or adminOwner:<email> names
 *  another sub (all answered 404 by the route). */
export type GateResult = { ok: true } | { ok: false; reason: 'no_session' | 'rate_limited' }
/** The session check: the first call with a verified nonce binds `adminNonce:<nonceHash>` to {issuedAtMs, sub,
 *  tokenHash, expMs}; when session.pinSub is true the owner sub is pinned in `adminOwner:<email>` once. Counts
 *  nothing: the rate counters are rateCheck, run after the done lookup (fix round AF2: a repeat never counts). */
export type GateCheck = (values: ReadonlyMap<string, unknown>, input: { session: AdminSessionClaim; nowMs: number })
  => { result: GateResult; writes: Map<string, unknown> }
/** The rate caps only: a read counts nothing, an act one change, an add one change and one add. */
export type RateCheck = (values: ReadonlyMap<string, unknown>, input: { sub: string; nowMs: number; use: GateUse })
  => { result: GateResult; writes: Map<string, unknown> }
/** Adds one row under the next `auditSeq`; its writes go out with the change in the same transaction. */
export type AppendAudit = (values: ReadonlyMap<string, unknown>, row: Omit<AuditRow, 'id'>)
  => { id: string; writes: Map<string, unknown> }
/** What `adminDone:<idempotencyId>` keeps: the first answer, the KV step still owed, when it was written and the
 *  hash of (path + canonical JSON body without idempotencyId). A repeat with another hash is bad_request (400) and
 *  writes nothing. atMs and bodyHash are required on every new write; an old stored record without them is treated
 *  as fresh and matching (atMs 0, bodyHash ''). */
export interface DoneRecord {
  response: AdminActResponse<number | boolean>; kvStep: KvStep; outcome: AuditOutcome; atMs: number; bodyHash: string
}
export type FindDone = (values: ReadonlyMap<string, unknown>, idempotencyId: string) => DoneRecord | null

// ---- ledgerAdmin.ts (P4): the admin ops of the one ledger object ------------------------------------------------

/** account null: allowed but never signed in, so every count reads 0. */
export interface AdvocateRef { email: string; account: AccountId | null; allowed: boolean; bound: boolean }
export interface AdminLimits { month: MonthKey; day: string; limits: Limits; dictationLimits: DictationLimits | null
  /** The smallest reserve a real draft claim can send (largestCall.ts), computed from the configured prices, input
   *  ceilings, prompt output limits and the measured-request bound. The overview's 'Blocked now' label and the
   *  bonus preview judge the allowance with it, so a dollar cap counts as reached only when even the smallest
   *  draft is refused. Absent or null: the check uses the least call (1). */
  smallestDraftCallMicroUsd?: number | null }
export type AdminRead =
  | ({ view: 'overview'; advocates: AdvocateRef[] } & AdminLimits)
  | ({ view: 'preview'; advocate: AdvocateRef; kind: BonusKind; amount: number } & AdminLimits)
  | { view: 'audit'; cursor: string | null }
/** 'put' / 'delete' of KV `allow:<email>` the route still has to do after allowStart (and again on a retry). */
export type KvStep = 'put' | 'delete' | null
export type AdminAct =
  | ({ act: 'giveBonus'; advocate: AdvocateRef & { account: AccountId }; kind: BonusKind; amount: number } & AdminLimits)
  | { act: 'pause'; service: AdminService; paused: boolean }
  /** Audits `started`; a remove also ends the account's sessions (removeAccess on the grants instance, by the route). */
  | { act: 'allowStart'; change: 'add' | 'remove'; email: string; account: AccountId | null }
  | { act: 'allowFinish'; change: 'add' | 'remove'; email: string; outcome: 'ok' | 'kv_failed' }
/** limit_below_used / limit_above_max (set-limit, 409 bonus_cap_reached) and confirm_needed (set-limit ik above the
 *  owner's amount without the second confirmation, 400 bad_request) are piece S4's reasons. */
export type AdminRefused = { ok: false; reason: 'no_session' | 'rate_limited' | 'bonus_cap_reached' | 'bad_request'
  | 'limit_below_used' | 'limit_above_max' | 'confirm_needed' | 'allowance_changed' }
/** pinnedNow (fix round AF5, ARV3 M1): true only on the ok answer of the request where the DO itself wrote
 *  adminOwner:<email>. The route mirrors the pin to KV only on that answer, so a later owner delete or re-pin is
 *  never overwritten. Absent on every other ok answer. */
export type AdminSignOutResult = { ok: true; pinnedNow?: boolean } | AdminRefused
export type AdminOp =
  /** Ends adminNonce:<nonceHash> for this token: later calls with it answer no_session (404). */
  | { op: 'adminSignOut'; session: AdminSessionClaim; nowMs: number }
  | { op: 'adminRead'; session: AdminSessionClaim; nowMs: number; read: AdminRead }
  /** bodyHash: hash of (path + canonical JSON body without idempotencyId); stored in the done record. */
  | { op: 'adminAct'; session: AdminSessionClaim; nowMs: number; idempotencyId: string; bodyHash: string; act: AdminAct }
  /** For /v1/me: the bonus of this account. No session: it is the advocate's own read. */
  | { op: 'getBonus'; account: AccountId; month: MonthKey; day: string }
  /** On the 'google-grants' instance: removes every session of the account and its stored grant in one step, never
   *  reading the grant through grantGet. */
  | { op: 'removeAccess'; account: AccountId }
/** Overview from the object: everything but refreshedAtMs, which the route adds. */
export type AdminOverviewFromDo = Omit<AdminOverviewResponse, 'refreshedAtMs'>
export interface AdminResults {
  adminSignOut: AdminSignOutResult
  adminRead: { ok: true; value: AdminOverviewFromDo | AdminPreviewBonusResponse | AdminAuditResponse; pinnedNow?: boolean } | AdminRefused
  adminAct: { ok: true; value: AdminActResponse<number | boolean>; kvStep: KvStep; pinnedNow?: boolean } | AdminRefused
  getBonus: Bonus
  removeAccess: null
}
/** The keys an op reads. first: the values of a first pass, for ops whose keys depend on stored values (the audit
 *  page after `auditSeq`, the sweep), like dictationExtraKeys. */
export type AdminKeys = (op: AdminOp, first?: ReadonlyMap<string, unknown>) => string[]
/** Pure, like applyLedgerOp: the result and the writes (null deletes) from the values alone. A change and its audit
 *  row are in the same writes; a refusal or a throw writes nothing. */
export type ApplyAdminOp = <O extends AdminOp>(values: ReadonlyMap<string, unknown>, op: O)
  => { result: AdminResults[O['op']]; writes: Map<string, unknown> }

/** The client the route uses (ledgerDo.ts, P4): the same LEDGER_OBJECT_NAME instance, removeAccess on 'google-grants'.
 *  A rejected promise: the route answers 503 upstream_unavailable and nothing changed. */
export interface AdminLedger {
  signOut(session: AdminSessionClaim, nowMs: number): Promise<AdminSignOutResult>
  read(session: AdminSessionClaim, nowMs: number, read: AdminRead): Promise<AdminResults['adminRead']>
  act(session: AdminSessionClaim, nowMs: number, idempotencyId: string, act: AdminAct, bodyHash: string)
    : Promise<AdminResults['adminAct']>
  getBonus(account: AccountId, month: MonthKey, day: string): Promise<Bonus>
  removeAccess(account: AccountId): Promise<void>
}
export type CreateAdminLedger = (ns: DurableObjectNamespace) => AdminLedger      // ledgerDo.ts: createAdminLedger (P4)

// ---- admin/refusal.ts (P4) --------------------------------------------------------------------------------------

/** counts already hold limit + bonus. totals: the month's model spend, the month's Indian Kanoon spend of all accounts
 *  and today's dictation seconds of all accounts. Order: not_allowed, paused, the account's limits, then the totals. */
export interface RefusalInput {
  allowed: boolean; paused: PauseFlags; counts: AdvocateCounts
  totals: { modelSpendMicroUsd: number; ikSpendMicroUsd: number; dictationSeconds: number }
  limits: Limits; dictationLimits: DictationLimits | null
  /** True when the drafting-allowance rule is on and the same capCheck a new draft claim runs would stop a draft
   *  now (ledgerAdmin's overview computes it from the advocate's period, plan and throttle). Ignored while the rule
   *  is off. */
  allowanceBlocked?: boolean
}
export type WouldRefuse = (input: RefusalInput) => AdvocateRefusals
/** The refusal of the next call of ONE bonus kind only (fix round AF2, Fable M5): drafts: not_allowed, paused, drafts,
 *  modelSpend; summaryReview: not_allowed, paused, summaryReview, modelSpend; ikMicroUsd: not_allowed, paused,
 *  ikAccount, ikTotal; dictationSeconds: not_allowed, paused, dictationAccount, dictationTotal. */
export type WouldRefuseKind = (input: RefusalInput, kind: BonusKind) => RefusedBy

// ---- admin/adminAuth.ts and routes/admin.ts (P5) ----------------------------------------------------------------

export interface AdminAuthDeps {
  verify: VerifyGoogleIdToken; fetchJwks: FetchGoogleJwks; kv: KVNamespace; nowMs(): number
  sha256Hex(text: string): Promise<string>
}
/** ok: Origin listed, POST JSON, Bearer ID token for ADMIN_GOOGLE_CLIENT_ID with email_verified, nonce and iat, and KV
 *  `admin:<email>` naming its sub (or {"sub":null}: pinSub true). The DO session check follows in every op. Every
 *  failure is a 404 response (also a KV or JWKS error). For 'nonce' no token is read: Origin, POST JSON and the
 *  configuration only, and admin is null. */
export type AdminGate =
  | { ok: true; origin: string; body: unknown; admin: AdminSessionClaim | null; pinSub: boolean }
  | { ok: false; response: Response }
export type CheckAdmin = (req: Request, env: Env, deps: AdminAuthDeps, op: AdminOperation) => Promise<AdminGate>
export type AdminOperation = AdminPath
/** '/v1/admin/<path>' → its operation; anything else null (the router answers 404). */
export type AdminOperationFor = (pathname: string) => AdminOperation | null
export interface AdminRouteDeps extends RouteDepsBase {
  auth: AdminAuthDeps; adminLedger: AdminLedger | null; kv: KVNamespace
}
export type HandleAdmin = (req: Request, env: Env, deps: AdminRouteDeps, op: AdminOperation) => Promise<Response>
