// Admin page v1, piece P1: the bonus and pause keys every claim reads. Contract stub (A0): the key names are the
// contract (signaturesAdmin.ts); the functions throw until P1 builds them. Nothing calls them yet.
import type { Limits, MonthKey } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminService } from '@arzi/core/apiAdmin'
import type { AccountId } from './signatures'
import type { Bonus, PausedFor, ReadBonus } from './signaturesAdmin'

export const bonusKey = (month: MonthKey, account: AccountId): string => `bonus:${month}:${account}`
/** Begins with the day's dictation prefix, so the day's sweep removes it with the rest of the day. */
export const dictationBonusKey = (day: string, account: AccountId): string => `dictation:${day}:bonus:${account}`
export const bonusAccountsKey = (month: MonthKey): string => `bonusAccounts:${month}`
export const PAUSE_KEY = 'admin:pause'

/** signaturesAdmin.ts EffectiveLimits: limit + bonus for the per-account limits only. */
export function effectiveLimits(limits: Limits, bonus: Bonus): Limits
export function effectiveLimits(limits: DictationLimits, bonus: Bonus): DictationLimits
export function effectiveLimits(_limits: Limits | DictationLimits, _bonus: Bonus): Limits | DictationLimits {
  throw new Error('not built yet')
}

export const pausedFor: PausedFor = (_values: ReadonlyMap<string, unknown>, _service: AdminService): boolean => {
  throw new Error('not built yet')
}

export const readBonus: ReadBonus = (_values, _account, _month, _day) => {
  throw new Error('not built yet')
}
