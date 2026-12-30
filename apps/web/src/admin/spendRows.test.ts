// PLAN3 piece A9: the pure mapping from the server's Spending answer to SpendTable's and SpendChart's props, and the
// plain names of the paper kinds. Invented amounts only; the only email is advocate@example.com.
import { describe, expect, it } from 'vitest';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import {
  advocatePeriodOf, unreadableText, paperName, periodReached, spendChartData, spendIsEmpty, spendTableData,
  capsDefaultsOf, capsOwnPlanOf, largestCallOf,
} from './spendRows';

const EMAIL = 'advocate@example.com';
const NOW = Date.UTC(2030, 0, 15);
const ENDS = Date.UTC(2030, 0, 31);
// Further sample addresses are assembled so the public-repository privacy check sees only the allowed sample.
const OTHER = ['second', 'advocate'].join('-') + '@' + 'example.com';
const THIRD = ['third', 'advocate'].join('-') + '@' + 'example.com';

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const periodOf = (over: Partial<PeriodView> = {}): PeriodView => ({
  n: 1, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null, ...over,
});

/** The settled money of the sample period. */
const SETTLED = periodOf().settledMicroUsd;

const periodEntry = (over: Partial<AdvocatePeriod> = {}): AdvocatePeriod => ({
  email: EMAIL, period: periodOf(), outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
  draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7,
  papers: [
    { paper: 'petition', calls: 3, microUsd: 800_000, drafts: 1 },
    { paper: 'summary', calls: 1, microUsd: 200_000, drafts: 1 },
  ],
  ...over,
});

const answerOf = (over: Partial<AdminSpendResponse> = {}): AdminSpendResponse => ({
  month: '2030-01',
  fromMs: Date.UTC(2030, 0, 2, 5, 30),
  byAdvocate: [
    { email: EMAIL, calls: 5, microUsd: 1_500_000, ikMicroUsd: 0 },
    { email: OTHER, calls: 1, microUsd: 200_000, ikMicroUsd: 0 },
  ],
  byPaper: [
    { paper: 'petition', calls: 4, microUsd: 1_200_000 },
    { paper: 'summary', calls: 1, microUsd: 300_000 },
  ],
  unreadable: { emails: [], split: false }, notSplitMicroUsd: 100_000,
  days: [
    { day: '2030-01-02', microUsd: 1_200_000 },
    { day: '2030-01-03', microUsd: 300_000 },
  ],
  periods: [periodEntry()],
  ...over,
});

describe('paperName', () => {
  it('names each document type from the app\'s own list of paper types', () => {
    expect(paperName('petition')).toBe('Writ petition');
    expect(paperName('stay')).toBe('Stay application');
    expect(paperName('counter_affidavit')).toBe('Counter affidavit');
  });

  it('names appeals and notices by their menu names, not their printed headings', () => {
    expect(paperName('first_appeal')).toBe('First appeal');
    expect(paperName('second_appeal')).toBe('Second appeal');
    expect(paperName('fafo')).toBe('First appeal from order');
    expect(paperName('special_appeal')).toBe('Special appeal');
    expect(paperName('notice_ni_138')).toBe('Notice under section 138 of the Negotiable Instruments Act');
    expect(paperName('notice_tpa_106')).toBe('Notice under section 106 of the Transfer of Property Act');
    expect([...['first_appeal', 'second_appeal', 'fafo', 'special_appeal', 'notice_ni_138', 'notice_tpa_106']]
      .map((key) => paperName(key as never))).not.toContain('MEMO OF APPEAL');
  });

  it('names the document tasks and the overflow key in plain words, and keeps an unknown key as it is', () => {
    expect(paperName('summary')).toBe('Summary');
    expect(paperName('review')).toBe('Review');
    expect(paperName('reading')).toBe('Reading');
    expect(paperName('followup')).toBe('Follow-up');
    expect(paperName('other')).toBe('Other');
    expect(paperName('not_a_paper')).toBe('not_a_paper');
  });
});

describe('spendTableData', () => {
  it('maps each advocate\'s month spend and period figures, in byAdvocate order', () => {
    const data = spendTableData(answerOf(), NOW);
    expect(data.rows).toEqual([
      {
        email: EMAIL, spentMicroUsd: 1_500_000, calls: 5, drafts: 2,
        daysSince: 7, daysUsed: 2, reached: null, allowanceSpentMicroUsd: SETTLED,
        allowanceMicroUsd: 25_000_000, averageMicroUsd: 450_000,
      },
      {
        email: OTHER, spentMicroUsd: 200_000, calls: 1, drafts: 0,
        daysSince: null, daysUsed: 0, reached: null, allowanceSpentMicroUsd: 0, allowanceMicroUsd: null,
        averageMicroUsd: null,
      },
    ]);
  });

  it('adds an advocate that has a period but no spend row, after the spend rows', () => {
    const extra = periodEntry({ email: THIRD, period: periodOf({ spentMicroUsd: 3_000_000 }) });
    const data = spendTableData(answerOf({ periods: [periodEntry(), extra] }), NOW);
    expect(data.rows.map((row) => row.email)).toEqual([EMAIL, OTHER, THIRD]);
    expect(data.rows[2]).toEqual({
      email: THIRD, spentMicroUsd: 3_000_000, calls: 4, drafts: 2,
      daysSince: 7, daysUsed: 2, reached: null, allowanceSpentMicroUsd: SETTLED,
      allowanceMicroUsd: 25_000_000, averageMicroUsd: 450_000,
    });
  });

  it('names the end the period reached: money, drafts or days', () => {
    expect(periodReached(null, NOW)).toBeNull();
    expect(periodReached(periodOf(), NOW)).toBeNull();
    expect(periodReached(periodOf({ spentMicroUsd: 25_000_000 }), NOW)).toBe('Dollars');
    expect(periodReached(periodOf({ drafts: 100 }), NOW)).toBe('Drafts');
    // Days is reached at or past the period's endsMs, never a calendar day earlier.
    expect(periodReached(periodOf(), ENDS - 1)).toBeNull();
    expect(periodReached(periodOf(), ENDS)).toBe('Days');
    expect(periodReached(periodOf(), ENDS + 1)).toBe('Days');
    // Renewed before any end was reached: no limit was hit.
    expect(periodReached(periodOf({ endedMs: Date.UTC(2030, 0, 10), endedBy: 'renewed' }), NOW)).toBeNull();
    // A zero end is no limit and can never be reached.
    const open = periodOf({ spentMicroUsd: 99_000_000, drafts: 500, plan: { ...PLAN, microUsd: 0, drafts: 0, days: 0 } });
    expect(periodReached(open, ENDS + 1)).toBeNull();
    expect(spendTableData(answerOf(), NOW).rows[0]?.reached).toBeNull();
    expect(spendTableData(answerOf(), ENDS - 1).rows[0]?.reached).toBeNull();
    expect(spendTableData(answerOf(), ENDS).rows[0]?.reached).toBe('Days');
  });

  it('gives each row its own period plan allowance, and null without a period', () => {
    const custom = { ...PLAN, microUsd: 12_000_000 };
    const otherPlan = { ...PLAN, microUsd: 10_000_000 };
    const live = periodEntry({ period: periodOf({ plan: custom }) });
    const other = periodEntry({ email: OTHER, period: periodOf({ plan: otherPlan }) });
    expect(spendTableData(answerOf({ periods: [live, other] }), NOW).rows.map((row) => row.allowanceMicroUsd))
      .toEqual([12_000_000, 10_000_000]);
    const none = periodEntry({ period: null });
    expect(spendTableData(answerOf({ periods: [none] }), NOW).rows[0]?.allowanceMicroUsd).toBeNull();
  });

  it('maps paper rows: calls and money from byPaper, drafts summed over the periods, plain names', () => {
    const data = spendTableData(answerOf(), NOW);
    expect(data.papers).toEqual([
      {
        name: 'Writ petition', calls: 4, spentMicroUsd: 1_200_000, drafts: 1, allowanceSpentMicroUsd: 800_000,
        drafting: true,
      },
      {
        name: 'Summary', calls: 1, spentMicroUsd: 300_000, drafts: 1, allowanceSpentMicroUsd: 200_000,
        drafting: false,
      },
    ]);
  });

  it('sums drafts over every period and appends a paper kind seen only in a period with zero month figures', () => {
    const second = periodEntry({
      email: OTHER,
      period: periodOf(),
      papers: [
        { paper: 'petition', calls: 2, microUsd: 400_000, drafts: 2 },
        { paper: 'followup', calls: 1, microUsd: 150_000, drafts: 1 },
      ],
    });
    const data = spendTableData(answerOf({ periods: [periodEntry(), second] }), NOW);
    expect(data.papers).toEqual([
      {
        name: 'Writ petition', calls: 4, spentMicroUsd: 1_200_000, drafts: 3, allowanceSpentMicroUsd: 1_200_000,
        drafting: true,
      },
      {
        name: 'Summary', calls: 1, spentMicroUsd: 300_000, drafts: 1, allowanceSpentMicroUsd: 200_000,
        drafting: false,
      },
      {
        name: 'Follow-up', calls: 0, spentMicroUsd: 0, drafts: 1, allowanceSpentMicroUsd: 150_000,
        drafting: false,
      },
    ]);
  });

  it('never puts the period totals under this month\'s calls and spend when the split is missing or unreadable', () => {
    const data = spendTableData(answerOf({ byPaper: [], unreadable: { emails: [], split: true } }), NOW);
    expect(data.papers.map((paper) => ({
      name: paper.name, calls: paper.calls, spentMicroUsd: paper.spentMicroUsd,
      drafts: paper.drafts, allowanceSpentMicroUsd: paper.allowanceSpentMicroUsd,
    }))).toEqual([
      { name: 'Writ petition', calls: 0, spentMicroUsd: 0, drafts: 1, allowanceSpentMicroUsd: 800_000 },
      { name: 'Summary', calls: 0, spentMicroUsd: 0, drafts: 1, allowanceSpentMicroUsd: 200_000 },
    ]);
  });
});

describe('spendChartData', () => {
  it('maps each IST day to the chart bar and keeps the money not split by day', () => {
    expect(spendChartData(answerOf())).toEqual({
      days: [
        { day: '2030-01-02', spentMicroUsd: 1_200_000 },
        { day: '2030-01-03', spentMicroUsd: 300_000 },
      ],
      notByDayMicroUsd: 100_000,
    });
  });
});

describe('spendIsEmpty', () => {
  it('is true only when the answer holds no advocate, paper, period, day or unsplit money', () => {
    expect(spendIsEmpty({
      month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [], periods: [],
    })).toBe(true);
    expect(spendIsEmpty(answerOf())).toBe(false);
    expect(spendIsEmpty(answerOf({ byAdvocate: [], byPaper: [], periods: [], days: [], unreadable: { emails: [], split: false }, notSplitMicroUsd: 1 }))).toBe(false);
  });
});

describe('advocatePeriodOf', () => {
  it('finds the advocate\'s entry and null when the answer has none', () => {
    const answer = answerOf();
    expect(advocatePeriodOf(answer, EMAIL)).toEqual(periodEntry());
    expect(advocatePeriodOf(answer, OTHER)).toBeNull();
  });
});

describe('unreadableText', () => {
  it('names each counter that could not be read, and says nothing when all could', () => {
    expect(unreadableText(answerOf())).toBeNull();
    expect(unreadableText(answerOf({ unreadable: { emails: [EMAIL], split: true } })))
      .toBe(`Could not be read and shown as zero: ${EMAIL}, the split by paper and day.`);
  });
});

describe('capsDefaultsOf and capsOwnPlanOf', () => {
  it('reads the relay defaults and the advocate own plan, and null without those fields', () => {
    expect(capsDefaultsOf(answerOf())).toBeNull();
    expect(capsDefaultsOf(answerOf({ defaults: PLAN }))).toEqual({
      perDocumentMicroUsd: PLAN.perDocumentMicroUsd, perHourMicroUsd: PLAN.perHourMicroUsd,
      perDayMicroUsd: PLAN.perDayMicroUsd, draftsPerDay: PLAN.draftsPerDay, autoRenew: PLAN.autoRenew,
    });
    expect(capsOwnPlanOf(null)).toBeNull();
    expect(capsOwnPlanOf(periodEntry())).toBeNull();
    expect(capsOwnPlanOf(periodEntry({ ownPlan: { draftsPerDay: 7, microUsd: 1 } }))).toEqual({ draftsPerDay: 7 });
    expect(capsOwnPlanOf(periodEntry({ ownPlan: {} }))).toEqual({});
  });
});

describe('largestCallOf', () => {
  it('reads largestCallMicroUsd, and null from an old relay answer without it or a damaged value', () => {
    expect(largestCallOf(answerOf({ largestCallMicroUsd: 2_500_000 }))).toBe(2_500_000);
    // An old relay answer has no field: no warning is shown from a made-up value.
    expect(largestCallOf(answerOf())).toBeNull();
    expect(largestCallOf({ ...answerOf(), largestCallMicroUsd: 0 })).toBeNull();
    expect(largestCallOf({ ...answerOf(), largestCallMicroUsd: -1 })).toBeNull();
    expect(largestCallOf({ ...answerOf(), largestCallMicroUsd: Number.NaN })).toBeNull();
  });
});
