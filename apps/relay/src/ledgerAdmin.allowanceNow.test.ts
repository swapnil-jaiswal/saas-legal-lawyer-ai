// Admin overview when the drafting-allowance rule is on: the drafting label of "Blocked now" uses the same check a
// real draft uses (capCheck over the period, hour and day caps), never the old monthly drafts limit. Rule off keeps
// the old monthly limit. Invented numbers only.
import { describe, expect, it } from 'vitest';
import type { Limits } from '@arzi/core/types';
import type { DictationLimits } from '@arzi/core/apiDictation';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { PeriodPlan, PeriodRecord } from '@arzi/core/period';
import { planOf } from '@arzi/core/period';
import { indiaDay } from '@arzi/core/indiaTime';
import type { AdminOp, AdminRead, AdminResults, AdminSessionClaim } from './signaturesAdmin';
import { adminKeys, applyAdminOp } from './ledgerAdmin';

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0);
const MONTH = '2030-01';
const DAY = '2030-01-15';
const ACC = 'sub-1001';
const EMAIL = 'advocate@example.com';
const ADMIN_EMAIL = 'admin' + '@' + 'example.com';
const DAY_MS = 86_400_000;

const base: Omit<Limits, 'draftPeriod'> = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
};
const SETTING = {
  microUsd: 10_000_000, drafts: 10, days: 10,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 4_000_000,
  draftsPerDay: 5, autoRenew: false,
} as const;
const limitsOf = (rule: 'off' | 'on' = 'on'): Limits => ({ ...base, draftPeriod: { rule, ...SETTING } });
const PLAN: PeriodPlan = planOf(limitsOf().draftPeriod, {});

const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 };
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
};
const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true };

function periodic(over: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    v: 1, n: 1, startMs: NOW, enforced: true, plan: PLAN,
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 1, drafts: 0, draftIds: [], open: {}, docs: {},
    hour: { startMs: NOW, microUsd: 0 }, day: { day: indiaDay(NOW), microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 0, lastUsedDay: indiaDay(NOW), endedMs: null, endedBy: null,
    ...over,
  };
}

/** The stored month usage: `n` counted drafts this month, no reviews or IK spend. */
function seeded(rule: 'off' | 'on', period: PeriodRecord | null, monthlyDrafts: number): Map<string, unknown> {
  const values = new Map<string, unknown>();
  values.set(`usage:${MONTH}:${ACC}`, {
    month: MONTH,
    draftMatterIds: Array.from({ length: monthlyDrafts }, (_, i) => `matter-${i + 1}`),
    summaryReview: 0, ikSpendMicroUsd: 0, openClaims: {},
  });
  values.set(`spend:${MONTH}`, 0);
  values.set(`ikSpend:${MONTH}`, 0);
  if (period !== null) {
    values.set(`period:${ACC}`, period);
    values.set(`throttle:${ACC}`, {
      day: indiaDay(NOW), dayMicroUsd: 0, dayDrafts: 0, dayDraftIds: [], slots: [], dayMarks: {},
    });
  }
  return values;
}

function runRead(values: Map<string, unknown>, read: AdminRead): AdminResults['adminRead'] {
  const op: AdminOp = { op: 'adminRead', session, nowMs: NOW, read };
  const first = new Map<string, unknown>();
  for (const key of adminKeys(op)) if (values.has(key)) first.set(key, values.get(key));
  const seen = new Map(first);
  for (const key of adminKeys(op, first)) if (values.has(key)) seen.set(key, values.get(key));
  const outcome = applyAdminOp(seen, op) as { result: AdminResults['adminRead']; writes: Map<string, unknown> };
  return outcome.result;
}

function overview(rule: 'off' | 'on', period: PeriodRecord | null, monthlyDrafts: number) {
  const limits = limitsOf(rule);
  const values = seeded(rule, period, monthlyDrafts);
  const result = runRead(values, { view: 'overview', advocates: [advocate], month: MONTH, day: DAY, limits, dictationLimits });
  if (!result.ok) throw new Error('overview refused: ' + result.reason);
  return result.value as AdminOverviewResponse;
}

describe('admin overview drafting label with the allowance rule on', () => {
  it('reads the period, plan and throttle keys for the overview', () => {
    const op: AdminOp = {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'overview', advocates: [advocate], month: MONTH, day: DAY, limits: limitsOf('on'), dictationLimits },
    };
    const keys = adminKeys(op);
    expect(keys).toContain(`period:${ACC}`);
    expect(keys).toContain(`advPlan:${ACC}`);
    expect(keys).toContain(`throttle:${ACC}`);
  });

  it('rule on: one below every allowance cap is not blocked, even at the old monthly limit', () => {
    const nineIds = Array.from({ length: 9 }, (_, i) => `matter-${i + 1}`);
    const oneBelow = periodic({ drafts: 9, draftIds: nineIds, settledMicroUsd: SETTING.microUsd - 1 });
    expect(overview('on', oneBelow, 10).advocates[0]!.refusedBy.drafting).toBeNull();
  });

  it('rule on: at the draft cap is blocked, even below the old monthly limit', () => {
    const tenIds = Array.from({ length: 10 }, (_, i) => `matter-${i + 1}`);
    const atCap = periodic({ drafts: 10, draftIds: tenIds });
    expect(overview('on', atCap, 2).advocates[0]!.refusedBy.drafting).toBe('drafts');
  });

  it('rule on: at the dollar cap is blocked and one micro-dollar below is not', () => {
    expect(overview('on', periodic({ settledMicroUsd: SETTING.microUsd }), 2).advocates[0]!.refusedBy.drafting)
      .toBe('drafts');
    expect(overview('on', periodic({ settledMicroUsd: SETTING.microUsd - 1 }), 2).advocates[0]!.refusedBy.drafting)
      .toBeNull();
  });

  it('rule on: at the day cap is blocked and one millisecond before it is not', () => {
    const atDays = periodic({ startMs: NOW - SETTING.days * DAY_MS });
    const beforeDays = periodic({ startMs: NOW - SETTING.days * DAY_MS + 1 });
    expect(overview('on', atDays, 2).advocates[0]!.refusedBy.drafting).toBe('drafts');
    expect(overview('on', beforeDays, 2).advocates[0]!.refusedBy.drafting).toBeNull();
  });

  it('rule off: the old monthly limit decides, on both sides, and the period caps are ignored', () => {
    const tenIds = Array.from({ length: 10 }, (_, i) => `matter-${i + 1}`);
    const atCap = periodic({ drafts: 10, draftIds: tenIds, settledMicroUsd: SETTING.microUsd });
    expect(overview('off', atCap, 9).advocates[0]!.refusedBy.drafting).toBeNull();
    expect(overview('off', atCap, 10).advocates[0]!.refusedBy.drafting).toBe('drafts');
  });
});