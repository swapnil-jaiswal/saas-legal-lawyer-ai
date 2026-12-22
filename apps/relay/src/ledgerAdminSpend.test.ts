// PLAN3 3a, piece A7: the admin Spending read (ledgerAdminSpend.ts) and its 'spend' read op in ledgerAdminLater.ts.
// Real ledgerPeriod / ledgerSpendBy readers (the stand-ins of 3a are gone).
import { describe, expect, it } from 'vitest'
import type { AdminSpendResponse, PeriodRecord, PeriodPlan } from '@arzi/core/period'
import { parseAdminSpendResponse } from '@arzi/core/limits'
import { daysSince } from '@arzi/core/periodFigures'
import type { AdminSessionClaim, AdvocateRef } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'

import { readSpend, spendReadKeys, type SpendRead } from './ledgerAdminSpend'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { largestCallMicroUsdOf, smallestDraftCallMicroUsdOf } from './largestCall'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const MONTH_START = Date.UTC(2030, 0, 1)
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const A1 = 'a1' + '@' + 'example.com'
const A2 = 'a2' + '@' + 'example.com'
const NEW = 'new' + '@' + 'example.com'
const refOf = (email: string, account: string | null, allowed = true): AdvocateRef =>
  ({ email, account, allowed, bound: account !== null })
const ADVOCATES: AdvocateRef[] = [
  refOf('a1' + '@' + 'example.com', 'sub-1'),
  refOf('a2' + '@' + 'example.com', 'sub-2'),
  refOf('new' + '@' + 'example.com', null, false),
]
const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
  perDayMicroUsd: 6_000_000, draftsPerDay: 10, autoRenew: false,
}
const periodOf = (over: Partial<PeriodRecord> = {}): PeriodRecord => ({
  v: 1, n: 1, startMs: Date.UTC(2030, 0, 2), enforced: false, plan: PLAN,
  reservedMicroUsd: 50, settledMicroUsd: 550, calls: 3, drafts: 5,
  draftIds: ['matter-1'], open: {}, docs: { 'matter-1': 100 },
  hour: { startMs: NOW - 3_600_000, microUsd: 0 }, day: { day: '2030-01-15', microUsd: 0, drafts: 0 },
  papers: {
    petition: { calls: 2, microUsd: 300, drafts: 4 },
    summary: { calls: 1, microUsd: 100, drafts: 0 },
    review: { calls: 1, microUsd: 50, drafts: 0 },
  },
  usedDays: 3, lastUsedDay: '2030-01-15', endedMs: null, endedBy: null,
  ...over,
})

function seed(): Map<string, unknown> {
  return new Map<string, unknown>([
    [`spend:${MONTH}`, 900],
    [`ikAccounts:${MONTH}`, { 'sub-1': 40 }],
    [`spendSplit:${MONTH}`, {
      fromMs: Date.UTC(2030, 0, 5, 12, 0, 0),
      papers: { petition: { calls: 2, microUsd: 300 }, summary: { calls: 1, microUsd: 100 } },
      days: { '2030-01-12': 100, '2030-01-10': 300 },
    }],
    [`spendBy:${MONTH}:sub-1`, { microUsd: 600, settledMicroUsd: 550, calls: 3, papers: { petition: { calls: 2, microUsd: 300 } }, outsideMicroUsd: 0 }],
    [`spendBy:${MONTH}:sub-2`, { microUsd: 250, settledMicroUsd: 250, calls: 1, papers: {}, outsideMicroUsd: 250 }],
    ['period:sub-1', periodOf()],
  ])
}

describe('spendReadKeys', () => {
  it('names the month keys and only the bound accounts, without repeats', () => {
    const keys = spendReadKeys({ month: MONTH, advocates: ADVOCATES, nowMs: NOW })
    expect(keys).toEqual([
      `spend:${MONTH}`, `spendSplit:${MONTH}`, `ikAccounts:${MONTH}`,
      `spendBy:${MONTH}:sub-1`, 'period:sub-1', 'limitHits:sub-1', 'advPlan:sub-1',
      `spendBy:${MONTH}:sub-2`, 'period:sub-2', 'limitHits:sub-2', 'advPlan:sub-2',
    ])
    // The same account mentioned twice reads its keys once.
    const twice = spendReadKeys({ month: MONTH, advocates: [ADVOCATES[0]!, ADVOCATES[0]!], nowMs: NOW })
    expect(twice).toHaveLength(7)
  })

  it('100 advocates: 3 + 4 x 100 keys, all invented and distinct', () => {
    const many: AdvocateRef[] = Array.from({ length: 100 }, (_, i) => refOf('adv' + i + '@' + 'example.com', 'sub-' + i))
    const keys = spendReadKeys({ month: MONTH, advocates: many, nowMs: NOW })
    expect(keys).toHaveLength(3 + 4 * 100)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toContain('period:sub-99')
    expect(keys).toContain('limitHits:sub-0')
    expect(keys).toContain('advPlan:sub-99')
    expect(keys).toContain(`spendBy:${MONTH}:sub-0`)
  })
})

describe('readSpend', () => {
  it('reads the month by advocate, by paper and by day, with period and outside money', () => {
    const out = readSpend(seed(), { month: MONTH, advocates: ADVOCATES, nowMs: NOW })
    expect(out.month).toBe(MONTH)
    expect(out.fromMs).toBe(Date.UTC(2030, 0, 5, 12, 0, 0))
    expect(out.byAdvocate).toEqual([
      { email: A1, calls: 3, microUsd: 600, ikMicroUsd: 40 },
      { email: A2, calls: 1, microUsd: 250, ikMicroUsd: 0 },
      { email: NEW, calls: 0, microUsd: 0, ikMicroUsd: 0 },
    ])
    // Most money first, ties by paper name.
    expect(out.byPaper).toEqual([
      { paper: 'petition', calls: 2, microUsd: 300 },
      { paper: 'summary', calls: 1, microUsd: 100 },
    ])
    expect(out.notSplitMicroUsd).toBe(500)
    expect(out.days).toEqual([
      { day: '2030-01-10', microUsd: 300 },
      { day: '2030-01-12', microUsd: 100 },
    ])

    const a1 = out.periods[0]!
    expect(a1.email).toBe(A1)
    // Decision (admin-allowance-2, M2): the period view also carries the draft places held open by running calls
    // (here none), so the card's used-up line counts them with the drafts as the claim check does.
    expect(a1.period).toEqual({
      n: 1, startMs: Date.UTC(2030, 0, 2), endsMs: Date.UTC(2030, 0, 2) + 30 * 86_400_000, enforced: false,
      plan: PLAN, spentMicroUsd: 600, settledMicroUsd: 550, calls: 3, drafts: 5, usedDays: 3,
      endedMs: null, endedBy: null, renewedBy: null, own: [], openDrafts: 0,
    })
    expect(a1.outsideMicroUsd).toBe(0) // the period began this month and holds all 600
    // Average per draft counts draft papers only: petition 300 / 5 drafts.
    expect(a1.averagePerDraftMicroUsd).toBe(60)
    expect(a1.draftsPer25).toEqual({
      tooEarly: false, drafts: 5, value: Math.round((5 / 550) * 25_000_000 * 10) / 10,
    })
    expect(a1.daysSince).toBe(13)
    expect(a1.papers).toEqual([
      { paper: 'petition', calls: 2, microUsd: 300, drafts: 4 },
      { paper: 'summary', calls: 1, microUsd: 100, drafts: 0 },
      { paper: 'review', calls: 1, microUsd: 50, drafts: 0 },
    ])

    const a2 = out.periods[1]!
    expect(a2.period).toBeNull()
    expect(a2.outsideMicroUsd).toBe(250) // no period yet: all of this month is outside one
    expect(a2.averagePerDraftMicroUsd).toBeNull()
    expect(a2.draftsPer25).toEqual({ tooEarly: true, drafts: 0 })
    expect(a2.daysSince).toBe(daysSince(MONTH_START, NOW))
    expect(a2.papers).toEqual([])

    const fresh = out.periods[2]!
    expect(fresh).toEqual({
      email: NEW, period: null, outsideMicroUsd: 0, averagePerDraftMicroUsd: null,
      draftsPer25: { tooEarly: true, drafts: 0 }, daysSince: daysSince(MONTH_START, NOW), papers: [],
    })
  })

  it('outside money is read from spendBy directly, never by subtracting this period', () => {
    const values = new Map<string, unknown>([
      [`spend:${MONTH}`, 200], [`ikAccounts:${MONTH}`, {}],
      [`spendBy:${MONTH}:sub-1`, { microUsd: 200, settledMicroUsd: 200, calls: 2, papers: {}, outsideMicroUsd: 80 }],
      ['period:sub-1', periodOf({ startMs: Date.UTC(2030, 0, 10), reservedMicroUsd: 0, settledMicroUsd: 120, papers: {} })],
    ])
    const out = readSpend(values, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(out.fromMs).toBeNull()
    expect(out.byPaper).toEqual([])
    expect(out.days).toEqual([])
    expect(out.notSplitMicroUsd).toBe(200)
    expect(out.periods[0]!.outsideMicroUsd).toBe(80)

    // A period that began before this month does not change the stored outside figure either.
    values.set('period:sub-1', periodOf({ startMs: Date.UTC(2029, 11, 20), reservedMicroUsd: 0, settledMicroUsd: 900, papers: {} }))
    const older = readSpend(values, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(older.periods[0]!.outsideMicroUsd).toBe(80)
    expect(older.periods[0]!.daysSince).toBe(daysSince(Date.UTC(2029, 11, 20), NOW))
  })

  it('REV3A M1: $12 in period 1 and $3 in period 2 this month is $15 spent and $0 outside', () => {
    // Period 1 (started 20 Nov, 30 days) closed into history on the draft claim of 21 Dec; period 2 holds $3.
    const values = new Map<string, unknown>([
      [`spend:${MONTH}`, 15_000_000], [`ikAccounts:${MONTH}`, {}],
      [`spendBy:${MONTH}:sub-1`, { microUsd: 15_000_000, settledMicroUsd: 15_000_000, calls: 2, papers: {},
        outsideMicroUsd: 0 }],
      ['period:sub-1', periodOf({ n: 2, startMs: Date.UTC(2030, 0, 21), reservedMicroUsd: 0, settledMicroUsd: 3_000_000,
        papers: {} })],
    ])
    const out = readSpend(values, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(out.byAdvocate[0]!.microUsd).toBe(15_000_000)
    expect(out.periods[0]!.period?.n).toBe(2)
    expect(out.periods[0]!.period?.settledMicroUsd).toBe(3_000_000)
    expect(out.periods[0]!.outsideMicroUsd).toBe(0)
  })

  it('REV3A M1: a period that ended on drafts in mid-month leaves no money outside', () => {
    // Period 1 started 5 Dec with 2 drafts; the third draft rolled it into history on 12 Dec and period 2 holds $3.
    const values = new Map<string, unknown>([
      [`spend:${MONTH}`, 15_000_000], [`ikAccounts:${MONTH}`, {}],
      [`spendBy:${MONTH}:sub-1`, { microUsd: 15_000_000, settledMicroUsd: 15_000_000, calls: 3, papers: {},
        outsideMicroUsd: 0 }],
      ['period:sub-1', periodOf({ n: 2, startMs: Date.UTC(2030, 0, 12), reservedMicroUsd: 0, settledMicroUsd: 3_000_000,
        papers: {} })],
    ])
    const out = readSpend(values, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(out.periods[0]!.period?.settledMicroUsd).toBe(3_000_000)
    expect(out.periods[0]!.outsideMicroUsd).toBe(0)
  })

  it('REV3A M1: money of calls with no period is shown as outside beside the period total', () => {
    const values = new Map<string, unknown>([
      [`spend:${MONTH}`, 7_000_000], [`ikAccounts:${MONTH}`, {}],
      [`spendBy:${MONTH}:sub-1`, { microUsd: 7_000_000, settledMicroUsd: 7_000_000, calls: 3, papers: {},
        outsideMicroUsd: 2_000_000 }],
      ['period:sub-1', periodOf({ startMs: Date.UTC(2030, 0, 10), reservedMicroUsd: 0, settledMicroUsd: 5_000_000,
        papers: {} })],
    ])
    const out = readSpend(values, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(out.byAdvocate[0]!.microUsd).toBe(7_000_000)
    expect(out.periods[0]!.period?.settledMicroUsd).toBe(5_000_000)
    expect(out.periods[0]!.outsideMicroUsd).toBe(2_000_000)
  })

  it('a draftsPer value above Number.MAX_SAFE_INTEGER becomes the no-figure shape and the answer still parses', () => {
    // Decision: parseDraftsPer refuses a value above Number.MAX_SAFE_INTEGER and that refusal blanks the whole
    // Spending answer, so one damaged record (400,000,000 drafts, 1 micro-USD settled = 1e16) shows no figure for
    // that entry only and every other advocate's line and the answer itself stay intact.
    const values = seed()
    values.set('period:sub-1', periodOf({ drafts: 400_000_000, settledMicroUsd: 1, papers: { petition: { calls: 1, microUsd: 1, drafts: 400_000_000 } } }))
    values.set('period:sub-2', periodOf({ drafts: 6, settledMicroUsd: 1_000_000, papers: { petition: { calls: 2, microUsd: 1_000_000, drafts: 6 } } }))
    const out = readSpend(values, { month: MONTH, advocates: ADVOCATES, nowMs: NOW })
    expect(out.periods[0]!.draftsPer25).toEqual({ tooEarly: true, drafts: 400_000_000 })
    expect(out.periods[1]!.draftsPer25).toEqual({ tooEarly: false, drafts: 6, value: 150 })
    const parsed = parseAdminSpendResponse(out)
    expect(parsed).not.toBeNull()
    expect(parsed!.periods.map((entry) => entry.email)).toEqual([A1, A2, NEW])
    expect(parsed!.periods[0]!.draftsPer25).toEqual({ tooEarly: true, drafts: 400_000_000 })
    expect(parsed!.periods[1]!.draftsPer25).toEqual({ tooEarly: false, drafts: 6, value: 150 })
  })

  it('nothing stored: zeros, null fromMs and empty lists (never a throw)', () => {
    const out = readSpend(new Map(), { month: MONTH, advocates: ADVOCATES, nowMs: NOW })
    expect(out.fromMs).toBeNull()
    expect(out.byPaper).toEqual([])
    expect(out.days).toEqual([])
    expect(out.notSplitMicroUsd).toBe(0)
    expect(out.byAdvocate.map((row) => row.microUsd)).toEqual([0, 0, 0])
    expect(out.periods.every((row) => row.period === null)).toBe(true)
  })

  it('the period line carries renewedBy and the own plan fields of the advocate advPlan record', () => {
    const values = seed()
    values.set('period:sub-1', periodOf({ renewedBy: 'auto' }))
    values.set('advPlan:sub-1', { v: 1, drafts: 5, autoRenew: true })
    const out = readSpend(values, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(out.periods[0]!.period).toMatchObject({ renewedBy: 'auto', own: ['drafts', 'autoRenew'] })
    // A damaged advPlan names the advocate and leaves the own list empty; the period itself is shown.
    const damaged = seed()
    damaged.set('advPlan:sub-1', { v: 1, zqExtra: 1 })
    const bad = readSpend(damaged, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(bad.unreadable.emails).toEqual([A1])
    expect(bad.periods[0]!.period).toMatchObject({ n: 1, own: [] })
  })

  it('the spend answer carries the relay defaults and each advocate ownPlan, none when advPlan is damaged', () => {
    const values = seed()
    values.set('advPlan:sub-1', { v: 1, perDayMicroUsd: 9_000_000, autoRenew: true })
    const out = readSpend(values, {
      month: MONTH, advocates: ADVOCATES, nowMs: NOW, setting: { perDayMicroUsd: 9_000_000 },
    })
    // defaults = LIMITS_JSON draftPeriod over the built-in defaults (settings over built-in).
    expect(out.defaults).toMatchObject({ perDayMicroUsd: 9_000_000, draftsPerDay: 10, perDocumentMicroUsd: 3_000_000 })
    expect(out.periods[0]!.ownPlan).toEqual({ perDayMicroUsd: 9_000_000, autoRenew: true })
    expect(out.periods[1]!.ownPlan).toEqual({})
    // An unbound advocate has no advPlan record: no ownPlan.
    expect(out.periods[2]!.ownPlan).toBeUndefined()
    // Without a setting the defaults are the built-in ones.
    expect(readSpend(seed(), { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW }).defaults)
      .toMatchObject({ perDayMicroUsd: 6_000_000, draftsPerDay: 10 })

    const damaged = seed()
    damaged.set('advPlan:sub-1', { v: 1, zqExtra: 1 })
    const bad = readSpend(damaged, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(bad.unreadable.emails).toEqual([A1])
    expect(bad.periods[0]!.ownPlan).toBeUndefined()
    expect('ownPlan' in bad.periods[0]!).toBe(false)
    expect(bad.defaults).toBeDefined()
  })

  it('holds no matter id, document id or title', () => {
    const values = seed()
    const matterId = 'matter-7f3a-title-secret'
    const docId = 'doc-9d2c-title-secret'
    const title = 'Title of the private draft'
    values.set('period:sub-1', periodOf({
      draftIds: [matterId], open: { [matterId]: 1 }, docs: { [matterId]: 40 },
      papers: { petition: { calls: 1, microUsd: 10, drafts: 1 } },
    }))
    // Stored records may carry ids and text; the answer must never repeat them.
    values.set(`doc:${MONTH}:sub-1:${docId}`, { title, text: 'private client text' })
    const json = JSON.stringify(readSpend(values, { month: MONTH, advocates: ADVOCATES, nowMs: NOW }))
    for (const banned of [matterId, docId, title, 'private client text']) expect(json).not.toContain(banned)
  })

  it('limit hits of the listed advocates: newest first, dry flag kept, ruleOn from the read', () => {
    const values = seed()
    values.set('limitHits:sub-1', {
      paper_dollars: { n: 2, lastMs: NOW - 1000, dry: true },
      hour_dollars: { n: 1, lastMs: NOW + 5000, dry: false },
    })
    values.set('limitHits:sub-2', { day_drafts: { n: 4, lastMs: NOW, dry: true } })
    const off = readSpend(values, { month: MONTH, advocates: ADVOCATES, nowMs: NOW })
    expect(off.ruleOn).toBe(false)
    expect(off.limitHits).toEqual([
      { email: A1, limit: 'hour_dollars', count: 1, lastMs: NOW + 5000, dry: false },
      { email: A2, limit: 'day_drafts', count: 4, lastMs: NOW, dry: true },
      { email: A1, limit: 'paper_dollars', count: 2, lastMs: NOW - 1000, dry: true },
    ])
    const on = readSpend(values, { month: MONTH, advocates: ADVOCATES, nowMs: NOW, ruleOn: true })
    expect(on.ruleOn).toBe(true)
    expect(on.limitHits).toEqual(off.limitHits)
    // A stored limitHits of an advocate not listed is not read.
    const one = readSpend(values, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(one.limitHits?.every((row) => row.email === A1)).toBe(true)
    // Nothing stored: no rows at all.
    expect(readSpend(new Map(), { month: MONTH, advocates: ADVOCATES, nowMs: NOW }).limitHits).toEqual([])
  })

  it('a damaged limitHits names the advocate in unreadable and does not fail the answer', () => {
    const values = seed()
    values.set('limitHits:sub-1', 'damaged')
    values.set('limitHits:sub-2', { paper_dollars: { n: -1, lastMs: NOW, dry: false } })
    const out = readSpend(values, { month: MONTH, advocates: ADVOCATES, nowMs: NOW })
    expect(out.unreadable.emails).toEqual([A1, A2])
    expect(out.limitHits).toEqual([])
    expect(out.periods[0]!.period).not.toBeNull() // the rest of the answer is intact

    // A partly damaged record keeps its good rows and still names the advocate.
    const mixed = seed()
    mixed.set('limitHits:sub-1', {
      hour_dollars: { n: 1, lastMs: NOW, dry: false },
      not_a_limit: { n: 5, lastMs: NOW, dry: false },
    })
    const part = readSpend(mixed, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW })
    expect(part.unreadable.emails).toEqual([A1])
    expect(part.limitHits).toEqual([{ email: A1, limit: 'hour_dollars', count: 1, lastMs: NOW, dry: false }])

    // An empty record is not damaged.
    const empty = seed()
    empty.set('limitHits:sub-1', {})
    expect(readSpend(empty, { month: MONTH, advocates: [ADVOCATES[0]!], nowMs: NOW }).unreadable.emails).toEqual([])
  })
})

describe('the spend read through ledgerAdminLater', () => {
  function store(values: Map<string, unknown>) {
    const calls: string[][] = []
    const run = <O extends AdminLaterOp>(op: O): AdminLaterResults[O['op']] => {
      const read = (keys: string[]) => {
        for (let start = 0; start < keys.length; start += 100) {
          const batch = keys.slice(start, start + 100)
          calls.push(batch)
          expect(batch.length).toBeLessThanOrEqual(100)
        }
      }
      const firstKeys = [...new Set(adminLaterKeys(op))]
      read(firstKeys)
      const first = new Map<string, unknown>()
      for (const key of firstKeys) if (values.has(key)) first.set(key, values.get(key))
      const secondKeys = [...new Set(adminLaterKeys(op, first))].filter((key) => !firstKeys.includes(key))
      read(secondKeys)
      const all = new Map(first)
      for (const key of secondKeys) if (values.has(key)) all.set(key, values.get(key))
      const applied = applyAdminLaterOp(all, op)
      for (const [key, value] of applied.writes) if (value === null) values.delete(key); else values.set(key, value)
      return applied.result
    }
    return { run, calls }
  }

  const op = (read: SpendRead) => ({ op: 'adminLaterRead' as const, session, nowMs: NOW, read: { view: 'spend' as const, month: read.month, advocates: read.advocates } })

  it('adminLaterKeys names every spend key, and the op answers the same answer as readSpend', () => {
    const values = seed()
    const keys = adminLaterKeys(op({ month: MONTH, advocates: ADVOCATES, nowMs: NOW }))
    for (const key of spendReadKeys({ month: MONTH, advocates: ADVOCATES, nowMs: NOW })) expect(keys).toContain(key)
    const answer = store(values).run(op({ month: MONTH, advocates: ADVOCATES, nowMs: NOW }))
    expect(answer).toEqual({ ok: true, value: readSpend(seed(), { month: MONTH, advocates: ADVOCATES, nowMs: NOW }) })
  })

  it('100 advocates: all 100 come back, read in groups of at most 100 keys', () => {
    const many: AdvocateRef[] = Array.from({ length: 100 }, (_, i) => refOf('adv' + i + '@' + 'example.com', 'sub-' + i))
    const values = new Map<string, unknown>([[`spend:${MONTH}`, 0], [`spendSplit:${MONTH}`, {
      fromMs: Date.UTC(2030, 0, 1), papers: {}, days: {},
    }], [`ikAccounts:${MONTH}`, {}]])
    for (let i = 0; i < 100; i += 1) {
      values.set(`spendBy:${MONTH}:sub-${i}`, { microUsd: 100 + i, settledMicroUsd: 100 + i, calls: 1, papers: {}, outsideMicroUsd: 0 })
      if (i >= 50) values.set(`period:sub-${i}`, periodOf({ startMs: Date.UTC(2030, 0, 3), settledMicroUsd: 100 + i, reservedMicroUsd: 0 }))
    }
    values.set('limitHits:sub-0', { day_dollars: { n: 1, lastMs: NOW, dry: true } })
    const s = store(values)
    const answer = s.run(op({ month: MONTH, advocates: many, nowMs: NOW }))
    expect(answer.ok).toBe(true)
    const value = (answer as Extract<typeof answer, { ok: true }>).value as ReturnType<typeof readSpend>
    expect(value.byAdvocate).toHaveLength(100)
    expect(value.periods).toHaveLength(100)
    for (let i = 0; i < 100; i += 1) {
      expect(value.byAdvocate[i]).toEqual({ email: 'adv' + i + '@' + 'example.com', calls: 1, microUsd: 100 + i, ikMicroUsd: 0 })
      expect(value.periods[i]!.period === null).toBe(i < 50)
    }
    expect(value.limitHits).toEqual([
      { email: 'adv' + '0' + '@' + 'example.com', limit: 'day_dollars', count: 1, lastMs: NOW, dry: true },
    ])
    // 1 gate key + 403 spend keys = 404 keys read in 5 groups, none above 100.
    expect(s.calls).toHaveLength(5)
    expect(s.calls.every((batch) => batch.length <= 100)).toBe(true)
    expect(s.calls.reduce((sum, batch) => sum + batch.length, 0)).toBe(404)
  })

  it('the read carries the rule: setting.rule on gives ruleOn true, absent or off gives false', () => {
    const off = store(seed()).run(op({ month: MONTH, advocates: ADVOCATES, nowMs: NOW }))
    expect((off as Extract<typeof off, { ok: true }>).value as AdminSpendResponse).toMatchObject({ ruleOn: false })
    const withSetting = (setting: { rule?: 'off' | 'on' } | undefined) => ({
      op: 'adminLaterRead' as const, session, nowMs: NOW,
      read: { view: 'spend' as const, month: MONTH, advocates: ADVOCATES, ...(setting === undefined ? {} : { setting }) },
    })
    const on = store(seed()).run(withSetting({ rule: 'on' }))
    expect((on as Extract<typeof on, { ok: true }>).value as AdminSpendResponse).toMatchObject({ ruleOn: true })
    const offSet = store(seed()).run(withSetting({ rule: 'off' }))
    expect((offSet as Extract<typeof offSet, { ok: true }>).value as AdminSpendResponse).toMatchObject({ ruleOn: false })
  })

  it('the read carries smallestDraftCallMicroUsd when the route computed one, and leaves it out when absent or damaged', () => {
    const withSmallest = (smallestDraftCallMicroUsd?: number | null) => ({
      op: 'adminLaterRead' as const, session, nowMs: NOW,
      read: { view: 'spend' as const, month: MONTH, advocates: ADVOCATES,
        ...(smallestDraftCallMicroUsd === undefined ? {} : { smallestDraftCallMicroUsd }) },
    })
    const valueOf = (res: unknown): AdminSpendResponse => (res as { ok: true; value: AdminSpendResponse }).value
    expect(valueOf(store(seed()).run(withSmallest(42_000))).smallestDraftCallMicroUsd).toBe(42_000)
    expect('smallestDraftCallMicroUsd' in valueOf(store(seed()).run(withSmallest()))).toBe(false)
    expect('smallestDraftCallMicroUsd' in valueOf(store(seed()).run(withSmallest(null)))).toBe(false)
    expect('smallestDraftCallMicroUsd' in valueOf(store(seed()).run(withSmallest(0)))).toBe(false)
    expect('smallestDraftCallMicroUsd' in valueOf(store(seed()).run(withSmallest(-5)))).toBe(false)
    expect('smallestDraftCallMicroUsd' in readSpend(new Map(), { month: MONTH, advocates: [], nowMs: NOW })).toBe(false)
  })

  it('the read carries largestCallMicroUsd when the route computed one, and leaves it out when absent or damaged', () => {
    const withLargest = (largestCallMicroUsd?: number | null) => ({
      op: 'adminLaterRead' as const, session, nowMs: NOW,
      read: { view: 'spend' as const, month: MONTH, advocates: ADVOCATES,
        ...(largestCallMicroUsd === undefined ? {} : { largestCallMicroUsd }) },
    })
    const valueOf = (res: unknown): AdminSpendResponse => (res as { ok: true; value: AdminSpendResponse }).value
    expect(valueOf(store(seed()).run(withLargest(4_500_000))).largestCallMicroUsd).toBe(4_500_000)
    // An old caller leaves the field out; a null or damaged value is not sent on either (field absent, no warning).
    expect('largestCallMicroUsd' in valueOf(store(seed()).run(withLargest()))).toBe(false)
    expect('largestCallMicroUsd' in valueOf(store(seed()).run(withLargest(null)))).toBe(false)
    expect('largestCallMicroUsd' in valueOf(store(seed()).run(withLargest(0)))).toBe(false)
    expect('largestCallMicroUsd' in valueOf(store(seed()).run(withLargest(-5)))).toBe(false)
    expect('largestCallMicroUsd' in readSpend(new Map(), { month: MONTH, advocates: [], nowMs: NOW })).toBe(false)
  })
})

describe('smallestDraftCallMicroUsdOf: the smallest reserve a real draft claim can send', () => {
  const prices = {
    models: {
      'model-a': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
      'model-b': { inputUsdPerMTok: 1, outputUsdPerMTok: 4 },
    },
    ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 },
  }
  const config = {
    drafting: 'model-a', light: 'model-b', anthropicVersion: 'v-1', timeoutMs: 120000,
    messagesUrl: 'https://relay.invalid/v1/messages', maxInputTokens: { 'model-a': 200_000, 'model-b': 100_000 },
    outputMode: 'json_schema' as const,
  }
  it('takes the least configured use: envelope input at the smallest prompt output limit, cheapest model', () => {
    const input = { prices, config, models: null, promptOutputTokens: [4_000, 800] }
    // Light use: 1000 envelope tokens x 1 + 800 output tokens x 4 = 1_000 + 3_200. Largest stays the drafting use.
    expect(smallestDraftCallMicroUsdOf(input)).toBe(4_200)
    expect(largestCallMicroUsdOf(input)).toBe(440_000)
  })
  it('is null when prices, config or every usable output limit is missing, never using a made-up number', () => {
    expect(smallestDraftCallMicroUsdOf({ prices: null, config, models: null, promptOutputTokens: [800] })).toBeNull()
    expect(smallestDraftCallMicroUsdOf({ prices, config: null, models: null, promptOutputTokens: [800] })).toBeNull()
    expect(smallestDraftCallMicroUsdOf({ prices, config, models: null, promptOutputTokens: [] })).toBeNull()
    expect(smallestDraftCallMicroUsdOf({ prices, config, models: null, promptOutputTokens: [0, -1] })).toBeNull()
  })
  it('prices the envelope at the input ceiling when the ceiling is below it', () => {
    const small = { ...config, maxInputTokens: { 'model-a': 500, 'model-b': 500 } }
    // 500 input tokens x 1 + 800 output tokens x 4 = 500 + 3_200; model-b is the cheaper use.
    expect(smallestDraftCallMicroUsdOf({ prices, config: small, models: null, promptOutputTokens: [800] }))
      .toBe(3_700)
  })
})
