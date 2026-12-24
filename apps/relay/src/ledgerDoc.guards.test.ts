// Guards on the pure document ledger: the small rules that decide what is read, what is stored and what is refused.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import type { DocLedgerOp, DocReservation } from './signaturesReading'

const limits: Limits = { draftsPerMonth: 15, summaryReviewPerMonth: 5, pagesPerDocument: 150, followUpsPerDocument: 2,
  followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 1000, ikSpendCapMicroUsdPerAccount: 0 }
const A = 'sub-a'
const M = '2026-03'
const DOC = '11111111-2222-4333-8444-555555555555'
const DOC2 = '66666666-7777-4888-9999-aaaaaaaaaaaa'
const DOC3 = '99999999-2222-4333-8444-555555555555'
const DOC_HEX = '8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'

function store() {
  const data = new Map<string, unknown>()
  let n = 0
  const run = (op: DocLedgerOp) => {
    const values = new Map<string, unknown>()
    for (const k of docLedgerKeys(op)) if (data.has(k)) values.set(k, data.get(k))
    const { result, writes } = applyDocLedgerOp(values, op)
    for (const [k, v] of writes) if (v !== null) data.set(k, v)
    return result
  }
  const claim = (docId: string, purpose: 'read' | 'followup' = 'read', max = 100, extra: Record<string, unknown> = {},
    l: Limits = limits) =>
    run({ op: 'claimDoc', account: A, month: M, need: { docId, purpose, maxCostMicroUsd: max, ...extra }, limits: l,
      reservationId: `r${++n}` } as unknown as DocLedgerOp)
  const reservationOf = (r: unknown): DocReservation => {
    const res = r as { ok: boolean; reservation?: DocReservation }
    if (!res.ok || res.reservation === undefined) throw new Error('expected ok')
    return res.reservation
  }
  return { data, run, claim, reservationOf }
}

describe('the document record keeps only real pages', () => {
  it('does not count page zero against the pages of the document', () => {
    const s = store()
    const l = limitsWith({ pagesPerDocument: 1 })
    // A page number starts at one: zero is ignored, so one real page still fits under a one-page limit.
    expect(s.claim(DOC, 'read', 100, { pages: [0, 1] }, l)).toMatchObject({ ok: true })
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ pages: [1] })
  })

  it('remembers the pages of earlier reads, so a lookalike document cannot ride on the same id', () => {
    const s = store()
    const l = limitsWith({ pagesPerDocument: 2 })
    expect(s.claim(DOC, 'read', 100, { pages: [1] }, l)).toMatchObject({ ok: true })
    s.run({ op: 'releaseDoc', reservation: s.reservationOf(s.claim(DOC, 'read', 100, { pages: [2] }, l)) })
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ pages: [1, 2] })
    expect(s.claim(DOC, 'read', 100, { pages: [3] }, l)).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('keeps a follow-up out of the pages, even when its request carries extra pages', () => {
    const s = store()
    const l = limitsWith({ pagesPerDocument: 2 })
    expect(s.claim(DOC, 'read', 100, { pages: [1, 2] }, l)).toMatchObject({ ok: true })
    // The follow-up is allowed and the document's pages stay the two it was read with.
    expect(s.claim(DOC, 'followup', 100, { pages: [3] }, l)).toMatchObject({ ok: true })
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ pages: [1, 2] })
  })

  it('keeps a paper name of the full allowed length', () => {
    const s = store()
    const paper = 'p'.repeat(64)
    const r = s.claim(DOC, 'read', 100, { paper })
    expect(s.reservationOf(r).paper).toBe(paper)
  })
})

describe('the account and its reservation are read faithfully', () => {
  it('reads a stored allowance override when a document is claimed', () => {
    const s = store()
    const base = limitsWith({ summaryReviewPerMonth: 2 })
    expect(s.claim(DOC, 'read', 10, {}, base)).toMatchObject({ ok: true })
    expect(s.claim(DOC2, 'read', 10, {}, base)).toMatchObject({ ok: true })
    s.data.set(`override:${A}`, { summaryReviewPerMonth: 5 })
    expect(s.claim(DOC3, 'read', 10, {}, base)).toMatchObject({ ok: true, countsNew: true })
  })

  it('ignores a forged reservation whose claim time was changed', () => {
    const s = store()
    expect(s.claim(DOC, 'read', 100)).toMatchObject({ ok: true })
    const withTime = s.run({ op: 'claimDoc', account: A, month: M,
      need: { docId: DOC2, purpose: 'read', maxCostMicroUsd: 100 }, limits, reservationId: 'timed', nowMs: 1234 } as unknown as DocLedgerOp)
    const reservation = s.reservationOf(withTime)
    const before = JSON.stringify([...s.data])
    s.run({ op: 'settleDoc', reservation: { ...reservation, atMs: (reservation.atMs ?? 0) + 1 }, actualMicroUsd: 40 })
    expect(JSON.stringify([...s.data])).toBe(before)
  })

  it('settles a document sent with its id in upper case against the one record', () => {
    const s = store()
    const reservation = s.reservationOf(s.claim(DOC_HEX.toUpperCase(), 'read', 100))
    s.run({ op: 'settleDoc', reservation, actualMicroUsd: 40 })
    expect(s.data.get(`spend:${M}`)).toBe(40)
    expect(s.data.get(`doc:${M}:${A}:${DOC_HEX}`)).toMatchObject({ counted: true, open: 0, settled: 1 })
  })
})

function limitsWith(over: Partial<Limits>): Limits {
  return { ...limits, ...over }
}
