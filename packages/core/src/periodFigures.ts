// Pure figures of a period (PLAN3 "Figures"). Money in micro-USD, days in India time.

import { INDIA_OFFSET_MS } from './indiaTime'
import { DOC_PAPER_KEYS, type DraftsPer, type PeriodRecord } from './period'

const DAY_MS = 86_400_000
/** Below this many drafts a projection is "too early". */
export const DRAFTS_PER_MIN_BASIS = 5

/** Settled money of the draft papers (every paper but summary/review/reading/followup) per counted draft, rounded to
 *  a whole micro-USD. null when no draft is counted. */
export const averageCostPerDraft = (r: PeriodRecord): number | null => {
  if (r.drafts <= 0) return null
  let money = 0
  for (const [paper, tally] of Object.entries(r.papers)) if (!DOC_PAPER_KEYS.includes(paper)) money += tally.microUsd
  return Math.round(money / r.drafts)
}

/** How many drafts `microUsd` buys at this period's rate: drafts / settled money x microUsd, one decimal. Based on
 *  r.drafts; fewer than 5 drafts (or no settled money) is too early. A computed value that is not finite, is
 *  negative or is above Number.MAX_SAFE_INTEGER (the Spending parser's bound, limits.ts parseDraftsPer) is shown as
 *  no figure for this entry only, so one damaged record never blanks the whole Spending answer. */
export const draftsPer = (r: PeriodRecord, microUsd: number): DraftsPer => {
  const drafts = r.drafts
  if (drafts < DRAFTS_PER_MIN_BASIS || r.settledMicroUsd <= 0) return { tooEarly: true, drafts }
  const value = Math.round((drafts / r.settledMicroUsd) * microUsd * 10) / 10
  // The no-figure shape reuses tooEarly, so a screen that shows tooEarly as "too early" would be wrong for this rare
  // damaged case. No screen shows draftsPer25 today.
  if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) return { tooEarly: true, drafts }
  return { tooEarly: false, drafts, value }
}

const istDayIndex = (ms: number): number => Math.floor((ms + INDIA_OFFSET_MS) / DAY_MS)

/** Whole India calendar days from the IST day of startMs to the IST day of nowMs: 0 on the same day, never below 0. */
export const daysSince = (startMs: number, nowMs: number): number =>
  Math.max(0, istDayIndex(nowMs) - istDayIndex(startMs))
