// Admin overview while the drafting-allowance rule is on: does a new draft pass the allowance check now?
// It runs the same capCheck a draft claim runs (ledgerCaps.nextDraftStops: the stored period, plan and throttle,
// a fresh paper and a new matter id), so the page's "Blocked now" label and a real draft always agree.
import type { Limits } from '@arzi/core/types'
import { planOf } from '@arzi/core/period'
import type { AccountId } from '../signatures'
import { readAdvPlan } from '../ledgerAdvPlan'
import { nextDraftStops } from '../ledgerCaps'
import { capsOf, periodInForce, readPeriod, type PeriodNeed } from '../ledgerPeriod'

/** True when the rule is on and the next draft would be stopped by the allowance check. Rule off: false.
 *  A damaged counting key throws under the rule on, as a claim does (a damaged limit never lifts a limit). */
export function draftBlockedNow(values: ReadonlyMap<string, unknown>, account: AccountId, limits: Limits,
  nowMs: number): boolean {
  const rule = limits.draftPeriod?.rule ?? 'off'
  if (rule !== 'on') return false
  const plan = planOf(limits.draftPeriod, readAdvPlan(values, account))
  const period = readPeriod(values, account)
  // The in-force mirror has no matter: a period count end is renewed by a draft claim only, which the checkPlan
  // autoRenew filter below covers, so the stored window is judged as found.
  const endNeed: PeriodNeed = { matterId: null, paper: 'other', max: 1 }
  const inForce = periodInForce(period, rule, nowMs, endNeed, plan)
  const checkPlan = inForce === null
    ? plan
    : { ...plan, microUsd: inForce.plan.microUsd, drafts: inForce.plan.drafts, days: inForce.plan.days }
  const stops = nextDraftStops(values, account, checkPlan, rule,
    inForce === null ? null : capsOf(inForce), 1, nowMs)
  // With autoRenew on a period window that has ended renews in the claim's own step and passes, as the banner's
  // stop list does (ledgerMoreOps allowanceViewOf).
  return stops.some((stop) => !(checkPlan.autoRenew && stop.limit.startsWith('period_')))
}
