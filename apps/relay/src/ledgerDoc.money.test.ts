// S1-6 LEDGER: a document call is a model call for the money. It reserves spend in the same `spend:<month>` record,
// counts its unit in the same `usage:<month>:<account>` record, and competes with every other model op for one
// ceiling. Every case here runs the old ops and the new ones against one store, as the Durable Object does.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp } from './signatures'
import type { DocLedgerOp, DocReservation } from './signaturesReading'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'

const limits: Limits = { draftsPerMonth: 15, summaryReviewPerMonth: 5, pagesPerDocument: 150, followUpsPerDocument: 2,
  followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 1000, ikSpendCapMicroUsdPerAccount: 0 }
const A = 'sub-a'
const M = '2026-03'
const DOC = '11111111-2222-4333-8444-555555555555'
const DOC2 = '66666666-7777-4888-9999-aaaaaaaaaaaa'
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'

/** One store, both op families, exactly the read/apply/write loop of the Durable Object. Admin page v1 (P1): claim
 *  and claimDoc now name the month's bonus key and admin:pause in their key lists, and settle and release do not
 *  (decision: a bonus only adds to per-account limits and a paused claim refuses first, writing nothing). */
function store() {
  const data = new Map<string, unknown>()
  let n = 0
  const run = <T>(op: LedgerOp | DocLedgerOp): T => {
    const values = new Map<string, unknown>()
    const keys = op.op === 'claimDoc' || op.op === 'settleDoc' || op.op === 'releaseDoc'
      ? docLedgerKeys(op)
      : ledgerKeys(op)
    for (const k of keys) if (data.has(k)) values.set(k, data.get(k))
    const applied = op.op === 'claimDoc' || op.op === 'settleDoc' || op.op === 'releaseDoc'
      ? applyDocLedgerOp(values, op)
      : applyLedgerOp(values, op)
    for (const [k, v] of applied.writes) if (v !== null) data.set(k, v)
    return applied.result as T
  }
  const snapshot = () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  return {
    data,
    snapshot,
    run,
    doc: (docId: string, purpose: 'read' | 'followup', max: number) =>
      run<{ ok: boolean; reason?: string; countsNew?: boolean; reservation?: DocReservation }>({
        op: 'claimDoc', account: A, month: M, need: { docId, purpose, maxCostMicroUsd: max }, limits,
        reservationId: `d${++n}`,
      }),
    model: (max: number) =>
      run<{ ok: boolean; reason?: string; reservation?: { id: string } }>({
        op: 'claim', account: A, month: M, need: { kind: 'summaryReview', maxCostMicroUsd: max }, limits,
        reservationId: `m${++n}`,
      }),
    spend: () => run<number>({ op: 'totalSpend', month: M }),
    usage: () => run<{ summaryReview: number }>({ op: 'getUsage', account: A, month: M }),
  }
}

describe('one ceiling for documents and every other model call', () => {
  it('a model claim spends the room a document claim then cannot have', () => {
    const s = store()
    expect(s.model(400)).toMatchObject({ ok: true })
    expect(s.doc(DOC, 'read', 600)).toMatchObject({ ok: true, countsNew: true })
    expect(s.spend()).toBe(1000)
    expect(s.doc(DOC, 'read', 1)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(s.spend()).toBe(1000)
  })

  it('a document claim spends the room a later model claim cannot have', () => {
    const s = store()
    expect(s.doc(DOC, 'read', 700)).toMatchObject({ ok: true })
    expect(s.model(301)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(s.model(300)).toMatchObject({ ok: true })
    expect(s.spend()).toBe(1000)
    // The unit is spent as well, so both are on the same allowance too.
    expect(s.usage().summaryReview).toBe(2)
  })

  it('a model settle and a document release both land in the same month spend', () => {
    const s = store()
    const doc = s.doc(DOC, 'read', 300).reservation as DocReservation
    const model = s.model(200).reservation as { id: string }
    expect(s.spend()).toBe(500)
    s.run({ op: 'settle', reservation: { ...model, kind: 'model', account: A, month: M, microUsd: 200 },
      actualMicroUsd: 50 })
    expect(s.spend()).toBe(350)
    s.run({ op: 'releaseDoc', reservation: doc })
    expect(s.spend()).toBe(50)
    expect(s.usage().summaryReview).toBe(1)
  })

  it('an old settle or release can never act on a document reservation, or the other way round', () => {
    const s = store()
    const doc = s.doc(DOC, 'read', 300).reservation as DocReservation
    // The stored record of the document call is under docReservation:<id>; the old ops look under reservation:<id>.
    expect(s.data.has(`docReservation:${doc.id}`)).toBe(true)
    expect(s.data.has(`reservation:${doc.id}`)).toBe(false)
    const before = s.snapshot()
    s.run({ op: 'release', reservation: { id: doc.id, kind: 'model', account: A, month: M, microUsd: 300 } })
    s.run({ op: 'settle', reservation: { id: doc.id, kind: 'model', account: A, month: M, microUsd: 300 },
      actualMicroUsd: 1 })
    expect(s.snapshot()).toBe(before)
    // And a document release cannot act on a plain model reservation.
    const model = s.model(200).reservation as { id: string }
    const beforeTwo = s.snapshot()
    s.run({ op: 'releaseDoc', reservation: { id: model.id, account: A, month: M, microUsd: 200, docId: DOC,
      purpose: 'read' } })
    s.run({ op: 'settleDoc', reservation: { id: model.id, account: A, month: M, microUsd: 200, docId: DOC,
      purpose: 'read' }, actualMicroUsd: 1 })
    expect(s.snapshot()).toBe(beforeTwo)
    expect(s.spend()).toBe(500)
  })

  it('a draft claim and a document claim share the month spend and nothing else', () => {
    const s = store()
    expect(s.run<{ ok: boolean }>({ op: 'claim', account: A, month: M,
      need: { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 600 }, limits, reservationId: 'draft-1' }))
      .toMatchObject({ ok: true })
    expect(s.doc(DOC, 'read', 400)).toMatchObject({ ok: true })
    expect(s.spend()).toBe(1000)
    expect(s.usage()).toMatchObject({ summaryReview: 1 })
    // The draft holds a place; it counts once an answer comes back for it.
    expect(s.data.get(`usage:${M}:${A}`)).toMatchObject({ draftMatterIds: [], openClaims: { [MATTER]: 1 } })
  })
})

describe('one document, whatever its case', () => {
  it('counts an id sent in another case as the same document, and settles it', () => {
    const s = store()
    const first = s.doc(DOC, 'read', 100)
    expect(first).toMatchObject({ ok: true, countsNew: true })
    const upper = DOC.toUpperCase()
    expect(s.doc(upper, 'read', 100)).toMatchObject({ ok: true, countsNew: false })
    expect(s.usage().summaryReview).toBe(1)
    expect(s.spend()).toBe(200)
    const back = { ...(first.reservation as DocReservation), docId: upper }
    s.run({ op: 'settleDoc', reservation: back, actualMicroUsd: 30 })
    expect(s.spend()).toBe(130)
  })

  it('a reservation handed back with another month or docId in another shape changes nothing', () => {
    const s = store()
    const r = s.doc(DOC, 'read', 100).reservation as DocReservation
    const before = s.snapshot()
    s.run({ op: 'releaseDoc', reservation: { ...r, month: '2026-04' } })
    s.run({ op: 'releaseDoc', reservation: { ...r, docId: DOC2 } })
    expect(s.snapshot()).toBe(before)
  })
})

describe('a counter that cannot give a unit back', () => {
  it('a give back below zero throws an error that is not a RangeError and writes nothing', () => {
    const s = store()
    const r = s.doc(DOC, 'read', 100).reservation as DocReservation
    s.data.set(`usage:${M}:${A}`, { month: M, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0,
      openClaims: {} })
    const before = s.snapshot()
    let thrown: unknown
    try {
      s.run({ op: 'releaseDoc', reservation: r })
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(Error)
    expect(thrown).not.toBeInstanceOf(RangeError)
    expect(s.snapshot()).toBe(before)
  })
})

describe('the stored document record', () => {
  it('refuses negative, fractional and missing numbers with an error that is not a RangeError', () => {
    for (const bad of [
      { counted: true, open: -1, settled: 0, followUps: 0 },
      { counted: true, open: 1.5, settled: 0, followUps: 0 },
      { counted: true, open: 0, settled: -2, followUps: 0 },
      { counted: true, open: 0, settled: 0 },
      { counted: true, open: 0, settled: 0, followUps: '2' },
      { open: 0, settled: 0, followUps: 0 },
    ]) {
      const s = store()
      s.data.set(`doc:${M}:${A}:${DOC}`, bad)
      const before = s.snapshot()
      let thrown: unknown
      try {
        s.doc(DOC, 'read', 100)
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBeInstanceOf(Error)
      expect(thrown).not.toBeInstanceOf(RangeError)
      expect(s.snapshot()).toBe(before)
    }
  })

  it('a document reservation whose record is gone throws instead of silently keeping or dropping the unit', () => {
    const s = store()
    const doc = s.doc(DOC, 'read', 100).reservation as DocReservation
    s.data.delete(`doc:${M}:${A}:${DOC}`)
    const before = s.snapshot()
    expect(() => s.run({ op: 'releaseDoc', reservation: doc })).toThrow()
    expect(() => s.run({ op: 'settleDoc', reservation: doc, actualMicroUsd: 10 })).toThrow()
    expect(s.snapshot()).toBe(before)
  })
})

describe('the safe integer range', () => {
  it('a claim that would pass the range is refused as past the ceiling, and writes nothing', () => {
    const s = store()
    s.data.set(`spend:${M}`, Number.MAX_SAFE_INTEGER)
    const before = s.snapshot()
    expect(s.doc(DOC, 'read', 1)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(s.doc(DOC, 'read', Number.MAX_SAFE_INTEGER)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(s.snapshot()).toBe(before)
  })

  it('a settle that would leave the range throws like the model settle does', () => {
    const s = store()
    const doc = s.doc(DOC, 'read', 100).reservation as DocReservation
    s.data.set(`spend:${M}`, Number.MAX_SAFE_INTEGER)
    const before = s.snapshot()
    expect(() => s.run({ op: 'settleDoc', reservation: doc, actualMicroUsd: Number.MAX_SAFE_INTEGER }))
      .toThrow(RangeError)
    expect(s.snapshot()).toBe(before)
  })

  it('a follow-up counter at the range is refused rather than wrapped', () => {
    const s = store()
    s.data.set(`doc:${M}:${A}:${DOC}`, { counted: true, open: 1, settled: 0, followUps: Number.MAX_SAFE_INTEGER })
    expect(s.doc(DOC, 'followup', 10)).toMatchObject({ ok: false, reason: 'follow_up_limit' })
  })
})
