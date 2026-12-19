// FX2: only a success counts against a monthly number. A failed or cut call keeps its money but gives its place
// back like a release: open - 1, settled and reads unchanged, its try or follow-up lowered, and the unit returned
// when no call of the document is open and none was settled.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DocClaimResult, DocLedgerOp, DocReservation } from './signaturesReading'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { LEDGER_OBJECT_NAME, UsageLedgerDO } from './ledgerDo'

const limits: Limits = { draftsPerMonth: 15, summaryReviewPerMonth: 2, pagesPerDocument: 150, followUpsPerDocument: 2,
  followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 10_000, ikSpendCapMicroUsdPerAccount: 0 }
const A = 'sub-a'
const M = '2026-03'
const N = '2026-04'
const DOC = '11111111-2222-4333-8444-555555555555'
const DOC2 = '66666666-7777-4888-9999-aaaaaaaaaaaa'

function store(rules: Limits = limits) {
  // Admin page v1 (P1): claimDoc now names the month's bonus key and admin:pause in its key list, and settleDoc and
  // releaseDoc do not (decision: a bonus only adds to the account's limits and a paused claim refuses first).
  const data = new Map<string, unknown>()
  let n = 0
  const run = (op: DocLedgerOp): DocClaimResult => {
    const values = new Map<string, unknown>()
    for (const k of docLedgerKeys(op)) if (data.has(k)) values.set(k, data.get(k))
    const { result, writes } = applyDocLedgerOp(values, op)
    for (const [k, v] of writes) if (v !== null) data.set(k, v)
    return result as DocClaimResult
  }
  const claim = (month: string, docId: string, purpose: 'read' | 'followup', max = 100) =>
    run({ op: 'claimDoc', account: A, month, need: { docId, purpose, maxCostMicroUsd: max }, limits: rules,
      reservationId: `r${++n}` })
  const usage = (month: string) => {
    const op = { op: 'getUsage' as const, account: A, month }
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
const ok = (r: DocClaimResult): DocReservation => {
  if (!r.ok) throw new Error('expected ok')
  return r.reservation
}

describe('a failed document call', () => {
  it('settles its money, lowers open and gives the unit back when it was the only call', () => {
    const s = store()
    const r = ok(s.claim(M, DOC, 'read', 100))
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 30, failed: 'failed' })
    expect(s.spend(M)).toBe(30)
    expect(s.usage(M).summaryReview).toBe(0)
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ counted: false, open: 0, settled: 0, reads: 0,
      tries: 0 })
    // The document may be tried again and counts a fresh unit.
    expect(s.claim(M, DOC, 'read', 100)).toMatchObject({ ok: true, countsNew: true })
    expect(s.usage(M).summaryReview).toBe(1)
  })

  it('keeps the reserved money when the billing is unknown', () => {
    const s = store()
    const r = ok(s.claim(M, DOC, 'read', 100))
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 100, failed: 'failed' })
    expect(s.spend(M)).toBe(100)
    expect(s.usage(M).summaryReview).toBe(0)
  })

  it('adds nothing to settled or reads on success only counts', () => {
    const s = store()
    const r = ok(s.claim(M, DOC, 'read', 100))
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 25, failed: 'failed' })
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ reads: 0, settled: 0 })
    expect(s.claim(M, DOC, 'read', 100)).toMatchObject({ ok: true, countsNew: true })
    s.run({ op: 'settleDoc', reservation: ok(s.claim(M, DOC, 'followup', 50)), actualMicroUsd: 10 })
    expect(s.usage(M).summaryReview).toBe(1)
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ settled: 1, reads: 0, open: 1 })
  })

  it('lowers a follow-up count so the place can be asked again', () => {
    const s = store()
    const read = ok(s.claim(M, DOC, 'read'))
    s.run({ op: 'settleDoc', reservation: read, actualMicroUsd: 40 })
    const first = ok(s.claim(M, DOC, 'followup'))
    s.run({ op: 'settleDoc', reservation: first, actualMicroUsd: 10, failed: 'failed' })
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ followUps: 0, open: 0, settled: 1 })
    expect(s.usage(M).summaryReview).toBe(1)
    const again = ok(s.claim(M, DOC, 'followup'))
    expect(again.purpose).toBe('followup')
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ followUps: 1 })
  })

  it('keeps the unit while another call of the document is open or settled', () => {
    const s = store()
    const first = ok(s.claim(M, DOC, 'read', 100))
    const second = ok(s.claim(M, DOC, 'read', 100))
    s.run({ op: 'settleDoc', reservation: first, actualMicroUsd: 40, failed: 'failed' })
    expect(s.usage(M).summaryReview).toBe(1)
    expect(s.spend(M)).toBe(140)
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ open: 1, settled: 0, tries: 1 })
    // Last open call fails: now open and settled are both zero, so the unit comes back.
    s.run({ op: 'settleDoc', reservation: second, actualMicroUsd: 40, failed: 'failed' })
    expect(s.usage(M).summaryReview).toBe(0)
    expect(s.spend(M)).toBe(80)
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ open: 0, settled: 0, tries: 0, counted: false })
  })

  it('is idempotent, and a settle after a failed settle changes nothing', () => {
    const s = store()
    const r = ok(s.claim(M, DOC, 'read', 100))
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 20, failed: 'failed' })
    const after = JSON.stringify([...s.data].sort())
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 90, failed: 'failed' })
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 90 })
    expect(JSON.stringify([...s.data].sort())).toBe(after)
  })

  it('never lowers tries or follow-ups below zero', () => {
    const s = store()
    const r = ok(s.claim(M, DOC, 'read'))
    s.data.set(`doc:${M}:${A}:${DOC}`, { counted: true, open: 1, settled: 0, followUps: 0, reads: 0, tries: 0,
      pages: [] })
    s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 5, failed: 'failed' })
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ tries: 0, followUps: 0, open: 0 })
    const s2 = store()
    const f = ok(s2.claim(M, DOC, 'followup'))
    s2.data.set(`doc:${M}:${A}:${DOC}`, { counted: true, open: 1, settled: 0, followUps: 0, reads: 0, tries: 1,
      pages: [] })
    s2.run({ op: 'settleDoc', reservation: f, actualMicroUsd: 5, failed: 'failed' })
    expect(s2.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ followUps: 0, open: 0 })
  })

  it('a month change between claim and settle keeps each month separate', () => {
    const s = store({ ...limits, summaryReviewPerMonth: 15 })
    const oldOne = ok(s.claim(M, DOC, 'read', 100))
    const newOne = ok(s.claim(N, DOC, 'read', 100))
    s.run({ op: 'settleDoc', reservation: oldOne, actualMicroUsd: 20, failed: 'failed' })
    expect(s.usage(M).summaryReview).toBe(0)
    expect(s.usage(N).summaryReview).toBe(1)
    expect(s.spend(M)).toBe(20)
    expect(s.spend(N)).toBe(100)
    s.run({ op: 'settleDoc', reservation: newOne, actualMicroUsd: 30, failed: 'failed' })
    expect(s.usage(N).summaryReview).toBe(0)
    expect(s.spend(N)).toBe(30)
  })

  it('nine billed failures do not lock a document', () => {
    const s = store({ ...limits, summaryReviewPerMonth: 15, modelSpendCeilingMicroUsd: 1_000_000 })
    for (let i = 0; i < 9; i += 1) {
      const r = ok(s.claim(M, DOC, 'read', 100))
      s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 100, failed: 'failed' })
    }
    expect(s.spend(M)).toBe(900)
    expect(s.usage(M).summaryReview).toBe(0)
    expect(s.data.get(`doc:${M}:${A}:${DOC}`)).toMatchObject({ open: 0, settled: 0, reads: 0, tries: 0 })
    // A tenth try still claims and can succeed.
    const last = ok(s.claim(M, DOC, 'read', 100))
    s.run({ op: 'settleDoc', reservation: last, actualMicroUsd: 10 })
    expect(s.usage(M).summaryReview).toBe(1)
  })

  it('endless failing calls cannot pass the spend ceiling because the money stays counted', () => {
    const tight: Limits = { ...limits, summaryReviewPerMonth: 15, modelSpendCeilingMicroUsd: 100 }
    const s = store(tight)
    let allowed = 0
    for (let i = 0; i < 12; i += 1) {
      const res = s.claim(M, DOC, 'read', 30)
      if (!res.ok) {
        expect(res.reason).toBe('spend_ceiling_reached')
        break
      }
      allowed += 1
      s.run({ op: 'settleDoc', reservation: res.reservation, actualMicroUsd: 30, failed: 'failed' })
    }
    expect(allowed).toBe(3)
    expect(s.spend(M)).toBe(90)
    expect(s.usage(M).summaryReview).toBe(0)
    expect(s.claim(M, DOC2, 'read', 11)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
  })

  it('rejects any word but failed on a doc settle with RangeError and writes nothing', () => {
    const s = store()
    const r = ok(s.claim(M, DOC, 'read', 100))
    const before = JSON.stringify([...s.data].sort())
    expect(() => s.run({ op: 'settleDoc', reservation: r, actualMicroUsd: 10,
      failed: 'other' as unknown as 'failed' })).toThrow(RangeError)
    expect(JSON.stringify([...s.data].sort())).toBe(before)
  })
})

describe('a docId that is not text is the caller\'s bad amount', () => {
  it('the keys never throw a TypeError for a non-text docId, and the apply step throws RangeError', () => {
    for (const bad of [42, null, { toString: () => 'x' }, ['11111111-2222-4333-8444-555555555555']]) {
      const need = { docId: bad as unknown as string, purpose: 'read' as const, maxCostMicroUsd: 10 }
      const op: DocLedgerOp = { op: 'claimDoc', account: A, month: M, need, limits, reservationId: 'r1' }
      expect(() => docLedgerKeys(op)).not.toThrow()
      expect(() => applyDocLedgerOp(new Map(), op)).toThrow(RangeError)
      const r: DocReservation = { id: 'r1', account: A, month: M, microUsd: 10, docId: bad as unknown as string,
        purpose: 'read' }
      expect(() => docLedgerKeys({ op: 'settleDoc', reservation: r, actualMicroUsd: 1 })).not.toThrow()
      expect(() => docLedgerKeys({ op: 'settleDoc', reservation: r, actualMicroUsd: 1, failed: 'failed' })).not.toThrow()
      expect(() => docLedgerKeys({ op: 'releaseDoc', reservation: r })).not.toThrow()
      expect(() => applyDocLedgerOp(new Map(), { op: 'settleDoc', reservation: r, actualMicroUsd: 1 }))
        .toThrow(RangeError)
      expect(() => applyDocLedgerOp(new Map(), { op: 'releaseDoc', reservation: r })).toThrow(RangeError)
    }
  })

  it('the Durable Object answers 400 bad_amount, not 500 storage_unreadable', async () => {
    const data = new Map<string, string>()
    const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
    const state = {
      id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
      storage: {
        async get(keys: string[]) { await tick(); return new Map(keys.filter((k) => data.has(k))
          .map((k) => [k, JSON.parse(data.get(k) as string)])) },
        async put(entries: Record<string, unknown>) { await tick()
          for (const [k, v] of Object.entries(entries)) data.set(k, JSON.stringify(v)) },
      },
    } as unknown as DurableObjectState
    const instance = new UsageLedgerDO(state, {})
    const res = await instance.fetch(new Request('https://ledger.invalid/', { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'claimDoc', account: A, month: M, limits,
        need: { docId: 42, purpose: 'read', maxCostMicroUsd: 10 } }) }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'bad_amount' })
  })
})
