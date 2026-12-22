// PLAN3 piece A9: the pure mapping from the server's Spending answer (AdminSpendResponse, core period.ts) to the
// props of SpendTable and SpendChart (built by piece A8) and the plain words for each paper kind. Counts and money
// only; nothing here reads a matter id, a title or a document.
import type { AdminSpendResponse, AdvocatePeriod, PaperKey, PeriodView } from '@arzi/core/period';
import { DOC_PAPER_KEYS } from '@arzi/core/period';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { CapsKey, CapsValues } from './CapsForm';
import type { SpendChartProps } from './SpendChart';
import type { PaperSpend, SpendRow, SpendTableProps } from './SpendTable';

const CAPS_KEYS: readonly CapsKey[] = [
  'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay', 'autoRenew',
];

/** The default caps of the answer, or null when the relay did not send `defaults` (older relay): then the screen
 *  claims nothing about defaults. Pure. */
export const capsDefaultsOf = (answer: AdminSpendResponse): CapsValues | null => {
  const d = answer.defaults;
  if (d === undefined) return null;
  return {
    perDocumentMicroUsd: d.perDocumentMicroUsd,
    perHourMicroUsd: d.perHourMicroUsd,
    perDayMicroUsd: d.perDayMicroUsd,
    draftsPerDay: d.draftsPerDay,
    autoRenew: d.autoRenew,
  };
};

/** The largest reserve of one model call from a successfully read Spending answer: a number when present, or null
 *  when the answer carries no usable largest-call figure (the relay omits it when it can't work it out, and a
 *  damaged value is ignored). Pure. Callers pass undefined to the form while the Spending answer is not loaded or
 *  failed; only a null here means the check could not be made. */
export const largestCallOf = (answer: AdminSpendResponse): number | null => {
  const value = answer.largestCallMicroUsd;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
};

/** The smallest reserve a real draft claim can send from a successfully read Spending answer: a number when
 *  present, or null when the answer carries no usable figure (the relay omits it when it can't work it out, and a
 *  damaged value is ignored). Pure. */
export const smallestDraftCallOf = (answer: AdminSpendResponse): number | null => {
  const value = answer.smallestDraftCallMicroUsd;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
};

/** The advocate's own caps from the answer's `ownPlan` (the stored `advPlan` record), or null when the answer did
 *  not carry `ownPlan` (older relay, or a damaged `advPlan`). Pure. */
export const capsOwnPlanOf = (entry: AdvocatePeriod | null): Partial<CapsValues> | null => {
  const own = entry?.ownPlan;
  if (own === undefined) return null;
  const out: Partial<CapsValues> = {};
  for (const key of CAPS_KEYS) {
    const value = own[key];
    if (value !== undefined) (out as Record<string, unknown>)[key] = value;
  }
  return out;
};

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

/** An allowance of 0 or below is no limit and can never be reached. */
const reachedAmount = (spent: number, allowance: number): boolean => allowance > 0 && spent >= allowance;

/** Which end of the current allowance is reached, in plain words, or null. `now` is the current time in ms: the
 *  days end is reached at or past the period's endsMs, not by calendar-day count. */
export const periodReached = (period: PeriodView | null, now: number): string | null => {
  if (period === null) return null;
  if (period.endedBy === 'dollars' || reachedAmount(period.spentMicroUsd, period.plan.microUsd)) return 'Dollars';
  if (period.endedBy === 'drafts' || reachedAmount(period.drafts, period.plan.drafts)) return 'Drafts';
  if (period.endedBy === 'days'
    || (period.plan.days > 0 && Number.isFinite(now) && now >= period.endsMs)) return 'Days';
  return null;
};

/** The Spending table's props from the server's answer: one row per advocate (by spend, then any advocate that
 *  only has a period), and the paper kinds (calls and money from byPaper, drafts summed over the periods' papers,
 *  in byPaper order with any further paper kind after). `now` is the current time in ms, used for the days end.
 *  Pure. */
export const spendTableData = (answer: AdminSpendResponse, now: number): SpendTableProps => {
  const periodByEmail = new Map<string, AdvocatePeriod>();
  for (const entry of answer.periods) periodByEmail.set(entry.email, entry);

  const rows: SpendRow[] = [];
  const seen = new Set<string>();
  for (const by of answer.byAdvocate) {
    seen.add(by.email);
    const entry = periodByEmail.get(by.email);
    const period = entry?.period ?? null;
    rows.push({
      email: by.email,
      spentMicroUsd: by.microUsd,
      calls: by.calls,
      drafts: period?.drafts ?? 0,
      daysSince: period === null ? null : entry?.daysSince ?? 0,
      daysUsed: period?.usedDays ?? 0,
      reached: periodReached(period, now),
      allowanceSpentMicroUsd: period?.settledMicroUsd ?? 0,
      allowanceMicroUsd: period?.plan.microUsd ?? null,
      averageMicroUsd: entry?.averagePerDraftMicroUsd ?? null,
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
      daysSince: entry.period === null ? null : entry.daysSince,
      daysUsed: entry.period?.usedDays ?? 0,
      reached: periodReached(entry.period, now),
      allowanceSpentMicroUsd: entry.period?.settledMicroUsd ?? 0,
      allowanceMicroUsd: entry.period?.plan.microUsd ?? null,
      averageMicroUsd: entry.averagePerDraftMicroUsd,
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
  const papers: PaperSpend[] = [];
  const paperSeen = new Set<string>();
  for (const by of answer.byPaper) {
    paperSeen.add(by.paper);
    const total = summed.get(by.paper);
    papers.push({
      name: paperName(by.paper),
      calls: by.calls,
      spentMicroUsd: by.microUsd,
      drafts: total?.drafts ?? 0,
      allowanceSpentMicroUsd: total?.microUsd ?? 0,
      drafting: !DOC_PAPER_KEYS.includes(by.paper),
    });
  }
  for (const [paper, total] of summed) {
    if (paperSeen.has(paper)) continue;
    paperSeen.add(paper);
    papers.push({
      name: paperName(paper),
      // The period record is all-time allowance data: a paper the month split does not know spent nothing this
      // month, so its month figures stay zero, never the period's totals under this month's heads.
      calls: 0,
      spentMicroUsd: 0,
      drafts: total.drafts,
      allowanceSpentMicroUsd: total.microUsd,
      drafting: !DOC_PAPER_KEYS.includes(paper),
    });
  }

  return { rows, papers };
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

/** The line naming the counters that could not be read, or null when all could. Drafting is never stopped by one. */
export const unreadableText = (answer: AdminSpendResponse): string | null => {
  const parts = [...answer.unreadable.emails, ...(answer.unreadable.split ? ['the split by paper and day'] : [])];
  return parts.length === 0 ? null : `Could not be read and shown as zero: ${parts.join(', ')}.`;
};
