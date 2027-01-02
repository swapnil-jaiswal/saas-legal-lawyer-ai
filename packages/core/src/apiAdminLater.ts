// Admin page LATER items (plan AL): persistent limit overrides (3), refusal history (15), error counts by code (9) and
// the announcement line (12). Contract only (piece AL-0). Everything here is inert while the admin is off: the relay
// records nothing, answers 404 on every path below, and /v1/me carries no announcement.
//
// Rules carried from v1 (apiAdmin.ts): every admin call verifies the Google ID token and fails closed (404); every
// change is audited in the same transaction; no answer carries a matter id, a document id, a grant, a token or any
// draft or client text. Refusal history and error counts hold a code and a count only.

import type { AdminActResponse, AdminIdempotent, PauseFlags } from './apiAdmin'
import type { AdminSetLimitRequest, AdminSetLimitResponse } from './apiAdminLimits'
import type { ErrorCode } from './api'
import { INDIA_OFFSET_MS, indiaDayOf } from './indiaTime'

/** The new paths after ADMIN_PREFIX, POST JSON like v1. AL-4 adds them to the route's list. */
export type AdminLaterPath = 'refusals' | 'errors' | 'set-override' | 'announce' | 'set-limit' | 'pause-all' | 'set-note'
  | 'spend' // PLAN3 3a: read, `{}` -> AdminSpendResponse (period.ts); wired by piece A7
  | 'set-reference-papers' // docs/REFERENCE_PAPERS.md, part S; 404 until S-3 adds it to LATER_PATHS
  | 'models' // piece M1: read, `{}` -> AdminModelsResponse (relay apiAdmin route adminModels.ts)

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
  /** The advocate's reference papers switch. Always sent by a relay that has it; absent: an older relay, and the
   *  drawer shows no switch. */
  referencePapers?: boolean
}

// ---- (9) error counts by code ----------------------------------------------------------------------------------

/** Days of error counts kept (`errors:<day>`), swept by the alarm. Every ErrorCode the relay answers is counted,
 *  aggregate over all callers, no account. */
export const ERROR_KEEP_DAYS = 30 as const
export interface ErrorDay { day: string; counts: Partial<Record<ErrorCode, number>> }
/** The stored announcement line as the admin editor opens it: the text the admin set and, when one was set, the end
 *  instant (epoch ms, 23:59:59.999 IST of a day). */
export interface AdminAnnouncementStored { text: string; until?: number }
/** POST /v1/admin/errors {}: newest day first, at most ERROR_KEEP_DAYS rows, empty days left out. announcement: the
 *  stored announcement (null when none), read in the same call so the admin page opens its editor with the live text
 *  and end date; the relay always sends it, optional here so a fake written before the field still typechecks. */
export type AdminErrorsRequest = Record<string, never>
export interface AdminErrorsResponse { days: ErrorDay[]; announcement?: AdminAnnouncementStored | null }

// ---- (12) the announcement line --------------------------------------------------------------------------------

/** At most this many characters (code points) after trimming. */
export const ANNOUNCEMENT_MAX_CHARS = 200 as const
/** How far ahead (in IST calendar days, today counts as 0) an announcement's end date may be. */
export const ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD = 366 as const
const DAY_MS = 86_400_000

/** The epoch ms of the last millisecond of IST calendar day `day` (YYYY-MM-DD): 23:59:59.999 IST (UTC+05:30), or null
 *  when `day` is not a real calendar day. An announcement's optional `until` is always such an instant. */
export function announcementUntilOfDay(day: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const date = Number(match[3])
  if (month < 1 || month > 12 || date < 1 || date > 31) return null
  const start = Date.UTC(year, month - 1, date)
  const check = new Date(start)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date) return null
  return start + DAY_MS - INDIA_OFFSET_MS - 1
}

/** The IST calendar day (YYYY-MM-DD) of a day's number since the epoch; 'YYYY-MM-DD' days only. */
function istDayNumber(day: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (match === null) return null
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isFinite(ms) ? ms / DAY_MS : null
}

/** True when `until` is the last millisecond of an IST calendar day from today (its day in IST, which counts as
 *  allowed) through ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD days ahead. A past day, a day further ahead, or any instant
 *  that is not 23:59:59.999 IST of a real day is refused. Pure. */
export function announcementUntilAllowed(until: number, nowMs: number): boolean {
  if (!Number.isSafeInteger(until) || until <= 0) return false
  const untilDay = indiaDayOf(until)
  const today = indiaDayOf(nowMs)
  if (untilDay === null || today === null) return false
  if (announcementUntilOfDay(untilDay) !== until) return false
  const a = istDayNumber(untilDay)
  const b = istDayNumber(today)
  if (a === null || b === null) return false
  const days = a - b
  return days >= 0 && days <= ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD
}

/** POST /v1/admin/announce. text '' clears it (until, if sent, is ignored). The text must pass announcementText
 *  (announcement.ts): plain text on one line, no link, no markup; anything else is 400 bad_request. until is
 *  optional: the last millisecond of an IST calendar day (23:59:59.999 IST), epoch ms, from today through 366 days
 *  ahead; a past day, a day further ahead or any other value is 400 bad_request. Absent: shown until removed. */
export interface AdminAnnounceRequest extends AdminIdempotent { text: string; until?: number }
/** before / after: the stored text ('' for none) as today; until is stored beside the text and is not repeated here.
 *  The audit row records that an end date was set and its instant (never the text). */
export type AdminAnnounceResponse = AdminActResponse<string>
// /v1/me carries `announcement?: { id: string; text: string }` (api.ts MeResponse) only when one is set, the admin
// is on, and the request time is before `until` (or no end date was set); id is a short hash of the text, so a
// dismissal (kept per account in localStorage) ends when the text changes.

// ---- pause all and the advocate note ----------------------------------------------------------------------------

/** POST /v1/admin/pause-all. true: pauses drafting, Indian Kanoon and dictation in one step and remembers how the three
 *  switches stood. false: puts them back as they stood; with nothing remembered it is 400 bad_request. before and after
 *  are the three switches. */
export interface AdminPauseAllRequest extends AdminIdempotent { paused: boolean }
export type AdminPauseAllResponse = AdminActResponse<PauseFlags>
/** POST /v1/admin/set-note. text: noteText (adminNote.ts), '' removes the note. The email must be on the allow list. */
export interface AdminSetNoteRequest extends AdminIdempotent { email: string; text: string }
export interface AdvocateNote { text: string }
export type AdminSetNoteResponse = AdminActResponse<AdvocateNote>

/** POST /v1/admin/set-reference-papers: the reference papers switch of one advocate, off by default. An address with no
 *  bound account: 400 bad_request, as for set-override. before and after are the switch. */
export interface AdminSetPapersRequest extends AdminIdempotent { email: string; on: boolean }
export interface PapersSwitch { on: boolean }
export type AdminSetPapersResponse = AdminActResponse<PapersSwitch>

export interface AdminLaterRequests {
  'refusals': AdminRefusalsRequest; 'errors': AdminErrorsRequest; 'set-override': AdminSetOverrideRequest
  'announce': AdminAnnounceRequest; 'set-limit': AdminSetLimitRequest
  'pause-all': AdminPauseAllRequest; 'set-note': AdminSetNoteRequest
  'set-reference-papers': AdminSetPapersRequest
}
export interface AdminLaterResponses {
  'refusals': AdminRefusalsResponse; 'errors': AdminErrorsResponse; 'set-override': AdminSetOverrideResponse
  'announce': AdminAnnounceResponse; 'set-limit': AdminSetLimitResponse
  'pause-all': AdminPauseAllResponse; 'set-note': AdminSetNoteResponse
  'set-reference-papers': AdminSetPapersResponse
}
