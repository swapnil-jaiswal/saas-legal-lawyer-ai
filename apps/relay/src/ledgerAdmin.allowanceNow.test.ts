// Admin overview when the drafting-allowance rule is on: the drafting label of "Blocked now" uses the same check a
// real draft uses (capCheck over the period, hour and day caps), with the smallest reserve a real draft claim sends
// (smallestDraftCallMicroUsd). Rule off keeps the old monthly limit. Invented numbers only.
import { describe, expect, it } from 'vitest';
import type { Limits } from '@arzi/core/types';
import type { DictationLimits } from '@arzi/core/apiDictation';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type { PeriodPlan, PeriodRecord } from '@arzi/core/period';
import { planOf } from '@arzi/core/period';
import { indiaDay } from '@arzi/core/indiaTime';
import type { AdminOp, AdminRead, AdminResults, AdminSessionClaim } from './signaturesAdmin';
import type { LedgerOp } from './signatures';
import { adminKeys, applyAdminOp } from './ledgerAdmin';
import { applyLedgerOp } from './ledger';

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0);
const MONTH = '2030-01';
const DAY = '2030-01-15';
const ACC = 'sub-1001';
const ACC2 = 'sub-1002';
const EMAIL = 'advocate@example.com';
const EMAIL2 = 'advocate2' + '@' + 'example.com';
const ADMIN_EMAIL = 'admin' + '@' + 'example.com';
const DAY_MS = 86_400_000;
/** The smallest reserve a real draft claim can send in these tests (smallestDraftCallMicroUsd), never 1. */
const RESERVE = 1_000_000;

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
const limitsOf = (rule: 'off' | 'on' = 'on', over: Record<string, unknown> = {}): Limits =>
  ({ ...base, draftPeriod: { rule, ...SETTING, ...over } as Limits['draftPeriod'] });
const PLAN: PeriodPlan = planOf(limitsOf().draftPeriod, {});

const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 };
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
};
const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true };
const advocate2 = { email: EMAIL2, account: ACC2, allowed: true, bound: true };

function periodic(over: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    v: 1, n: 1, startMs: NOW, enforced: true, plan: PLAN,
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 1, drafts: 0, draftIds: [], open: {}, docs: {},
    hour: { startMs: NOW, microUsd: 0 }, day: { day: indiaDay(NOW), microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 0, lastUsedDay: indiaDay(NOW), endedMs: null, endedBy: null,
    ...over,
  };
}

function throttleOf(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { day: indiaDay(NOW), dayMicroUsd: 0, dayDrafts: 0, dayDraftIds: [], slots: [], dayMarks: {}, ...over };
}

/** The stored month usage: `n` counted drafts this month, no reviews or IK spend. */
function seeded(period: PeriodRecord | null, monthlyDrafts: number, account = ACC): Map<string, unknown> {
  const values = new Map<string, unknown>();
  values.set(`usage:${MONTH}:${account}`, {
    month: MONTH,
    draftMatterIds: Array.from({ length: monthlyDrafts }, (_, i) => `matter-${i + 1}`),
    summaryReview: 0, ikSpendMicroUsd: 0, openClaims: {},
  });
  values.set(`spend:${MONTH}`, 0);
  values.set(`ikSpend:${MONTH}`, 0);
  if (period !== null) {
    values.set(`period:${account}`, period);
    values.set(`throttle:${account}`, throttleOf());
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

function overviewOf(values: Map<string, unknown>, rule: 'off' | 'on' = 'on', advocates = [advocate],
  limits = limitsOf(rule), smallestDraftCall: number | null = RESERVE): AdminOverviewResponse {
  const result = runRead(values, {
    view: 'overview', advocates, month: MONTH, day: DAY, limits, dictationLimits, smallestDraftCallMicroUsd: smallestDraftCall,
  });
  if (!result.ok) throw new Error('overview refused: ' + result.reason);
  return result.value as AdminOverviewResponse;
}

function overview(rule: 'off' | 'on', period: PeriodRecord | null, monthlyDrafts: number) {
  return overviewOf(seeded(period, monthlyDrafts), rule);
}

/** One real draft claim on `matterId` with the same reserve the admin check uses, on the same ledger values. */
function claimResult(values: Map<string, unknown>, matterId: string, limits = limitsOf('on'), max = RESERVE) {
  const op: LedgerOp = {
    op: 'claim', account: ACC, month: MONTH,
    need: { kind: 'draft', matterId, maxCostMicroUsd: max, paper: 'petition' },
    limits, reservationId: 'res-1', nowMs: NOW,
  };
  return applyLedgerOp(values, op).result as { ok: boolean; reason?: string; stop?: { limit?: string } };
}

const rowOf = (answer: AdminOverviewResponse, index = 0): AdvocateRow => answer.advocates[index] as AdvocateRow;

describe('admin overview drafting label with the allowance rule on', () => {
  it('reads the period, plan and throttle keys only in the second pass, when no earlier check decides', () => {
    const read: AdminRead = { view: 'overview', advocates: [advocate], month: MONTH, day: DAY, limits: limitsOf('on'), dictationLimits };
    const op: AdminOp = { op: 'adminRead', session, nowMs: NOW, read };
    // Decision (admin-allowance-2, H3): the allowance keys are read only when no earlier check (allowed, paused,
    // month ceiling) already answers, so no list of the first pass names them.
    expect(adminKeys(op)).not.toContain(`period:${ACC}`);
    const first = new Map<string, unknown>([['admin:pause', { drafting: false, ik: false, dictation: false }], [`spend:${MONTH}`, 0]]);
    const second = adminKeys(op, first);
    expect(second).toContain(`period:${ACC}`);
    expect(second).toContain(`advPlan:${ACC}`);
    expect(second).toContain(`throttle:${ACC}`);
  });

  it('paused, not allowed or at the month ceiling: the allowance keys are not named at all', () => {
    const limits = limitsOf('on');
    const read: AdminRead = { view: 'overview', advocates: [advocate], month: MONTH, day: DAY, limits, dictationLimits };
    const op: AdminOp = { op: 'adminRead', session, nowMs: NOW, read };
    const paused = new Map<string, unknown>([
      ['admin:pause', { drafting: true, ik: false, dictation: false }], [`spend:${MONTH}`, 0]]);
    expect(adminKeys(op, paused)).not.toContain(`period:${ACC}`);
    const overCeiling = new Map<string, unknown>([
      ['admin:pause', { drafting: false, ik: false, dictation: false }], [`spend:${MONTH}`, base.modelSpendCeilingMicroUsd]]);
    expect(adminKeys(op, overCeiling)).not.toContain(`period:${ACC}`);
    const notAllowed = { ...read, advocates: [{ ...advocate, allowed: false }] };
    const opNotAllowed: AdminOp = { op: 'adminRead', session, nowMs: NOW, read: notAllowed };
    expect(adminKeys(opNotAllowed, paused)).not.toContain(`period:${ACC}`);
  });

  it('rule on: one below the period dollar cap by less than a draft reserve is blocked, as the claim is', () => {
    const nineIds = Array.from({ length: 9 }, (_, i) => `matter-${i + 1}`);
    const oneBelow = periodic({ drafts: 9, draftIds: nineIds, settledMicroUsd: SETTING.microUsd - 1 });
    expect(overview('on', oneBelow, 10).advocates[0]!.refusedBy.drafting).toBe('drafts');
  });

  it('rule on: at the draft cap is blocked, even below the old monthly limit', () => {
    const tenIds = Array.from({ length: 10 }, (_, i) => `matter-${i + 1}`);
    const atCap = periodic({ drafts: 10, draftIds: tenIds });
    expect(overview('on', atCap, 2).advocates[0]!.refusedBy.drafting).toBe('drafts');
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

describe('H1: the drafting label uses the smallest reserve a real draft claim sends', () => {
  /** Both answers for one state: the admin label and a real draft claim with the same reserve. */
  function both(period: PeriodRecord, throttle: Record<string, unknown>, limits: Limits, matterId = 'matter-new') {
    const values = seeded(period, 2);
    values.set(`throttle:${ACC}`, throttle);
    const answer = overviewOf(values, 'on', [advocate], limits, RESERVE);
    const label = rowOf(answer).refusedBy.drafting;
    const claim = claimResult(values, matterId, limits, RESERVE);
    return { label, claim, values };
  }

  it('period dollars: less than a reserve left, exactly one reserve below, at, above', () => {
    const limits = limitsOf('on');
    const cases = [
      ['less than a reserve left', limits, 'drafts', false, 'period_dollars', SETTING.microUsd - RESERVE + 1],
      ['exactly one reserve below', limits, null, true, null, SETTING.microUsd - RESERVE],
      ['at the cap', limits, 'drafts', false, 'period_dollars', SETTING.microUsd],
      ['above the cap', limits, 'drafts', false, 'period_dollars', SETTING.microUsd + 1],
    ] as const;
    for (const [name, lim, label, claimOk, stop, settled] of cases) {
      const { label: got, claim, values } = both(periodic({ settledMicroUsd: settled }), throttleOf(), lim);
      expect(got, name).toBe(label);
      expect(claim.ok, name).toBe(claimOk);
      if (!claimOk) expect(claim.stop?.limit, name).toBe(stop);
      // The admin label says the block is judged on the smallest draft only when it blocks on the allowance.
      const row = rowOf(overviewOf(values, 'on', [advocate], lim, RESERVE));
      expect(row.draftingSmallestDraft === true, name).toBe(label === 'drafts');
    }
  });

  it('day dollars: less than a reserve left, exactly one reserve below, at, above', () => {
    const limits = limitsOf('on', { perDayMicroUsd: 4_000_000 });
    const cases = [
      ['less than a reserve left', 'drafts', false, 4_000_000 - RESERVE + 1],
      ['exactly one reserve below', null, true, 4_000_000 - RESERVE],
      ['at the cap', 'drafts', false, 4_000_000],
      ['above the cap', 'drafts', false, 4_000_000 + 1],
    ] as const;
    for (const [name, label, claimOk, dayMicroUsd] of cases) {
      const { label: got, claim } = both(periodic(), throttleOf({ dayMicroUsd }), limits);
      expect(got, name).toBe(label);
      expect(claim.ok, name).toBe(claimOk);
      if (!claimOk) expect(claim.stop?.limit, name).toBe('day_dollars');
    }
  });

  it('hour dollars: less than a reserve left, exactly one reserve below, at, above', () => {
    const limits = limitsOf('on', { perHourMicroUsd: 2_000_000 });
    const cases = [
      ['less than a reserve left', 'drafts', false, 2_000_000 - RESERVE + 1],
      ['exactly one reserve below', null, true, 2_000_000 - RESERVE],
      ['at the cap', 'drafts', false, 2_000_000],
      ['above the cap', 'drafts', false, 2_000_000 + 1],
    ] as const;
    for (const [name, label, claimOk, microUsd] of cases) {
      const throttle = throttleOf({ slots: [{ atMs: NOW - 10 * 60_000, microUsd }] });
      const { label: got, claim } = both(periodic(), throttle, limits);
      expect(got, name).toBe(label);
      expect(claim.ok, name).toBe(claimOk);
      if (!claimOk) expect(claim.stop?.limit, name).toBe('hour_dollars');
    }
  });

  it('paper dollars: a cap below one reserve blocks on both sides, at it and above it pass on both sides', () => {
    const cases = [
      ['cap below one reserve', RESERVE - 1, 'drafts', false],
      ['cap exactly one reserve', RESERVE, null, true],
      ['cap above one reserve', RESERVE + 1, null, true],
      ['the review case: cap 100', 100, 'drafts', false],
    ] as const;
    for (const [name, perDocumentMicroUsd, label, claimOk] of cases) {
      const limits = limitsOf('on', { perDocumentMicroUsd });
      const { label: got, claim } = both(periodic(), throttleOf(), limits);
      expect(got, name).toBe(label);
      expect(claim.ok, name).toBe(claimOk);
      if (!claimOk) expect(claim.stop?.limit, name).toBe('paper_dollars');
    }
  });

  it('a read with no smallest draft reserve keeps the least-call check (used at the cap is blocked)', () => {
    const values = seeded(periodic({ settledMicroUsd: SETTING.microUsd }), 2);
    const answer = overviewOf(values, 'on', [advocate], limitsOf('on'), null);
    expect(rowOf(answer).refusedBy.drafting).toBe('drafts');
  });
});

describe('H2: a block only for new matters says so, and started matters still pass', () => {
  it('period draft cap reached: blocked for a new matter, the label says started matters continue, claim on a counted matter passes', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `matter-${i + 1}`);
    const values = seeded(periodic({ drafts: 10, draftIds: ids }), 2);
    const answer = overviewOf(values, 'on');
    const row = rowOf(answer);
    expect(row.refusedBy.drafting).toBe('drafts');
    expect(row.draftingNewMatterOnly).toBe(true);
    // A matter already counted in the period goes on: the same ledger values, the same reserve.
    expect(claimResult(values, 'matter-1').ok).toBe(true);
    expect(claimResult(values, 'matter-new').ok).toBe(false);
  });

  it('day draft cap reached: blocked for a new matter, the label says started matters continue, claim on a counted matter passes', () => {
    const limits = limitsOf('on', { draftsPerDay: 5 });
    const ids = ['matter-a', 'matter-b', 'matter-c', 'matter-d', 'matter-e'];
    const values = seeded(periodic(), 2);
    values.set(`throttle:${ACC}`, throttleOf({ dayDrafts: 5, dayDraftIds: ids }));
    const row = rowOf(overviewOf(values, 'on', [advocate], limits));
    expect(row.refusedBy.drafting).toBe('drafts');
    expect(row.draftingNewMatterOnly).toBe(true);
    expect(claimResult(values, 'matter-a', limits).ok).toBe(true);
    expect(claimResult(values, 'matter-new', limits).ok).toBe(false);
  });

  it('an open place counts as a draft: blocked, new-matter line shown, a claim on the open matter passes', () => {
    const values = seeded(periodic({ drafts: 9, open: { 'm-open': 1 } }), 2);
    const row = rowOf(overviewOf(values, 'on'));
    expect(row.refusedBy.drafting).toBe('drafts');
    expect(row.draftingNewMatterOnly).toBe(true);
    expect(claimResult(values, 'm-open').ok).toBe(true);
    expect(claimResult(values, 'matter-new').ok).toBe(false);
  });

  it('blocked for dollars too: the new-matter line is not shown, because a started matter is blocked as well', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `matter-${i + 1}`);
    const values = seeded(periodic({ drafts: 10, draftIds: ids, settledMicroUsd: SETTING.microUsd }), 2);
    const row = rowOf(overviewOf(values, 'on'));
    expect(row.refusedBy.drafting).toBe('drafts');
    expect(row.draftingNewMatterOnly).toBeUndefined();
  });
});

describe('H3: one damaged counting key affects only that advocate, and is never read after an earlier answer', () => {
  const damagedValues = (damage: (values: Map<string, unknown>) => void): Map<string, unknown> => {
    const values = seeded(periodic({ drafts: 1, draftIds: ['matter-1'] }), 2);
    // The second advocate's keys are healthy and not tiny-blocked.
    values.set(`usage:${MONTH}:${ACC2}`, {
      month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0, openClaims: {},
    });
    values.set(`period:${ACC2}`, periodic());
    values.set(`throttle:${ACC2}`, throttleOf());
    damage(values);
    return values;
  };

  it('a damaged period marks only that advocate unreadable, and the other advocate is read as usual', () => {
    const values = damagedValues((v) => { v.set(`period:${ACC}`, { broken: true }); });
    const answer = overviewOf(values, 'on', [advocate, advocate2]);
    const bad = rowOf(answer, 0);
    expect(bad.draftingUnreadable).toBe(true);
    expect(bad.refusedBy.drafting).toBeNull();
    const good = rowOf(answer, 1);
    expect(good.draftingUnreadable).toBeUndefined();
  });

  it('a damaged advPlan or a damaged throttle also marks only that advocate unreadable', () => {
    for (const damage of [
      (v: Map<string, unknown>) => v.set(`advPlan:${ACC}`, { v: 1, drafts: -1 }),
      (v: Map<string, unknown>) => v.set(`throttle:${ACC}`, { day: 'bad' }),
    ]) {
      const values = damagedValues(damage);
      const answer = overviewOf(values, 'on', [advocate, advocate2]);
      expect(rowOf(answer, 0).draftingUnreadable).toBe(true);
      expect(rowOf(answer, 1).draftingUnreadable).toBeUndefined();
    }
  });

  it('paused: a damaged period is not read, the row says paused and the claim says service_paused without a throw', () => {
    const values = damagedValues((v) => {
      v.set(`period:${ACC}`, { broken: true });
      v.set('admin:pause', { drafting: true, ik: false, dictation: false });
    });
    const answer = overviewOf(values, 'on');
    const row = rowOf(answer);
    expect(row.refusedBy.drafting).toBe('paused');
    expect(row.draftingUnreadable).toBeUndefined();
    expect(claimResult(values, 'matter-new').ok).toBe(false);
    expect(claimResult(values, 'matter-new').reason).toBe('service_paused');
  });

  it('not allowed and over the month ceiling also answer before the damaged key is read', () => {
    const notAllowed = damagedValues((v) => { v.set(`period:${ACC}`, { broken: true }); });
    const rowA = rowOf(overviewOf(notAllowed, 'on', [{ ...advocate, allowed: false }]));
    expect(rowA.refusedBy.drafting).toBe('not_allowed');
    expect(rowA.draftingUnreadable).toBeUndefined();
    const over = damagedValues((v) => {
      v.set(`period:${ACC}`, { broken: true });
      v.set(`spend:${MONTH}`, base.modelSpendCeilingMicroUsd);
    });
    const rowB = rowOf(overviewOf(over, 'on'));
    expect(rowB.refusedBy.drafting).toBe('modelSpend');
    expect(rowB.draftingUnreadable).toBeUndefined();
  });
});

describe('M1: the bonus preview runs the allowance check under the rule on', () => {
  const previewOp = (values: Map<string, unknown>, kind: 'drafts' | 'summaryReview' | 'ikMicroUsd' | 'dictationSeconds' = 'drafts') => {
    const read: AdminRead = {
      view: 'preview', advocate, kind, amount: 1, month: MONTH, day: DAY,
      limits: limitsOf('on'), dictationLimits, smallestDraftCallMicroUsd: RESERVE,
    };
    const op: AdminOp = { op: 'adminRead', session, nowMs: NOW, read };
    const first = new Map<string, unknown>();
    for (const key of adminKeys(op)) if (values.has(key)) first.set(key, values.get(key));
    const seen = new Map(first);
    for (const key of adminKeys(op, first)) if (values.has(key)) seen.set(key, values.get(key));
    return { op, first, result: applyAdminOp(seen, op).result as AdminResults['adminRead'] };
  };

  it('a drafts bonus that cannot lift a period draft cap still warns refused by drafts', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `matter-${i + 1}`);
    const values = seeded(periodic({ drafts: 10, draftIds: ids }), 2);
    const { result } = previewOp(values);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.value as { refusedByAfter: unknown }).refusedByAfter).toBe('drafts');
  });

  it('the preview judges the smallest draft reserve on both sides of the cap, as a real claim does', () => {
    const cases = [
      // One micro less than the smallest reserve left: a drafts bonus cannot lift the cap, still refused.
      ['less than a reserve left', SETTING.microUsd - RESERVE + 1, 'drafts', false],
      ['exactly one reserve below', SETTING.microUsd - RESERVE, null, true],
      ['at the cap', SETTING.microUsd, 'drafts', false],
      ['above the cap', SETTING.microUsd + 1, 'drafts', false],
    ] as const;
    for (const [name, settledMicroUsd, refusedByAfter, claimOk] of cases) {
      const values = seeded(periodic({ settledMicroUsd }), 2);
      const { result } = previewOp(values);
      expect(result.ok, name).toBe(true);
      if (!result.ok) continue;
      expect((result.value as { refusedByAfter: unknown }).refusedByAfter, name).toBe(refusedByAfter);
      expect(claimResult(values, 'matter-new', limitsOf('on'), RESERVE).ok, name).toBe(claimOk);
    }
  });

  it('the preview key list carries the period, advPlan and throttle keys in its second pass', () => {
    const values = seeded(periodic(), 2);
    const { op, first } = previewOp(values);
    const keys = adminKeys(op, first);
    expect(keys).toContain(`period:${ACC}`);
    expect(keys).toContain(`advPlan:${ACC}`);
    expect(keys).toContain(`throttle:${ACC}`);
  });
});
