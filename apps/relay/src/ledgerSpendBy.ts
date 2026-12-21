// STUB (PLAN3 piece A2): monthly per-advocate money, the month's split by paper and day, and days used. Pure; not
// wired anywhere yet.

import type { IsoDate, MonthKey } from '@arzi/core/types'
import type { PaperKey } from '@arzi/core/period'
import type { AccountId } from './signatures'

export interface SpendBy { microUsd: number; settledMicroUsd: number; calls: number; papers: Record<PaperKey, { calls: number; microUsd: number }> }
export interface SpendSplit { fromMs: number; papers: Record<PaperKey, { calls: number; microUsd: number }>; days: Record<IsoDate, number> }
export interface UsedDay { n: number; last: IsoDate }
export type DayCounter = 'drafting' | 'summaryReview' | 'ik' | 'dictation'
export type DaysUsed = Partial<Record<DayCounter, UsedDay>>

export const spendByKey = (_month: MonthKey, _account: AccountId): string => { throw new Error('not built yet') }
export const spendSplitKey = (_month: MonthKey): string => { throw new Error('not built yet') }
export const daysUsedKey = (_month: MonthKey, _account: AccountId): string => { throw new Error('not built yet') }
export function readSpendBy(_values: ReadonlyMap<string, unknown>, _month: MonthKey, _account: AccountId): SpendBy { throw new Error('not built yet') }
export function readSpendSplit(_values: ReadonlyMap<string, unknown>, _month: MonthKey): SpendSplit | null { throw new Error('not built yet') }
export function readDaysUsed(_values: ReadonlyMap<string, unknown>, _month: MonthKey, _account: AccountId): DaysUsed { throw new Error('not built yet') }
export function spendOnClaim(_values: ReadonlyMap<string, unknown>, _account: AccountId, _month: MonthKey, _paper: PaperKey,
  _max: number): Map<string, unknown> { throw new Error('not built yet') }
export function spendOnSettle(_values: ReadonlyMap<string, unknown>, _account: AccountId, _month: MonthKey, _paper: PaperKey,
  _reserved: number, _actual: number, _nowMs: number): Map<string, unknown> { throw new Error('not built yet') }
export function spendOnRelease(_values: ReadonlyMap<string, unknown>, _account: AccountId, _month: MonthKey, _paper: PaperKey,
  _reserved: number): Map<string, unknown> { throw new Error('not built yet') }
export function markDayUsed(_values: ReadonlyMap<string, unknown>, _account: AccountId, _month: MonthKey, _counter: DayCounter,
  _nowMs: number): Map<string, unknown> { throw new Error('not built yet') }
