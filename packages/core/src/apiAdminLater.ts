// Admin page LATER items (plan AL): persistent limit overrides (3), refusal history (15), error counts by code (9) and
// the announcement line (12). Contract only (piece AL-0). Everything here is inert while the admin is off: the relay
// records nothing, answers 404 on every path below, and /v1/me carries no announcement.
//
// Rules carried from v1 (apiAdmin.ts): every admin call verifies the Google ID token and fails closed (404); every
// change is audited in the same transaction; no answer carries a matter id, a document id, a grant, a token or any
// draft or client text. Refusal history and error counts hold a code and a count only.

import type { AdminIdempotent, AdminActResponse } from './apiAdmin'
import type { ErrorCode } from './api'

/** The new paths after ADMIN_PREFIX, POST JSON like v1. AL-4 adds them to the route's list. */
export type AdminLaterPath = 'refusals' | 'errors' | 'set-override' | 'announce'

// ---- (3) persistent per-account limit overrides ----------------------------------------------------------------

/** The per-account limits an override may replace. Ceilings and totals are never overridable. */
export type OverrideField = 'draftsPerMonth' | 'summaryReviewPerMonth' | 'ikSpendCapMicroUsdPerAccount' | 'secondsPerDayPerAccount'
export const OVERRIDE_FIELDS: readonly OverrideField[] = [
  'draftsPerMonth', 'summaryReviewPerMonth', 'ikSpendCapMicroUsdPerAccount', 'secondsPerDayPerAccount',
]
/** A stored override: each field a non-negative safe integer that REPLACES the base limit for this account in every
 *  month (and day, for dictation) until changed. A missing field keeps the base limit. The month's bonus is added on
 *  top: effective = (override ?? base) + bonus. An empty object means no override (the key is deleted). */
export type LimitOverride = Partial<Readonly<Record<OverrideField, number>>>
/** Default cap when LIMITS_JSON omits `overrideMaxFactor`: an override may be at most this many times the base limit
 *  (a lower value, down to 0, is always allowed). A present setting is a whole number 1 to 20. */
export const OVERRIDE_MAX_FACTOR = 4 as const
/** Default cap when LIMITS_JSON omits `overrideAccountsMax`: at most this many accounts hold an override at once
 *  (`overrideAccounts`). A present setting is a whole number 1 to 500. */
export const OVERRIDE_ACCOUNTS_MAX = 25 as const

/** POST /v1/admin/set-override. override {} clears it. Over the cap: 409 bonus_cap_reached. A never-signed-in email
 *  (no account yet): 400 bad_request. */
export interface AdminSetOverrideRequest extends AdminIdempotent { email: string; override: LimitOverride }
/** before / after: the stored override ({} for none). */
export type AdminSetOverrideResponse = AdminActResponse<LimitOverride>

// ---- (15) refusal history --------------------------------------------------------------------------------------

/** The codes recorded per account: the refusals an advocate can meet. Nothing else is kept, never a path or text.
 *  not_allowed is not recorded per account (fix AF-2, Opus M2): it is answered before the account is known to be
 *  allowed, so it is a stranger's answer, not a refusal of one of our accounts. The type keeps the member because
 *  the admin drawer's CAUSE table (apps/web/src/admin/RefusalHistory.tsx, not this piece) is keyed by it. */
export type RefusalCode = Extract<ErrorCode, 'not_allowed' | 'quota_exceeded' | 'spend_ceiling_reached' | 'ik_cap_reached'
  | 'document_used_up' | 'dictation_paused' | 'dictation_service_busy' | 'service_paused' | 'payload_too_large'>
export const REFUSAL_CODES: readonly RefusalCode[] = [
  'quota_exceeded', 'spend_ceiling_reached', 'ik_cap_reached', 'document_used_up', 'dictation_paused',
  'dictation_service_busy', 'service_paused', 'payload_too_large',
]
/** Days of refusal history kept per account (`refusals:<day>:<account>`), swept by the alarm. */
export const REFUSAL_KEEP_DAYS = 14 as const
/** One UTC day of one account: code → count, only codes with count >= 1. day is YYYY-MM-DD. */
export interface RefusalDay { day: string; counts: Partial<Record<RefusalCode, number>> }

/** POST /v1/admin/refusals {email}: the advocate page's later block. days: newest first, at most REFUSAL_KEEP_DAYS
 *  rows, days with no refusal left out. override: the stored override ({} for none). base: the base limits the
 *  override replaces (dictation absent while dictation is off), for the form's placeholders and the cap.
 *  overrideMaxFactor and overrideAccountsMax: the live settings the request's parsed limits carry, for the screen
 *  to show (never the code defaults). */
export interface AdminRefusalsRequest { email: string }
export interface AdminRefusalsResponse {
  email: string; days: RefusalDay[]; override: LimitOverride; base: Partial<Record<OverrideField, number>>
  overrideMaxFactor: number; overrideAccountsMax: number
}

// ---- (9) error counts by code ----------------------------------------------------------------------------------

/** Days of error counts kept (`errors:<day>`), swept by the alarm. Every ErrorCode the relay answers is counted,
 *  aggregate over all callers, no account. */
export const ERROR_KEEP_DAYS = 30 as const
export interface ErrorDay { day: string; counts: Partial<Record<ErrorCode, number>> }
/** POST /v1/admin/errors {}: newest day first, at most ERROR_KEEP_DAYS rows, empty days left out. */
export type AdminErrorsRequest = Record<string, never>
export interface AdminErrorsResponse { days: ErrorDay[] }

// ---- (12) the announcement line --------------------------------------------------------------------------------

/** At most this many characters (code points) after trimming. */
export const ANNOUNCEMENT_MAX_CHARS = 200 as const
/** POST /v1/admin/announce. text '' clears it. The text must pass announcementText (announcement.ts): plain text on one
 *  line, no link, no markup; anything else is 400 bad_request. */
export interface AdminAnnounceRequest extends AdminIdempotent { text: string }
/** before / after: the stored text ('' for none). */
export type AdminAnnounceResponse = AdminActResponse<string>
// /v1/me carries `announcement?: { id: string; text: string }` (api.ts MeResponse) only when one is set and the admin
// is on; id is a short hash of the text, so a dismissal (kept per account in localStorage) ends when the text changes.

export interface AdminLaterRequests {
  'refusals': AdminRefusalsRequest; 'errors': AdminErrorsRequest; 'set-override': AdminSetOverrideRequest
  'announce': AdminAnnounceRequest
}
export interface AdminLaterResponses {
  'refusals': AdminRefusalsResponse; 'errors': AdminErrorsResponse; 'set-override': AdminSetOverrideResponse
  'announce': AdminAnnounceResponse
}
