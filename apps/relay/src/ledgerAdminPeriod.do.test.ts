// PLAN3 3b relay review fixes through the REAL Durable Object (UsageLedgerDO, fake storage):
// 1. MEDIUM 2: period-history reads advPlan:<account> through the DO, so every row's own list is filled.
// 2. LOW 1: with period:<account> missing the history rows are found by listing the prefix (as reset-counter
//    lists paperCost keys); with it damaged the read says so (500 storage_unreadable -> route 503).
// 3. LOW 4: a damaged moreReq is unreadable for renew (nothing written) and close-request still gets rid of it
//    (the damaged key is deleted). Sample address advocate@example.com only; invented ids and amounts.
import { describe, expect, it } from 'vitest'
import type { DraftPeriodSetting, PeriodRecord, PeriodView } from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import type { AdminSessionClaim } from './signaturesAdmin'
import { UsageLedgerDO } from './ledgerDo'
import { advPlanKey } from './ledgerAdvPlan'
import { periodHistKey, periodKey } from './ledgerPeriod'

const A = 'sub-1001'
const EMAIL = 'advocate@example.com'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const DAY = '2030-01-15'
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`

const setting: DraftPeriodSetting = {
  rule: 'on', microUsd: 2_000_000, drafts: 5, days: 30, autoRenew: false,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
}

const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}

function rec(n: number, over: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    v: 1, n, startMs: NOW - 10_000, enforced: true, plan: planOf(setting, undefined),
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open: {}, docs: {},
    hour: { startMs: NOW - 10_000, microUsd: 0 }, day: { day: DAY, microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 0, lastUsedDay: null, endedMs: null, endedBy: null, ...over,
  }
}

function fakeStorage(data: Map<string, unknown>) {
  let alarm: number | null = null
  const storage = {
    async get(keys: string | string[]) {
      const out = new Map<string, unknown>()
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        if (data.has(k)) out.set(k, structuredClone(data.get(k)))
      }
      return out
    },
    async put(entries: Record<string, unknown>) {
      for (const [k, v] of Object.entries(entries)) data.set(k, structuredClone(v))
    },
    async delete(keys: string | string[]) {
      for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k)
      return 0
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
  return storage
}

function makeDo(data: Map<string, unknown>) {
  const object = new UsageLedgerDO({ storage: fakeStorage(data) } as unknown as DurableObjectState, {})
  const fetchOp = (op: unknown) => object.fetch(new Request('https://ledger.invalid/', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(op),
  }))
  const post = async <R>(op: unknown): Promise<R> => {
    const res = await fetchOp(op)
    expect(res.status).toBe(200)
    return ((await res.json()) as { result: R }).result
  }
  return { object, fetchOp, post }
}

const historyRead = (email = EMAIL) => ({
  op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'periodHistory', email, account: A },
})
const act = (n: number, payload: unknown) => ({
  op: 'adminLaterAct', session, nowMs: NOW, idempotencyId: ID(n), bodyHash: 'h-' + String(n), act: payload,
})

describe('period-history through the real DO', () => {
  it('fills own from the stored advPlan after set-advocate-plan and renew-period', async () => {
    const data = new Map<string, unknown>([[periodKey(A), rec(1)]])
    const { post } = makeDo(data)
    const plan = await post<{ ok: boolean }>(act(1, {
      act: 'setAdvocatePlan', email: EMAIL, account: A, change: { microUsd: 5_000_000, drafts: 20 }, setting,
    }))
    expect(plan.ok).toBe(true)
    const renew = await post<{ ok: boolean; value: { result: string; after: { n: number; own: string[] } } }>(act(2, {
      act: 'renewPeriod', seenN: 1, advocate: { email: EMAIL, account: A, allowed: true, bound: true }, setting,
    }))
    expect(renew.ok).toBe(true)
    expect(renew.value.after.own).toEqual(['microUsd', 'drafts'])
    const read = await post<{ ok: boolean; value: { email: string; periods: PeriodView[] } }>(historyRead())
    expect(read.ok).toBe(true)
    expect(read.value.periods).toHaveLength(1)
    expect(read.value.periods[0]).toMatchObject({
      n: 1, endedBy: 'renewed', renewedBy: 'admin', own: ['microUsd', 'drafts'],
    })
    expect(data.get(advPlanKey(A))).toEqual({ v: 1, microUsd: 5_000_000, drafts: 20 })
  })

  it('with period:<account> missing the history rows are still found by prefix', async () => {
    const data = new Map<string, unknown>([
      [periodHistKey(A, 1), rec(1, { endedMs: NOW - 3000, endedBy: 'renewed' })],
      [periodHistKey(A, 2), rec(2, { endedMs: NOW - 2000, endedBy: 'renewed' })],
      [periodHistKey(A, 3), rec(3, { endedMs: NOW - 1000, endedBy: 'renewed' })],
    ])
    const { post } = makeDo(data)
    const read = await post<{ ok: boolean; value: { email: string; periods: PeriodView[] } }>(historyRead())
    expect(read.ok).toBe(true)
    expect(read.value.periods.map((p) => p.n)).toEqual([3, 2, 1])
  })

  it('with period:<account> damaged the read says so (500) instead of answering an empty list', async () => {
    const data = new Map<string, unknown>([
      [periodKey(A), { damaged: true }],
      [periodHistKey(A, 1), rec(1, { endedMs: NOW - 3000, endedBy: 'renewed' })],
      [periodHistKey(A, 2), rec(2, { endedMs: NOW - 2000, endedBy: 'renewed' })],
      [periodHistKey(A, 3), rec(3, { endedMs: NOW - 1000, endedBy: 'renewed' })],
    ])
    const { fetchOp } = makeDo(data)
    const res = await fetchOp(historyRead())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'storage_unreadable' })
  })
})

describe('renewal with the current period missing through the real DO', () => {
  it('starts after the highest stored history number, not again at 1', async () => {
    const data = new Map<string, unknown>([
      [periodHistKey(A, 1), rec(1, { endedMs: NOW - 3000, endedBy: 'renewed' })],
      [periodHistKey(A, 2), rec(2, { endedMs: NOW - 2000, endedBy: 'renewed' })],
      [periodHistKey(A, 3), rec(3, { endedMs: NOW - 1000, endedBy: 'renewed' })],
    ])
    const { post } = makeDo(data)
    const res = await post<{ ok: boolean; value: { result: string; before: null; after: PeriodView } }>(act(1, {
      act: 'renewPeriod', seenN: 0, advocate: { email: EMAIL, account: A, allowed: true, bound: true }, setting,
    }))
    expect(res.ok).toBe(true)
    expect(res.value.before).toBeNull()
    expect(res.value.after.n).toBe(4)
    expect((data.get(periodKey(A)) as PeriodRecord).n).toBe(4)
    expect(data.has(periodHistKey(A, 1))).toBe(true)
  })
})

describe('a damaged moreReq through the real DO', () => {
  const damagedReq = { v: 1, askedMs: 1, note: 'x', state: 'open' }

  it('renew refuses it (500, nothing written) as ledgerMoreReq.closeRequest does', async () => {
    const data = new Map<string, unknown>([
      [periodKey(A), rec(1, { settledMicroUsd: 500 })],
      [`moreReq:${A}`, damagedReq],
    ])
    const snapshot = JSON.stringify([...data.entries()].sort())
    const { fetchOp } = makeDo(data)
    const res = await fetchOp(act(1, {
      act: 'renewPeriod', seenN: 1, advocate: { email: EMAIL, account: A, allowed: true, bound: true }, setting,
    }))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'storage_unreadable' })
    expect(JSON.stringify([...data.entries()].sort())).toBe(snapshot)
  })

  it('close-request deletes the damaged key so the admin can get rid of it', async () => {
    const data = new Map<string, unknown>([
      [periodKey(A), rec(1)],
      [`moreReq:${A}`, damagedReq],
    ])
    const { post } = makeDo(data)
    const res = await post<{ ok: boolean; value: { result: string; before: null; after: null } }>(
      act(1, { act: 'closeRequest', email: EMAIL, account: A }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', before: null, after: null } })
    expect(data.has(`moreReq:${A}`)).toBe(false)
    const rows = [...data].filter(([k]) => k.startsWith('audit:')).map(([, v]) => v as Record<string, unknown>)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ action: 'close-request', email: EMAIL, outcome: 'applied' })
  })
})
