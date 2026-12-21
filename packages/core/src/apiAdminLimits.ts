// Admin page: the three limits that all advocates share, changeable on the admin page. Contract and the pure rules that
// the relay and the site must agree on. A value set on the admin page is kept in the ledger and wins over LIMITS_JSON
// until it is set back to the default. Drafting and Indian Kanoon are micro-USD per UTC month, dictation is seconds per
// UTC day. A per-account limit, override or bonus is never touched by these.
import type { AdminActResponse, AdminIdempotent } from './apiAdmin'
import type { DictationLimits } from './apiDictation'
import type { Limits } from './types'
import { rupeesToMicroUsd } from './quota'

/** The same three words as AdminService. */
export type SharedLimitName = 'drafting' | 'ik' | 'dictation'
export const SHARED_LIMIT_NAMES: readonly SharedLimitName[] = ['drafting', 'ik', 'dictation']

/** What the ledger keeps: only the limits set on the admin page. A missing one follows LIMITS_JSON. */
export type StoredSharedLimits = Partial<Readonly<Record<SharedLimitName, number>>>

/** The owner's own Indian Kanoon amount. Going above it needs a second, deliberate confirmation. */
export const IK_OWNER_RUPEES = 500 as const
/** Highest values allowed on the page when LIMITS_JSON names none, so that a slip of the finger stays small. */
export const DRAFTING_MAX_DEFAULT_MICRO_USD = 100_000_000 as const
export const IK_MAX_DEFAULT_FLOOR_MICRO_USD = 10_000_000 as const
export const SHARED_MAX_DEFAULT_FACTOR = 4 as const
export const DAY_SECONDS = 86_400 as const

/** The LIMITS_JSON value. Dictation without limits (dictation is off) has none: null. */
export function sharedLimitDefault(name: SharedLimitName, limits: Limits, dictation: DictationLimits | null): number | null {
  if (name === 'drafting') return limits.modelSpendCeilingMicroUsd
  if (name === 'ik') return limits.ikSpendCapMicroUsdTotal ?? 0
  return dictation === null ? null : dictation.secondsPerDayTotal
}

/** The highest value the page may set: never below the default, so that the default can always be chosen. */
export function sharedLimitMax(name: SharedLimitName, limits: Limits, dictation: DictationLimits | null): number | null {
  const base = sharedLimitDefault(name, limits, dictation)
  if (base === null) return null
  if (name === 'drafting') return Math.max(base, limits.modelSpendCeilingMaxMicroUsd ?? DRAFTING_MAX_DEFAULT_MICRO_USD)
  if (name === 'ik') {
    return Math.max(base, limits.ikSpendCapMaxMicroUsdTotal
      ?? Math.max(IK_MAX_DEFAULT_FLOOR_MICRO_USD, base * SHARED_MAX_DEFAULT_FACTOR))
  }
  return Math.max(base, dictation?.secondsPerDayTotalMax ?? Math.min(DAY_SECONDS, base * SHARED_MAX_DEFAULT_FACTOR))
}

/** The micro-USD above which an Indian Kanoon limit needs the second confirmation: the owner's rupees at the rate in
 *  LIMITS_JSON, or the LIMITS_JSON amount itself when no rate is set. */
export const ikOwnerAmountMicroUsd = (limits: Limits): number =>
  limits.microUsdPerRupee === undefined
    ? limits.ikSpendCapMicroUsdTotal ?? 0
    : rupeesToMicroUsd(IK_OWNER_RUPEES, limits.microUsdPerRupee, 'limit')

/** Travels on each overview meter, read in the same snapshot as `used`. default, stored, min, max and perAccount are in
 *  the meter's own unit. stored null: the default rules. ownerAmount: Indian Kanoon only. perAccount: the base limit
 *  of one advocate (Indian Kanoon and dictation), because a 0 there keeps the service off whatever is set here. */
export interface SharedLimitInfo {
  default: number; stored: number | null; min: number; max: number
  ownerAmount: number | null; microUsdPerRupee: number | null; perAccount: number | null
}

/** POST /v1/admin/set-limit. value null: back to the default. aboveOwnerAmount: only for ik, only `true`, the second
 *  confirmation. Below what is already used, or above the highest: 409 bonus_cap_reached. Above the owner's amount
 *  without the second confirmation: 400 bad_request. */
export interface AdminSetLimitRequest extends AdminIdempotent {
  limit: SharedLimitName; value: number | null; aboveOwnerAmount?: true
}
/** value: the limit that rules. stored: true when it was set on the page, false when it is the default. */
export interface SharedLimitState { value: number; stored: boolean }
export type AdminSetLimitResponse = AdminActResponse<SharedLimitState>
