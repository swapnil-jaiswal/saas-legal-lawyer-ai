// Admin page LATER items, PLAN3 3a (piece A7): the Spending read. Counts and dollars only: never a matter id, a
// document id, a title or any draft text. Pure; registered as the 'spend' read in ledgerAdminLater.ts.
//
// Keys (see ledgerPeriod.ts, ledgerSpendBy.ts, ledger.ts):
// `spend:<month>`                model money of all accounts this month (readSpend in ledger.ts)
// `spendSplit:<month>`           the month's money split by paper and IST day (K6)
// `ikAccounts:<month>`           Indian Kanoon money per account this month (ledger.ts)
// `spendBy:<month>:<account>`    model money, calls and papers of one account (K5)
// `period:<account>`             the account's current counting period (K1)
// `advPlan:<account>`            the advocate's own plan values (K3), for the period view's `own` list
// An account reads its own keys only; the 100-advocate case is 3 + 4 x 100 keys, which the Durable Object reads in
// groups of at most 100 (ledgerDo.ts STORAGE_BATCH_KEYS).
import type { MonthKey } from '@arzi/core/types'
import type {
  AdminSpendResponse, AdvocateLimitHit, AdvocatePeriod, DraftPeriodSetting, PaperKey, PeriodPlan, PeriodRecord,
} from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import type { LimitKind } from '@arzi/core/limits'
import { averageCostPerDraft, daysSince, draftsPer } from '@arzi/core/periodFigures'
import type { AdvocateRef } from './signaturesAdmin'
import { ikAccountsKey, readIkAccounts, readSpend as readMonthSpend, spendKey } from './ledger'
import { advPlanKey, readAdvPlan } from './ledgerAdvPlan'
import { limitHitsKey, readLimitHits } from './ledgerCaps'
import type { LimitHits } from './ledgerCaps'
import { periodKey, periodViewOf, readPeriod } from './ledgerPeriod'
import { readSpendBy, readSpendSplit, spendByKey, spendSplitKey } from './ledgerSpendBy'

/** The money unit of the "Drafts per $25" projection (micro-USD). */
export const DRAFTS_PER_MICRO_USD = 25_000_000
const LIMIT_ORDER: readonly LimitKind[] = [
  'period_dollars', 'period_drafts', 'period_days', 'paper_dollars', 'hour_dollars', 'day_dollars', 'day_drafts',
]

export interface SpendRead {
  month: MonthKey; advocates: AdvocateRef[]; nowMs: number
  /** `draftPeriod.rule` of the request's LIMITS_JSON: true = limits enforced, false (or absent) = trial count only. */
  ruleOn?: boolean
  /** The request's LIMITS_JSON `draftPeriod` setting: with the built-in defaults it is the plan in force without any
   *  advocate's own value (the answer's `defaults`). Absent: the built-in defaults alone. */
  setting?: DraftPeriodSetting
  /** The largest reserve of one model call, from the relay's configured prices, input ceiling, output limit and
   *  measured-request bound (largestCall.ts). Absent or not a positive whole number: the answer leaves the field out. */
  largestCallMicroUsd?: number | null
  /** The smallest reserve a real draft claim can send (largestCall.ts). Absent or damaged: left out. */
  smallestDraftCallMicroUsd?: number | null
}

/** The keys readSpend needs: the month's own three keys and, for every advocate with a bound account, its spendBy,
 *  period, limitHits and advPlan records (no key for an advocate never signed in: its counts are zero). */
export function spendReadKeys(read: SpendRead): string[] {
  const keys = [spendKey(read.month), spendSplitKey(read.month), ikAccountsKey(read.month)]
  for (const advocate of read.advocates) {
    if (advocate.account === null) continue
    keys.push(spendByKey(read.month, advocate.account), periodKey(advocate.account),
      limitHitsKey(advocate.account), advPlanKey(advocate.account))
  }
  return [...new Set(keys)]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A stored `limitHits:<account>` is damaged when it is not a record or readLimitHits dropped any entry of it (an
 *  unknown limit, a wrong field or a bad number). An empty record is not damaged. */
const damagedLimitHits = (raw: unknown, hits: LimitHits): boolean =>
  raw !== undefined && (!isRecord(raw) || Object.keys(raw).length !== Object.keys(hits).length)

const limitHitsCompare = (a: AdvocateLimitHit, b: AdvocateLimitHit): number =>
  b.lastMs - a.lastMs
  || (a.email < b.email ? -1 : a.email > b.email ? 1 : 0)
  || LIMIT_ORDER.indexOf(a.limit) - LIMIT_ORDER.indexOf(b.limit)
  || (a.limit < b.limit ? -1 : a.limit > b.limit ? 1 : 0)

const byMoneyThenName = <T extends { microUsd: number }>(name: (value: T) => PaperKey) =>
  (a: T, b: T): number => b.microUsd - a.microUsd || (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0)

const utcMonthStart = (month: MonthKey): number =>
  Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)

/** The month's spending by advocate, by paper and by IST day, with each advocate's current period line. Missing
 *  records read as zero (an advocate never signed in, a month before the counters). A damaged counter of this feature
 *  hides only itself and is named in `unreadable`; a damaged month total still throws and the route answers 503. */
export function readSpend(values: ReadonlyMap<string, unknown>, read: SpendRead): AdminSpendResponse {
  const month = read.month
  const monthStart = utcMonthStart(month)
  const monthSpend = readMonthSpend(values, month)
  const unreadable: AdminSpendResponse['unreadable'] = { emails: [], split: false }
  let split: ReturnType<typeof readSpendSplit> = null
  try { split = readSpendSplit(values, month) } catch { unreadable.split = true }
  const ikAccounts = readIkAccounts(values, month)

  const byAdvocate: AdminSpendResponse['byAdvocate'] = []
  const periods: AdvocatePeriod[] = []
  const limitHits: AdvocateLimitHit[] = []
  const noteUnreadable = (email: string): void => {
    if (!unreadable.emails.includes(email)) unreadable.emails.push(email)
  }
  for (const advocate of read.advocates) {
    const account = advocate.account
    let spendBy: ReturnType<typeof readSpendBy> | null = null
    let record: PeriodRecord | null = null
    let own: Partial<PeriodPlan> = {}
    let ownPlan: Partial<PeriodPlan> | null = null
    if (account !== null) {
      try { spendBy = readSpendBy(values, month, account) } catch { unreadable.emails.push(advocate.email) }
      try { record = readPeriod(values, account) } catch { noteUnreadable(advocate.email) }
      try { own = readAdvPlan(values, account); ownPlan = own } catch { noteUnreadable(advocate.email) }
      try {
        const hits = readLimitHits(values, account)
        if (damagedLimitHits(values.get(limitHitsKey(account)), hits)) noteUnreadable(advocate.email)
        for (const [limit, hit] of Object.entries(hits) as [LimitKind, { n: number; lastMs: number; dry: boolean }][]) {
          limitHits.push({ email: advocate.email, limit, count: hit.n, lastMs: hit.lastMs, dry: hit.dry })
        }
      } catch {
        noteUnreadable(advocate.email)
      }
    }
    const microUsd = spendBy === null ? 0 : spendBy.microUsd
    byAdvocate.push({
      email: advocate.email,
      calls: spendBy === null ? 0 : spendBy.calls,
      microUsd,
      ikMicroUsd: account === null ? 0 : ikAccounts[account] ?? 0,
    })
    // Money of this month's calls that had no period, counted directly on the spendBy record at claim, settle and
    // release (never by subtracting a period's figures: a window that closed into history this month is inside one).
    const outsideMicroUsd = spendBy === null ? 0 : spendBy.outsideMicroUsd
    periods.push({
      email: advocate.email,
      period: record === null ? null : periodViewOf(record, own),
      outsideMicroUsd,
      averagePerDraftMicroUsd: record === null ? null : averageCostPerDraft(record),
      draftsPer25: record === null ? { tooEarly: true, drafts: 0 } : draftsPer(record, DRAFTS_PER_MICRO_USD),
      daysSince: record === null ? daysSince(monthStart, read.nowMs) : daysSince(record.startMs, read.nowMs),
      papers: record === null
        ? []
        : Object.entries(record.papers)
          .map(([paper, tally]) => ({ paper, calls: tally.calls, microUsd: tally.microUsd, drafts: tally.drafts }))
          .sort(byMoneyThenName((entry) => entry.paper)),
      ...(ownPlan === null ? {} : { ownPlan }),
    })
  }

  const byPaper: AdminSpendResponse['byPaper'] = split === null
    ? []
    : Object.entries(split.papers)
      .map(([paper, tally]) => ({ paper, calls: tally.calls, microUsd: tally.microUsd }))
      .sort(byMoneyThenName((entry) => entry.paper))
  const splitTotal = byPaper.reduce((sum, entry) => sum + entry.microUsd, 0)
  const days = split === null
    ? []
    : Object.entries(split.days)
      .map(([day, microUsd]) => ({ day, microUsd }))
      .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))

  return {
    month,
    fromMs: split === null ? null : split.fromMs,
    byAdvocate,
    byPaper,
    notSplitMicroUsd: Math.max(0, monthSpend - splitTotal),
    days,
    periods,
    limitHits: limitHits.sort(limitHitsCompare),
    ruleOn: read.ruleOn === true,
    defaults: planOf(read.setting, undefined),
    ...(typeof read.largestCallMicroUsd === 'number' && Number.isSafeInteger(read.largestCallMicroUsd)
      && read.largestCallMicroUsd > 0 ? { largestCallMicroUsd: read.largestCallMicroUsd } : {}),
    ...(typeof read.smallestDraftCallMicroUsd === 'number' && Number.isSafeInteger(read.smallestDraftCallMicroUsd)
      && read.smallestDraftCallMicroUsd > 0 ? { smallestDraftCallMicroUsd: read.smallestDraftCallMicroUsd } : {}),
    unreadable,
  }
}
