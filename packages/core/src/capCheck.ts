// Cap check for one reserve (PLAN3 C1 + C4). Pure: the time and every count arrive as arguments.
// Every limit holds when used so far + running + this call's highest cost <= limit; a limit of 0 is skipped.

import type { PeriodPlan } from './period'
import { indiaDayOf, nextIndiaMidnight } from './indiaTime'

export type LimitKind = 'period_dollars' | 'period_drafts' | 'period_days' | 'paper_dollars' | 'hour_dollars'
  | 'day_dollars' | 'day_drafts'
/** Which limit stopped a call, and when the advocate can go on (epoch ms); null = only the administrator can lift it. */
export interface LimitStop { limit: LimitKind; untilMs: number | null }

export interface CapState {
  period: { startMs: number; reservedMicroUsd: number; settledMicroUsd: number; drafts: number; openMatters: string[]; draftIds: string[] } | null
  paper: { reservedMicroUsd: number; settledMicroUsd: number }
  slots: { atMs: number; microUsd: number }[]
  day: { day: string; microUsd: number; draftIds: string[] } | null
}

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

/** Every limit the call breaks, in LimitKind order, and the one to report: the one that lasts longest,
 *  where null beats every time. */
export function capCheck(
  state: CapState,
  need: { maxMicroUsd: number; matterId: string | null },
  plan: PeriodPlan,
  nowMs: number,
): { stops: LimitStop[]; first: LimitStop | null } {
  const stops: LimitStop[] = []
  const max = need.maxMicroUsd
  const matterId = need.matterId
  const period = state.period
  // The moment the period ends by its days (null: no period, or days is 0 = no limit of that kind). A window
  // that would free the call at or after this moment never frees it: the period has ended by then (period_days,
  // no time), so that stop's untilMs is null, not a time at which the call would still be refused. M2: with
  // autoRenew ON the period renews at that moment instead of ending, so the window's own time stands.
  const daysEndMs = !plan.autoRenew && plan.days !== 0 && period !== null ? period.startMs + plan.days * DAY_MS : null
  const freedUntil = (t: number | null): number | null =>
    t !== null && daysEndMs !== null && t >= daysEndMs ? null : t

  // period dollars. L3: a document call (matterId null) with no period is outside every period and is never
  // charged to one, so the allowance's dollars do not refuse it. A draft claim always opens a period first.
  if (plan.microUsd !== 0 && !(period === null && matterId === null)) {
    const used = period === null ? 0 : period.reservedMicroUsd + period.settledMicroUsd
    if (used + max > plan.microUsd) stops.push({ limit: 'period_dollars', untilMs: null })
  }

  // period drafts: only a matter not already counted or open makes a new draft
  if (plan.drafts !== 0 && matterId !== null) {
    const draftIds = period === null ? [] : period.draftIds
    const openMatters = period === null ? [] : period.openMatters
    if (!draftIds.includes(matterId) && !openMatters.includes(matterId)) {
      const used = period === null ? 0 : period.drafts + period.openMatters.length
      if (used + 1 > plan.drafts) stops.push({ limit: 'period_drafts', untilMs: null })
    }
  }

  // period days: no period yet is never stopped by days
  if (plan.days !== 0 && period !== null && nowMs >= period.startMs + plan.days * DAY_MS) {
    stops.push({ limit: 'period_days', untilMs: null })
  }

  // paper dollars
  if (plan.perDocumentMicroUsd !== 0) {
    const used = state.paper.reservedMicroUsd + state.paper.settledMicroUsd
    if (used + max > plan.perDocumentMicroUsd) stops.push({ limit: 'paper_dollars', untilMs: null })
  }

  // hour dollars: slots hold reserved + settled; a slot counts while atMs > now - 1 hour
  if (plan.perHourMicroUsd !== 0) {
    const active = state.slots.filter((slot) => slot.atMs > nowMs - HOUR_MS).sort((a, b) => a.atMs - b.atMs)
    let sum = 0
    for (const slot of active) sum += slot.microUsd
    if (sum + max > plan.perHourMicroUsd) {
      let untilMs: number | null = null
      if (max <= plan.perHourMicroUsd) {
        let remaining = sum
        for (const slot of active) {
          remaining -= slot.microUsd
          if (remaining + max <= plan.perHourMicroUsd) {
            untilMs = slot.atMs + HOUR_MS
            break
          }
        }
      }
      stops.push({ limit: 'hour_dollars', untilMs: freedUntil(untilMs) })
    }
  }

  const today = indiaDayOf(nowMs)
  const day = state.day !== null && state.day.day === today ? state.day : null

  // day dollars (India day)
  if (plan.perDayMicroUsd !== 0) {
    const used = day === null ? 0 : day.microUsd
    if (used + max > plan.perDayMicroUsd) {
      const untilMs = max > plan.perDayMicroUsd ? null : freedUntil(nextIndiaMidnight(nowMs))
      stops.push({ limit: 'day_dollars', untilMs })
    }
  }

  // day drafts (India day)
  if (plan.draftsPerDay !== 0 && matterId !== null) {
    const draftIds = day === null ? [] : day.draftIds
    if (!draftIds.includes(matterId) && draftIds.length + 1 > plan.draftsPerDay) {
      const untilMs = 1 > plan.draftsPerDay ? null : freedUntil(nextIndiaMidnight(nowMs))
      stops.push({ limit: 'day_drafts', untilMs })
    }
  }

  let first: LimitStop | null = null
  for (const stop of stops) {
    if (first === null) first = stop
    else if (first.untilMs !== null && (stop.untilMs === null || stop.untilMs > first.untilMs)) first = stop
  }
  return { stops, first }
}
