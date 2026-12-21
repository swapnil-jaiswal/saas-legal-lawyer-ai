// PR 3a, piece A4: a document call counts in the period, the month's spend split and the days used, in the SAME
// one set of writes as the old document ledger records. The counting steps (ledgerPeriod.ts, ledgerSpendBy.ts) are
// stood in for here: their own tests cover their arithmetic; this file checks what ledgerDoc.ts hands them, what it
// merges, and that a counting key can never stop or change a document claim, settle or release.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DocLedgerOp, DocReservation } from './signaturesReading'

const stand = vi.hoisted(() => ({
  periodOnClaim: vi.fn(),
  periodOnSettle: vi.fn(),
  periodOnRelease: vi.fn(),
  spendOnClaim: vi.fn(),
  spendOnSettle: vi.fn(),
  spendOnRelease: vi.fn(),
  markDayUsed: vi.fn(),
}))

vi.mock('./ledgerPeriod', () => ({
  periodOnClaim: stand.periodOnClaim,
  periodOnSettle: stand.periodOnSettle,
  periodOnRelease: stand.periodOnRelease,
}))

vi.mock('./ledgerSpendBy', () => ({
  spendOnClaim: stand.spendOnClaim,
  spendOnSettle: stand.spendOnSettle,
  spendOnRelease: stand.spendOnRelease,
  markDayUsed: stand.markDayUsed,
}))

import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'

const limits: Limits = { draftsPerMonth: 15, summaryReviewPerMonth: 5, pagesPerDocument: 150, followUpsPerDocument: 2,
  followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 1000, ikSpendCapMicroUsdPerAccount: 0 }
const A = 'sub-a'
const M = '2026-03'
const DOC = '11111111-2222-4333-8444-555555555555'
const NOW = 1_770_000_000_000
const LATER = NOW + 60_000
const usageKey = `usage:${M}:${A}`
const spendKey = `spend:${M}`
const docKey = `doc:${M}:${A}:${DOC}`

/** The small store the Durable Object is: read the keys the op names, apply, write the one map it returns. */
function store() {
  const data = new Map<string, unknown>()
  const run = (op: DocLedgerOp) => {
    const values = new Map<string, unknown>()
    for (const key of docLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const applied = applyDocLedgerOp(values, op)
    for (const [key, value] of applied.writes) if (value !== null) data.set(key, value)
    return { ...applied, values }
  }
  return { data, run }
}

const claimOp = (over: Record<string, unknown> = {}): DocLedgerOp => ({
  op: 'claimDoc', account: A, month: M, need: { docId: DOC, purpose: 'read', maxCostMicroUsd: 120 }, limits,
  reservationId: 'r1', nowMs: NOW, ...over,
} as unknown as DocLedgerOp)

const okReservation = (applied: ReturnType<ReturnType<typeof store>['run']>): DocReservation => {
  const result = applied.result as { ok: boolean; reservation?: DocReservation }
  if (!result.ok || result.reservation === undefined) throw new Error('expected ok')
  return result.reservation
}

beforeEach(() => {
  vi.clearAllMocks()
  stand.periodOnClaim.mockImplementation((_values: unknown, account: string) =>
    ({ n: 3, refusal: null, writes: new Map<string, unknown>([[`period:${account}`, { n: 3, tag: 'period' }]]) }))
  stand.spendOnClaim.mockImplementation((_values: unknown, account: string, month: string, paper: string,
    max: number) => new Map<string, unknown>([
    [`spendBy:${month}:${account}`, { microUsd: max, settledMicroUsd: 0, calls: 1, papers: { [paper]: { calls: 1, microUsd: max } } }],
    [`spendSplit:${month}`, { fromMs: 0, papers: { [paper]: { calls: 1, microUsd: max } }, days: {} }],
  ]))
  stand.periodOnSettle.mockImplementation((_values: unknown, res: { account: string }) =>
    new Map<string, unknown>([[`period:${res.account}`, { tag: 'settled' }]]))
  stand.spendOnSettle.mockImplementation((_values: unknown, account: string, month: string) =>
    new Map<string, unknown>([[`spendBy:${month}:${account}`, { tag: 'settledBy' }]]))
  stand.periodOnRelease.mockImplementation((_values: unknown, res: { account: string }) =>
    new Map<string, unknown>([[`period:${res.account}`, { tag: 'released' }]]))
  stand.spendOnRelease.mockImplementation((_values: unknown, account: string, month: string) =>
    new Map<string, unknown>([[`spendBy:${month}:${account}`, { tag: 'releasedBy' }]]))
  stand.markDayUsed.mockImplementation((_values: unknown, account: string, month: string, counter: string) =>
    new Map<string, unknown>([[`daysUsed:${month}:${account}`, { [counter]: { n: 1, last: '2026-03-01' } }]]))
})

describe('claimDoc: one set of writes holds the old records and the counting records', () => {
  it('writes usage, spend, the doc record, the doc reservation and the period and spend split together', () => {
    const s = store()
    const applied = s.run(claimOp())
    const keys = [...applied.writes.keys()]
    expect(keys).toEqual(expect.arrayContaining([usageKey, spendKey, docKey, 'docReservation:r1',
      `period:${A}`, `spendBy:${M}:${A}`, `spendSplit:${M}`]))
    expect(applied.writes.get(spendKey)).toBe(120)
    expect(applied.writes.get(docKey)).toMatchObject({ counted: true, open: 1 })
    expect(applied.writes.get(`period:${A}`)).toEqual({ n: 3, tag: 'period' })
    // The stored records all landed in the store, from that one map.
    expect(s.data.get(`period:${A}`)).toEqual({ n: 3, tag: 'period' })
    expect(s.data.get(`spendBy:${M}:${A}`)).toMatchObject({ microUsd: 120 })
  })

  it('hands the period step the account, the need with no matter (a document never starts a period) and the time', () => {
    const s = store()
    const applied = s.run(claimOp())
    expect(stand.periodOnClaim).toHaveBeenCalledTimes(1)
    const call = stand.periodOnClaim.mock.calls[0] as unknown[]
    expect(call[0]).toBe(applied.values)
    expect(call[1]).toBe(A)
    expect(call[2]).toEqual({ matterId: null, paper: 'reading', max: 120 })
    expect(call[3]).toBe(limits)
    expect(call[4]).toBe(NOW)
    expect(stand.spendOnClaim).toHaveBeenCalledWith(applied.values, A, M, 'reading', 120, true)
    expect(stand.periodOnSettle).not.toHaveBeenCalled()
    expect(stand.markDayUsed).not.toHaveBeenCalled()
  })

  it('names a follow-up as its own paper and takes a paper the route names', () => {
    const s = store()
    s.run(claimOp({ need: { docId: DOC, purpose: 'followup', maxCostMicroUsd: 50 } }))
    expect(stand.periodOnClaim.mock.calls[0]?.[2]).toEqual({ matterId: null, paper: 'followup', max: 50 })
    expect(stand.spendOnClaim).toHaveBeenCalledWith(expect.any(Map), A, M, 'followup', 50, true)
    s.run(claimOp({ need: { docId: DOC, purpose: 'read', maxCostMicroUsd: 60, paper: 'review' } }))
    expect(stand.periodOnClaim.mock.calls[1]?.[2]).toEqual({ matterId: null, paper: 'review', max: 60 })
    expect(stand.spendOnClaim).toHaveBeenLastCalledWith(expect.any(Map), A, M, 'review', 60, true)
  })

  it('puts the period number and the paper on the reservation and its stored record', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    expect(reservation).toMatchObject({ id: 'r1', account: A, month: M, microUsd: 120, docId: DOC, purpose: 'read',
      paper: 'reading', period: 3, atMs: NOW })
    expect(s.data.get('docReservation:r1')).toEqual({ ...reservation, state: 'reserved' })
  })

  it('leaves period off the reservation when the claim is outside a period, and spendBy counts it outside', () => {
    const s = store()
    stand.periodOnClaim.mockReturnValueOnce({ n: null, refusal: null, writes: new Map<string, unknown>() })
    const reservation = okReservation(s.run(claimOp()))
    expect(reservation.paper).toBe('reading')
    expect('period' in reservation).toBe(false)
    expect(stand.spendOnClaim).toHaveBeenCalledWith(expect.any(Map), A, M, 'reading', 120, false)
    // Its settle keeps counting outside (the stored reservation carries no period) and still moves no period.
    stand.spendOnSettle.mockClear()
    stand.periodOnSettle.mockClear()
    s.run({ op: 'settleDoc', reservation, actualMicroUsd: 70, nowMs: LATER } as unknown as DocLedgerOp)
    expect(stand.spendOnSettle).toHaveBeenCalledWith(expect.any(Map), A, M, 'reading', 120, 70, LATER, false)
  })

  it('a refusal writes nothing and never calls a counting step', () => {
    const s = store()
    const applied = s.run(claimOp({ limits: { ...limits, summaryReviewPerMonth: 0 } }))
    expect(applied.result).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    expect(applied.writes.size).toBe(0)
    expect(stand.periodOnClaim).not.toHaveBeenCalled()
    expect(stand.spendOnClaim).not.toHaveBeenCalled()
  })
})

describe('a counting key never stops or changes a document call (2b, COMMON3)', () => {
  it('a damaged period leaves the period alone and the claim goes on with every other write', () => {
    const s = store()
    stand.periodOnClaim.mockImplementationOnce(() => { throw new Error('unreadable(period:sub-a)') })
    const applied = s.run(claimOp())
    expect(applied.result).toMatchObject({ ok: true, countsNew: true })
    expect(applied.writes.has(`period:${A}`)).toBe(false)
    expect(applied.writes.get(docKey)).toMatchObject({ counted: true, open: 1 })
    expect(applied.writes.get(spendKey)).toBe(120)
    expect(applied.writes.get(usageKey)).toMatchObject({ summaryReview: 1 })
    expect(applied.writes.get(`spendBy:${M}:${A}`)).toMatchObject({ microUsd: 120 })
    const reservation = okReservation(applied)
    expect('period' in reservation).toBe(false)
  })

  it('a damaged spend split leaves that key alone and the period count still lands', () => {
    const s = store()
    stand.spendOnClaim.mockImplementationOnce(() => { throw new Error('unreadable(spendBy:2026-03:sub-a)') })
    const applied = s.run(claimOp())
    expect(applied.result).toMatchObject({ ok: true })
    expect(applied.writes.get(`period:${A}`)).toEqual({ n: 3, tag: 'period' })
    expect(applied.writes.has(`spendBy:${M}:${A}`)).toBe(false)
    expect(applied.writes.get(docKey)).toMatchObject({ counted: true, open: 1 })
  })

  it('a damaged count on settle leaves it alone and the money and the doc record are still written', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    stand.periodOnSettle.mockImplementationOnce(() => { throw new Error('damaged') })
    stand.spendOnSettle.mockImplementationOnce(() => { throw new Error('damaged') })
    const applied = s.run({ op: 'settleDoc', reservation, actualMicroUsd: 70, nowMs: LATER } as unknown as DocLedgerOp)
    expect(applied.writes.get(spendKey)).toBe(70)
    expect(applied.writes.get(docKey)).toMatchObject({ open: 0, settled: 1 })
    expect(applied.writes.get('docReservation:r1')).toEqual({ state: 'settled' })
    expect(applied.writes.has(`period:${A}`)).toBe(false)
    expect(applied.writes.get(`daysUsed:${M}:${A}`)).toMatchObject({ summaryReview: { n: 1 } })
  })
})

describe('settleDoc and releaseDoc count the same call in its period, its month and its day', () => {
  it('settle: hands the period its own record, the spend split the reserve and the actual, and marks the day used', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    stand.periodOnSettle.mockClear()
    stand.spendOnSettle.mockClear()
    stand.markDayUsed.mockClear()
    const applied = s.run({ op: 'settleDoc', reservation, actualMicroUsd: 70, nowMs: LATER } as unknown as DocLedgerOp)
    expect(applied.values).toBeInstanceOf(Map)
    expect(stand.periodOnSettle).toHaveBeenCalledTimes(1)
    const call = stand.periodOnSettle.mock.calls[0] as unknown[]
    expect(call[0]).toBe(applied.values)
    expect(call[1]).toEqual({ account: A, period: 3, paper: 'reading', microUsd: 120, matterId: null, atMs: NOW })
    expect(call[2]).toBe(70)
    expect(call[3]).toBe(false)
    expect(call[4]).toBe(LATER)
    expect(stand.spendOnSettle).toHaveBeenCalledWith(applied.values, A, M, 'reading', 120, 70, LATER, true)
    expect(stand.markDayUsed).toHaveBeenCalledWith(applied.values, A, M, 'summaryReview', LATER)
    // One map: the old records and every counting record (usage is only rewritten when a failed call gives its unit
    // back, as before).
    expect([...applied.writes.keys()]).toEqual(expect.arrayContaining([spendKey, docKey,
      'docReservation:r1', `period:${A}`, `spendBy:${M}:${A}`, `daysUsed:${M}:${A}`]))
    expect(applied.writes.get(spendKey)).toBe(70)
  })

  it('settle failed keeps the money, marks no day, and still tells the period the call failed', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    stand.markDayUsed.mockClear()
    s.run({ op: 'settleDoc', reservation, actualMicroUsd: 10, failed: 'failed', nowMs: LATER } as unknown as DocLedgerOp)
    const call = stand.periodOnSettle.mock.calls[0] as unknown[]
    expect(call[3]).toBe(true)
    expect(call[2]).toBe(10)
    expect(stand.markDayUsed).not.toHaveBeenCalled()
    expect(stand.spendOnSettle).toHaveBeenCalledWith(expect.any(Map), A, M, 'reading', 120, 10, LATER, true)
  })

  it('release gives the reserve back to the period and the spend split and marks no day', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    stand.periodOnRelease.mockClear()
    stand.spendOnRelease.mockClear()
    stand.markDayUsed.mockClear()
    const applied = s.run({ op: 'releaseDoc', reservation, nowMs: LATER } as unknown as DocLedgerOp)
    expect(stand.periodOnRelease).toHaveBeenCalledWith(applied.values,
      { account: A, period: 3, paper: 'reading', microUsd: 120, matterId: null, atMs: NOW }, LATER)
    expect(stand.spendOnRelease).toHaveBeenCalledWith(applied.values, A, M, 'reading', 120, true)
    expect(stand.markDayUsed).not.toHaveBeenCalled()
    expect([...applied.writes.keys()]).toEqual(expect.arrayContaining([spendKey, usageKey, docKey,
      'docReservation:r1', `period:${A}`, `spendBy:${M}:${A}`]))
    expect(applied.writes.get(spendKey)).toBe(0)
  })

  it('a second settle or a release of the same reservation changes nothing and calls no counting step', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    s.run({ op: 'settleDoc', reservation, actualMicroUsd: 70, nowMs: LATER } as unknown as DocLedgerOp)
    stand.periodOnSettle.mockClear()
    stand.spendOnSettle.mockClear()
    stand.markDayUsed.mockClear()
    const again = s.run({ op: 'settleDoc', reservation, actualMicroUsd: 70, nowMs: LATER } as unknown as DocLedgerOp)
    expect(again.writes.size).toBe(0)
    expect(stand.periodOnSettle).not.toHaveBeenCalled()
    expect(stand.spendOnSettle).not.toHaveBeenCalled()
    expect(stand.markDayUsed).not.toHaveBeenCalled()
  })

  it('a reservation handed back with another period or paper changes nothing', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    stand.periodOnRelease.mockClear()
    stand.spendOnRelease.mockClear()
    const otherPaper = s.run({ op: 'releaseDoc', reservation: { ...reservation, paper: 'review' },
      nowMs: LATER } as unknown as DocLedgerOp)
    const otherPeriod = s.run({ op: 'releaseDoc', reservation: { ...reservation, period: 4 },
      nowMs: LATER } as unknown as DocLedgerOp)
    expect(otherPaper.writes.size).toBe(0)
    expect(otherPeriod.writes.size).toBe(0)
    expect(stand.periodOnRelease).not.toHaveBeenCalled()
    expect(stand.spendOnRelease).not.toHaveBeenCalled()
  })

  it('a reservation stored before PR 3a (no period, no paper) settles and releases as before, touching no counting key', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    // Rewrite the stored records in the older shape: no period, no paper, no atMs.
    const old = { id: reservation.id, account: A, month: M, microUsd: 120, docId: DOC, purpose: 'read' as const }
    const stored = s.data.get('docReservation:r1') as Record<string, unknown>
    delete stored.period
    delete stored.paper
    delete stored.paperId
    delete stored.atMs
    s.data.set('docReservation:r1', stored)
    stand.periodOnSettle.mockClear()
    stand.spendOnSettle.mockClear()
    stand.markDayUsed.mockClear()
    const applied = s.run({ op: 'settleDoc', reservation: old, actualMicroUsd: 20, nowMs: LATER } as unknown as DocLedgerOp)
    expect(applied.writes.get(spendKey)).toBe(20)
    expect(applied.writes.get(docKey)).toMatchObject({ open: 0, settled: 1 })
    expect(stand.periodOnSettle).not.toHaveBeenCalled()
    expect(stand.spendOnSettle).not.toHaveBeenCalled()
    expect(stand.markDayUsed).not.toHaveBeenCalled()

    // The same for a release of an older reservation: neither the period nor the month's spend is touched.
    const s2 = store()
    const second = okReservation(s2.run(claimOp({ reservationId: 'r2' })))
    const old2 = { id: second.id, account: A, month: M, microUsd: 120, docId: DOC, purpose: 'read' as const }
    const stored2 = s2.data.get('docReservation:r2') as Record<string, unknown>
    delete stored2.period
    delete stored2.paper
    delete stored2.paperId
    delete stored2.atMs
    s2.data.set('docReservation:r2', stored2)
    stand.periodOnRelease.mockClear()
    stand.spendOnRelease.mockClear()
    const released = s2.run({ op: 'releaseDoc', reservation: old2, nowMs: LATER } as unknown as DocLedgerOp)
    expect(released.writes.get(spendKey)).toBe(0)
    expect(stand.periodOnRelease).not.toHaveBeenCalled()
    expect(stand.spendOnRelease).not.toHaveBeenCalled()
  })

  it('over an hour end a document settle and release carry their claim atMs, not the settle clock', () => {
    const s = store()
    const reservation = okReservation(s.run(claimOp()))
    stand.periodOnSettle.mockClear()
    stand.periodOnRelease.mockClear()
    const hourLater = NOW + 3_600_000
    s.run({ op: 'settleDoc', reservation, actualMicroUsd: 70, nowMs: hourLater } as unknown as DocLedgerOp)
    expect(stand.periodOnSettle.mock.calls[0]?.[1]).toMatchObject({ atMs: NOW })
    expect(stand.periodOnSettle.mock.calls[0]?.[4]).toBe(hourLater)
    const s2 = store()
    const second = okReservation(s2.run(claimOp({ reservationId: 'r2' })))
    stand.periodOnRelease.mockClear()
    s2.run({ op: 'releaseDoc', reservation: second, nowMs: hourLater } as unknown as DocLedgerOp)
    expect(stand.periodOnRelease.mock.calls[0]?.[1]).toMatchObject({ atMs: NOW })
    expect(stand.periodOnRelease.mock.calls[0]?.[2]).toBe(hourLater)
  })
})

describe('the keys a document step reads', () => {
  it('claimDoc reads the period, the plan and the month spends beside the old keys', () => {
    const keys = docLedgerKeys(claimOp())
    expect(keys).toEqual(expect.arrayContaining([usageKey, spendKey, docKey,
      // PLAN3 3b: the advocate's own values are `advPlan:<account>`; the caps add paperCost, throttle, limitHits.
      `period:${A}`, `advPlan:${A}`, `spendBy:${M}:${A}`, `spendSplit:${M}`,
      `paperCost:${A}:${DOC}`, `throttle:${A}`, `limitHits:${A}`]))
  })

  it('settle and release read the period of the reservation and its history record only when it names one', () => {
    const withPeriod: DocReservation = { id: 'r1', account: A, month: M, microUsd: 1, docId: DOC, purpose: 'read',
      period: 3, paper: 'reading' }
    const settle = docLedgerKeys({ op: 'settleDoc', reservation: withPeriod, actualMicroUsd: 1 })
    expect(settle).toEqual(expect.arrayContaining([`period:${A}`, `periodHist:${A}:3`, `spendBy:${M}:${A}`,
      `spendSplit:${M}`, `daysUsed:${M}:${A}`]))
    const release = docLedgerKeys({ op: 'releaseDoc', reservation: withPeriod })
    expect(release).toEqual(expect.arrayContaining([`periodHist:${A}:3`, `daysUsed:${M}:${A}`]))
    const old: DocReservation = { id: 'r1', account: A, month: M, microUsd: 1, docId: DOC, purpose: 'read' }
    const oldKeys = docLedgerKeys({ op: 'releaseDoc', reservation: old })
    expect(oldKeys.some((key) => key.startsWith('periodHist:'))).toBe(false)
    expect(oldKeys).toContain(`period:${A}`)
  })
})

describe('time on a document step', () => {
  it('uses the time the Durable Object stamps, and the clock only when a direct call names none', () => {
    const s = store()
    s.run(claimOp())
    expect(stand.periodOnClaim.mock.calls[0]?.[4]).toBe(NOW)
    s.run(claimOp({ reservationId: 'r2', nowMs: undefined }))
    const now = stand.periodOnClaim.mock.calls[1]?.[4] as number
    expect(Number.isSafeInteger(now)).toBe(true)
    expect(now).toBeGreaterThan(1_700_000_000_000)
  })
})
