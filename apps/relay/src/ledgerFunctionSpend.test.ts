// Piece M1 (relay half): money and calls counted by function and model. Pure tests, invented names and amounts only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp, Reservation, UsageNeed } from './signatures'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import type { DocLedgerOp, DocNeed, DocReservation } from './signaturesReading'
import {
  FN_SPEND_ROWS_MAX, OTHER_FN, fnSpendKey, fnSpendOnSettle, readFnSpend,
} from './ledgerFunctionSpend'

const A = 'sub-0001'
const JAN = '2030-01'
const FEB = '2030-02'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 1_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const draft = (maxCostMicroUsd: number): UsageNeed => ({ kind: 'draft', matterId: M1, maxCostMicroUsd })

/** Runs ops over an in-memory store; values pass through JSON like the Durable Object's storage. */
function memoryLedger() {
  const data = new Map<string, string>()
  let n = 0
  function run<O extends LedgerOp>(op: O) {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) {
      const raw = data.get(key)
      if (raw !== undefined) values.set(key, JSON.parse(raw) as unknown)
    }
    const { result, writes } = applyLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, JSON.stringify(value))
    }
    return result
  }
  const id = () => 'res-' + String(++n)
  return {
    data,
    claim: (month: string, max: number) =>
      run({ op: 'claim', account: A, month, need: draft(max), limits, reservationId: id() }),
    settle: (reservation: Reservation, actualMicroUsd: number, extra?: { failed?: 'failed'; fn?: string; model?: string }) =>
      run({ op: 'settle', reservation, actualMicroUsd, ...(extra ?? {}) } as LedgerOp),
    release: (reservation: Reservation) => run({ op: 'release', reservation }),
  }
}

const okRes = (r: { ok: boolean; reservation?: Reservation }): Reservation => {
  expect(r.ok).toBe(true)
  if (!r.reservation) throw new Error('no reservation')
  return r.reservation
}

/** Decoded fnSpend rows from the string store. */
const rowsIn = (data: Map<string, string>, month: string) => {
  const raw = data.get(fnSpendKey(month))
  return raw === undefined ? null : readFnSpend(new Map([[fnSpendKey(month), JSON.parse(raw) as unknown]]), month)
}

describe('ledgerFunctionSpend: the pure counter', () => {
  it('a settled call adds one call and its settled amount to its fn and model row', () => {
    const values = new Map<string, unknown>()
    const writes = fnSpendOnSettle(values, JAN, { fn: 'extract', model: 'model-a' }, 40)
    expect([...writes.keys()]).toEqual([fnSpendKey(JAN)])
    expect(fnSpendKey(JAN)).toBe('fnSpend:2030-01')
    const next = new Map(values)
    for (const [k, v] of writes) next.set(k, v)
    expect(readFnSpend(next, JAN)).toEqual([{ fn: 'extract', model: 'model-a', calls: 1, microUsd: 40 }])
    const again = fnSpendOnSettle(next, JAN, { fn: 'extract', model: 'model-a' }, 60)
    for (const [k, v] of again) next.set(k, v)
    expect(readFnSpend(next, JAN)).toEqual([{ fn: 'extract', model: 'model-a', calls: 2, microUsd: 100 }])
  })

  it('without a function name and model nothing is written', () => {
    const values = new Map<string, unknown>()
    expect(fnSpendOnSettle(values, JAN, undefined, 40).size).toBe(0)
    expect(fnSpendOnSettle(values, JAN, { fn: '', model: 'model-a' }, 40).size).toBe(0)
    expect(fnSpendOnSettle(values, JAN, { fn: 'extract', model: '' }, 40).size).toBe(0)
  })

  it('the stored value carries no account, matter or paper', () => {
    const values = new Map<string, unknown>()
    const writes = fnSpendOnSettle(values, JAN, { fn: 'section.bail', model: 'model-a' }, 10)
    const text = JSON.stringify([...writes])
    expect(text).not.toContain(A)
    expect(text).not.toContain(M1)
    expect(text).not.toContain('petition')
    const stored = writes.get(fnSpendKey(JAN)) as { rows: Record<string, unknown>[] }
    expect(Object.keys(stored)).toEqual(['rows'])
    for (const row of stored.rows) expect(Object.keys(row).sort()).toEqual(['calls', 'fn', 'microUsd', 'model'])
  })

  it('a damaged stored value is left alone and nothing is thrown', () => {
    for (const bad of ['garbage', 7, { rows: 'no' }, { rows: [{ fn: 'x' }] }, { other: [] }, null]) {
      const values = new Map<string, unknown>([[fnSpendKey(JAN), bad]])
      expect(fnSpendOnSettle(values, JAN, { fn: 'extract', model: 'model-a' }, 5).size).toBe(0)
    }
  })

  it('with FN_SPEND_ROWS_MAX rows already there a new row goes to the one other row', () => {
    const rows = Array.from({ length: FN_SPEND_ROWS_MAX }, (_, i) => ({
      fn: `section.f${i}`, model: 'model-a', calls: 1, microUsd: 1,
    }))
    const values = new Map<string, unknown>([[fnSpendKey(JAN), { rows }]])
    const writes = fnSpendOnSettle(values, JAN, { fn: 'brand.new', model: 'model-b' }, 25)
    const next = new Map(values)
    for (const [k, v] of writes) next.set(k, v)
    const after = readFnSpend(next, JAN)
    expect(after).not.toBeNull()
    const other = after!.filter((row) => row.fn === OTHER_FN)
    expect(other).toEqual([{ fn: OTHER_FN, model: 'other', calls: 1, microUsd: 25 }])
    // An existing row still goes to itself, not to other.
    const again = fnSpendOnSettle(next, JAN, { fn: 'section.f0', model: 'model-a' }, 7)
    for (const [k, v] of again) next.set(k, v)
    expect(readFnSpend(next, JAN)![0]).toEqual({ fn: 'section.f0', model: 'model-a', calls: 2, microUsd: 8 })
  })

  it('a new month has its own key and leaves the old month alone', () => {
    const values = new Map<string, unknown>([[fnSpendKey(JAN), { rows: [{ fn: 'extract', model: 'model-a', calls: 1, microUsd: 3 }] }]])
    const writes = fnSpendOnSettle(values, FEB, { fn: 'extract', model: 'model-a' }, 9)
    expect([...writes.keys()]).toEqual([fnSpendKey(FEB)])
    expect(readFnSpend(values, JAN)).toEqual([{ fn: 'extract', model: 'model-a', calls: 1, microUsd: 3 }])
    expect(readFnSpend(new Map([...values, ...writes]), FEB)).toEqual([
      { fn: 'extract', model: 'model-a', calls: 1, microUsd: 9 },
    ])
  })
})

describe('ledger settle takes the optional fn and model', () => {
  it('a settled call with fn and model is counted once, with the settled amount', () => {
    const l = memoryLedger()
    const res = okRes(l.claim(JAN, 100_000))
    l.settle(res, 40_000, { fn: 'extract', model: 'model-a' })
    expect(JSON.parse(l.data.get(fnSpendKey(JAN)) as string)).toEqual({
      rows: [{ fn: 'extract', model: 'model-a', calls: 1, microUsd: 40_000 }],
    })
  })

  it('a call settled as failed is counted too: the money was spent', () => {
    const l = memoryLedger()
    const res = okRes(l.claim(JAN, 100_000))
    l.settle(res, 12_000, { failed: 'failed', fn: 'support_check', model: 'model-a' })
    expect(rowsIn(l.data, JAN)).toEqual([
      { fn: 'support_check', model: 'model-a', calls: 1, microUsd: 12_000 },
    ])
  })

  it('a released call is not counted', () => {
    const l = memoryLedger()
    const res = okRes(l.claim(JAN, 100_000))
    l.release(res)
    expect(l.data.has(fnSpendKey(JAN))).toBe(false)
  })

  it('the same reservation settled twice is counted once', () => {
    const l = memoryLedger()
    const res = okRes(l.claim(JAN, 100_000))
    l.settle(res, 40_000, { fn: 'extract', model: 'model-a' })
    l.settle(res, 40_000, { fn: 'extract', model: 'model-a' })
    expect(rowsIn(l.data, JAN)).toEqual([
      { fn: 'extract', model: 'model-a', calls: 1, microUsd: 40_000 },
    ])
  })

  it('without fn and model nothing is written to fnSpend', () => {
    const l = memoryLedger()
    const res = okRes(l.claim(JAN, 100_000))
    l.settle(res, 40_000)
    expect(l.data.has(fnSpendKey(JAN))).toBe(false)
  })

  it('a damaged fnSpend value is left alone and the settle works as today', () => {
    const l = memoryLedger()
    const res = okRes(l.claim(JAN, 100_000))
    l.data.set(fnSpendKey(JAN), JSON.stringify('garbage'))
    l.settle(res, 40_000, { fn: 'extract', model: 'model-a' })
    expect(l.data.get(fnSpendKey(JAN))).toBe(JSON.stringify('garbage'))
    expect(JSON.parse(l.data.get(`reservation:${res.id}`) as string).state).toBe('settled')
    expect(JSON.parse(l.data.get(`spend:${JAN}`) as string)).toBe(40_000)
  })

  it('the settle key list includes fnSpend so the Durable Object reads it', () => {
    const res = okRes(memoryLedger().claim(JAN, 100_000))
    const keys = ledgerKeys({ op: 'settle', reservation: res, actualMicroUsd: 1, fn: 'extract', model: 'model-a' })
    expect(keys).toContain(fnSpendKey(JAN))
    expect(keys.length).toBeLessThanOrEqual(100)
  })
})


/** Runs doc ledger ops over an in-memory store, the way the Durable Object does. */
function memoryDocLedger() {
  const data = new Map<string, string>()
  let n = 0
  function run<O extends DocLedgerOp>(op: O) {
    const values = new Map<string, unknown>()
    for (const key of docLedgerKeys(op)) {
      const raw = data.get(key)
      if (raw !== undefined) values.set(key, JSON.parse(raw) as unknown)
    }
    const { result, writes } = applyDocLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, JSON.stringify(value))
    }
    return result
  }
  const need = (maxCostMicroUsd: number): DocNeed => ({ docId: M1, purpose: 'read', maxCostMicroUsd, paper: 'summary' })
  return {
    data,
    claimDoc: (month: string, max: number) =>
      run({ op: 'claimDoc', account: A, month, need: need(max), limits, reservationId: 'doc-res-' + String(++n) }),
    settleDoc: (reservation: DocReservation, actualMicroUsd: number,
      extra?: { failed?: 'failed'; fn?: string; model?: string; answeredModel?: string }) =>
      run({ op: 'settleDoc', reservation, actualMicroUsd, ...(extra ?? {}) } as DocLedgerOp),
    releaseDoc: (reservation: DocReservation) => run({ op: 'releaseDoc', reservation }),
  }
}

describe('ledger settleDoc takes the optional fn and model', () => {
  const okDocRes = (r: { ok: boolean; reservation?: DocReservation }): DocReservation => {
    expect(r.ok).toBe(true)
    if (!r.reservation) throw new Error('no reservation')
    return r.reservation
  }
  it('a settled document call is counted once, failed is counted, released is not', () => {
    const l = memoryDocLedger()
    const good = okDocRes(l.claimDoc(JAN, 100_000))
    l.settleDoc(good, 40_000, { fn: 'reading.summary', model: 'model-a', answeredModel: 'model-answered-a' })
    expect(rowsIn(l.data, JAN)).toEqual([
      { fn: 'reading.summary', model: 'model-a', calls: 1, microUsd: 40_000, answeredModel: 'model-answered-a' },
    ])
    l.settleDoc(good, 40_000, { fn: 'reading.summary', model: 'model-a' })
    expect(rowsIn(l.data, JAN)).toEqual([
      { fn: 'reading.summary', model: 'model-a', calls: 1, microUsd: 40_000, answeredModel: 'model-answered-a' },
    ])
    const failed = okDocRes(l.claimDoc(JAN, 100_000))
    l.settleDoc(failed, 12_000, { failed: 'failed', fn: 'reading.review', model: 'model-b' })
    const released = okDocRes(l.claimDoc(JAN, 100_000))
    l.releaseDoc(released)
    expect(rowsIn(l.data, JAN)).toEqual([
      { fn: 'reading.summary', model: 'model-a', calls: 1, microUsd: 40_000, answeredModel: 'model-answered-a' },
      { fn: 'reading.review', model: 'model-b', calls: 1, microUsd: 12_000 },
    ])
  })
  it('the newest answeredModel overwrites and a longer name is cut to 100 characters', () => {
    const l = memoryDocLedger()
    const res = okDocRes(l.claimDoc(JAN, 100_000))
    l.settleDoc(res, 5, { fn: 'reading.summary', model: 'model-a', answeredModel: 'first-name' })
    const res2 = okDocRes(l.claimDoc(JAN, 100_000))
    const long = 'm'.repeat(150)
    l.settleDoc(res2, 6, { fn: 'reading.summary', model: 'model-a', answeredModel: long })
    expect(rowsIn(l.data, JAN)).toEqual([
      { fn: 'reading.summary', model: 'model-a', calls: 2, microUsd: 11, answeredModel: 'm'.repeat(100) },
    ])
  })
})

describe('the counter key is read only when a settle names its function and model', () => {
  const res: Reservation = { id: 'r-key', kind: 'model', account: A, month: JAN, microUsd: 1_000 }
  const docRes = { ...res, docId: M1, purpose: 'read' } as unknown as DocReservation
  const named = { fn: 'extract', model: 'model-a' }
  it('settle: one key more with both names, none without', () => {
    const plain = ledgerKeys({ op: 'settle', reservation: res, actualMicroUsd: 1 })
    expect(plain).not.toContain(fnSpendKey(JAN))
    expect(ledgerKeys({ op: 'settle', reservation: res, actualMicroUsd: 1, ...named }).filter((k) => !plain.includes(k)))
      .toEqual([fnSpendKey(JAN)])
    expect(ledgerKeys({ op: 'release', reservation: res })).not.toContain(fnSpendKey(JAN))
  })
  it('settleDoc: one key more with both names, none without', () => {
    const plain = docLedgerKeys({ op: 'settleDoc', reservation: docRes, actualMicroUsd: 1 })
    expect(plain).not.toContain(fnSpendKey(JAN))
    expect(docLedgerKeys({ op: 'settleDoc', reservation: docRes, actualMicroUsd: 1, ...named })
      .filter((k) => !plain.includes(k))).toEqual([fnSpendKey(JAN)])
  })
})
