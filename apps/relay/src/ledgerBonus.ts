// Admin page v1, piece P1: the bonus and pause keys every claim reads. A bonus raises the per-account limits only
// (draftsPerMonth, summaryReviewPerMonth, ikSpendCapMicroUsdPerAccount, secondsPerDayPerAccount); a ceiling or a
// month/day total never changes. A paused service refuses before every other reason and writes nothing. A stored value
// of the wrong shape is an error, never a zero. Pure: no clock, no I/O.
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** A stored value that does not read back as this file wrote it (same wording as ledger.ts unreadable). */
const unreadable = (key: string): Error => new Error(`usage ledger storage is unreadable: ${key}`)

/** A limit plus its bonus, never past the safe integer range (read as the largest, never wrapped around). */
const add = (limit: number, bonus: number): number => {
  const total = limit + bonus
  return Number.isSafeInteger(total) ? total : Number.MAX_SAFE_INTEGER
}

/** signaturesAdmin.ts EffectiveLimits: limit + bonus for the per-account limits only. */
export function effectiveLimits(limits: Limits, bonus: Bonus): Limits
export function effectiveLimits(limits: DictationLimits, bonus: Bonus): DictationLimits
export function effectiveLimits(limits: Limits | DictationLimits, bonus: Bonus): Limits | DictationLimits {
  if ('secondsPerDayPerAccount' in limits) {
    return { ...limits, secondsPerDayPerAccount: add(limits.secondsPerDayPerAccount, bonus.dictationSeconds) }
  }
  return {
    ...limits,
    draftsPerMonth: add(limits.draftsPerMonth, bonus.drafts),
    summaryReviewPerMonth: add(limits.summaryReviewPerMonth, bonus.summaryReview),
    ikSpendCapMicroUsdPerAccount: add(limits.ikSpendCapMicroUsdPerAccount, bonus.ikMicroUsd),
  }
}

/** Reads `admin:pause`. Missing: nothing paused. A stored value of any other shape than three booleans throws. */
export const pausedFor: PausedFor = (values: ReadonlyMap<string, unknown>, service: AdminService): boolean => {
  const raw = values.get(PAUSE_KEY)
  if (raw === undefined) return false
  if (!isRecord(raw)) throw unreadable(PAUSE_KEY)
  const { drafting, ik, dictation } = raw
  if (typeof drafting !== 'boolean' || typeof ik !== 'boolean' || typeof dictation !== 'boolean') {
    throw unreadable(PAUSE_KEY)
  }
  if (service === 'drafting') return drafting
  if (service === 'ik') return ik
  return dictation
}

/** The month's bonus of this account: drafts, summaryReview and ikMicroUsd. Missing: 0. Unreadable: throws. */
export const readMonthBonus = (values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey): Bonus => {
  let drafts = 0
  let summaryReview = 0
  let ikMicroUsd = 0
  const monthKey = bonusKey(month, account)
  const raw = values.get(monthKey)
  if (raw !== undefined) {
    if (!isRecord(raw)) throw unreadable(monthKey)
    const { drafts: d, summaryReview: s, ikMicroUsd: i } = raw
    if (!isAmount(d) || !isAmount(s) || !isAmount(i)) throw unreadable(monthKey)
    drafts = d
    summaryReview = s
    ikMicroUsd = i
  }
  return { drafts, summaryReview, ikMicroUsd, dictationSeconds: 0 }
}

/** Reads the bonus keys of this account, month and day. Missing: 0. An unreadable value throws. */
export const readBonus: ReadBonus = (values, account, month, day) => {
  const monthBonus = readMonthBonus(values, account, month)
  let dictationSeconds = 0
  const dayKey = dictationBonusKey(day, account)
  const rawDictation = values.get(dayKey)
  if (rawDictation !== undefined) {
    if (!isAmount(rawDictation)) throw unreadable(dayKey)
    dictationSeconds = rawDictation
  }
  return { ...monthBonus, dictationSeconds }
}
