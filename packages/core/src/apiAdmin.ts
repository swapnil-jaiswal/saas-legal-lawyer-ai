// Admin page v1: every request and response shape of POST /v1/admin/*. Contract only (piece A0); the relay side is in
// apps/relay/src/signaturesAdmin.ts and the site side in apps/web/src/admin/*.
//
// Admin is on only when the relay secrets ADMIN_GOOGLE_CLIENT_ID (a separate Google client whose only redirect is
// `<site>/admin.html`) and ADMIN_NONCE_SECRET are both set. Only then do the two unauthenticated admin paths
// answer: POST /v1/admin/nonce (which writes nothing) and an OPTIONS preflight from a listed origin (204) and
// neither reads KV. Otherwise every /v1/admin/* path and its OPTIONS is 404. No KV read happens before a token
// verifies; any path under /v1/admin/ that is not one of the nine answer paths is 404 for every method. Once the
// token verifies (audience, email_verified, nonce, fresh iat, listed Origin), KV `admin:<email>` must hold a valid
// value: missing, unreadable or a KV error is 404. An advocate's token has another audience, so it is never an
// admin token. Every gate failure is 404 not_found, never a hint of which check failed.
//
// KV `admin:<email>` (email lowercased) holds JSON `{"sub":"<Google sub>"}`: the admin is that Google account only.
// Decision (A0, trust on first use): the value may also be `{"sub":null}`, which means "pin the sub at the first
// successful fresh admin sign-in". The relay gate accepts the first token that passes every other check and says
// so (pinSub); the ledger object pins the sub once in `adminOwner:<email>`, and its ok answer on that one request
// says pinnedNow. The route writes `{"sub":"<that token's sub>"}` over the KV value only on that answer and only
// while KV still holds exactly `{"sub":null}` (fix rounds AF4 and AF5; a failed read or put is ignored because the
// ledger pin stays the authority). From then on only that sub is the admin, and the gate refuses any other sub before
// the ledger is called. A KV value of any other shape, an unreadable value or a KV error is 404.
// The owner types the key only on his own machine at deploy time.
//
// No answer ever carries a matter id, a document id, a grant, a token or a reservation: counts and emails only.

import type { SharedLimitInfo } from './apiAdminLimits'

/** Every admin path is under this prefix. */
export const ADMIN_PREFIX = '/v1/admin' as const

/** The paths after ADMIN_PREFIX. All are POST with a JSON body; anything else is 404. */
export type AdminPath = 'nonce' | 'overview' | 'preview-bonus' | 'give-bonus' | 'pause' | 'allow-add' | 'allow-remove' | 'audit' | 'sign-out'

/** The stored value of KV `admin:<email>`. sub null: trust on first use, see the decision above. */
export interface AdminKvValue { sub: string | null }

/** The three services an admin can pause, one meter each. */
export type AdminService = 'drafting' | 'ik' | 'dictation'

/** What a bonus raises. drafts, summaryReview and ikMicroUsd are per account per UTC month (`bonus:<month>:<account>`);
 *  dictationSeconds is per account per UTC day (`dictation:<day>:bonus:<account>`). A bonus raises a per-account limit
 *  only, never a ceiling or a day total. */
export type BonusKind = 'drafts' | 'summaryReview' | 'ikMicroUsd' | 'dictationSeconds'

/** Why the next call of a service would be refused right now, or null when it would pass. */
export type RefusedBy = 'paused' | 'not_allowed' | 'drafts' | 'summaryReview' | 'modelSpend' | 'ikAccount' | 'ikTotal'
  | 'dictationAccount' | 'dictationTotal' | null

// ---- limits the relay keeps (the numbers of the plan) ---------------------------------------------------------

export const ADMIN_NONCE_TTL_MS = 600_000 as const          // a nonce lives 10 minutes
export const ADMIN_IAT_SKEW_MS = 60_000 as const            // a bound token's iat may be at most 60 s before the nonce
export const ADMIN_ACTS_PER_HOUR = 20 as const              // adminRate:<sub>:<hour>
export const ADMIN_ADDS_PER_DAY = 5 as const                // adminAdds:<sub>:<day>
export const BONUS_ACCOUNTS_MAX = 25 as const               // bonusAccounts:<month>
export const AUDIT_KEEP_MONTHS = 12 as const                // audit rows and adminDone keys, swept by the alarm
export const AUDIT_PAGE_ROWS = 50 as const                  // /audit
export const OVERVIEW_AUDIT_ROWS = 5 as const               // /overview: the last five

// ---- /nonce ---------------------------------------------------------------------------------------------------

/** POST /v1/admin/nonce, body {}. The relay keeps only the nonce's SHA-256. The first admin call with a token whose
 *  `nonce` claim is this value binds it to that token for one ID token's life (about an hour). */
export type AdminNonceRequest = Record<string, never>
export interface AdminNonceResponse { nonce: string; expiresAtMs: number }

// ---- /overview ------------------------------------------------------------------------------------------------

/** used against the ceiling of the period (UTC month for money, UTC day for dictation seconds). ceiling is the limit that
 *  rules now: the one set on the admin page, else LIMITS_JSON. limit: what the "Change limit" form needs (absent for
 *  dictation while it is off, and from a relay that is older than the form). */
export interface AdminMeter { used: number; ceiling: number; limit?: SharedLimitInfo }
export interface AdminMeters { drafting: AdminMeter; ik: AdminMeter; dictation: AdminMeter }
export type PauseFlags = Readonly<Record<AdminService, boolean>>

/** limit is the base limit plus bonus; bonus is shown on its own too. */
export interface CountWithBonus { used: number; limit: number; bonus: number }
export interface AdvocateCounts { drafts: CountWithBonus; summaryReview: CountWithBonus; ikMicroUsd: CountWithBonus;
  dictationSeconds: CountWithBonus }
export type AdvocateRefusals = Readonly<Record<AdminService, RefusedBy>>
/** bound: a Google account is bound to this email (KV `bind:` or a sub in `allow:`). */
/** note: the admin's own short note about this advocate (adminNote.ts); absent when none. It is sent to the admin page
 *  only, never in /v1/me and never in an audit row. */
export interface AdvocateRow { email: string; bound: boolean; counts: AdvocateCounts; refusedBy: AdvocateRefusals; note?: string
  /** True when the drafting block is only for a new matter: a matter already counted (or holding an open place) in
   *  the period or today would still pass. Absent when it does not apply. */
  draftingNewMatterOnly?: boolean
  /** True when the advocate's drafting counters (period, advPlan or throttle) could not be read: drafting state is
   *  unreadable, and refusedBy.drafting says nothing. Absent when all could be read. */
  draftingUnreadable?: boolean
  /** True when the drafting block is judged on the smallest reserve a real draft claim can send: a larger document
   *  may be stopped earlier. Absent when it does not apply. */
  draftingSmallestDraft?: boolean }

/** set-override and announce: the LATER items (apiAdminLater.ts); an announce row never copies the text. */
export type AuditAction = 'give-bonus' | 'pause' | 'allow-add' | 'allow-remove' | 'set-override' | 'announce' | 'set-limit'
  | 'pause-all' | 'set-note'
  // PLAN3 3b/3c (limits.ts): only email is set; a renew row's amount is the new period's n.
  | 'renew-period' | 'set-advocate-plan' | 'close-request' | 'reset-counter'
/** applied: one step that changed the DO. started / ok / kv_failed: the three rows of an allow-list change. */
export type AuditOutcome = 'applied' | 'started' | 'ok' | 'kv_failed'
/** One audit row. id is `<month>:<seq>`. by is the admin's email. Only the fields of its action are non-null.
 *  amount is the bonus amount for give-bonus, and for an announce row it is epoch ms: the end instant of the
 *  announcement when one was set, else null (the text itself is never copied into a row). set-limit: service names the
 *  limit, amount is the limit that rules afterwards (micro-USD, or seconds for dictation) and email is null. pause-all:
 *  only paused is set (true: everything paused, false: put back as before). set-note: only email is set, never the text. */
export interface AuditRow {
  id: string; atMs: number; by: string; action: AuditAction; outcome: AuditOutcome
  email: string | null; service: AdminService | null; kind: BonusKind | null; amount: number | null; paused: boolean | null
}

export type AdminOverviewRequest = Record<string, never>
export interface AdminOverviewResponse {
  refreshedAtMs: number; meters: AdminMeters; paused: PauseFlags; audit: AuditRow[]; advocates: AdvocateRow[]
  /** True while "Pause all AI" is on and "Resume as before" can put the three switches back. Absent reads as false. */
  pausedAll?: boolean
}

// ---- /preview-bonus and /give-bonus ---------------------------------------------------------------------------

/** amount: a positive safe integer in the kind's unit (drafts, units, micro-USD, seconds). */
export interface AdminBonusRequest { email: string; kind: BonusKind; amount: number }
/** before and after: the limit with bonus; cap: the highest bonus allowed (one month's worth of the base limit, or one
 *  day's for dictation); endsAt: when the bonus ends, ms since epoch (UTC month or day end; the site shows it in IST).
 *  Over the cap or past 25 accounts in a month: 409 bonus_cap_reached. preview equals what give-bonus would do. */
export interface AdminPreviewBonusResponse { before: number; after: number; cap: number; refusedByAfter: RefusedBy; endsAt: number }

/** Every change carries an idempotencyId (a UUID made by the site, kept for a retry of the same action). */
export interface AdminIdempotent { idempotencyId: string }
export interface AdminGiveBonusRequest extends AdminBonusRequest, AdminIdempotent {}
export interface AdminPauseRequest extends AdminIdempotent { service: AdminService; paused: boolean }
export interface AdminAllowRequest extends AdminIdempotent { email: string }

/** repeat: this idempotencyId was done before; before and after are the first answer's. */
export interface AdminActResponse<T> { result: 'applied' | 'repeat'; before: T; after: T }
export type AdminGiveBonusResponse = AdminActResponse<number>            // the limit with bonus
export type AdminPauseResponse = AdminActResponse<boolean>               // paused
export type AdminAllowResponse = AdminActResponse<boolean>               // allowed

// ---- /audit ---------------------------------------------------------------------------------------------------

/** cursor: the `next` of the previous page; absent for the newest rows. */
export interface AdminAuditRequest { cursor?: string }
export interface AdminAuditResponse { rows: AuditRow[]; next: string | null }

// ---- the path map ---------------------------------------------------------------------------------------------

export interface AdminRequests {
  'nonce': AdminNonceRequest; 'overview': AdminOverviewRequest; 'preview-bonus': AdminBonusRequest
  'give-bonus': AdminGiveBonusRequest; 'pause': AdminPauseRequest; 'allow-add': AdminAllowRequest
  'allow-remove': AdminAllowRequest; 'audit': AdminAuditRequest
}
export interface AdminResponses {
  'nonce': AdminNonceResponse; 'overview': AdminOverviewResponse; 'preview-bonus': AdminPreviewBonusResponse
  'give-bonus': AdminGiveBonusResponse; 'pause': AdminPauseResponse; 'allow-add': AdminAllowResponse
  'allow-remove': AdminAllowResponse; 'audit': AdminAuditResponse
}
// Refusals use ErrorBody (api.ts): 404 not_found for every gate failure, 400 bad_request for a bad body after the gate,
// 429 rate_limited (20 changes an hour, 5 adds a day), 409 bonus_cap_reached, 503 upstream_unavailable
// for a DO failure after the gate (nothing changed). A failed KV step of allow-add or allow-remove answers 503 with the
// audit row kv_failed, and the site offers Retry with the same idempotencyId, which repeats only the KV step.
