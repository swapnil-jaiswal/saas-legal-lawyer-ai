// Admin overview while the drafting-allowance rule is on: does a new draft pass the allowance check now?
// It runs the same capCheck a draft claim runs (ledgerCaps.nextDraftStops: the stored period, plan and throttle,
// a fresh paper and a new matter id), so the page's "Blocked now" label and a real draft always agree.
import type { Limits } from '@arzi/core/types'
import { planOf } from '@arzi/core/period'
import type { AccountId } from '../signatures'
import { readAdvPlan } from '../ledgerAdvPlan'
import { nextDraftStops } from '../ledgerCaps'
import { capsOf, periodInForce, readPeriod, type PeriodNeed } from '../ledgerPeriod'

/** What the overview needs to say about the next draft: whether it is stopped, and whether only a NEW matter is. */
export interface DraftBlock {
  /** True when a draft claim on a new matter would be refused by the allowance check now. */
  blocked: boolean
  /** True when the block is only for a new matter: a matter already counted (or holding an open place) in the
   *  period or today would still pass, because capCheck leaves out the draft-count stops for it. */
  newMatterOnly: boolean
}

const NEW_MATTER_ONLY: readonly string[] = ['period_drafts', 'day_drafts']

/**
 * The allowance check for the next draft. `smallestDraftReserveMicroUsd` is the smallest reserve a real draft claim
 * sends (routes/model.ts: estimateMaxCost on the measured request and the task's output limit; largestCall.ts).
 * A dollar cap counts as reached only when even that smallest draft is refused; a larger document may be refused
 * with room left. Rule off: no block. A damaged counting key throws under the rule on, as a claim does.
 */
export function draftBlockNow(values: ReadonlyMap<string, unknown>, account: AccountId, limits: Limits,
  nowMs: number, smallestDraftReserveMicroUsd: number): DraftBlock {
  const rule = limits.draftPeriod?.rule ?? 'off'
  if (rule !== 'on') return { blocked: false, newMatterOnly: false }
  const plan = planOf(limits.draftPeriod, readAdvPlan(values, account))
  const period = readPeriod(values, account)
  // The in-force mirror has no matter: a period count end is renewed by a draft claim only, which the checkPlan
  // autoRenew filter below covers, so the stored window is judged as found.
  const endNeed: PeriodNeed = { matterId: null, paper: 'other', max: smallestDraftReserveMicroUsd }
  const inForce = periodInForce(period, rule, nowMs, endNeed, plan)
  const checkPlan = inForce === null
    ? plan
    : { ...plan, microUsd: inForce.plan.microUsd, drafts: inForce.plan.drafts, days: inForce.plan.days }
  const stops = nextDraftStops(values, account, checkPlan, rule,
    inForce === null ? null : capsOf(inForce), smallestDraftReserveMicroUsd, nowMs)
  // With autoRenew on a period window that has ended renews in the claim's own step and passes, as the banner's
  // stop list does (ledgerMoreOps allowanceViewOf).
  const standing = stops.filter((stop) => !(checkPlan.autoRenew && stop.limit.startsWith('period_')))
  if (standing.length === 0) return { blocked: false, newMatterOnly: false }
  // matterId '' is a matter no advocate has, so the draft-count caps judge it as a new draft. Those stops are the
  // only ones a matter already counted in the period or day passes (core capCheck: draftIds/openMatters).
  return {
    blocked: true,
    newMatterOnly: standing.every((stop) => NEW_MATTER_ONLY.includes(stop.limit)),
  }
}

/** True when the rule is on and the next draft would be stopped by the allowance check. Rule off: false. */
export function draftBlockedNow(values: ReadonlyMap<string, unknown>, account: AccountId, limits: Limits,
  nowMs: number, smallestDraftReserveMicroUsd: number): boolean {
  return draftBlockNow(values, account, limits, nowMs, smallestDraftReserveMicroUsd).blocked
}
