// Second fix round (relay2): real ledger and document steps together. An old read reservation (no paper) released
// after a new claim leaves the new claim's money counted, and a document call that crosses an hour end leaves the
// bucket its claim was in right. Made-up ids, amounts and times only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp } from './signatures'
import type { DocLedgerOp, DocReservation } from './signaturesReading'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import { readSpendBy, spendByKey } from './ledgerSpendBy'
import { readPeriod, periodKey } from './ledgerPeriod'

const limits: Limits = { draftsPerMonth: 15, summaryReviewPerMonth: 5, pagesPerDocument: 150, followUpsPerDocument: 2,
  followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 10_000_000, ikSpendCapMicroUsdPerAccount: 10_000_000 }
const A = 'sub-a'
const M = '2030-01'
const DOC = '11111111-2222-4333-8444-555555555555'
const DOC2 = '66666666-7777-4888-9999-aaaaaaaaaaaa'
const DOC_OLD = '22222222-3333-4444-8555-666666666666'
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const HOUR = 3_600_000
const T0 = Date.UTC(2030, 0, 15, 2, 0, 0) // 07:30 IST

function store() {
  const data = new Map<string, unknown>()
  let n = 0
  const run = <T>(op: LedgerOp | DocLedgerOp): { result: T; writes: Map<string, unknown> } => {
    const values = new Map<string, unknown>()
    const doc = op.op === 'claimDoc' || op.op === 'settleDoc' || op.op === 'releaseDoc'
    for (const k of doc ? docLedgerKeys(op) : ledgerKeys(op)) if (data.has(k)) values.set(k, data.get(k))
    const applied = doc ? applyDocLedgerOp(values, op) : applyLedgerOp(values, op)
    for (const [k, v] of applied.writes) if (v !== null) data.set(k, v)
    return { result: applied.result as T, writes: applied.writes }
  }
  return {
    data,
    run,
    values: (keys: string[]) => new Map(keys.filter((k) => data.has(k)).map((k) => [k, data.get(k)])),
    claimDoc: (docId: string, max: number, nowMs: number, reservationId = `d${++n}`) =>
      run<{ ok: boolean; reservation?: DocReservation }>({ op: 'claimDoc', account: A, month: M,
        need: { docId, purpose: 'read', maxCostMicroUsd: max }, limits, reservationId, nowMs }),
  }
}

describe('an old read reservation released after a new claim', () => {
  it('leaves the new claim of 600000 counted in spendBy and the month spend', () => {
    const s = store()
    // A draft opens period 1 (a free claim, so it adds no money to spendBy).
    s.run({ op: 'claim', account: A, month: M, need: { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 0 },
      limits, reservationId: 'm0', nowMs: T0 })
    // A new document claim of 600000: reserved in spendBy.
    const fresh = s.claimDoc(DOC, 600_000, T0 + 1000, 'new')
    expect(fresh.result.ok).toBe(true)
    expect(readSpendBy(s.values([spendByKey(M, A)]), M, A).microUsd).toBe(600_000)
    const periodBefore = JSON.stringify(s.data.get(periodKey(A)))
    // The old read reservation of 500000: stored before 3a, no period, no paper, no atMs.
    s.data.set('docReservation:old', { state: 'reserved', account: A, month: M, microUsd: 500_000, docId: DOC_OLD,
      purpose: 'read' })
    s.data.set(`doc:${M}:${A}:${DOC_OLD}`, { counted: true, open: 1, settled: 0, followUps: 0 })
    s.data.set(`usage:${M}:${A}`, { month: M, draftMatterIds: [MATTER], summaryReview: 2, ikSpendMicroUsd: 0,
      openClaims: { [MATTER]: 1 } })
    s.data.set(`spend:${M}`, 1_100_000) // the new 600000 and the old 500000 together
    const old: DocReservation = { id: 'old', account: A, month: M, microUsd: 500_000, docId: DOC_OLD, purpose: 'read' }

    s.run({ op: 'releaseDoc', reservation: old, nowMs: T0 + 2000 })

    expect(s.data.get(`spend:${M}`)).toBe(600_000)
    expect(readSpendBy(s.values([spendByKey(M, A)]), M, A).microUsd).toBe(600_000)
    expect(readSpendBy(s.values([spendByKey(M, A)]), M, A).papers.reading).toEqual({ calls: 0, microUsd: 600_000 })
    expect(JSON.stringify(s.data.get(periodKey(A)))).toBe(periodBefore)
    expect(readPeriod(s.values([periodKey(A)]), A)?.reservedMicroUsd).toBe(600_000)
  })
})

describe('a document call over an hour end', () => {
  it('settles and releases against the bucket its claim atMs was in, not the new hour bucket', () => {
    const s = store()
    s.run({ op: 'claim', account: A, month: M, need: { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 1 },
      limits, reservationId: 'm0', nowMs: T0 })
    const doc1 = s.claimDoc(DOC, 100, T0, 'doc-1').result.reservation as DocReservation
    expect(doc1.atMs).toBe(T0)
    // A second document call an hour later resets the hour bucket.
    const later = T0 + HOUR + 1000
    const doc2 = s.claimDoc(DOC2, 100, later, 'doc-2').result.reservation as DocReservation
    expect(readPeriod(s.values([periodKey(A)]), A)?.hour).toEqual({ startMs: later, microUsd: 100 })
    // Settling doc1 (claimed in the earlier hour) leaves the new hour bucket alone.
    s.run({ op: 'settleDoc', reservation: doc1, actualMicroUsd: 40, nowMs: T0 + 2 * HOUR })
    expect(readPeriod(s.values([periodKey(A)]), A)?.hour).toEqual({ startMs: later, microUsd: 100 })
    // doc2's release gives its own reserve back out of the hour bucket it was claimed in.
    s.run({ op: 'releaseDoc', reservation: doc2, nowMs: T0 + 2 * HOUR })
    expect(readPeriod(s.values([periodKey(A)]), A)?.hour).toEqual({ startMs: later, microUsd: 0 })
  })
})
