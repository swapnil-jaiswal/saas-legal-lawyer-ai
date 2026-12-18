// S1-6 LEDGER: must turn green. One document is ONE unit of the summaryReview allowance; follow-ups are capped here.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import { applyLedgerOp, ledgerKeys } from './ledger'
import type { DocLedgerOp, DocReservation } from './signaturesReading'

const limits: Limits = { draftsPerMonth: 15, summaryReviewPerMonth: 2, pagesPerDocument: 150, followUpsPerDocument: 2,
  followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 1000, ikSpendCapMicroUsdPerAccount: 0 }
const A = 'sub-a'
const B = 'sub-b'
const M = '2026-03'
const N = '2026-04'
const DOC = '11111111-2222-4333-8444-555555555555'
const DOC2 = '66666666-7777-4888-9999-aaaaaaaaaaaa'

/** A tiny store that runs ops the way the Durable Object does: read the op's keys, apply, write. Admin page v1 (P1):
 *  claimDoc now names the month's bonus key and admin:pause in its key list, and settleDoc and releaseDoc do not
 *  (decision: a bonus only adds to the account's limits and a paused claim refuses first, writing nothing). */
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
  const claim = (account: string, month: string, docId: string, purpose: 'read' | 'followup', max = 100) =>
    run({ op: 'claimDoc', account, month, need: { docId, purpose, maxCostMicroUsd: max }, limits, reservationId: `r${++n}` })
  const usage = (account: string, month: string) => {
    const op = { op: 'getUsage' as const, account, month }
    const values = new Map<string, unknown>()
    for (const k of ledgerKeys(op)) if (data.has(k)) values.set(k, data.get(k))
    return applyLedgerOp(values, op).result
  }
  const spend = (month: string) => {
    const op = { op: 'totalSpend' as const, month }
    const values = new Map<string, unknown>()
    for (const k of ledgerKeys(op)) if (data.has(k)) values.set(k, data.get(k))
    return applyLedgerOp(values, op).result
  }
  return { data, run, claim, usage, spend }
}
const ok = (r: unknown): DocReservation => {
  const res = r as { ok: boolean; reservation?: DocReservation }
  if (!res.ok || res.reservation === undefined) throw new Error('expected ok')
  return res.reservation
}

describe('claimDoc counts one unit per document', () => {
  it('counts the first claim and not the parts, the join or a retry of the same document', () => {
    const s = store()
    const first = s.claim(A, M, DOC, 'read')
    expect(first).toMatchObject({ ok: true, countsNew: true, followUpsUsed: 0 })
    expect(s.claim(A, M, DOC, 'read')).toMatchObject({ ok: true, countsNew: false })
    expect(s.claim(A, M, DOC, 'read')).toMatchObject({ ok: true, countsNew: false })
    expect(s.usage(A, M).summaryReview).toBe(1)
    expect(s.spend(M)).toBe(300)
  })
  it('refuses a new document when the allowance is used, but lets a counted one go on', () => {
    const s = store()
    ok(s.claim(A, M, DOC, 'read'))
    ok(s.claim(A, M, DOC2, 'read'))
    expect(s.claim(A, M, '99999999-2222-4333-8444-555555555555', 'read')).toMatchObject({ ok: false, reason: 'quota_exceeded' })
    expect(s.claim(A, M, DOC, 'read')).toMatchObject({ ok: true, countsNew: false })
    expect(s.usage(A, M).summaryReview).toBe(2)
  })
  it('shares the allowance with the old summaryReview counter, so old records still read', () => {
    const s = store()
    s.data.set(`usage:${M}:${A}`, { month: M, draftMatterIds: [], summaryReview: 2, ikSpendMicroUsd: 0, openClaims: {} })
    expect(s.claim(A, M, DOC, 'read')).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })
  it('treats the same id from another account as a new document of that account', () => {
    const s = store()
    ok(s.claim(A, M, DOC, 'read'))
    expect(s.claim(B, M, DOC, 'read')).toMatchObject({ ok: true, countsNew: true })
    expect(s.usage(B, M).summaryReview).toBe(1)
  })
  it('counts a unit again in a new month', () => {
    const s = store()
    ok(s.claim(A, M, DOC, 'read'))
    expect(s.claim(A, N, DOC, 'followup')).toMatchObject({ ok: true, countsNew: true, followUpsUsed: 1 })
    expect(s.usage(A, N).summaryReview).toBe(1)
    expect(s.usage(A, M).summaryReview).toBe(1)
  })
})

describe('follow-ups', () => {
  it('allows followUpsPerDocument and then refuses with follow_up_limit, writing nothing', () => {
    const s = store()
    ok(s.claim(A, M, DOC, 'read'))
    expect(s.claim(A, M, DOC, 'followup')).toMatchObject({ ok: true, followUpsUsed: 1 })
    expect(s.claim(A, M, DOC, 'followup')).toMatchObject({ ok: true, followUpsUsed: 2 })
    const before = JSON.stringify([...s.data])
    expect(s.claim(A, M, DOC, 'followup')).toMatchObject({ ok: false, reason: 'follow_up_limit', followUpsUsed: 2 })
    expect(JSON.stringify([...s.data])).toBe(before)
  })
  it('gives a follow-up back when its call is released', () => {
    const s = store()
    ok(s.claim(A, M, DOC, 'read'))
    const f = ok(s.claim(A, M, DOC, 'followup'))
    s.run({ op: 'releaseDoc', reservation: f })
    expect(s.claim(A, M, DOC, 'followup')).toMatchObject({ ok: true, followUpsUsed: 1 })
  })
})

describe('spend ceiling', () => {
  it('refuses every call past the ceiling, also for a counted document, and writes nothing', () => {
    const s = store()
    ok(s.claim(A, M, DOC, 'read', 900))
    const before = JSON.stringify([...s.data])
    expect(s.claim(A, M, DOC, 'read', 101)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(JSON.stringify([...s.data])).toBe(before)
  })
  it('checks the quota before the ceiling', () => {
    const s = store()
    ok(s.claim(A, M, DOC, 'read', 10))
    ok(s.claim(A, M, DOC2, 'read', 10))
    expect(s.claim(A, M, '99999999-2222-4333-8444-555555555555', 'read', 5000)).toMatchObject({ reason: 'quota_exceeded' })
  })
})

describe('settle and release', () => {
  it('release of the only call gives the money and the unit back', () => {
    const s = store()
    const r = ok(s.claim(A, M, DOC, 'read'))
    s.run({ op: 'releaseDoc', reservation: r })
    expect(s.usage(A, M).summaryReview).toBe(0)
    expect(s.spend(M)).toBe(0)
  })
  it('keeps the unit while another call of the document is open or settled, whatever the order', () => {
    const s = store()
    const r1 = ok(s.claim(A, M, DOC, 'read'))
    const r2 = ok(s.claim(A, M, DOC, 'read'))
    s.run({ op: 'releaseDoc', reservation: r1 })
    expect(s.usage(A, M).summaryReview).toBe(1)
    s.run({ op: 'settleDoc', reservation: r2, actualMicroUsd: 40 })
    expect(s.usage(A, M).summaryReview).toBe(1)
    expect(s.spend(M)).toBe(40)
  })
  it('is idempotent: a second release or a settle after release changes nothing', () => {
    const s = store()
    ok(s.claim(A, M, DOC2, 'read'))
    const r = ok(s.claim(A, M, DOC, 'read'))
    s.run({ op: 'releaseDoc', reservation: r })
    const after = JSON.stringify([...s.data])
    s.run({ op: 'releaseDoc', reservation: r })
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 5 })
    expect(JSON.stringify([...s.data])).toBe(after)
  })
  it('ignores a forged reservation: other amount, other docId, other account or unknown id', () => {
    const s = store()
    const r = ok(s.claim(A, M, DOC, 'read'))
    const before = JSON.stringify([...s.data])
    for (const forged of [{ ...r, microUsd: 1 }, { ...r, docId: DOC2 }, { ...r, account: B }, { ...r, id: 'nope' },
      { ...r, purpose: 'followup' as const }]) {
      s.run({ op: 'releaseDoc', reservation: forged })
    }
    expect(JSON.stringify([...s.data])).toBe(before)
  })
  it('settles above the reservation in full', () => {
    const s = store()
    const r = ok(s.claim(A, M, DOC, 'read', 100))
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 250 })
    expect(s.spend(M)).toBe(250)
  })
})

describe('hostile input', () => {
  it('rejects a docId that is not a UUID and a bad amount with RangeError, writing nothing', () => {
    const s = store()
    expect(() => s.claim(A, M, 'Sharma v Union', 'read')).toThrow(RangeError)
    expect(() => s.claim(A, M, DOC + ':x', 'read')).toThrow(RangeError)
    expect(() => s.claim(A, M, DOC, 'read', -1)).toThrow(RangeError)
    expect(() => s.claim(A, M, DOC, 'read', 1.5)).toThrow(RangeError)
    expect(s.data.size).toBe(0)
  })
  it('throws on a stored doc record of the wrong shape instead of reading it as empty', () => {
    const s = store()
    const keys = docLedgerKeys({ op: 'claimDoc', account: A, month: M, need: { docId: DOC, purpose: 'read', maxCostMicroUsd: 1 },
      limits, reservationId: 'x' })
    const docKey = keys.find((k) => k.startsWith('doc:'))
    expect(docKey).toBe(`doc:${M}:${A}:${DOC}`)
    s.data.set(docKey as string, { counted: 'yes' })
    expect(() => s.claim(A, M, DOC, 'read')).toThrow()
    expect(() => s.claim(A, M, DOC, 'read')).not.toThrow(RangeError)
  })
  it('names the doc record in the keys of settle and release', () => {
    const r: DocReservation = { id: 'r1', account: A, month: M, microUsd: 1, docId: DOC, purpose: 'read' }
    expect(docLedgerKeys({ op: 'releaseDoc', reservation: r })).toContain(`doc:${M}:${A}:${DOC}`)
    expect(docLedgerKeys({ op: 'settleDoc', reservation: r, actualMicroUsd: 1 })).toContain(`doc:${M}:${A}:${DOC}`)
  })
})
