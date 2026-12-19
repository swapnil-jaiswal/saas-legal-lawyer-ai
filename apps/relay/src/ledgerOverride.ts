// Admin page LATER item (3), piece AL-1: persistent per-account limit overrides that every claim reads. An override
// replaces a per-account base limit in every month until the admin changes it; the month's bonus is added on top.
// Ceilings and totals never change. Pure: no clock, no I/O. Not built yet (contract AL-0).
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { LimitOverride } from '@arzi/core/apiAdminLater'
import type { AccountId } from './signatures'
import type { CheckOverride, ReadOverride } from './signaturesAdminLater'

export const overrideKey = (account: AccountId): string => `override:${account}`
export const OVERRIDE_ACCOUNTS = 'overrideAccounts'

/** signaturesAdminLater.ts ReadOverride. */
export const readOverride: ReadOverride = (values, account) => {
  void values
  void account
  throw new Error('not built yet')
}

/** signaturesAdminLater.ts ApplyOverride. */
export function applyOverride(limits: Limits, override: LimitOverride): Limits
export function applyOverride(limits: DictationLimits, override: LimitOverride): DictationLimits
export function applyOverride(limits: Limits | DictationLimits, override: LimitOverride): Limits | DictationLimits {
  void limits
  void override
  throw new Error('not built yet')
}

/** signaturesAdminLater.ts CheckOverride. */
export const checkOverride: CheckOverride = (override, limits, dictationLimits) => {
  void override
  void limits
  void dictationLimits
  throw new Error('not built yet')
}
