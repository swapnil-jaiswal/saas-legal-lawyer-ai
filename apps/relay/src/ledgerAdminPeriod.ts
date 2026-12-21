// STUB (PLAN3 piece B5): the admin acts of periods. Pure: stored values in, writes (and deletes) out. Registered by the
// owner of ledgerAdminLater.ts / ledgerAdminGate.ts / ledgerAdmin.ts (done lists, audit). Nothing calls it before B5.

import type { DraftPeriodSetting, PeriodPlan, PeriodView } from '@arzi/core/period'
import type { PlanChange } from '@arzi/core/limits'
import type { AccountId } from './signatures'

export type PeriodActRefusal = 'bad_request' | 'not_found'
/** renew-period: the running period -> periodHist n (endedBy 'renewed', renewedBy 'admin'), a new period n+1 with
 *  the plan (own values over settings over defaults, then `plan`); save also writes advPlan. Closes an open
 *  moreReq in the same step. The 121st history row is deleted here (only here). */
export function applyRenew(_values: ReadonlyMap<string, unknown>, _account: AccountId,
  _req: { plan?: Partial<PeriodPlan>; save?: true }, _setting: DraftPeriodSetting | undefined, _nowMs: number,
): { ok: true; before: PeriodView | null; after: PeriodView; writes: Map<string, unknown>; deletes: string[] }
  | { ok: false; reason: PeriodActRefusal } { throw new Error('not built yet') }
/** The keys applyRenew reads (period, advPlan, moreReq, the history row it may delete). */
export function renewKeys(_values: ReadonlyMap<string, unknown>, _account: AccountId): string[] { throw new Error('not built yet') }
/** set-advocate-plan: delegates the value rules to ledgerAdvPlan.setAdvPlan. */
export function applySetAdvocatePlan(_values: ReadonlyMap<string, unknown>, _account: AccountId, _change: PlanChange,
  _setting: DraftPeriodSetting | undefined,
): { ok: true; before: Partial<PeriodPlan>; after: Partial<PeriodPlan>; writes: Map<string, unknown> }
  | { ok: false; reason: 'bad_request' } { throw new Error('not built yet') }
/** period-history: newest first, at most PERIOD_HISTORY_MAX; damaged rows skipped. */
export function readPeriodHistory(_entries: readonly [string, unknown][], _account: AccountId): PeriodView[] { throw new Error('not built yet') }
