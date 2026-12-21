// PLAN3 3b, WIRE3B W3: the ledger merge of the caps. claim and claimDoc call periodOnClaim, then capsOnClaim with the
// plan periodOnClaim returned; a stop is `limit_reached` and writes only limitHits; reservations carry paperId and
// atMs; settle/release merge the period and cap writes; the Durable Object reads at most 100 keys per step, lists the
// paperCost keys of one account for reset-counter and sweeps old paperCost keys. Invented ids and amounts only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LedgerOp, Reservation, UsageLedger } from './signatures'
import type { DocClaimResult, DocLedgerOp, DocReservation } from './signaturesReading'
import { applyLedgerOp, ledgerKeys, mergeDisjoint, periodAndCaps } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import { LEDGER_OBJECT_NAME, STEP_KEYS_MAX, UsageLedgerDO, createDoLedger } from './ledgerDo'
import { PAPER_COST_KEEP_MS } from './ledgerCaps'

const A = 'sub-0001'
const JAN = '2030-01'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e01'
const M2 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e02'
const DOC = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const NOW = Date.UTC(2030, 0, 15, 6, 0, 0) // 11:30 IST
const DAY = 86_400_000

const base: Limits = {
  draftsPerMonth: 2,
  summaryReviewPerMonth: 5,
  pagesPerDocument: 40,
  followUpsPerDocument: 2,
  followUpWarnRemaining: 1,
  modelSpendCeilingMicroUsd: 10_000_000,
  ikSpendCapMicroUsdPerAccount: 0,
}
// Plan amounts 1/5 and 2/10 style: a $1 period, $5 paper and wide hour/day windows unless a test narrows one.
const withRule = (rule: 'on' | 'off', over: Record<string, unknown> = {}): Limits => ({
  ...base,
  draftPeriod: { rule, microUsd: 1_000_000, drafts: 10, days: 30, autoRenew: false, perDocumentMicroUsd: 5_000_000,
    perHourMicroUsd: 10_000_000, perDayMicroUsd: 10_000_000, draftsPerDay: 10, ...over } as Limits['draftPeriod'],
})

/** The store the Durable Object is: read the keys the op names, apply, write the one map it returns. */
function store() {
  const data = new Map<string, unknown>()
  const read = (keys: string[]) => {
    const values = new Map<string, unknown>()
    for (const key of keys) if (data.has(key)) values.set(key, structuredClone(data.get(key)))
    return values
  }
  const run = (op: LedgerOp) => {
    const applied = applyLedgerOp(read(ledgerKeys(op)), op)
    for (const [key, value] of applied.writes) if (value !== null) data.set(key, value)
    return applied
  }
  const runDoc = (op: DocLedgerOp) => {
    const applied = applyDocLedgerOp(read(docLedgerKeys(op)), op)
    for (const [key, value] of applied.writes) if (value !== null) data.set(key, value)
    return applied
  }
  return { data, run, runDoc }
}

const claim = (matterId: string, max: number, limits: Limits, id = 'r-' + matterId.slice(-2), nowMs = NOW): LedgerOp =>
  ({ op: 'claim', account: A, month: JAN, need: { kind: 'draft', matterId, maxCostMicroUsd: max, paper: 'petition' },
    limits, reservationId: id, nowMs })

describe('claim (ledger.ts) with the caps', () => {
  it('one write set holds usage + spend + period + paperCost + throttle, and the reservation names paper and time', () => {
    const s = store()
    const { result, writes } = s.run(claim(M1, 200_000, withRule('on')))
    expect(result).toMatchObject({ ok: true })
    expect([...writes.keys()].sort()).toEqual([
      `paperCost:${A}:${M1}`, `period:${A}`, `reservation:r-01`, `spend:${JAN}`, `spendBy:${JAN}:${A}`,
      `throttle:${A}`, `usage:${JAN}:${A}`,
    ].sort())
    expect(writes.get(`paperCost:${A}:${M1}`)).toEqual({ reservedMicroUsd: 200_000, settledMicroUsd: 0, firstMs: NOW,
      lastMs: NOW })
    if (result !== null && typeof result === 'object' && 'ok' in result && result.ok) {
      expect(result.reservation).toMatchObject({ paperId: M1, atMs: NOW, period: 1 })
    }
    expect(writes.get('reservation:r-01')).toMatchObject({ paperId: M1, atMs: NOW })
  })

  it('a refused claim (rule on) is limit_reached, writes ONLY limitHits and never starts a period', () => {
    const s = store()
    const { result, writes } = s.run(claim(M1, 1_200_000, withRule('on')))
    expect(result).toMatchObject({ ok: false, reason: 'limit_reached', stop: { limit: 'period_dollars' } })
    expect([...writes.keys()]).toEqual([`limitHits:${A}`])
    expect(s.data.has(`period:${A}`)).toBe(false)
    expect(s.data.has(`usage:${JAN}:${A}`)).toBe(false)
  })

  it('rule off: the same claim goes on and the would-be stop is counted dry', () => {
    const s = store()
    const { result, writes } = s.run(claim(M1, 1_200_000, withRule('off')))
    expect(result).toMatchObject({ ok: true })
    expect(writes.get(`limitHits:${A}`)).toMatchObject({ period_dollars: { n: 1, dry: true } })
  })

  it('rule on (C9): draftsPerMonth no longer refuses a draft; the period decides', () => {
    const s = store()
    const limits = withRule('on')
    for (const m of [M1, M2, '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e03']) {
      expect(s.run(claim(m, 10_000, limits)).result).toMatchObject({ ok: true })
    }
    // Rule off keeps the month allowance of 2.
    const t = store()
    t.run(claim(M1, 10_000, withRule('off')))
    t.run(claim(M2, 10_000, withRule('off')))
    expect(t.run(claim('3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e03', 10_000, withRule('off'))).result)
      .toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('rule on: a damaged period or cap key reaches the caller (503); rule off: the claim goes on as today', () => {
    for (const key of [`period:${A}`, `throttle:${A}`, `paperCost:${A}:${M1}`, `advPlan:${A}`]) {
      const s = store()
      s.data.set(key, 'garbage')
      expect(() => s.run(claim(M1, 10_000, withRule('on'))), key).toThrow(/unreadable/)
      expect(s.data.get(key)).toBe('garbage')
      const t = store()
      t.data.set(key, 'garbage')
      expect(t.run(claim(M1, 10_000, withRule('off'))).result, key).toMatchObject({ ok: true })
      expect(t.data.get(key)).toBe('garbage')
    }
  })

  it('settle moves the reserve to the actual in period and paperCost; release gives it back', () => {
    const s = store()
    const claimed = s.run(claim(M1, 200_000, withRule('on')))
    const reservation = (claimed.result as { reservation: Reservation }).reservation
    const settled = s.run({ op: 'settle', reservation, actualMicroUsd: 50_000, nowMs: NOW + 1_000 })
    expect(settled.writes.get(`paperCost:${A}:${M1}`)).toEqual({ reservedMicroUsd: 0, settledMicroUsd: 50_000,
      firstMs: NOW, lastMs: NOW + 1_000 })
    expect(s.data.get(`period:${A}`)).toMatchObject({ reservedMicroUsd: 0, settledMicroUsd: 50_000 })
    const again = s.run(claim(M1, 100_000, withRule('on'), 'r-again'))
    const res2 = (again.result as { reservation: Reservation }).reservation
    s.run({ op: 'release', reservation: res2, nowMs: NOW + 2_000 })
    expect(s.data.get(`paperCost:${A}:${M1}`)).toEqual({ reservedMicroUsd: 0, settledMicroUsd: 50_000, firstMs: NOW,
      lastMs: NOW + 2_000 })
  })

  it('a reservation from before 3b (no paperId, no atMs) settles and touches no cap key', () => {
    const s = store()
    const claimed = s.run(claim(M1, 200_000, withRule('off')))
    const reservation = (claimed.result as { reservation: Reservation }).reservation
    const stored = s.data.get('reservation:r-01') as Record<string, unknown>
    delete stored.paperId
    delete stored.atMs
    const { paperId: _p, atMs: _t, ...old } = reservation
    const settled = s.run({ op: 'settle', reservation: old, actualMicroUsd: 50_000, nowMs: NOW + 1_000 })
    expect(settled.writes.has(`paperCost:${A}:${M1}`)).toBe(false)
    expect(settled.writes.has(`throttle:${A}`)).toBe(false)
    expect(settled.writes.get(`spend:${JAN}`)).toBe(50_000)
  })

  it('period and cap writes of one step are disjoint: a key written by both is an error', () => {
    const s = store()
    const claimed = s.run(claim(M1, 200_000, withRule('on')))
    const reservation = (claimed.result as { reservation: Reservation }).reservation
    const settled = s.run({ op: 'settle', reservation, actualMicroUsd: 1, nowMs: NOW })
    expect(settled.writes.has(`period:${A}`)).toBe(true)
    expect(settled.writes.has(`paperCost:${A}:${M1}`)).toBe(true)
    expect(() => mergeDisjoint(new Map(), new Map([['k', 1]]), new Map([['k', 2]]))).toThrow(/one key twice/)
    expect(periodAndCaps(() => new Map([['a', 1]]), () => new Map([['b', 2]]))).toEqual(new Map([['a', 1], ['b', 2]]))
    expect(() => periodAndCaps(() => new Map([['a', 1]]), () => new Map([['a', 2]]))).toThrow(/one key twice/)
  })

  it('key counts (C10): claim 14, settle 11, release 10, all far under the step limit', () => {
    const op = claim(M1, 1, withRule('on'))
    expect(ledgerKeys(op)).toHaveLength(14)
    const res: Reservation = { id: 'r', kind: 'model', account: A, month: JAN, microUsd: 1, paper: 'petition', period: 1,
      paperId: M1, atMs: NOW }
    expect(ledgerKeys({ op: 'settle', reservation: res, actualMicroUsd: 1 })).toHaveLength(11)
    expect(ledgerKeys({ op: 'release', reservation: res })).toHaveLength(10)
    expect(ledgerKeys({ op: 'settle', reservation: res, actualMicroUsd: 1 }).length).toBeLessThanOrEqual(STEP_KEYS_MAX)
  })
})

describe('claimDoc (ledgerDoc.ts) with the caps', () => {
  const docClaim = (max: number, limits: Limits, id = 'd1'): DocLedgerOp => ({ op: 'claimDoc', account: A, month: JAN,
    need: { docId: DOC, purpose: 'read', maxCostMicroUsd: max }, limits, reservationId: id, nowMs: NOW })

  it('DocLimitRefusal carries followUpsUsed and writes only limitHits', () => {
    const s = store()
    const { result, writes } = s.runDoc(docClaim(6_000_000, withRule('on', { microUsd: 0 })))
    const refused = result as DocClaimResult
    expect(refused).toMatchObject({ ok: false, reason: 'limit_reached', followUpsUsed: 0,
      stop: { limit: 'paper_dollars' } })
    expect([...writes.keys()]).toEqual([`limitHits:${A}`])
  })

  it('an allowed document call reserves in paperCost:<account>:<docId>; its reservation names paperId and atMs', () => {
    const s = store()
    const { result, writes } = s.runDoc(docClaim(100_000, withRule('on')))
    expect(result).toMatchObject({ ok: true, reservation: { paperId: DOC, atMs: NOW } })
    expect(writes.get(`paperCost:${A}:${DOC}`)).toEqual({ reservedMicroUsd: 100_000, settledMicroUsd: 0, firstMs: NOW,
      lastMs: NOW })
    const reservation = (result as { reservation: DocReservation }).reservation
    s.runDoc({ op: 'settleDoc', reservation, actualMicroUsd: 30_000, nowMs: NOW + 1 })
    expect(s.data.get(`paperCost:${A}:${DOC}`)).toEqual({ reservedMicroUsd: 0, settledMicroUsd: 30_000, firstMs: NOW,
      lastMs: NOW + 1 })
  })

  it('reads advPlan:<account>, never periodPlan:<account>', () => {
    const keys = docLedgerKeys(docClaim(1, withRule('on')))
    expect(keys).toContain(`advPlan:${A}`)
    expect(keys.some((k) => k.startsWith('periodPlan:'))).toBe(false)
    expect(keys).toHaveLength(14)
  })

  it('rule on: a damaged cap key reaches the caller; rule off: the call goes on', () => {
    const s = store()
    s.data.set(`throttle:${A}`, 'garbage')
    expect(() => s.runDoc(docClaim(1, withRule('on')))).toThrow(/unreadable/)
    expect(s.runDoc(docClaim(1, withRule('off'))).result).toMatchObject({ ok: true })
  })
})

// ---- the Durable Object: the real queue, the paperCost listing and the sweep ------------------------------------

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function fakeState(data: Map<string, unknown>): DurableObjectState {
  const storage = {
    async get(keys: string[]) {
      await tick()
      const out = new Map<string, unknown>()
      for (const k of keys) if (data.has(k)) out.set(k, structuredClone(data.get(k)))
      return out
    },
    async put(entries: Record<string, unknown>) {
      await tick()
      for (const [k, v] of Object.entries(entries)) data.set(k, structuredClone(v))
    },
    async delete(keys: string[]) {
      await tick()
      for (const k of keys) data.delete(k)
      return keys.length
    },
    async list(opts: { prefix: string; limit?: number; startAfter?: string }) {
      await tick()
      const keys = [...data.keys()].filter((k) => k.startsWith(opts.prefix) && (opts.startAfter === undefined
        || k > opts.startAfter)).sort().slice(0, opts.limit ?? Infinity)
      return new Map(keys.map((k) => [k, structuredClone(data.get(k))]))
    },
  }
  return { storage } as unknown as DurableObjectState
}

function ledgerOver(data: Map<string, unknown>): { ledger: UsageLedger; object: UsageLedgerDO } {
  const object = new UsageLedgerDO(fakeState(data), {})
  const ns = {
    idFromName: (name: string) => {
      expect(name).toBe(LEDGER_OBJECT_NAME)
      return name
    },
    get: () => ({ fetch: (url: string, init: RequestInit) => object.fetch(new Request(url, init)) }),
  } as unknown as DurableObjectNamespace
  return { ledger: createDoLedger(ns), object }
}

describe('UsageLedgerDO with the caps', () => {
  it('two claims at the last dollar through the real queue: the second is limit_reached', async () => {
    const data = new Map<string, unknown>()
    const { ledger } = ledgerOver(data)
    const limits = withRule('on')
    const need = (m: string) => ({ kind: 'draft' as const, matterId: m, maxCostMicroUsd: 600_000 })
    const [a, b] = await Promise.all([ledger.claim(A, JAN, need(M1), limits), ledger.claim(A, JAN, need(M2), limits)])
    const answers = [a, b].map((r) => (r.ok ? 'ok' : r.reason)).sort()
    expect(answers).toEqual(['limit_reached', 'ok'])
    expect(data.get(`limitHits:${A}`)).toMatchObject({ period_dollars: { n: 1, dry: false } })
  })

  it('the sweep deletes a paperCost key last used over 60 days ago and keeps the rest', async () => {
    const now = Date.now()
    const data = new Map<string, unknown>([
      [`paperCost:${A}:old`, { reservedMicroUsd: 0, settledMicroUsd: 5, firstMs: 0, lastMs: now - PAPER_COST_KEEP_MS - DAY }],
      [`paperCost:${A}:recent`, { reservedMicroUsd: 0, settledMicroUsd: 5, firstMs: 0, lastMs: now - DAY }],
      [`paperCost:${A}:held`, { reservedMicroUsd: 7, settledMicroUsd: 5, firstMs: 0, lastMs: now - PAPER_COST_KEEP_MS - DAY }],
      // A record of an older build without lastMs counts from its firstMs (sweepablePaperCostKeys in ledgerCaps):
      // first used 90 days ago, it is swept; one first used yesterday is kept.
      [`paperCost:${A}:nolast-old`, { reservedMicroUsd: 0, settledMicroUsd: 5, firstMs: now - 90 * DAY }],
      [`paperCost:${A}:nolast-recent`, { reservedMicroUsd: 0, settledMicroUsd: 5, firstMs: now - DAY }],
    ])
    const { object } = ledgerOver(data)
    await object.alarm()
    expect([...data.keys()].filter((k) => k.startsWith('paperCost:')).sort()).toEqual([
      `paperCost:${A}:held`, `paperCost:${A}:nolast-recent`, `paperCost:${A}:recent`,
    ])
  })

  it('the paperCost listing pages in batches of 100: 250 stale keys over three batches are all swept', async () => {
    const now = Date.now()
    const data = new Map<string, unknown>()
    for (let i = 0; i < 250; i += 1) {
      data.set(`paperCost:${A}:p${String(i).padStart(3, '0')}`,
        { reservedMicroUsd: 0, settledMicroUsd: 1, firstMs: 0, lastMs: now - PAPER_COST_KEEP_MS - DAY })
    }
    const { object } = ledgerOver(data)
    await object.alarm()
    expect([...data.keys()].filter((k) => k.startsWith('paperCost:'))).toHaveLength(0)
  })

  it('H1: a burst of 60 new-matter claims with drafts 51 lets 51 pass; 120 with drafts 100 lets 100 pass', async () => {
    for (const [drafts, calls] of [[51, 60], [100, 120]] as const) {
      const data = new Map<string, unknown>()
      const { ledger } = ledgerOver(data)
      const limits = withRule('on', { drafts, draftsPerDay: 0, microUsd: 0, perDocumentMicroUsd: 0, perHourMicroUsd: 0,
        perDayMicroUsd: 0 })
      const needs = Array.from({ length: calls }, (_, i) => ({ kind: 'draft' as const,
        matterId: `3f2b8c1e-5d4a-4c7b-9e1f-${String(i).padStart(12, '0')}`, maxCostMicroUsd: 1_000 }))
      const results = await Promise.all(needs.map((n) => ledger.claim(A, JAN, n, limits)))
      const ok = results.filter((r) => r.ok).length
      const stopped = results.filter((r) => !r.ok && r.reason === 'limit_reached' && r.stop.limit === 'period_drafts').length
      expect(ok, `drafts ${drafts}`).toBe(drafts)
      expect(stopped, `drafts ${drafts}`).toBe(calls - drafts)
      const stored = data.get(`period:${A}`) as { open: Record<string, number>; draftIds: string[]; drafts: number }
      expect(Object.keys(stored.open).length).toBe(50)
      expect(stored.draftIds).toHaveLength(drafts - 50)
      expect(stored.drafts).toBe(drafts - 50)
    }
  })

  it('M1: an auto-renewal through the real DO deletes the 121st history row in the same step as the write', async () => {
    const now = Date.now()
    const plan = { microUsd: 0, drafts: 0, days: 1, perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0,
      draftsPerDay: 0, autoRenew: true }
    const record = { v: 1, n: 121, startMs: now - 5 * DAY, enforced: true, plan, reservedMicroUsd: 0,
      settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open: {}, docs: {}, hour: { startMs: now - 5 * DAY, microUsd: 0 },
      day: { day: '2030-01-15', microUsd: 0, drafts: 0 }, papers: {}, usedDays: 0, lastUsedDay: null, endedMs: null,
      endedBy: null }
    const data = new Map<string, unknown>([
      [`period:${A}`, record],
      [`advPlan:${A}`, { v: 1, autoRenew: true }],
      [`periodHist:${A}:1`, { ...record, n: 1 }],
    ])
    const { ledger } = ledgerOver(data)
    const limits: Limits = { ...base, draftPeriod: { rule: 'on', microUsd: 0, drafts: 0, days: 1, autoRenew: true,
      perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0 } }
    const answer = await ledger.claim(A, JAN, { kind: 'draft', matterId: M1, maxCostMicroUsd: 1_000 }, limits)
    expect(answer).toMatchObject({ ok: true })
    expect(data.has(`periodHist:${A}:1`)).toBe(false)
    expect(data.get(`periodHist:${A}:121`)).toMatchObject({ n: 121, endedBy: 'days', renewedBy: 'auto' })
    expect(data.get(`period:${A}`)).toMatchObject({ n: 122, endedMs: null })
  })

  it('M1: settle and release through the real DO never delete a stored key', async () => {
    const data = new Map<string, unknown>([[`periodHist:${A}:1`, { sentinel: true }]])
    const { ledger } = ledgerOver(data)
    const limits = withRule('on', { microUsd: 0, perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0,
      draftsPerDay: 0 })
    const need = (m: string) => ({ kind: 'draft' as const, matterId: m, maxCostMicroUsd: 1_000 })
    const first = await ledger.claim(A, JAN, need(M1), limits)
    expect(first.ok).toBe(true)
    const res1 = (first as { reservation: Reservation }).reservation
    const beforeSettle = [...data.keys()]
    await ledger.settle(res1, 50)
    expect(beforeSettle.every((k) => data.has(k))).toBe(true)
    const second = await ledger.claim(A, JAN, need(M2), limits)
    const res2 = (second as { reservation: Reservation }).reservation
    const beforeRelease = [...data.keys()]
    await ledger.release(res2)
    expect(beforeRelease.every((k) => data.has(k))).toBe(true)
    expect(data.has(`periodHist:${A}:1`)).toBe(true)
  })

  it('L3: a document call with no period is not refused by the allowance dollars', () => {
    const s = store()
    const op: DocLedgerOp = { op: 'claimDoc', account: A, month: JAN,
      need: { docId: DOC, purpose: 'read', maxCostMicroUsd: 2_000 },
      limits: withRule('on', { microUsd: 1_000, perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0 }), reservationId: 'd1', nowMs: NOW }
    const out = s.runDoc(op)
    expect(out.result).toMatchObject({ ok: true })
    expect(s.data.has(`period:${A}`)).toBe(false)
    expect(out.writes.has(`limitHits:${A}`)).toBe(false)
  })
})
