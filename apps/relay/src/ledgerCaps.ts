// STUB (PLAN3 piece B2): the cap keys of one advocate in the ledger. Pure: stored values in, writes out (as
// ledgerAdminNote.ts). Keys: paperCost:<account>:<paperId> (K8), throttle:<account> (K9), limitHits:<account> (K10).
// The decision itself is core capCheck.ts; this file reads the keys into a CapState, calls it and writes the result.
// Nothing calls it before B4. rule 'off' = dry run: never refuses, a would-be stop is kept as limitHits with dry true.

import type { PeriodPlan } from '@arzi/core/period'
import type { LimitKind, LimitStop } from '@arzi/core/limits'
import type { AccountId } from './signatures'

/** What one claim needs: its T1 reserve, the matter (null for a reading) and the paper it is charged to. */
export interface CapsNeed { maxMicroUsd: number; matterId: string | null; paperId: string }
/** The fields of a Reservation/DocReservation the cap keys need. Without paperId and atMs nothing is touched. */
export interface CapsResRef { account: AccountId; microUsd: number; paperId?: string; atMs?: number; matterId: string | null }
/** = core capCheck.ts CapState['period'] (same shape; the join may replace it by that type). */
export interface CapsPeriodState {
  startMs: number; reservedMicroUsd: number; settledMicroUsd: number; drafts: number; openMatters: string[]; draftIds: string[]
}
/** K8 */
export interface PaperCost { reservedMicroUsd: number; settledMicroUsd: number; firstMs: number }
/** K9: IST day; the rolling hour = the last 12 five-minute slots (reserved + settled). */
export interface Throttle {
  day: string; dayMicroUsd: number; dayDrafts: number; dayDraftIds: string[]
  slots: { atMs: number; microUsd: number }[]
}
/** K10 */
export type LimitHits = Partial<Record<LimitKind, { n: number; lastMs: number; dry: boolean }>>

export const paperCostKey = (_account: AccountId, _paperId: string): string => { throw new Error('not built yet') }
export const throttleKey = (_account: AccountId): string => { throw new Error('not built yet') }
export const limitHitsKey = (_account: AccountId): string => { throw new Error('not built yet') }
/** Every key a claim, settle or release reads (for the DO step's key list; 3 keys). */
export const capsKeys = (_account: AccountId, _paperId: string): string[] => { throw new Error('not built yet') }

/** Damaged = throws (a damaged limit never lifts a limit). Missing = null. */
export function readPaperCost(_values: ReadonlyMap<string, unknown>, _account: AccountId, _paperId: string): PaperCost | null { throw new Error('not built yet') }
export function readThrottle(_values: ReadonlyMap<string, unknown>, _account: AccountId): Throttle | null { throw new Error('not built yet') }
/** Damaged = {} (only counts; never stops a claim). */
export function readLimitHits(_values: ReadonlyMap<string, unknown>, _account: AccountId): LimitHits { throw new Error('not built yet') }

/** C1: allowed -> reserve max in K8, the current slot and the day (a new matter joins dayDraftIds); refused (rule
 *  'on') -> stop set and ONLY limitHits written; rule 'off' -> allowed as above, a would-be stop counted dry. The
 *  period half of C1 is periodOnClaim's (ledgerPeriod.ts); `period` is its CapState part, null for none. */
export function capsOnClaim(_values: ReadonlyMap<string, unknown>, _account: AccountId, _need: CapsNeed, _plan: PeriodPlan,
  _rule: 'off' | 'on', _period: CapsPeriodState | null, _nowMs: number,
): { stop: LimitStop | null; writes: Map<string, unknown> } { throw new Error('not built yet') }
/** C2: reserved -> actual in K8, the slot of res.atMs (if still among the 12) and the day of res.atMs (if still today). */
export function capsOnSettle(_values: ReadonlyMap<string, unknown>, _res: CapsResRef, _actualMicroUsd: number,
  _failed: boolean, _nowMs: number): Map<string, unknown> { throw new Error('not built yet') }
export function capsOnRelease(_values: ReadonlyMap<string, unknown>, _res: CapsResRef, _nowMs: number): Map<string, unknown> { throw new Error('not built yet') }
/** Admin reset-counter: before/after use of that counter; paper_dollars clears every paperCost of the account given. */
export function resetCounterWrites(_values: ReadonlyMap<string, unknown>, _account: AccountId,
  _counter: import('@arzi/core/limits').ResetCounter, _nowMs: number,
): { before: number; after: number; writes: Map<string, unknown> } { throw new Error('not built yet') }
