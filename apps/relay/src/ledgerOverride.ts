// Admin page LATER item (3), piece AL-1: persistent per-account limit overrides that every claim reads. An override
// replaces a per-account base limit in every month until the admin changes it; the month's bonus is added on top.
// Ceilings and totals never change. Pure: no clock, no I/O.
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { LimitOverride, OverrideField } from '@arzi/core/apiAdminLater'
import { OVERRIDE_FIELDS, OVERRIDE_MAX_FACTOR } from '@arzi/core/apiAdminLater'
import type { AccountId } from './signatures'
import type { CheckOverride, ReadOverride, ReadOverrideAccounts } from './signaturesAdminLater'

export const overrideKey = (account: AccountId): string => `override:${account}`
export const OVERRIDE_ACCOUNTS = 'overrideAccounts'

const FIELDS: ReadonlySet<string> = new Set<string>(OVERRIDE_FIELDS)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** A stored value that does not read back as this file wrote it (same wording as ledger.ts unreadable). */
const unreadable = (key: string): Error => new Error(`usage ledger storage is unreadable: ${key}`)

/** signaturesAdminLater.ts ReadOverrideAccounts: `overrideAccounts` is the list of accounts holding an override. */
export const readOverrideAccounts: ReadOverrideAccounts = (values) => {
  const raw = values.get(OVERRIDE_ACCOUNTS)
  if (raw === undefined) return []
  if (!Array.isArray(raw) || !raw.every((one) => typeof one === 'string')) throw unreadable(OVERRIDE_ACCOUNTS)
  return [...(raw as string[])]
}

/** signaturesAdminLater.ts ReadOverride. */
export const readOverride: ReadOverride = (values, account) => {
  const key = overrideKey(account)
  const raw = values.get(key)
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw unreadable(key)
  const override: Partial<Record<OverrideField, number>> = {}
  for (const [field, value] of Object.entries(raw)) {
    if (!FIELDS.has(field)) throw unreadable(key)
    if (!isAmount(value)) throw unreadable(key)
    override[field as OverrideField] = value
  }
  return override
}

/** The cap factor of this request's parsed limits; a limits object built before the setting existed keeps the default. */
const maxFactorOf = (limits: Limits | DictationLimits): number =>
  typeof limits.overrideMaxFactor === 'number' ? limits.overrideMaxFactor : OVERRIDE_MAX_FACTOR

/**
 * The admin switch carried on a request's parsed limits. The router adds `overridesOff: true` to the limits it hands
 * on while the admin is off (ADMIN_GOOGLE_CLIENT_ID or ADMIN_NONCE_SECRET unset), so every claim path that reaches
 * applyOverride (draft, document, Indian Kanoon, dictation) ignores any stored override. The flag rides the existing
 * op JSON to the Durable Object: no extra request and no extra write. Absent (admin on, the admin screen's previews,
 * unit callers): overrides apply as before.
 */
export interface AdminSwitch {
  overridesOff?: boolean
}

/** True when these limits were parsed while the admin is off: no stored override applies. */
export const overridesIgnored = (limits: Limits | DictationLimits): boolean =>
  (limits as (Limits | DictationLimits) & AdminSwitch).overridesOff === true

/** The limits with the admin switch set: unchanged while the admin is on, flagged `overridesOff` while it is off. */
export function withAdminSwitch(limits: Limits, adminOn: boolean): Limits
export function withAdminSwitch(limits: DictationLimits, adminOn: boolean): DictationLimits
export function withAdminSwitch(limits: Limits | DictationLimits, adminOn: boolean): Limits | DictationLimits {
  if (adminOn || overridesIgnored(limits)) return limits
  return { ...limits, overridesOff: true } as unknown as Limits | DictationLimits
}

/** signaturesAdminLater.ts ApplyOverride. */
export function applyOverride(limits: Limits, override: LimitOverride): Limits
export function applyOverride(limits: DictationLimits, override: LimitOverride): DictationLimits
export function applyOverride(limits: Limits | DictationLimits, override: LimitOverride): Limits | DictationLimits {
  // Admin off (AF-1): every claim path reaches the stored override through here, so the admin switch wins over it.
  if (overridesIgnored(limits)) {
    const plain = { ...limits } as (Limits | DictationLimits) & AdminSwitch
    delete plain.overridesOff
    return plain as Limits | DictationLimits
  }
  // Fix round AF-3 (Opus M3): the cap is also enforced here, at read time, so an override stored under an older,
  // higher base limit never exceeds factor x the base the claim (or the screen) sees now. The factor is the
  // request's parsed LIMITS_JSON setting (overrideMaxFactor, default 4): lowering it never deletes a stored
  // override; a value above the new cap is simply capped here when the claim reads it.
  const factor = maxFactorOf(limits)
  const capped = (value: number, base: number): number => Math.min(value, base * factor)
  if ('secondsPerDayPerAccount' in limits) {
    const seconds = override.secondsPerDayPerAccount
    return seconds === undefined
      ? { ...limits }
      : { ...limits, secondsPerDayPerAccount: capped(seconds, limits.secondsPerDayPerAccount) }
  }
  const model = limits
  return {
    ...model,
    ...(override.draftsPerMonth === undefined
      ? {} : { draftsPerMonth: capped(override.draftsPerMonth, model.draftsPerMonth) }),
    ...(override.summaryReviewPerMonth === undefined
      ? {} : { summaryReviewPerMonth: capped(override.summaryReviewPerMonth, model.summaryReviewPerMonth) }),
    ...(override.ikSpendCapMicroUsdPerAccount === undefined
      ? {}
      : { ikSpendCapMicroUsdPerAccount: capped(override.ikSpendCapMicroUsdPerAccount, model.ikSpendCapMicroUsdPerAccount) }),
  }
}

/** signaturesAdminLater.ts CheckOverride. */
export const checkOverride: CheckOverride = (override, limits, dictationLimits) => {
  if (!isRecord(override)) return 'bad_value'
  const baseOf = (field: OverrideField): number | undefined => {
    switch (field) {
      case 'draftsPerMonth': return limits.draftsPerMonth
      case 'summaryReviewPerMonth': return limits.summaryReviewPerMonth
      case 'ikSpendCapMicroUsdPerAccount': return limits.ikSpendCapMicroUsdPerAccount
      case 'secondsPerDayPerAccount':
        return dictationLimits === null ? undefined : dictationLimits.secondsPerDayPerAccount
    }
  }
  // Each field takes its cap factor from the same parsed limits object as its base: the dictation claim clamps a
  // stored seconds override with dictationLimits.overrideMaxFactor (AG LOW 4), the month fields with limits'.
  const factorOf = (field: OverrideField): number =>
    (field === 'secondsPerDayPerAccount' && dictationLimits !== null ? maxFactorOf(dictationLimits) : maxFactorOf(limits))
  let tooHigh = false
  for (const [field, value] of Object.entries(override)) {
    if (!FIELDS.has(field)) return 'bad_value'
    if (!isAmount(value)) return 'bad_value'
    const base = baseOf(field as OverrideField)
    // A field whose base limit is not known here (dictation off) cannot be checked, so it is refused.
    if (base === undefined) return 'bad_value'
    if (value > base * factorOf(field as OverrideField)) tooHigh = true
  }
  return tooHigh ? 'too_high' : null
}
