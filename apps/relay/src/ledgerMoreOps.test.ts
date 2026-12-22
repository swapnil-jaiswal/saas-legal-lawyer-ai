// PLAN3 3c, W6: the ledger ops of Request more (one open request, at most five a day) and the allowance read
// (share used, plan and end, room left, the stops reached now). Pure: values in, writes out, nowMs an argument.
import { describe, expect, it } from 'vitest'
import { indiaDay, nextIndiaMidnight } from '@arzi/core/indiaTime'
import type { Limits } from '@arzi/core/types'
import type { PeriodPlan, PeriodRecord } from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import { applyMoreOp, moreOpKeys } from './ledgerMoreOps'

const ACC = 'sub-0001'
const NOW = Date.UTC(2030, 0, 15, 6, 0, 0)
const DAY_MS = 86_400_000
const SECRET = 'the private words of the advocate'

const base: Omit<Limits, 'draftPeriod'> = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const SETTING = {
  microUsd: 10_000_000, drafts: 10, days: 10, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
  perDayMicroUsd: 4_000_000, draftsPerDay: 5, autoRenew: false,
} as const
const limitsOf = (rule: 'off' | 'on' = 'on'): Limits => ({ ...base, draftPeriod: { rule, ...SETTING } })
const PLAN: PeriodPlan = planOf(limitsOf().draftPeriod, {})

function period(over: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    v: 1, n: 1, startMs: NOW, enforced: true, plan: PLAN,
    reservedMicroUsd: 0, settledMicroUsd: 8_000_000, calls: 3, drafts: 4,
    draftIds: ['m1', 'm2', 'm3', 'm4'], open: {}, docs: {},
    hour: { startMs: NOW, microUsd: 0 }, day: { day: indiaDay(NOW), microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 2, lastUsedDay: indiaDay(NOW), endedMs: null, endedBy: null, ...over,
  }
}

/** Applies ops one after another to one values map, as the DO does across requests. */
function chain(initial: Map<string, unknown> = new Map()) {
  const values = new Map(initial)
  const run = (op: Parameters<typeof applyMoreOp>[1]) => {
    const out = applyMoreOp(values, op)
    for (const [key, value] of out.writes) values.set(key, value)
    return out
  }
  return { values, run }
}

const ask = (note: string, nowMs: number = NOW, limit: string | null = null) =>
  ({ op: 'request-more' as const, account: ACC, req: { limit, note }, nowMs })

describe('request-more op', () => {
  it('stores the cleaned request and counts the India day', () => {
    const out = applyMoreOp(new Map(), ask('  please raise it  ', NOW, 'day_dollars'))
    expect(out.result).toEqual({ ok: true, state: 'open', askedMs: NOW })
    expect(out.writes.get(`moreReq:${ACC}`)).toEqual({
      v: 1, askedMs: NOW, limit: 'day_dollars', note: 'please raise it', state: 'open',
    })
    expect(out.writes.get(`moreReqDay:${ACC}`)).toEqual({ v: 1, day: indiaDay(NOW), n: 1 })
    expect(moreOpKeys(ask('x', NOW))).toEqual([`moreReq:${ACC}`, `moreReqDay:${ACC}`])
  })

  it('a second request while one is open keeps askedMs and replaces the note and the limit', () => {
    const { run } = chain()
    run(ask('first note', NOW, 'day_dollars'))
    const second = run(ask('second note', NOW + 60_000, null))
    expect(second.result).toEqual({ ok: true, state: 'open', askedMs: NOW })
    expect(second.writes.get(`moreReq:${ACC}`)).toEqual({
      v: 1, askedMs: NOW, limit: null, note: 'second note', state: 'open',
    })
    expect((second.writes.get(`moreReqDay:${ACC}`) as { n: number }).n).toBe(2)
  })

  it('the same request again within ten seconds writes nothing and is not counted; at ten seconds it is', () => {
    const { values, run } = chain()
    run(ask('same note', NOW))
    const early = run(ask('same note', NOW + 9_999))
    expect(early.result).toEqual({ ok: true, state: 'open', askedMs: NOW, wrote: false })
    expect(early.writes.size).toBe(0)
    expect((values.get(`moreReqDay:${ACC}`) as { n: number }).n).toBe(1)
    const atTen = run(ask('same note', NOW + 10_000))
    expect(atTen.writes.size).toBe(2)
    expect((values.get(`moreReqDay:${ACC}`) as { n: number }).n).toBe(2)
  })

  it('at most five requests a day for one advocate; the sixth is rate_limited and writes nothing', () => {
    const { values, run } = chain()
    for (let i = 0; i < 5; i += 1) {
      const out = run(ask(`ask ${i + 1}`, NOW + i * 60_000))
      expect('ok' in out.result && out.result.ok, 'ask ' + String(i + 1)).toBe(true)
    }
    expect((values.get(`moreReqDay:${ACC}`) as { n: number }).n).toBe(5)
    const stored = values.get(`moreReq:${ACC}`)
    const sixth = run(ask('ask 6', NOW + 10 * 60_000))
    expect(sixth.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(sixth.writes.size).toBe(0)
    expect(values.get(`moreReq:${ACC}`)).toEqual(stored)
    expect((values.get(`moreReqDay:${ACC}`) as { n: number }).n).toBe(5)
    // The next India day starts at 1 again; the request is still open, so askedMs stays the first one.
    const tomorrow = NOW + DAY_MS
    const next = run(ask('ask 7', tomorrow))
    expect(next.result).toEqual({ ok: true, state: 'open', askedMs: NOW })
    expect(next.writes.get(`moreReqDay:${ACC}`)).toEqual({ v: 1, day: indiaDay(tomorrow), n: 1 })
  })

  it('a bad request is bad_request with no write, and the note is never in an error', () => {
    const tooLong = ask(`${SECRET} ${'x'.repeat(201)}`)
    const bad = applyMoreOp(new Map(), tooLong)
    expect(bad.result).toEqual({ ok: false, reason: 'bad_request' })
    expect(bad.writes.size).toBe(0)
    expect(JSON.stringify(bad)).not.toContain(SECRET)
    expect(applyMoreOp(new Map(), {
      op: 'request-more', account: ACC, req: { limit: null, note: 5 as unknown as string }, nowMs: NOW,
    }).result).toEqual({ ok: false, reason: 'bad_request' })
    expect(applyMoreOp(new Map(), { ...ask('x'), account: '' }).result).toEqual({ ok: false, reason: 'bad_request' })
    expect(applyMoreOp(new Map(), ask('x', -1)).result).toEqual({ ok: false, reason: 'bad_request' })
  })

  it('a damaged stored request throws an error that names the key only, never the note', () => {
    const values = new Map<string, unknown>([[`moreReq:${ACC}`, {
      v: 1, askedMs: NOW, limit: null, note: SECRET, state: 'open', extra: 1,
    }]])
    let thrown: unknown
    try {
      applyMoreOp(values, ask('new note', NOW + 60_000))
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(Error)
    expect(String(thrown)).toContain(`moreReq:${ACC}`)
    expect(String(thrown)).not.toContain(SECRET)
    expect(String(thrown)).not.toContain('new note')
  })
})

describe('allowance read op', () => {
  it('is a read: no writes, and without a period the share is zero and the room is the smallest dollar limit', () => {
    const op = { op: 'allowance' as const, account: ACC, limits: limitsOf(), nowMs: NOW }
    const out = applyMoreOp(new Map(), op)
    expect(out.writes.size).toBe(0)
    expect(out.result).toEqual({
      period: null, leftMicroUsd: 2_000_000, stops: [], pct: 0,
    })
    expect(moreOpKeys(op)).toEqual([`period:${ACC}`, `advPlan:${ACC}`, `throttle:${ACC}`])
  })

  it('the share is the highest used one, with its plan and end, the room left and no stop below a limit', () => {
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period()],
      [`throttle:${ACC}`, {
        day: indiaDay(NOW), dayMicroUsd: 2_000_000, dayDrafts: 2, dayDraftIds: ['a', 'b'],
        slots: [{ atMs: NOW - 600_000, microUsd: 900_000 }],
      }],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf(), nowMs: NOW })
    expect(out.writes.size).toBe(0)
    expect(out.result).toEqual({
      period: {
        n: 1, startMs: NOW, endsMs: NOW + 10 * DAY_MS, enforced: true, plan: PLAN,
        spentMicroUsd: 8_000_000, settledMicroUsd: 8_000_000, calls: 3, drafts: 4, openDrafts: 0, usedDays: 2,
        endedMs: null, endedBy: null,
      },
      leftMicroUsd: 1_100_000,
      stops: [],
      pct: 80,
    })
  })

  it('the advocate answer period carries exactly today keys: no renewedBy, no own, no new dollar field', () => {
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ renewedBy: 'auto' })],
      [`advPlan:${ACC}`, { v: 1, drafts: 7, autoRenew: true }],
      [`throttle:${ACC}`, {
        day: indiaDay(NOW), dayMicroUsd: 2_000_000, dayDrafts: 2, dayDraftIds: ['a', 'b'], slots: [],
      }],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf(), nowMs: NOW })
    const view = (out.result as unknown as { period: Record<string, unknown> }).period
    expect(Object.keys(view).sort()).toEqual([
      'calls', 'drafts', 'endedBy', 'endedMs', 'endsMs', 'enforced', 'n', 'openDrafts', 'plan', 'settledMicroUsd',
      'spentMicroUsd', 'startMs', 'usedDays',
    ])
    expect(view).toEqual({
      n: 1, startMs: NOW, endsMs: NOW + 10 * DAY_MS, enforced: true, plan: PLAN,
      spentMicroUsd: 8_000_000, settledMicroUsd: 8_000_000, calls: 3, drafts: 4, openDrafts: 0, usedDays: 2,
      endedMs: null, endedBy: null,
    })
    expect(view).not.toHaveProperty('own')
    expect(view).not.toHaveProperty('renewedBy')
  })

  it('each dollar and draft limit reached now is a stop; the last one carries its end', () => {
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ settledMicroUsd: 10_000_000 })],
      [`throttle:${ACC}`, {
        day: indiaDay(NOW), dayMicroUsd: 4_000_000, dayDrafts: 5, dayDraftIds: ['a', 'b', 'c', 'd', 'e'],
        slots: [{ atMs: NOW - 600_000, microUsd: 2_000_000 }],
      }],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf(), nowMs: NOW })
    const view = out.result as { stops: { limit: string; untilMs: number | null }[]; pct: number; leftMicroUsd: number }
    // L1: the one that ends last comes first (null lasts longest); M3: the draft-count stops are left out.
    expect(view.stops).toEqual([
      { limit: 'period_dollars', untilMs: null },
      { limit: 'day_dollars', untilMs: nextIndiaMidnight(NOW) },
      { limit: 'hour_dollars', untilMs: NOW - 600_000 + 3_600_000 },
    ])
    expect(view.pct).toBe(100)
    expect(view.leftMicroUsd).toBe(0)
  })

  it('L1: a hour stop and a day stop are ordered with the day stop (later end) first', () => {
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period()],
      [`throttle:${ACC}`, {
        day: indiaDay(NOW), dayMicroUsd: 4_000_000, dayDrafts: 0, dayDraftIds: [],
        slots: [{ atMs: NOW - 600_000, microUsd: 2_000_000 }],
      }],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf(), nowMs: NOW })
    const view = out.result as { stops: { limit: string; untilMs: number | null }[] }
    expect(view.stops).toEqual([
      { limit: 'day_dollars', untilMs: nextIndiaMidnight(NOW) },
      { limit: 'hour_dollars', untilMs: NOW - 600_000 + 3_600_000 },
    ])
  })

  it('H1: rule off names no stop, no share used and no money left figure', () => {
    // An old window that has run its 30 days (still in the current slot under rule off) and 80% spent.
    const old = period({ startMs: NOW - 40 * DAY_MS, settledMicroUsd: 8_000_000, drafts: 10 })
    const values = new Map<string, unknown>([
      [`period:${ACC}`, old],
      [`throttle:${ACC}`, {
        day: indiaDay(NOW), dayMicroUsd: 4_000_000, dayDrafts: 5, dayDraftIds: ['a', 'b', 'c', 'd', 'e'], slots: [],
      }],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf('off'), nowMs: NOW })
    const view = out.result as { period: { n: number } | null; stops: unknown[]; pct: number; leftMicroUsd: number | null }
    expect(view.stops).toEqual([])
    expect(view.pct).toBe(0)
    expect(view.leftMicroUsd).toBeNull()
    expect(view.period?.n).toBe(1)
  })

  it('finding 1: rule on names no period stop for an unenforced old 40-day window (the claim starts fresh)', () => {
    const old = period({
      enforced: false, startMs: NOW - 40 * DAY_MS, settledMicroUsd: 9_000_000, drafts: 9, draftIds: ['m1'],
    })
    const values = new Map<string, unknown>([[`period:${ACC}`, old]])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf('on'), nowMs: NOW })
    const view = out.result as {
      period: { n: number } | null; stops: { limit: string }[]; pct: number; leftMicroUsd: number | null
    }
    expect(view.stops).toEqual([])
    expect(view.pct).toBe(0)
    expect(view.leftMicroUsd).toBe(2_000_000)
    // A record not in force is shown as no period (the screens handle a null period).
    expect(view.period).toBeNull()
  })

  it('finding 1: rule on names no period stop for a removed period over its limit (it is not in force)', () => {
    const removed = period({
      enforced: true, startMs: NOW - 40 * DAY_MS, settledMicroUsd: 10_000_000,
      endedMs: NOW - DAY_MS, endedBy: 'removed',
    })
    const values = new Map<string, unknown>([[`period:${ACC}`, removed]])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf('on'), nowMs: NOW })
    const view = out.result as {
      period: { n: number } | null; stops: { limit: string }[]; pct: number; leftMicroUsd: number | null
    }
    expect(view.stops).toEqual([])
    expect(view.pct).toBe(0)
    expect(view.leftMicroUsd).toBe(2_000_000)
    expect(view.period).toBeNull()
  })

  it('finding 1: an enforced in-force period over its limit still shows its stop', () => {
    const over = period({ enforced: true, startMs: NOW - 11 * DAY_MS, settledMicroUsd: 10_000_000 })
    const values = new Map<string, unknown>([[`period:${ACC}`, over]])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf('on'), nowMs: NOW })
    const view = out.result as {
      period: { n: number } | null; stops: { limit: string; untilMs: number | null }[]; pct: number; leftMicroUsd: number | null
    }
    expect(view.stops.map((s) => s.limit)).toEqual(['period_dollars', 'period_days'])
    expect(view.pct).toBe(100)
    expect(view.leftMicroUsd).toBe(0)
    expect(view.period?.n).toBe(1)
  })

  it('rule on, autoRenew on: a window ended by days or dollars is not in force; the view shows the fresh full room', () => {
    const autoLimits: Limits = { ...limitsOf('on'), draftPeriod: { rule: 'on', ...SETTING, autoRenew: true } }
    const ended = [
      period({ enforced: true, startMs: NOW - 11 * DAY_MS, settledMicroUsd: 8_000_000 }), // days
      period({ enforced: true, settledMicroUsd: 10_000_000 }), // dollars
    ]
    for (const record of ended) {
      const out = applyMoreOp(new Map<string, unknown>([[`period:${ACC}`, record]]),
        { op: 'allowance', account: ACC, limits: autoLimits, nowMs: NOW })
      const view = out.result as {
        period: { n: number } | null; stops: unknown[]; pct: number; leftMicroUsd: number | null
      }
      // claimRuleOn renews into n + 1 with the in-force plan, so the read is the fresh plan's full room.
      expect(view.period).toBeNull()
      expect(view.stops).toEqual([])
      expect(view.pct).toBe(0)
      expect(view.leftMicroUsd).toBe(2_000_000)
    }
  })

  it('rule on, autoRenew on: a draft-count end keeps the stored period (the read has no matter)', () => {
    const autoLimits: Limits = { ...limitsOf('on'), draftPeriod: { rule: 'on', ...SETTING, autoRenew: true } }
    const draftsEnded = period({ enforced: true, drafts: 10, draftIds: ['m1'] })
    const out = applyMoreOp(new Map<string, unknown>([[`period:${ACC}`, draftsEnded]]),
      { op: 'allowance', account: ACC, limits: autoLimits, nowMs: NOW })
    const view = out.result as {
      period: { n: number } | null; stops: unknown[]; pct: number; leftMicroUsd: number | null
    }
    // claimRuleOn only renews a draft-count end on a new matter's draft claim; the read has no matter.
    expect(view.period?.n).toBe(1)
    expect(view.stops).toEqual([])
    expect(view.pct).toBe(0)
    expect(view.leftMicroUsd).toBe(2_000_000)
  })

  it('rule on, autoRenew off: a window ended by days still shows its period and its stop', () => {
    const old = period({ enforced: true, startMs: NOW - 11 * DAY_MS, settledMicroUsd: 9_000_000 })
    const out = applyMoreOp(new Map<string, unknown>([[`period:${ACC}`, old]]),
      { op: 'allowance', account: ACC, limits: limitsOf('on'), nowMs: NOW })
    const view = out.result as {
      period: { n: number } | null; stops: { limit: string; untilMs: number | null }[]; pct: number; leftMicroUsd: number | null
    }
    expect(view.period?.n).toBe(1)
    expect(view.stops).toEqual([{ limit: 'period_days', untilMs: null }])
    expect(view.pct).toBe(100)
    expect(view.leftMicroUsd).toBe(1_000_000)
  })

  it('rule off: nothing changes for an ended window or autoRenew (no stop, no share, raw period view)', () => {
    const old = period({ enforced: true, startMs: NOW - 11 * DAY_MS, settledMicroUsd: 9_000_000 })
    const offLimits: Limits = { ...limitsOf('off'), draftPeriod: { rule: 'off', ...SETTING, autoRenew: true } }
    const out = applyMoreOp(new Map<string, unknown>([[`period:${ACC}`, old]]),
      { op: 'allowance', account: ACC, limits: offLimits, nowMs: NOW })
    const view = out.result as {
      period: { n: number } | null; stops: unknown[]; pct: number; leftMicroUsd: number | null
    }
    expect(view.period?.n).toBe(1)
    expect(view.stops).toEqual([])
    expect(view.pct).toBe(0)
    expect(view.leftMicroUsd).toBeNull()
  })

  it('M3: rule on leaves out the draft-count stops, and the period_* stops while autoRenew is on', () => {
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ settledMicroUsd: 10_000_000, drafts: 10, draftIds: ['m1'] })],
      [`throttle:${ACC}`, {
        day: indiaDay(NOW), dayMicroUsd: 4_000_000, dayDrafts: 5, dayDraftIds: ['a', 'b', 'c', 'd', 'e'],
        slots: [{ atMs: NOW - 600_000, microUsd: 2_000_000 }],
      }],
    ])
    const on = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf('on'), nowMs: NOW })
    const onView = on.result as { stops: { limit: string }[] }
    expect(onView.stops.map((s) => s.limit)).toEqual(['period_dollars', 'day_dollars', 'hour_dollars'])

    const auto = applyMoreOp(values, {
      op: 'allowance', account: ACC, limits: { ...limitsOf('on'), draftPeriod: { rule: 'on', ...SETTING, autoRenew: true } },
      nowMs: NOW,
    })
    const autoView = auto.result as { stops: { limit: string }[] }
    // No period_* stop, no draft-count stop: only the day and hour dollar stops remain.
    expect(autoView.stops.map((s) => s.limit)).toEqual(['day_dollars', 'hour_dollars'])
  })

  it('autoRenew on: the share used leaves the period_* shares out, exactly as the stops do', () => {
    // Period complete on all three ends (dollars, drafts, days); day at a quarter, hour empty. Only the non-period
    // shares count toward the share used: nothing warns of a period limit that renews by itself.
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({
        startMs: NOW - 10 * DAY_MS, settledMicroUsd: 10_000_000, drafts: 10, draftIds: ['m1'],
      })],
      [`throttle:${ACC}`, {
        day: indiaDay(NOW), dayMicroUsd: 1_000_000, dayDrafts: 1, dayDraftIds: ['a'], slots: [],
      }],
    ])
    const autoLimits: Limits = { ...limitsOf('on'), draftPeriod: { rule: 'on', ...SETTING, autoRenew: true } }
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: autoLimits, nowMs: NOW })
    const view = out.result as { pct: number; stops: { limit: string }[] }
    expect(view.stops).toEqual([])
    expect(view.pct).toBe(25) // day dollars 1M of 4M only: the full period shares are left out
    // Without autoRenew the very same stored values raise the share to 100.
    const off = applyMoreOp(values, { op: 'allowance', account: ACC, limits: limitsOf('on'), nowMs: NOW })
    expect((off.result as { pct: number }).pct).toBe(100)
  })

  it('the advocate own plan (advPlan) sets the plan in force; a damaged period throws only under rule on', () => {
    const own = new Map<string, unknown>([
      [`advPlan:${ACC}`, { v: 1, draftsPerDay: 2 }],
      [`period:${ACC}`, period()],
      [`throttle:${ACC}`, {
        day: indiaDay(NOW), dayMicroUsd: 2_000_000, dayDrafts: 2, dayDraftIds: ['a', 'b'], slots: [],
      }],
    ])
    const withOwn = applyMoreOp(own, { op: 'allowance', account: ACC, limits: limitsOf(), nowMs: NOW })
    const view = withOwn.result as { pct: number; stops: { limit: string; untilMs: number | null }[] }
    expect(view.pct).toBe(100) // 2 drafts of the day of the own plan's 2
    // M3: the day_drafts stop is left out of the read (the claim still refuses a new draft).
    expect(view.stops.map((s) => s.limit)).not.toContain('day_drafts')

    const damaged = new Map<string, unknown>([[`period:${ACC}`, { v: 1 }]])
    expect(() => applyMoreOp(damaged, { op: 'allowance', account: ACC, limits: limitsOf('on'), nowMs: NOW })).toThrow()
    const off = applyMoreOp(damaged, { op: 'allowance', account: ACC, limits: limitsOf('off'), nowMs: NOW })
    expect((off.result as { period: unknown }).period).toBeNull()
    expect(off.writes.size).toBe(0)
  })

  it('a malformed op is a RangeError (the DO answers 400)', () => {
    expect(() => applyMoreOp(new Map(), { op: 'allowance', account: '', limits: limitsOf(), nowMs: NOW }))
      .toThrow(RangeError)
    expect(() => applyMoreOp(new Map(), { op: 'allowance', account: ACC, limits: limitsOf(), nowMs: -1 }))
      .toThrow(RangeError)
  })
})
