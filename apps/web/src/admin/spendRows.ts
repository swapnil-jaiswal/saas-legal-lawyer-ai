// PLAN3 piece A9: the pure mapping from the server's Spending answer (AdminSpendResponse, core period.ts) to the
// props of SpendTable and SpendChart (built by piece A8) and the plain words for each paper kind. Counts and money
// only; nothing here reads a matter id, a title or a document.
import type { AdminSpendResponse, AdvocatePeriod, PaperKey, PeriodView } from '@arzi/core/period';
import { PERIOD_DEFAULTS } from '@arzi/core/period';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';

/** The names of the registry's document types, as the app's own list gives them (definition.title). */
const REGISTRY_NAMES: ReadonlyMap<string, string> = new Map(
  ALL_DEFINITIONS.map((definition) => [definition.id, definition.title]),
);

/** Paper keys that are not document types: the document tasks and the overflow key. */
const FIXED_NAMES: Readonly<Record<string, string>> = {
  petition: 'Petition',
  summary: 'Summary',
  review: 'Review',
  reading: 'Reading',
  followup: 'Follow-up',
  other: 'Other',
};

/** The plain words of one paper kind: the registry's own title for a document type, else the fixed task name, else
 *  the key itself (nothing is hidden). Pure. */
export const paperName = (key: PaperKey): string => REGISTRY_NAMES.get(key) ?? FIXED_NAMES[key] ?? key;

/** One advocate's row of SpendTable, as agreed for piece A8. */
export interface AdvocateSpendRow {
  email: string;
  /** Money of this UTC month (reserved + settled), from byAdvocate. */
  spentMicroUsd: number;
  calls: number;
  drafts: number;
  /** IST days since the current period began (or since the 1st when there is no period). */
  daysSince: number;
  daysUsed: number;
  /** True when the current period has ended or one of its three ends (money, drafts, days) is met. */
  reached: boolean;
}

/** One paper kind's row of SpendTable, as agreed for piece A8. */
export interface PaperSpendRow {
  name: string;
  calls: number;
  spentMicroUsd: number;
  drafts: number;
}

/** The exact props of SpendTable (piece A8). */
export interface SpendTableProps {
  rows: AdvocateSpendRow[];
  allowanceMicroUsd: number;
  papers: PaperSpendRow[];
}

/** One day's bar of SpendChart (piece A8). */
export interface ChartDay {
  day: string;
  spentMicroUsd: number;
}

/** The exact props of SpendChart (piece A8). */
export interface SpendChartProps {
  days: ChartDay[];
  notByDayMicroUsd: number;
}

/** An allowance of 0 or below is no limit and can never be reached. */
const reachedAmount = (spent: number, allowance: number): boolean => allowance > 0 && spent >= allowance;

/** The period has ended, or has reached its dollar, draft or day end (PLAN3 M3, counting window). */
export const periodReached = (period: PeriodView | null, daysSince: number): boolean => {
  if (period === null) return false;
  if (period.endedMs !== null || period.endedBy !== null) return true;
  if (reachedAmount(period.spentMicroUsd, period.plan.microUsd)) return true;
  if (reachedAmount(period.drafts, period.plan.drafts)) return true;
  return period.plan.days > 0 && daysSince >= period.plan.days;
};

/** The Spending table's props from the server's answer: one row per advocate (by spend, then any advocate that
 *  only has a period), the period allowance shown by the table (the first live period's plan, else the default) and
 *  the paper kinds (calls and money from byPaper, drafts summed over the periods' papers, in byPaper order with any
 *  further paper kind after). Pure. */
export const spendTableData = (answer: AdminSpendResponse): SpendTableProps => {
  const periodByEmail = new Map<string, AdvocatePeriod>();
  for (const entry of answer.periods) periodByEmail.set(entry.email, entry);

  const rows: AdvocateSpendRow[] = [];
  const seen = new Set<string>();
  for (const by of answer.byAdvocate) {
    seen.add(by.email);
    const entry = periodByEmail.get(by.email);
    const period = entry?.period ?? null;
    const daysSince = entry?.daysSince ?? 0;
    rows.push({
      email: by.email,
      spentMicroUsd: by.microUsd,
      calls: by.calls,
      drafts: period?.drafts ?? 0,
      daysSince,
      daysUsed: period?.usedDays ?? 0,
      reached: periodReached(period, daysSince),
    });
  }
  for (const entry of answer.periods) {
    if (seen.has(entry.email)) continue;
    seen.add(entry.email);
    rows.push({
      email: entry.email,
      spentMicroUsd: entry.period?.spentMicroUsd ?? 0,
      calls: entry.period?.calls ?? 0,
      drafts: entry.period?.drafts ?? 0,
      daysSince: entry.daysSince,
      daysUsed: entry.period?.usedDays ?? 0,
      reached: periodReached(entry.period, entry.daysSince),
    });
  }

  // Paper rows: the period records carry the draft counts; byPaper carries the month's calls and money.
  const summed = new Map<string, { calls: number; microUsd: number; drafts: number }>();
  for (const entry of answer.periods) {
    for (const paper of entry.papers) {
      const prev = summed.get(paper.paper) ?? { calls: 0, microUsd: 0, drafts: 0 };
      summed.set(paper.paper, {
        calls: prev.calls + paper.calls,
        microUsd: prev.microUsd + paper.microUsd,
        drafts: prev.drafts + paper.drafts,
      });
    }
  }
  const papers: PaperSpendRow[] = [];
  const paperSeen = new Set<string>();
  for (const by of answer.byPaper) {
    paperSeen.add(by.paper);
    const total = summed.get(by.paper);
    papers.push({
      name: paperName(by.paper),
      calls: by.calls,
      spentMicroUsd: by.microUsd,
      drafts: total?.drafts ?? 0,
    });
  }
  for (const [paper, total] of summed) {
    if (paperSeen.has(paper)) continue;
    paperSeen.add(paper);
    papers.push({
      name: paperName(paper),
      calls: total.calls,
      spentMicroUsd: total.microUsd,
      drafts: total.drafts,
    });
  }

  const live = answer.periods.find((entry) => entry.period !== null)?.period;
  const allowanceMicroUsd = live?.plan.microUsd ?? PERIOD_DEFAULTS.microUsd;
  return { rows, allowanceMicroUsd, papers };
};

/** The Spending chart's props from the server's answer: each IST day as given, and the money not split by day. */
export const spendChartData = (answer: AdminSpendResponse): SpendChartProps => ({
  days: answer.days.map((day) => ({ day: day.day, spentMicroUsd: day.microUsd })),
  notByDayMicroUsd: answer.notSplitMicroUsd,
});

/** True when the answer holds nothing to show yet. */
export const spendIsEmpty = (answer: AdminSpendResponse): boolean =>
  answer.byAdvocate.length === 0 && answer.byPaper.length === 0
  && answer.periods.length === 0 && answer.days.length === 0 && answer.notSplitMicroUsd === 0;

/** One advocate's period entry from the answer, or null when the answer has none. Pure. */
export const advocatePeriodOf = (answer: AdminSpendResponse, email: string): AdvocatePeriod | null =>
  answer.periods.find((entry) => entry.email === email) ?? null;
