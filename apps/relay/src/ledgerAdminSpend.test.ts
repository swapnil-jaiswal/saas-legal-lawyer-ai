// PLAN3 3a, piece A7: the admin Spending read (ledgerAdminSpend.ts) and its 'spend' read op in ledgerAdminLater.ts.
// Piece A1 (ledgerPeriod.ts) and A2 (ledgerSpendBy.ts) are built by others: the agreed signatures are stood in for
// here (plain reads of the documented keys), and go away when those pieces land.
import { describe, expect, it, vi } from 'vitest'
import type { PeriodRecord, PeriodPlan } from '@arzi/core/period'
import { daysSince } from '@arzi/core/periodFigures'
import type { AdminSessionClaim, AdvocateRef } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'

vi.mock('./ledgerSpendBy', () => ({
  spendByKey: (month: string, account: string) => `spendBy:${month}:${account}`,
  spendSplitKey: (month: string) => `spendSplit:${month}`,
  daysUsedKey: (month: string, account: string) => `daysUsed:${month}:${account}`,
  readSpendBy: (values: ReadonlyMap<string, unknown>, month: string, account: string) =>
    values.get(`spendBy:${month}:${account}`) ?? { microUsd: 0, settledMicroUsd: 0, calls: 0, papers: {}, outsideMicroUsd: 0 },
  readSpendSplit: (values: ReadonlyMap<string, unknown>, month: string) => values.get(`spendSplit:${month}`) ?? null,
}))
vi.mock('./ledgerPeriod', () => ({
  periodKey: (account: string) => `period:${account}`,
  periodHistKey: (account: string, n: number) => `periodHist:${account}:${n}`,
  periodPlanKey: (account: string) => `periodPlan:${account}`,
  readPeriod: (values: ReadonlyMap<string, unknown>, account: string) => values.get(`period:${account}`) ?? null,
}))

import { readSpend, spendReadKeys, type SpendRead } from './ledgerAdminSpend'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'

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
      `spendBy:${MONTH}:sub-1`, 'period:sub-1', `spendBy:${MONTH}:sub-2`, 'period:sub-2',
    ])
    // The same account mentioned twice reads its keys once.
    const twice = spendReadKeys({ month: MONTH, advocates: [ADVOCATES[0]!, ADVOCATES[0]!], nowMs: NOW })
    expect(twice).toHaveLength(5)
  })

  it('100 advocates: 3 + 2 x 100 keys, all invented and distinct', () => {
    const many: AdvocateRef[] = Array.from({ length: 100 }, (_, i) => refOf('adv' + i + '@' + 'example.com', 'sub-' + i))
    const keys = spendReadKeys({ month: MONTH, advocates: many, nowMs: NOW })
    expect(keys).toHaveLength(3 + 2 * 100)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toContain('period:sub-99')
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
    expect(a1.period).toEqual({
      n: 1, startMs: Date.UTC(2030, 0, 2), endsMs: Date.UTC(2030, 0, 2) + 30 * 86_400_000, enforced: false,
      plan: PLAN, spentMicroUsd: 600, settledMicroUsd: 550, calls: 3, drafts: 5, usedDays: 3,
      endedMs: null, endedBy: null,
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

  it('nothing stored: zeros, null fromMs and empty lists (never a throw)', () => {
    const out = readSpend(new Map(), { month: MONTH, advocates: ADVOCATES, nowMs: NOW })
    expect(out.fromMs).toBeNull()
    expect(out.byPaper).toEqual([])
    expect(out.days).toEqual([])
    expect(out.notSplitMicroUsd).toBe(0)
    expect(out.byAdvocate.map((row) => row.microUsd)).toEqual([0, 0, 0])
    expect(out.periods.every((row) => row.period === null)).toBe(true)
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
    // 1 gate key + 203 spend keys = 204 keys read in 3 groups, none above 100.
    expect(s.calls).toHaveLength(3)
    expect(s.calls.every((batch) => batch.length <= 100)).toBe(true)
    expect(s.calls.reduce((sum, batch) => sum + batch.length, 0)).toBe(204)
  })
})