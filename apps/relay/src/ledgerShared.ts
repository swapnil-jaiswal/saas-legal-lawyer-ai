// Admin page: the three shared limits set on the admin page (packages/core apiAdminLimits.ts). Every reader of a shared
// limit goes through here first: effectiveLimits(applyOverride(withSharedLimits(limits, values), override), bonus).
// It must come BEFORE applyOverride, which removes the flag that says the admin is off. Pure: no clock, no I/O.
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { SharedLimitInfo, SharedLimitName, StoredSharedLimits } from '@arzi/core/apiAdminLimits'
import { SHARED_LIMIT_NAMES, ikOwnerAmountMicroUsd, sharedLimitDefault, sharedLimitMax } from '@arzi/core/apiAdminLimits'
import { overridesIgnored } from './ledgerOverride'

/** One key for all three: `{ drafting?, ik?, dictation? }`. Missing key or field: LIMITS_JSON rules. */
export const SHARED_LIMITS_KEY = 'admin:sharedLimits'

/** A stored value that does not read back as it was written (same wording as ledger.ts unreadable). */
const unreadable = (): Error => new Error(`usage ledger storage is unreadable: ${SHARED_LIMITS_KEY}`)

const isName = (field: string): field is SharedLimitName => (SHARED_LIMIT_NAMES as readonly string[]).includes(field)

/** Reads the stored limits. Any other shape throws, so a damaged value refuses calls and never lifts a limit. */
export function readSharedLimits(values: ReadonlyMap<string, unknown>): StoredSharedLimits {
  const raw = values.get(SHARED_LIMITS_KEY)
  if (raw === undefined) return {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw unreadable()
  const stored: Partial<Record<SharedLimitName, number>> = {}
  for (const [field, value] of Object.entries(raw)) {
    if (!isName(field) || typeof value !== 'number' || !Number.isSafeInteger(value)) throw unreadable()
    if (value < (field === 'dictation' ? 1 : 0)) throw unreadable()
    stored[field] = value
  }
  return stored
}

/** The limits with the stored values in place. While the admin is off they are kept but do not apply. A value above the
 *  highest allowed now is read as that highest, and is never deleted for it. */
export function applyStoredShared(limits: Limits, stored: StoredSharedLimits): Limits
export function applyStoredShared(limits: DictationLimits, stored: StoredSharedLimits): DictationLimits
export function applyStoredShared(limits: Limits | DictationLimits, stored: StoredSharedLimits): Limits | DictationLimits {
  if (overridesIgnored(limits)) return limits
  if ('secondsPerDayPerAccount' in limits) {
    if (stored.dictation === undefined) return limits
    // The dictation rules never look at the money limits, so none are needed here.
    const max = sharedLimitMax('dictation', {} as Limits, limits) ?? 0
    return { ...limits, secondsPerDayTotal: Math.min(stored.dictation, max) }
  }
  const next = { ...limits }
  if (stored.drafting !== undefined) {
    next.modelSpendCeilingMicroUsd = Math.min(stored.drafting, sharedLimitMax('drafting', limits, null) ?? 0)
  }
  if (stored.ik !== undefined) next.ikSpendCapMicroUsdTotal = Math.min(stored.ik, sharedLimitMax('ik', limits, null) ?? 0)
  return next
}

/** readSharedLimits and applyStoredShared in one step, for a claim. */
export function withSharedLimits(limits: Limits, values: ReadonlyMap<string, unknown>): Limits
export function withSharedLimits(limits: DictationLimits, values: ReadonlyMap<string, unknown>): DictationLimits
export function withSharedLimits(limits: Limits | DictationLimits, values: ReadonlyMap<string, unknown>): Limits | DictationLimits {
  if (overridesIgnored(limits)) return limits
  return applyStoredShared(limits as Limits, readSharedLimits(values))
}

/** What the "Change limit" form and the change itself check against. `limits` and `dictation` are the LIMITS_JSON ones,
 *  not yet changed by withSharedLimits. Null for dictation while it has no limits. */
export function sharedLimitInfo(name: SharedLimitName, stored: StoredSharedLimits, limits: Limits,
  dictation: DictationLimits | null, used: number): SharedLimitInfo | null {
  const base = sharedLimitDefault(name, limits, dictation)
  const max = sharedLimitMax(name, limits, dictation)
  if (base === null || max === null) return null
  return {
    default: base,
    stored: stored[name] ?? null,
    min: name === 'dictation' ? Math.max(1, used) : used,
    max,
    ownerAmount: name === 'ik' ? ikOwnerAmountMicroUsd(limits) : null,
    microUsdPerRupee: name === 'ik' ? limits.microUsdPerRupee ?? null : null,
    perAccount: name === 'ik' ? limits.ikSpendCapMicroUsdPerAccount
      : name === 'dictation' ? dictation?.secondsPerDayPerAccount ?? null : null,
  }
}
