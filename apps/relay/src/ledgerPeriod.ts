// STUB (PLAN3 piece A1): period records in the ledger. Pure; not wired anywhere yet. 3a never refuses.

import type { Limits } from '@arzi/core/types'
import type { PaperKey, PeriodPlan, PeriodRecord } from '@arzi/core/period'
import type { AccountId } from './signatures'

export type PeriodRefusal = 'dollars' | 'drafts' | 'days' | 'document' | 'hour' | 'day' | 'dayDrafts'
export interface PeriodNeed { matterId: string | null; paper: PaperKey; max: number }
export interface PeriodResRef { account: AccountId; period?: number; paper?: PaperKey; microUsd: number; matterId: string | null }

export const periodKey = (_account: AccountId): string => { throw new Error('not built yet') }
export const periodHistKey = (_account: AccountId, _n: number): string => { throw new Error('not built yet') }
export const periodPlanKey = (_account: AccountId): string => { throw new Error('not built yet') }
export function readPeriod(_values: ReadonlyMap<string, unknown>, _account: AccountId): PeriodRecord | null { throw new Error('not built yet') }
export function readPeriodHist(_values: ReadonlyMap<string, unknown>, _account: AccountId, _n: number): PeriodRecord | null { throw new Error('not built yet') }
export function readPeriodPlan(_values: ReadonlyMap<string, unknown>, _account: AccountId, _limits: Limits): PeriodPlan { throw new Error('not built yet') }
export function periodOnClaim(_values: ReadonlyMap<string, unknown>, _account: AccountId, _need: PeriodNeed, _limits: Limits,
  _nowMs: number): { n: number | null; refusal: 'period_ended' | null; writes: Map<string, unknown> } { throw new Error('not built yet') }
export function periodOnSettle(_values: ReadonlyMap<string, unknown>, _res: PeriodResRef, _actual: number, _failed: boolean,
  _nowMs: number): Map<string, unknown> { throw new Error('not built yet') }
export function periodOnRelease(_values: ReadonlyMap<string, unknown>, _res: PeriodResRef): Map<string, unknown> { throw new Error('not built yet') }
export function periodRefusal(_r: PeriodRecord, _need: PeriodNeed, _nowMs: number): PeriodRefusal | null { throw new Error('not built yet') }
