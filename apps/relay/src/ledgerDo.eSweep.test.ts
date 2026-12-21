// E-SWEEP (PLAN3 3b/3c), through the real Durable Object (UsageLedgerDO) and its storage:
// 1. the daily sweep deletes what ledgerCaps.sweepablePaperCostKeys names (lastMs, else firstMs, over 60 days ago;
//    nothing reserved) and keeps the rest; 2. moreReqDay keys of an earlier India day are swept;
// 3. a summary or review writes no paperCost key, its single call is still held to the document cap, and an old
//    reservation carrying such a paperId still settles; 4. reset-counter paper_dollars clears every paperCost key of
//    that advocate only, for 0, 1, 100, 101 and 250 keys, and its audit row says what was cleared;
// 5. no storage get, put or delete ever names over 128 keys (the fake refuses it).
// Sample address advocate@example.com only; invented ids and amounts.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { indiaDay } from '@arzi/core/indiaTime'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { Reservation } from './signatures'
import { UsageLedgerDO } from './ledgerDo'
import { PAPER_COST_KEEP_MS, paperCostKey } from './ledgerCaps'
import { staleMoreReqDayKeys } from './ledgerMoreOps'

const A = 'sub-0001'
const B = 'sub-0002'
const JAN = '2030-01'
const NOW = Date.UTC(2030, 0, 15, 6, 0, 0)
const DAY = 86_400_000
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const EMAIL = 'advocate@example.com'
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`

const base: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 2,
  followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 10_000_000, ikSpendCapMicroUsdPerAccount: 0,
}
const withRule = (rule: 'on' | 'off', over: Record<string, unknown> = {}): Limits => ({
  ...base,
  draftPeriod: {
    rule, microUsd: 5_000_000, drafts: 10, days: 30, autoRenew: false, perDocumentMicroUsd: 5_000_000,
    perHourMicroUsd: 10_000_000, perDayMicroUsd: 10_000_000, draftsPerDay: 10, ...over,
  } as Limits['draftPeriod'],
})

const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}

/** A fake Durable Object storage that refuses any get, put or delete naming more than 128 keys (platform limit). */
function fakeStorage(data: Map<string, unknown>) {
  const calls = { maxGet: 0, maxPut: 0, maxDelete: 0, deletes: 0 }
  let alarm: number | null = null
  const check = (n: number, kind: string): void => {
    if (n > 128) throw new Error(`usage ledger ${kind} names ${String(n)} keys`)
  }
  const storage = {
    async get(keys: string[]) {
      check(keys.length, 'get')
      calls.maxGet = Math.max(calls.maxGet, keys.length)
      const out = new Map<string, unknown>()
      for (const k of keys) if (data.has(k)) out.set(k, structuredClone(data.get(k)))
      return out
    },
    async put(entries: Record<string, unknown>) {
      const keys = Object.keys(entries)
      check(keys.length, 'put')
      calls.maxPut = Math.max(calls.maxPut, keys.length)
      for (const [k, v] of Object.entries(entries)) data.set(k, structuredClone(v))
    },
    async delete(keys: string[]) {
      check(keys.length, 'delete')
      calls.maxDelete = Math.max(calls.maxDelete, keys.length)
      calls.deletes += 1
      for (const k of keys) data.delete(k)
      return keys.length
    },
    async list(opts: { prefix: string; limit?: number; startAfter?: string }) {
      const keys = [...data.keys()]
        .filter((k) => k.startsWith(opts.prefix) && (opts.startAfter === undefined || k > opts.startAfter))
        .sort().slice(0, opts.limit ?? Infinity)
      return new Map(keys.map((k) => [k, structuredClone(data.get(k))]))
    },
    async getAlarm() { return alarm },
    async setAlarm(atMs: number) { alarm = atMs },
  }
  return { storage, calls, alarm: () => alarm }
}

function makeDo(data: Map<string, unknown>) {
  const fake = fakeStorage(data)
  const object = new UsageLedgerDO({ storage: fake.storage } as unknown as DurableObjectState, {})
  const post = async <R>(op: unknown): Promise<R> => {
    const res = await object.fetch(new Request('https://ledger.invalid/', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(op),
    }))
    expect(res.status).toBe(200)
    return ((await res.json()) as { result: R }).result
  }
  return { object, post, calls: fake.calls, alarm: fake.alarm }
}

const paperCostKeysIn = (data: Map<string, unknown>): string[] =>
  [...data.keys()].filter((k) => k.startsWith('paperCost:')).sort()

const summaryClaim = (maxCostMicroUsd: number, limits: Limits, id: string) => ({
  op: 'claim', account: A, month: JAN, reservationId: id, nowMs: NOW, limits,
  need: { kind: 'summaryReview', maxCostMicroUsd, paper: 'summary' },
})

describe('the daily sweep of paperCost keys (sweepablePaperCostKeys from ledgerCaps)', () => {
  it('deletes exactly what the rule names: lastMs (else firstMs) over 60 days ago and nothing reserved', async () => {
    const now = Date.now()
    const data = new Map<string, unknown>([
      [paperCostKey(A, 'old-last'), { reservedMicroUsd: 0, settledMicroUsd: 5, firstMs: 0, lastMs: now - PAPER_COST_KEEP_MS - DAY }],
      // A record of an older build without lastMs counts from its firstMs (the rule in ledgerCaps.ts).
      [paperCostKey(A, 'old-nolast'), { reservedMicroUsd: 0, settledMicroUsd: 5, firstMs: now - PAPER_COST_KEEP_MS - DAY }],
      [paperCostKey(A, 'recent-nolast'), { reservedMicroUsd: 0, settledMicroUsd: 5, firstMs: now - DAY }],
      [paperCostKey(A, 'recent'), { reservedMicroUsd: 0, settledMicroUsd: 5, firstMs: 0, lastMs: now - DAY }],
      [paperCostKey(A, 'held'), { reservedMicroUsd: 7, settledMicroUsd: 5, firstMs: 0, lastMs: now - PAPER_COST_KEEP_MS - DAY }],
      [paperCostKey(A, 'damaged'), 'garbage'],
    ])
    const { object, alarm, calls } = makeDo(data)
    await object.alarm()
    expect(paperCostKeysIn(data)).toEqual([
      paperCostKey(A, 'damaged'), paperCostKey(A, 'held'), paperCostKey(A, 'recent'), paperCostKey(A, 'recent-nolast'),
    ].sort())
    expect(alarm()).not.toBeNull()
    expect(Math.max(calls.maxGet, calls.maxPut, calls.maxDelete)).toBeLessThanOrEqual(128)
  })
})

describe('the daily sweep of moreReqDay keys', () => {
  it('deletes every moreReqDay key of an earlier India day and keeps today, later and damaged ones', async () => {
    const now = Date.now()
    const today = indiaDay(now)
    const yesterday = indiaDay(now - DAY)
    const tomorrow = indiaDay(now + DAY)
    const data = new Map<string, unknown>([
      [`moreReqDay:${A}`, { v: 1, day: yesterday, n: 3 }],
      [`moreReqDay:${B}`, { v: 1, day: today, n: 1 }],
      ['moreReqDay:sub-0003', { v: 1, day: tomorrow, n: 1 }],
      ['moreReqDay:sub-0004', 'garbage'],
      ['moreReqDay:sub-0005', { v: 1, day: '2020-01-01', n: 1 }],
    ])
    const { object, alarm } = makeDo(data)
    await object.alarm()
    expect([...data.keys()].filter((k) => k.startsWith('moreReqDay:')).sort())
      .toEqual([`moreReqDay:${B}`, 'moreReqDay:sub-0003', 'moreReqDay:sub-0004'].sort())
    expect(alarm()).not.toBeNull()
    expect(staleMoreReqDayKeys(new Map([[`moreReqDay:${A}`, { v: 1, day: yesterday, n: 1 }]]), now))
      .toEqual([`moreReqDay:${A}`])
    expect(staleMoreReqDayKeys(new Map([[`moreReqDay:${A}`, { v: 1, day: today, n: 1 }]]), now)).toEqual([])
  })

  it('a large sweep deletes in batches of at most 100 keys and no storage call names over 128', async () => {
    const now = Date.now()
    const data = new Map<string, unknown>()
    for (let i = 0; i < 250; i += 1) {
      data.set(paperCostKey(A, 'p' + String(i).padStart(3, '0')),
        { reservedMicroUsd: 0, settledMicroUsd: 1, firstMs: 0, lastMs: now - PAPER_COST_KEEP_MS - DAY })
    }
    const yesterday = indiaDay(now - DAY)
    for (let i = 0; i < 150; i += 1) data.set(`moreReqDay:sub-${String(i).padStart(4, '0')}`, { v: 1, day: yesterday, n: 1 })
    const { object, calls } = makeDo(data)
    await object.alarm()
    expect([...data.keys()].filter((k) => k.startsWith('paperCost:') || k.startsWith('moreReqDay:'))).toHaveLength(0)
    expect(calls.deletes).toBeGreaterThan(0)
    expect(calls.maxDelete).toBeLessThanOrEqual(100)
    expect(Math.max(calls.maxGet, calls.maxPut, calls.maxDelete)).toBeLessThanOrEqual(128)
  })
})

describe('a summary or review writes no paperCost key', () => {
  it('claim writes no paperCost key; its reservation carries paperId = reservationId; settle and release write none', async () => {
    const data = new Map<string, unknown>()
    const { post } = makeDo(data)
    const claimed = await post<{ ok: true; reservation: Reservation }>(summaryClaim(500_000, withRule('on'), 'r-sum-1'))
    expect(claimed.ok).toBe(true)
    // The object's own reservation id is the paper id for a summary or review (it names no paper).
    expect(claimed.reservation.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(claimed.reservation.paperId).toBe(claimed.reservation.id)
    expect(paperCostKeysIn(data)).toEqual([])
    await post({ op: 'settle', reservation: claimed.reservation, actualMicroUsd: 100_000, nowMs: NOW + 1 })
    expect(paperCostKeysIn(data)).toEqual([])
    const again = await post<{ ok: true; reservation: Reservation }>(summaryClaim(400_000, withRule('on'), 'r-sum-2'))
    await post({ op: 'release', reservation: again.reservation, nowMs: NOW + 2 })
    expect(paperCostKeysIn(data)).toEqual([])
    // The rest of the step still counted: the throttle key and the reservation exist (a period starts at a draft).
    expect(data.has(`throttle:${A}`)).toBe(true)
    expect(data.has(`reservation:${claimed.reservation.id}`)).toBe(true)
  })

  it('rule off: a summary claim writes no paperCost key either', async () => {
    const data = new Map<string, unknown>()
    const { post } = makeDo(data)
    const claimed = await post<{ ok: true }>(summaryClaim(500_000, withRule('off'), 'r-sum-off'))
    expect(claimed.ok).toBe(true)
    expect(paperCostKeysIn(data)).toEqual([])
  })

  it('its single call is still held to the document cap: a reserve above perDocumentMicroUsd is limit_reached', async () => {
    const data = new Map<string, unknown>()
    const { post, calls } = makeDo(data)
    const wide = withRule('on', { microUsd: 100_000_000, perHourMicroUsd: 100_000_000, perDayMicroUsd: 100_000_000 })
    const refused = await post<{ ok: false; reason: string; stop: { limit: string; untilMs: number | null } }>(
      summaryClaim(6_000_000, wide, 'r-sum-over'))
    expect(refused).toMatchObject({ ok: false, reason: 'limit_reached', stop: { limit: 'paper_dollars', untilMs: null } })
    expect(paperCostKeysIn(data)).toEqual([])
    expect([...data.keys()].sort()).toEqual([`limitHits:${A}`])
    expect(Math.max(calls.maxGet, calls.maxPut)).toBeLessThanOrEqual(128)
  })

  it('an old reservation carrying such a paperId (its own per-call paperCost key exists) still settles', async () => {
    const data = new Map<string, unknown>()
    const { post } = makeDo(data)
    const claimed = await post<{ ok: true; reservation: Reservation }>(summaryClaim(500_000, withRule('on'), 'r-old'))
    // What the old build wrote for this call: a paperCost key named after its reservation id (= its paperId).
    const paperId = claimed.reservation.paperId as string
    expect(paperId).toBe(claimed.reservation.id)
    data.set(paperCostKey(A, paperId), { reservedMicroUsd: 500_000, settledMicroUsd: 0, firstMs: NOW })
    await post({ op: 'settle', reservation: claimed.reservation, actualMicroUsd: 120_000, nowMs: NOW + 5 })
    expect(data.get(paperCostKey(A, paperId))).toMatchObject(
      { reservedMicroUsd: 0, settledMicroUsd: 120_000, firstMs: NOW })
    expect(data.get(paperCostKey(A, paperId))).toMatchObject({ lastMs: expect.any(Number) })
  })
})

describe('reset-counter paper_dollars through the real Durable Object op', () => {
  const resetAct = (n: number) => ({
    op: 'adminLaterAct', session, nowMs: NOW, idempotencyId: ID(n + 1), bodyHash: 'h-' + String(n),
    act: { act: 'resetCounter', email: EMAIL, account: A, counter: 'paper_dollars' },
  })

  it.each([0, 1, 100, 101, 250])('clears every paperCost key of that advocate and no other (%i keys)',
    async (n) => {
      const data = new Map<string, unknown>()
      for (let i = 0; i < n; i += 1) {
        // The old K8 shape (no lastMs): reset gives it lastMs = the act's nowMs.
        data.set(paperCostKey(A, 'p' + String(i).padStart(3, '0')),
          { reservedMicroUsd: 1, settledMicroUsd: 2, firstMs: 1000 })
      }
      for (let i = 0; i < 3; i += 1) {
        data.set(paperCostKey(B, 'q' + String(i)), { reservedMicroUsd: 4, settledMicroUsd: 5, firstMs: 1000, lastMs: 5000 })
      }
      const { post, calls } = makeDo(data)
      const res = await post<{ ok: boolean; value: { result: string; before: number; after: number } }>(resetAct(n))
      expect(res).toMatchObject({ ok: true, value: { result: 'applied', before: 3 * n, after: 0 } })
      for (let i = 0; i < n; i += 1) {
        expect(data.get(paperCostKey(A, 'p' + String(i).padStart(3, '0'))), 'key ' + String(i))
          .toEqual({ reservedMicroUsd: 0, settledMicroUsd: 0, firstMs: 1000, lastMs: NOW })
      }
      for (let i = 0; i < 3; i += 1) {
        expect(data.get(paperCostKey(B, 'q' + String(i))))
          .toEqual({ reservedMicroUsd: 4, settledMicroUsd: 5, firstMs: 1000, lastMs: 5000 })
      }
      // The audit row says what was cleared (its amount) and the done record keeps before and after.
      const rows = [...data].filter(([k]) => k.startsWith('audit:')).map(([, v]) => v as Record<string, unknown>)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ action: 'reset-counter', email: EMAIL, amount: 3 * n, outcome: 'applied' })
      expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
        ['action', 'amount', 'atMs', 'by', 'email', 'id', 'kind', 'outcome', 'paused', 'service'].sort())
      expect(data.get(`adminDone:${ID(n + 1)}`)).toMatchObject({
        op: 'resetCounter', response: { result: 'applied', before: 3 * n, after: 0 },
      })
      // No storage call named over 128 keys, and nothing was deleted.
      expect(calls.deletes).toBe(0)
      expect(Math.max(calls.maxGet, calls.maxPut)).toBeLessThanOrEqual(128)
    })
})
