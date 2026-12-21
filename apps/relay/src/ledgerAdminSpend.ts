// Admin page LATER items, PLAN3 3a (piece A7): the Spending read. Counts and dollars only: never a matter id, a
// document id, a title or any draft text. Pure; registered as the 'spend' read in ledgerAdminLater.ts.
//
// Keys (see ledgerPeriod.ts, ledgerSpendBy.ts, ledger.ts):
// `spend:<month>`                model money of all accounts this month (readSpend in ledger.ts)
// `spendSplit:<month>`           the month's money split by paper and IST day (K6)
// `ikAccounts:<month>`           Indian Kanoon money per account this month (ledger.ts)
// `spendBy:<month>:<account>`    model money, calls and papers of one account (K5)
// `period:<account>`             the account's current counting period (K1)
// An account reads its own keys only; the 100-advocate case is 3 + 2 x 100 keys, which the Durable Object reads in
// groups of at most 100 (ledgerDo.ts STORAGE_BATCH_KEYS).
import type { MonthKey } from '@arzi/core/types'
import type { AdminSpendResponse, AdvocatePeriod, PaperKey, PeriodRecord, PeriodView } from '@arzi/core/period'
import { averageCostPerDraft, daysSince, draftsPer } from '@arzi/core/periodFigures'
import type { AdvocateRef } from './signaturesAdmin'
import { ikAccountsKey, readIkAccounts, readSpend as readMonthSpend, spendKey } from './ledger'
import { periodKey, readPeriod } from './ledgerPeriod'
import { readSpendBy, readSpendSplit, spendByKey, spendSplitKey } from './ledgerSpendBy'

/** The money unit of the "Drafts per $25" projection (micro-USD). */
export const DRAFTS_PER_MICRO_USD = 25_000_000
const DAY_MS = 86_400_000

export interface SpendRead { month: MonthKey; advocates: AdvocateRef[]; nowMs: number }

/** The keys readSpend needs: the month's own three keys and, for every advocate with a bound account, its spendBy
 *  and period records (no key for an advocate never signed in: its counts are zero). */
export function spendReadKeys(read: SpendRead): string[] {
  const keys = [spendKey(read.month), spendSplitKey(read.month), ikAccountsKey(read.month)]
  for (const advocate of read.advocates) {
    if (advocate.account === null) continue
    keys.push(spendByKey(read.month, advocate.account), periodKey(advocate.account))
  }
  return [...new Set(keys)]
}

const byMoneyThenName = <T extends { microUsd: number }>(name: (value: T) => PaperKey) =>
  (a: T, b: T): number => b.microUsd - a.microUsd || (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0)

const utcMonthStart = (month: MonthKey): number =>
  Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)

function periodViewOf(record: PeriodRecord): PeriodView {
  return {
    n: record.n,
    startMs: record.startMs,
    endsMs: record.startMs + record.plan.days * DAY_MS,
    enforced: record.enforced,
    plan: record.plan,
    spentMicroUsd: record.reservedMicroUsd + record.settledMicroUsd,
    settledMicroUsd: record.settledMicroUsd,
    calls: record.calls,
    drafts: record.drafts,
    usedDays: record.usedDays,
    endedMs: record.endedMs,
    endedBy: record.endedBy,
  }
}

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
  for (const advocate of read.advocates) {
    const account = advocate.account
    let spendBy: ReturnType<typeof readSpendBy> | null = null
    let record: PeriodRecord | null = null
    if (account !== null) {
      try { spendBy = readSpendBy(values, month, account) } catch { unreadable.emails.push(advocate.email) }
      try { record = readPeriod(values, account) } catch {
        if (!unreadable.emails.includes(advocate.email)) unreadable.emails.push(advocate.email)
      }
    }
    const microUsd = spendBy === null ? 0 : spendBy.microUsd
    byAdvocate.push({
      email: advocate.email,
      calls: spendBy === null ? 0 : spendBy.calls,
      microUsd,
      ikMicroUsd: account === null ? 0 : ikAccounts[account] ?? 0,
    })
    let outsideMicroUsd = microUsd
    if (record !== null) {
      // This month's money the current period does not hold: all of it when the period began before this month
      // (every call since then was counted in it), otherwise the month's money less what the period holds.
      outsideMicroUsd = record.startMs < monthStart ? 0 : Math.max(0, microUsd - (record.reservedMicroUsd + record.settledMicroUsd))
    }
    periods.push({
      email: advocate.email,
      period: record === null ? null : periodViewOf(record),
      outsideMicroUsd,
      averagePerDraftMicroUsd: record === null ? null : averageCostPerDraft(record),
      draftsPer25: record === null ? { tooEarly: true, drafts: 0 } : draftsPer(record, DRAFTS_PER_MICRO_USD),
      daysSince: record === null ? daysSince(monthStart, read.nowMs) : daysSince(record.startMs, read.nowMs),
      papers: record === null
        ? []
        : Object.entries(record.papers)
          .map(([paper, tally]) => ({ paper, calls: tally.calls, microUsd: tally.microUsd, drafts: tally.drafts }))
          .sort(byMoneyThenName((entry) => entry.paper)),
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
    unreadable,
  }
}
