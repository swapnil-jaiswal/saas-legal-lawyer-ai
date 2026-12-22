// Dictation ledger: the pure step and the real Durable Object. Made-up accounts, days and seconds only.
import { describe, expect, it } from 'vitest'
import type { DictationClaim, DictationLimits } from '@arzi/core/apiDictation'
import {
  applyDictationLedgerOp,
  dictationDayOf,
  dictationExtraKeys,
  dictationLedgerKeys,
  staleDictationKeys,
  type DictationLedgerOp,
  type DictationLedgerResults,
  type DictationLedgerWithSettle,
} from './ledgerDictation'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDictationLedger } from './ledgerDo'
import { ledgerKeys } from './ledger'
import { overrideKey } from './ledgerOverride'
import { SHARED_LIMITS_KEY } from './ledgerShared'

const A = 'sub-0001'
const B = 'sub-0002'
const DAY = '2026-12-15'
const NEXT = '2026-12-16'

const limits = (perAccount: number, total: number): DictationLimits =>
  ({ secondsPerDayPerAccount: perAccount, secondsPerDayTotal: total })

const okClaim = (result: DictationClaim): Extract<DictationClaim, { ok: true }> => {
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error('expected a claim')
  return result
}

// ---------------------------------------------------------------------------------------------------------------
// The pure step: read the op's keys, apply, write. No clock, no I/O.

function pureStore() {
  const data = new Map<string, unknown>()
  let n = 0
  let nowMs = 1_000_000
  const run = <O extends DictationLedgerOp>(op: O): DictationLedgerResults[O['op']] => {
    const values = new Map<string, unknown>()
    for (const key of dictationLedgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    for (const key of dictationExtraKeys(values, op)) if (data.has(key)) values.set(key, data.get(key))
    const { result, writes } = applyDictationLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, value)
    }
    return result
  }
  const claim = (account: string, day: string, seconds: number, l: DictationLimits, claimId = `c${++n}`, pieceId?: string):
    DictationClaim => run({ op: 'claimDictation', account, day, seconds, limits: l, claimId, nowMs,
      ...(pieceId === undefined ? {} : { pieceId }) })
  const dispatch = (account: string, day: string, claimId: string, pieceId?: string): boolean =>
    run({ op: 'dispatchDictation', account, day, claimId, ...(pieceId === undefined ? {} : { pieceId }) })
  const release = (account: string, day: string, claimId: string, pieceId?: string): void => {
    run({ op: 'releaseDictation', account, day, claimId, ...(pieceId === undefined ? {} : { pieceId }) })
  }
  const settle = (account: string, day: string, claimId: string, pieceId?: string, textLength: number | null = null): void => {
    run({ op: 'settleDictation', account, day, claimId, ...(pieceId === undefined ? {} : { pieceId }), textLength })
  }
  const left = (account: string, day: string, l: DictationLimits): number =>
    run({ op: 'dictationLeft', account, day, limits: l, nowMs })
  const markRefund = (account: string, day: string, claimId: string, pieceId?: string): void => {
    run({ op: 'markDictationRefund', account, day, claimId, ...(pieceId === undefined ? {} : { pieceId }) })
  }
  const snapshot = (): string => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  return { data, run, claim, dispatch, release, settle, left, markRefund, snapshot, setNow: (value: number) => { nowMs = value }, now: () => nowMs }
}

describe('the pure dictation ledger', () => {
  it('claims seconds for the account and for all together, and reports the smaller remainder', () => {
    const s = pureStore()
    const r = okClaim(s.claim(A, DAY, 3, limits(10, 10)))
    expect(r.secondsLeft).toBe(7)
    expect(s.left(A, DAY, limits(10, 10))).toBe(7)
    expect(s.left(B, DAY, limits(10, 10))).toBe(7)
  })

  it('the account limit refuses past it, leaves the total counter alone, and another account still has room', () => {
    const s = pureStore()
    const l = limits(5, 100)
    expect(okClaim(s.claim(A, DAY, 5, l)).secondsLeft).toBe(0)
    const before = s.snapshot()
    expect(s.claim(A, DAY, 1, l)).toEqual({ ok: false, secondsLeft: 0 })
    expect(s.snapshot()).toBe(before)
    expect(okClaim(s.claim(B, DAY, 5, l)).secondsLeft).toBe(0)
    expect(s.left(A, DAY, l)).toBe(0)
  })

  it('the total limit refuses every account past it even when the account has room', () => {
    const s = pureStore()
    const l = limits(100, 5)
    expect(okClaim(s.claim(A, DAY, 3, l)).secondsLeft).toBe(2)
    expect(okClaim(s.claim(B, DAY, 2, l)).secondsLeft).toBe(0)
    const before = s.snapshot()
    expect(s.claim(A, DAY, 1, l)).toEqual({ ok: false, secondsLeft: 0 })
    expect(s.claim(B, DAY, 1, l)).toEqual({ ok: false, secondsLeft: 0 })
    // Neither counter moved for either refusal.
    expect(s.snapshot()).toBe(before)
  })

  it('the exact edge is allowed: used plus claimed equals the limit, and one more is refused', () => {
    const s = pureStore()
    const l = limits(5, 5)
    expect(okClaim(s.claim(A, DAY, 4, l)).secondsLeft).toBe(1)
    const r = okClaim(s.claim(A, DAY, 1, l))
    expect(r.secondsLeft).toBe(0)
    expect(s.claim(A, DAY, 1, l)).toEqual({ ok: false, secondsLeft: 0 })
    expect(s.left(A, DAY, l)).toBe(0)
  })

  it('a day change at 00:00 UTC starts fresh counters and leaves the old day untouched', () => {
    const lastMs = new Date('2026-12-15T23:59:59.999Z')
    const firstMs = new Date('2026-12-16T00:00:00.000Z')
    const day1 = lastMs.toISOString().slice(0, 10)
    const day2 = firstMs.toISOString().slice(0, 10)
    expect([day1, day2]).toEqual([DAY, NEXT])
    const s = pureStore()
    const l = limits(5, 5)
    expect(okClaim(s.claim(A, day1, 5, l)).secondsLeft).toBe(0)
    expect(s.left(A, day1, l)).toBe(0)
    expect(s.left(A, day2, l)).toBe(5)
    expect(okClaim(s.claim(A, day2, 5, l)).secondsLeft).toBe(0)
    expect(s.left(A, day1, l)).toBe(0)
    expect(s.left(A, day2, l)).toBe(0)
  })

  it('a release after failure gives back exactly the claim, once', () => {
    const s = pureStore()
    const l = limits(10, 10)
    const r = okClaim(s.claim(A, DAY, 7, l))
    expect(s.left(A, DAY, l)).toBe(3)
    s.release(A, DAY, r.claimId)
    expect(s.left(A, DAY, l)).toBe(10)
    const again = okClaim(s.claim(A, DAY, 10, l))
    expect(again.secondsLeft).toBe(0)
  })

  it('a double release changes nothing the second time', () => {
    const s = pureStore()
    const l = limits(10, 10)
    const r = okClaim(s.claim(A, DAY, 4, l))
    const other = okClaim(s.claim(A, DAY, 2, l))
    s.release(A, DAY, r.claimId)
    const before = s.snapshot()
    s.release(A, DAY, r.claimId)
    expect(s.snapshot()).toBe(before)
    expect(s.left(A, DAY, l)).toBe(8)
    expect(other.claimId).not.toBe(r.claimId)
  })

  it('an unknown claim, and one handed back for another account or day, changes nothing', () => {
    const s = pureStore()
    const l = limits(10, 10)
    const r = okClaim(s.claim(A, DAY, 4, l))
    const before = s.snapshot()
    s.release(A, DAY, 'no-such-claim')
    s.release(B, DAY, r.claimId)
    s.release(A, NEXT, r.claimId)
    expect(s.snapshot()).toBe(before)
    expect(s.left(A, DAY, l)).toBe(6)
    s.release(A, DAY, r.claimId)
    expect(s.left(A, DAY, l)).toBe(10)
  })

  it('never goes below zero even when a stored counter is lower than the released claim', () => {
    const s = pureStore()
    const l = limits(10, 10)
    const r = okClaim(s.claim(A, DAY, 5, l))
    // Damage the counters directly, as an older or corrupted write might.
    s.data.set(`dictation:${DAY}:account:${A}`, 2)
    s.data.set(`dictation:${DAY}:total`, 1)
    s.release(A, DAY, r.claimId)
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(0)
    expect(s.data.get(`dictation:${DAY}:total`)).toBe(0)
    expect(s.left(A, DAY, l)).toBe(10)
  })

  it('a claim older than 120 seconds that was not settled counts as given back', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    okClaim(s.claim(A, DAY, 4, l))
    expect(s.left(A, DAY, l)).toBe(6)
    s.setNow(1_000_000 + 120_000)
    expect(s.left(A, DAY, l)).toBe(6)
    s.setNow(1_000_000 + 120_001)
    expect(s.left(A, DAY, l)).toBe(10)
    expect(okClaim(s.claim(A, DAY, 10, l)).secondsLeft).toBe(0)
  })

  it('a stale claim is given back before the next claim is judged', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    okClaim(s.claim(A, DAY, 10, l))
    expect(s.claim(A, DAY, 1, l)).toEqual({ ok: false, secondsLeft: 0 })
    s.setNow(1_000_000 + 120_001)
    expect(okClaim(s.claim(A, DAY, 10, l)).secondsLeft).toBe(0)
  })

  it('a settled claim stays used past 120 seconds and a release cannot give it back', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    const r = okClaim(s.claim(A, DAY, 4, l))
    s.settle(A, DAY, r.claimId)
    expect(s.left(A, DAY, l)).toBe(6)
    s.setNow(1_000_000 + 500_000)
    expect(s.left(A, DAY, l)).toBe(6)
    s.release(A, DAY, r.claimId)
    expect(s.left(A, DAY, l)).toBe(6)
    expect(s.claim(A, DAY, 7, l)).toEqual({ ok: false, secondsLeft: 6 })
  })

  it('settling an unknown claim or another account changes nothing', () => {
    const s = pureStore()
    const l = limits(10, 10)
    const r = okClaim(s.claim(A, DAY, 4, l))
    const before = s.snapshot()
    s.settle(A, DAY, 'no-such-claim')
    s.settle(B, DAY, r.claimId)
    s.settle(A, NEXT, r.claimId)
    expect(s.snapshot()).toBe(before)
    expect(s.left(A, DAY, l)).toBe(6)
  })

  it('removes day keys older than three days, keeps three days back, and never touches a money key', () => {
    const keys = [
      'dictation:2026-12-11:total',
      'dictation:2026-12-11:account:sub-0001',
      'dictation:2026-12-11:claim:old',
      'dictation:2026-12-12:total',
      'dictation:2026-12-13:account:sub-0001',
      'dictation:2026-12-15:total',
      'usage:2026-12:sub-0001',
      'spend:2026-12',
    ]
    expect(staleDictationKeys(keys, DAY).sort()).toEqual([
      'dictation:2026-12-11:account:sub-0001',
      'dictation:2026-12-11:claim:old',
      'dictation:2026-12-11:total',
    ])
  })

  // Decision (admin page v1, P2): claimDictation and dictationLeft also read the day's bonus key and `admin:pause`,
  // so those two ops name `admin:pause` beside their `dictation:` keys. No money key is ever named.
  it('every dictation key starts with dictation: except admin:pause, and no money key does', () => {
    const ops: DictationLedgerOp[] = [
      { op: 'claimDictation', account: A, day: DAY, seconds: 1, limits: limits(10, 10), claimId: 'c1', nowMs: 1_000_000 },
      { op: 'releaseDictation', account: A, day: DAY, claimId: 'c1' },
      { op: 'settleDictation', account: A, day: DAY, claimId: 'c1' },
      { op: 'dictationLeft', account: A, day: DAY, limits: limits(10, 10), nowMs: 1_000_000 },
    ]
    for (const op of ops) {
      const keys = dictationLedgerKeys(op)
      expect(keys.length).toBeGreaterThan(0)
      expect(keys.every((key) => key.startsWith('dictation:') || key === 'admin:pause'
        || key === overrideKey(A) || key === SHARED_LIMITS_KEY)).toBe(true)
    }
    const moneyOps: Parameters<typeof ledgerKeys>[0][] = [
      { op: 'getUsage', account: A, month: '2026-12' },
      { op: 'totalSpend', month: '2026-12' },
      { op: 'claim', account: A, month: '2026-12', need: { kind: 'summaryReview', maxCostMicroUsd: 1 },
        limits: { draftsPerMonth: 1, summaryReviewPerMonth: 1, pagesPerDocument: 1, followUpsPerDocument: 1,
          followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 1, ikSpendCapMicroUsdPerAccount: 1 }, reservationId: 'r' },
    ]
    for (const op of moneyOps) {
      expect(ledgerKeys(op).some((key) => key.startsWith('dictation:'))).toBe(false)
    }
  })

  it('rejects bad seconds, limits, day and account with RangeError and writes nothing', () => {
    const s = pureStore()
    expect(() => s.claim(A, DAY, -1, limits(10, 10))).toThrow(RangeError)
    expect(() => s.claim(A, DAY, 1.5, limits(10, 10))).toThrow(RangeError)
    expect(() => s.claim(A, '2026-12-15T00:00', 1, limits(10, 10))).toThrow(RangeError)
    expect(() => s.claim(A, '2026-02-30', 1, limits(10, 10))).toThrow(RangeError)
    expect(() => s.claim('a:b', DAY, 1, limits(10, 10))).toThrow(RangeError)
    expect(() => s.claim(A, DAY, 1, limits(-1, 10))).toThrow(RangeError)
    expect(() => s.claim(A, DAY, 1, limits(10, 1.5))).toThrow(RangeError)
    expect(s.data.size).toBe(0)
  })

  it('a damaged stored counter is an error, never read as zero', () => {
    const s = pureStore()
    s.data.set(`dictation:${DAY}:account:${A}`, 'garbage')
    expect(() => s.claim(A, DAY, 1, limits(10, 10))).toThrow()
    expect(() => s.left(A, DAY, limits(10, 10))).toThrow()
  })
})

// ---------------------------------------------------------------------------------------------------------------
// The real object: asynchronous storage without gates, one queue, and an access log for every storage call.

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

interface Access {
  gets: string[]
  lists: string[]
  puts: { keys: string[] }[]
  deletes: string[]
}

function fakeState(data: Map<string, string>, access: Access): DurableObjectState {
  const storage = {
    async get(key: string | string[]) {
      await tick()
      if (Array.isArray(key)) {
        access.gets.push(...key)
        const out = new Map<string, unknown>()
        for (const k of key) {
          const raw = data.get(k)
          if (raw !== undefined) out.set(k, JSON.parse(raw))
        }
        return out
      }
      access.gets.push(key)
      const raw = data.get(key)
      return raw === undefined ? undefined : JSON.parse(raw)
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      await tick()
      if (typeof key === 'string') {
        access.puts.push({ keys: [key] })
        data.set(key, JSON.stringify(value))
      } else {
        const keys = Object.keys(key)
        access.puts.push({ keys })
        for (const k of keys) data.set(k, JSON.stringify(key[k]))
      }
    },
    async delete(key: string | string[]) {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      access.deletes.push(...keys)
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
    async list(options: { prefix?: string }) {
      await tick()
      const prefix = options.prefix ?? ''
      access.lists.push(prefix)
      const out = new Map<string, unknown>()
      for (const [k, raw] of data) if (k.startsWith(prefix)) out.set(k, JSON.parse(raw))
      return out
    },
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  } as unknown as DurableObjectState
}

function object() {
  const data = new Map<string, string>()
  const access: Access = { gets: [], lists: [], puts: [], deletes: [] }
  const instance = new UsageLedgerDO(fakeState(data, access), {})
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      id,
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        const request = input instanceof Request ? input : new Request(input, init)
        return instance.fetch(request)
      },
    }),
  }
  const ledger: DictationLedgerWithSettle = createDictationLedger(ns as unknown as DurableObjectNamespace)
  const snapshot = (): string => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  const resetAccess = (): void => {
    access.gets.length = 0
    access.lists.length = 0
    access.puts.length = 0
    access.deletes.length = 0
  }
  return { data, access, ledger, snapshot, resetAccess, ns, instance }
}

describe('createDictationLedger over UsageLedgerDO', () => {
  it('writes both counters and the claim in one storage write, and a refusal writes nothing', async () => {
    const o = object()
    const l = limits(10, 10)
    const r = await o.ledger.claimDictation(A, DAY, 4, l)
    expect(r).toMatchObject({ ok: true, secondsLeft: 6 })
    expect(o.access.puts).toHaveLength(1)
    const keys = o.access.puts[0]?.keys ?? []
    expect(keys).toContain(`dictation:${DAY}:account:${A}`)
    expect(keys).toContain(`dictation:${DAY}:total`)
    expect(o.access.deletes).toHaveLength(0)

    o.resetAccess()
    expect(await o.ledger.claimDictation(A, DAY, 7, l)).toEqual({ ok: false, secondsLeft: 6 })
    expect(o.access.puts).toHaveLength(0)
    expect(o.access.deletes).toHaveLength(0)
  })

  it('two claims at the same time against the total limit give exactly one', async () => {
    const o = object()
    const l = limits(100, 5)
    const results = await Promise.all([
      o.ledger.claimDictation(A, DAY, 5, l),
      o.ledger.claimDictation(B, DAY, 5, l),
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.filter((r) => !r.ok)).toHaveLength(1)
    const data = o.data
    expect(JSON.parse(data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(5)
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(0)
    expect(await o.ledger.dictationLeft(B, DAY, l)).toBe(0)
  })

  it('fifty claims at the same moment at the account limit give exactly the room there is', async () => {
    const o = object()
    const l = limits(6, 100)
    const results = await Promise.all(Array.from({ length: 50 }, () => o.ledger.claimDictation(A, DAY, 1, l)))
    expect(results.filter((r) => r.ok)).toHaveLength(6)
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(0)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(6)
  })

  it('clears dictation days older than three days from the existing alarm, and leaves money keys alone', async () => {
    const o = object()
    const money = {
      'usage:2026-12:sub-0001': JSON.stringify({ month: '2026-12', draftMatterIds: [], summaryReview: 3, ikSpendMicroUsd: 0, openClaims: {} }),
      'spend:2026-12': JSON.stringify(42),
      'reservation:r1': JSON.stringify({ state: 'reserved' }),
    }
    for (const [k, v] of Object.entries(money)) o.data.set(k, v)
    const todayMs = Date.now()
    const today = dictationDayOf(todayMs)
    const old = dictationDayOf(todayMs - 4 * 24 * 60 * 60 * 1000)
    const kept = dictationDayOf(todayMs - 1 * 24 * 60 * 60 * 1000)
    o.data.set(`dictation:${old}:account:sub-0001`, JSON.stringify(2))
    o.data.set(`dictation:${old}:total`, JSON.stringify(9))
    o.data.set(`dictation:${old}:claim:c1`, JSON.stringify({ account: A, day: old, seconds: 1, madeAtMs: 1, dispatched: true }))
    o.data.set(`dictation:${kept}:total`, JSON.stringify(1))
    o.data.set(`dictation:${today}:total`, JSON.stringify(1))
    await o.instance.alarm()
    expect(o.data.has(`dictation:${old}:account:sub-0001`)).toBe(false)
    expect(o.data.has(`dictation:${old}:total`)).toBe(false)
    expect(o.data.has(`dictation:${old}:claim:c1`)).toBe(false)
    expect(o.data.has(`dictation:${kept}:total`)).toBe(true)
    expect(o.data.has(`dictation:${today}:total`)).toBe(true)
    for (const [k, v] of Object.entries(money)) expect(o.data.get(k)).toBe(v)
  })

  it('no money key is ever read or written by a dictation op', async () => {
    const o = object()
    const moneyKeys = [
      'usage:2026-12:sub-0001',
      'spend:2026-12',
      'reservation:old',
      'doc:2026-12:sub-0001:11111111-2222-4333-8444-555555555555',
      'docReservation:old',
      'ikSpend:2026-12',
      'ikAccounts:2026-12',
    ]
    for (const k of moneyKeys) o.data.set(k, JSON.stringify({ keep: k }))
    const before = o.snapshot()
    const moneyBefore = JSON.stringify(moneyKeys.map((k) => [k, o.data.get(k)]))

    const l = limits(10, 10)
    const claim = await o.ledger.claimDictation(A, DAY, 3, l)
    await o.ledger.dictationLeft(A, DAY, l)
    if (claim.ok) await o.ledger.releaseDictation(A, DAY, claim.claimId)

    // Decision (admin page v1, P2): a claim and dictationLeft also read the day's dictation bonus key and `admin:pause`
    // (owner's pause, read-only here), so those two reads are allowed beside the dictation keys. A dictation op never
    // writes `admin:pause` and still never reads, writes or deletes any money key. Admin page LATER (AL-1): they also
    // read the account's override key.
    expect(o.access.gets.every((k) => k.startsWith('dictation:') || k === 'admin:pause'
      || k === overrideKey(A) || k === SHARED_LIMITS_KEY)).toBe(true)
    expect(o.access.lists.every((p) => p.startsWith('dictation:'))).toBe(true)
    for (const put of o.access.puts) expect(put.keys.every((k) => k.startsWith('dictation:'))).toBe(true)
    expect(o.access.deletes.every((k) => k.startsWith('dictation:'))).toBe(true)
    expect(JSON.stringify(moneyKeys.map((k) => [k, o.data.get(k)]))).toBe(moneyBefore)
    expect(o.snapshot()).not.toBe(before) // the dictation counters and claim are there
  })

  it('release after failure restores both counters once, and a second release is a no-op', async () => {
    const o = object()
    const l = limits(10, 10)
    const claim = await o.ledger.claimDictation(A, DAY, 6, l)
    if (!claim.ok) throw new Error('expected claim')
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(4)
    await o.ledger.releaseDictation(A, DAY, claim.claimId)
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(10)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(0)
    const snap = o.snapshot()
    await o.ledger.releaseDictation(A, DAY, claim.claimId)
    expect(o.snapshot()).toBe(snap)
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(10)
  })

  it('release in the next UTC day leaves the old day counters and the new day fresh', async () => {
    const o = object()
    const l = limits(5, 5)
    const claim = await o.ledger.claimDictation(A, DAY, 5, l)
    if (!claim.ok) throw new Error('expected claim')
    expect(await o.ledger.dictationLeft(A, NEXT, l)).toBe(5)
    expect((await o.ledger.claimDictation(A, NEXT, 5, l)).ok).toBe(true)
    await o.ledger.releaseDictation(A, DAY, claim.claimId)
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(5)
    expect(await o.ledger.dictationLeft(A, NEXT, l)).toBe(0)
  })

  it('the caller cannot choose the claim id', async () => {
    const o = object()
    const res = await o.ns.get(o.ns.idFromName(LEDGER_OBJECT_NAME)).fetch('https://ledger.invalid/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'claimDictation', account: A, day: DAY, seconds: 1, limits: limits(10, 10),
        claimId: 'chosen' }),
    })
    const body = (await res.json()) as { result: DictationClaim }
    expect(body.result.ok).toBe(true)
    if (!body.result.ok) return
    expect(body.result.claimId).not.toBe('chosen')
    expect(o.data.has(`dictation:${DAY}:claim:chosen`)).toBe(false)
  })

  it('state survives a new instance over the same storage', async () => {
    const data = new Map<string, string>()
    const access: Access = { gets: [], lists: [], puts: [], deletes: [] }
    const make = () => {
      const instance = new UsageLedgerDO(fakeState(data, access), {})
      const ns = {
        idFromName: (name: string) => ({ name }),
        get: (id: { name: string }) => ({ id, fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          instance.fetch(input instanceof Request ? input : new Request(input, init)) }),
      }
      return createDictationLedger(ns as unknown as DurableObjectNamespace)
    }
    const l = limits(10, 10)
    const first = make()
    const claim = await first.claimDictation(A, DAY, 4, l)
    if (!claim.ok) throw new Error('expected claim')
    const second = make()
    expect(await second.dictationLeft(A, DAY, l)).toBe(6)
    await second.releaseDictation(A, DAY, claim.claimId)
    expect(await make().dictationLeft(A, DAY, l)).toBe(10)
  })

  it('settles a claim so it stays used even after a release attempt', async () => {
    const o = object()
    const l = limits(10, 10)
    const claim = await o.ledger.claimDictation(A, DAY, 6, l)
    if (!claim.ok) throw new Error('expected claim')
    await o.ledger.settleDictation(A, DAY, claim.claimId)
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(4)
    await o.ledger.releaseDictation(A, DAY, claim.claimId)
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(4)
  })

  it('gives a stale never-dispatched claim back on the next read, deleting its claim key and index entry', async () => {
    const o = object()
    const l = limits(10, 10)
    const claim = await o.ledger.claimDictation(A, DAY, 6, l)
    if (!claim.ok) throw new Error('expected claim')
    const staleAt = Date.now() - 120_001
    const key = `dictation:${DAY}:claim:${claim.claimId}`
    const record = JSON.parse(o.data.get(key) ?? '{}') as Record<string, unknown>
    o.data.set(key, JSON.stringify({ ...record, madeAtMs: staleAt }))
    const openKey = `dictation:${DAY}:open`
    const open = JSON.parse(o.data.get(openKey) ?? '{}') as Record<string, Record<string, unknown>>
    open[claim.claimId] = { ...open[claim.claimId], madeAtMs: staleAt }
    o.data.set(openKey, JSON.stringify(open))
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(10)
    expect(o.data.has(key)).toBe(false)
    expect(JSON.parse(o.data.get(openKey) ?? '{}')).not.toHaveProperty(claim.claimId)
  })

  it('bad seconds reject with RangeError through the object and change nothing', async () => {
    const o = object()
    const before = o.snapshot()
    await expect(o.ledger.claimDictation(A, DAY, -1, limits(10, 10))).rejects.toThrow(RangeError)
    await expect(o.ledger.claimDictation(A, 'bad-day', 1, limits(10, 10))).rejects.toThrow(RangeError)
    expect(o.snapshot()).toBe(before)
  })
})

describe('the pure dictation ledger: dispatch, claims and pieces', () => {
  it('sweeps only claims never dispatched; a dispatched claim stays used past the grace time', () => {
    const s = pureStore()
    const l = limits(20, 20)
    s.setNow(1_000_000)
    const a = okClaim(s.claim(A, DAY, 4, l))
    s.dispatch(A, DAY, a.claimId)
    const b = okClaim(s.claim(B, DAY, 3, l))
    expect(s.left(A, DAY, l)).toBe(13)
    s.setNow(1_000_000 + 500_000)
    // A's dispatched claim is still counted; B's never-dispatched claim is given back.
    expect(s.left(A, DAY, l)).toBe(16)
    expect(s.left(B, DAY, l)).toBe(16)
    expect(s.data.has(`dictation:${DAY}:claim:${b.claimId}`)).toBe(false)
    s.settle(A, DAY, a.claimId)
    expect(s.data.has(`dictation:${DAY}:claim:${a.claimId}`)).toBe(false)
    expect(s.data.get(`dictation:${DAY}:open`)).toEqual({})
    expect(s.left(A, DAY, l)).toBe(16)
  })

  it('a claimed piece is refused on repeat for the same account and day without moving a counter', () => {
    const s = pureStore()
    const l = limits(20, 20)
    s.setNow(1_000_000)
    const first = okClaim(s.claim(A, DAY, 4, l, undefined, 'piece-1'))
    const pieceKey = `dictation:${DAY}:piece:${A}:piece-1`
    expect(s.data.get(pieceKey)).toEqual({ state: 'reserved', textLength: null })
    expect(Object.keys(s.data.get(pieceKey) as object).sort()).toEqual(['state', 'textLength'])
    const before = s.snapshot()
    // Decision (third review, item 8): a live reservation has not charged the advocate yet, so the repeat is
    // answered as pending (retryable), never as already charged.
    expect(s.claim(A, DAY, 4, l, undefined, 'piece-1')).toMatchObject({
      ok: false, secondsLeft: 16, refused: 'piece_pending', pieceState: 'reserved',
    })
    expect(s.snapshot()).toBe(before)
    // Another account is a separate piece.
    expect(okClaim(s.claim(B, DAY, 1, l, undefined, 'piece-1')).ok).toBe(true)
    // A retry that crosses midnight UTC still finds yesterday's live reservation and is answered as pending.
    expect(s.claim(A, NEXT, 1, l, undefined, 'piece-1')).toMatchObject({
      ok: false, refused: 'piece_pending', pieceState: 'reserved',
    })
    s.dispatch(A, DAY, first.claimId, 'piece-1')
    expect(s.data.get(pieceKey)).toEqual({ state: 'dispatched', textLength: null })
    s.settle(A, DAY, first.claimId, 'piece-1', 12)
    expect(s.data.get(pieceKey)).toEqual({ state: 'settled', textLength: 12 })
    expect(s.claim(A, DAY, 4, l, undefined, 'piece-1')).toMatchObject({
      ok: false, refused: 'piece_charged', pieceState: 'settled',
    })
  })

  it('a piece released before any call is forgotten, so it may be sent again', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    const r = okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-r'))
    s.release(A, DAY, r.claimId, 'piece-r')
    expect(s.data.has(`dictation:${DAY}:piece:${A}:piece-r`)).toBe(false)
    expect(s.data.has(`dictation:${DAY}:claim:${r.claimId}`)).toBe(false)
    expect(s.left(A, DAY, l)).toBe(10)
    expect(okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-r')).ok).toBe(true)
  })

  it('says whether dispatch found a live claim, and a swept claim is false with its reserved piece forgotten', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    const r = okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-s'))
    expect(s.dispatch(A, DAY, r.claimId, 'piece-s')).toBe(true)
    // Dispatching again finds it already dispatched, still a live claim.
    expect(s.dispatch(A, DAY, r.claimId, 'piece-s')).toBe(true)
    expect(s.dispatch(A, DAY, 'no-such-claim')).toBe(false)
    expect(s.dispatch(B, DAY, r.claimId)).toBe(false)

    const stale = okClaim(s.claim(A, DAY, 2, l, undefined, 'piece-w'))
    expect(s.data.get(`dictation:${DAY}:piece:${A}:piece-w`)).toEqual({ state: 'reserved', textLength: null })
    s.setNow(1_000_000 + 120_001)
    expect(s.left(A, DAY, l)).toBe(7)
    // The sweep deletes the reserved piece record too, so a retry of the same piece id is accepted.
    expect(s.data.has(`dictation:${DAY}:piece:${A}:piece-w`)).toBe(false)
    expect(s.dispatch(A, DAY, stale.claimId, 'piece-w')).toBe(false)
    expect(okClaim(s.claim(A, DAY, 2, l, undefined, 'piece-w')).ok).toBe(true)
  })

  it('refuses a piece id already charged yesterday when the retry crosses midnight UTC', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    const r = okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-m'))
    s.dispatch(A, DAY, r.claimId, 'piece-m')
    s.settle(A, DAY, r.claimId, 'piece-m', 5)
    expect(s.claim(A, NEXT, 3, l, undefined, 'piece-m')).toMatchObject({
      ok: false, refused: 'piece_charged', pieceState: 'settled',
    })
    // Older than the previous day is not looked up: the retry window is one UTC midnight.
    expect(okClaim(s.claim(A, '2026-12-17', 3, l, undefined, 'piece-m')).ok).toBe(true)
  })

  it('rejects a malformed piece id with RangeError and writes nothing', () => {
    const s = pureStore()
    expect(() => s.claim(A, DAY, 1, limits(10, 10), undefined, 'has space')).toThrow(RangeError)
    expect(() => s.claim(A, DAY, 1, limits(10, 10), undefined, 'a:b')).toThrow(RangeError)
    expect(s.data.size).toBe(0)
  })

  it('answers a repeated piece by its stored state: reserved pending, settled with no text failed, any charge charged', () => {
    const s = pureStore()
    const l = limits(30, 30)
    s.setNow(1_000_000)
    // Reserved: still inside the claim, nothing charged yet.
    const held = okClaim(s.claim(A, DAY, 4, l, undefined, 'piece-held'))
    expect(s.claim(A, DAY, 4, l, undefined, 'piece-held')).toMatchObject({
      ok: false, refused: 'piece_pending', pieceState: 'reserved',
    })
    // Dispatched: the speech call is running and its result is unknown, so it is charged.
    s.dispatch(A, DAY, held.claimId, 'piece-held')
    expect(s.claim(A, DAY, 4, l, undefined, 'piece-held')).toMatchObject({
      ok: false, refused: 'piece_charged', pieceState: 'dispatched',
    })
    // Settled with no text: the speech call failed and made nothing, so it may go again as a new piece.
    const failed = okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-failed'))
    s.dispatch(A, DAY, failed.claimId, 'piece-failed')
    s.settle(A, DAY, failed.claimId, 'piece-failed', null)
    expect(s.data.get(`dictation:${DAY}:piece:${A}:piece-failed`)).toEqual({ state: 'settled', textLength: null })
    expect(s.claim(A, DAY, 3, l, undefined, 'piece-failed')).toMatchObject({
      ok: false, refused: 'piece_failed', pieceState: 'settled',
    })
    // Settled with a text length of zero (a silent answer) or more: transcribed, so charged.
    const silent = okClaim(s.claim(A, DAY, 2, l, undefined, 'piece-zero'))
    s.dispatch(A, DAY, silent.claimId, 'piece-zero')
    s.settle(A, DAY, silent.claimId, 'piece-zero', 0)
    expect(s.claim(A, DAY, 2, l, undefined, 'piece-zero')).toMatchObject({
      ok: false, refused: 'piece_charged', pieceState: 'settled',
    })
    const spoken = okClaim(s.claim(A, DAY, 2, l, undefined, 'piece-text'))
    s.dispatch(A, DAY, spoken.claimId, 'piece-text')
    s.settle(A, DAY, spoken.claimId, 'piece-text', 5)
    expect(s.claim(A, DAY, 2, l, undefined, 'piece-text')).toMatchObject({
      ok: false, refused: 'piece_charged', pieceState: 'settled',
    })
  })
})

describe('createDictationLedger: sweep, index and pieces over UsageLedgerDO', () => {
  it('does not erase another advocate\'s settled counter when sweeping their expired claim', async () => {
    const o = object()
    const l = limits(10, 100)
    const aSettled = await o.ledger.claimDictation(A, DAY, 5, l)
    if (!aSettled.ok) throw new Error('expected claim')
    await o.ledger.settleDictation(A, DAY, aSettled.claimId)
    const bSettled = await o.ledger.claimDictation(B, DAY, 4, l)
    if (!bSettled.ok) throw new Error('expected claim')
    await o.ledger.settleDictation(B, DAY, bSettled.claimId)
    const bExpired = await o.ledger.claimDictation(B, DAY, 3, l)
    if (!bExpired.ok) throw new Error('expected claim')
    const staleAt = Date.now() - 120_001
    const claimKey = `dictation:${DAY}:claim:${bExpired.claimId}`
    const record = JSON.parse(o.data.get(claimKey) ?? '{}') as Record<string, unknown>
    o.data.set(claimKey, JSON.stringify({ ...record, madeAtMs: staleAt }))
    const openKey = `dictation:${DAY}:open`
    const open = JSON.parse(o.data.get(openKey) ?? '{}') as Record<string, Record<string, unknown>>
    open[bExpired.claimId] = { ...open[bExpired.claimId], madeAtMs: staleAt }
    o.data.set(openKey, JSON.stringify(open))

    o.resetAccess()
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(5)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:account:${B}`) ?? 'null')).toBe(4)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(9)
    expect(o.access.gets).toContain(`dictation:${DAY}:account:${B}`)
    expect(o.access.lists).toEqual([])
    expect(await o.ledger.dictationLeft(B, DAY, l)).toBe(6)
  })

  it('a status read uses the open index and never lists the day\'s claims', async () => {
    const o = object()
    const l = limits(20, 20)
    const first = await o.ledger.claimDictation(A, DAY, 3, l)
    if (!first.ok) throw new Error('expected claim')
    await o.ledger.dispatchDictation(A, DAY, first.claimId)
    await o.ledger.settleDictation(A, DAY, first.claimId)
    o.resetAccess()
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(17)
    expect(o.access.lists).toEqual([])
    // Decision (admin page v1, P2): dictationLeft also reads the day's bonus key and `admin:pause`, so the status read
    // names those two beside its counters, the open index and the refund marker.
    const allowed = new Set([`dictation:${DAY}:account:${A}`, `dictation:${DAY}:total`, `dictation:${DAY}:open`,
      `dictation:${DAY}:refund:${A}`, `dictation:${DAY}:bonus:${A}`, 'admin:pause', overrideKey(A), SHARED_LIMITS_KEY])
    expect(o.access.gets.every((key) => allowed.has(key))).toBe(true)
  })

  it('returns true for a live claim, false once swept, and the sweep deletes its reserved piece record', async () => {
    const o = object()
    const l = limits(10, 10)
    const claim = await o.ledger.claimDictation(A, DAY, 3, l, 'piece-d')
    if (!claim.ok) throw new Error('expected claim')
    expect(await o.ledger.dispatchDictation(A, DAY, claim.claimId, 'piece-d')).toBe(true)
    expect(await o.ledger.dispatchDictation(A, DAY, 'no-such-claim')).toBe(false)

    const other = await o.ledger.claimDictation(B, DAY, 2, l, 'piece-e')
    if (!other.ok) throw new Error('expected claim')
    const staleAt = Date.now() - 120_001
    const claimKey = `dictation:${DAY}:claim:${other.claimId}`
    const record = JSON.parse(o.data.get(claimKey) ?? '{}') as Record<string, unknown>
    o.data.set(claimKey, JSON.stringify({ ...record, madeAtMs: staleAt }))
    const openKey = `dictation:${DAY}:open`
    const open = JSON.parse(o.data.get(openKey) ?? '{}') as Record<string, Record<string, unknown>>
    open[other.claimId] = { ...open[other.claimId], madeAtMs: staleAt }
    o.data.set(openKey, JSON.stringify(open))

    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(7)
    expect(o.data.has(`dictation:${DAY}:piece:${B}:piece-e`)).toBe(false)
    expect(await o.ledger.dispatchDictation(B, DAY, other.claimId, 'piece-e')).toBe(false)
    const retry = await o.ledger.claimDictation(B, DAY, 2, l, 'piece-e')
    expect(retry.ok).toBe(true)
  })

  it('refuses a piece charged yesterday when retried after midnight UTC, over the real object', async () => {
    const o = object()
    const l = limits(10, 10)
    const claim = await o.ledger.claimDictation(A, DAY, 3, l, 'piece-n')
    if (!claim.ok) throw new Error('expected claim')
    await o.ledger.dispatchDictation(A, DAY, claim.claimId, 'piece-n')
    await o.ledger.settleDictation(A, DAY, claim.claimId, 'piece-n', 4)
    const repeat = await o.ledger.claimDictation(A, NEXT, 3, l, 'piece-n')
    expect(repeat).toMatchObject({ ok: false, refused: 'piece_charged', pieceState: 'settled' })
    expect(await o.ledger.dictationLeft(A, NEXT, l)).toBe(10)
  })

  it('stores only the piece state and text length, never the text, and refuses a repeat', async () => {
    const o = object()
    const l = limits(20, 20)
    const claim = await o.ledger.claimDictation(A, DAY, 2, l, 'piece-z')
    if (!claim.ok) throw new Error('expected claim')
    await o.ledger.dispatchDictation(A, DAY, claim.claimId, 'piece-z')
    await o.ledger.settleDictation(A, DAY, claim.claimId, 'piece-z', 17)
    const piece = JSON.parse(o.data.get(`dictation:${DAY}:piece:${A}:piece-z`) ?? 'null') as Record<string, unknown>
    expect(piece).toEqual({ state: 'settled', textLength: 17 })
    expect(JSON.stringify(piece)).not.toContain('made-up')
    const repeat = await o.ledger.claimDictation(A, DAY, 2, l, 'piece-z')
    expect(repeat).toMatchObject({ ok: false, refused: 'piece_charged', pieceState: 'settled' })
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(18)
  })
})

describe('a stale reservation swept in the same operation does not refuse the retry (Sol 8)', () => {
  it('a same-day stale reservation is swept and its piece id accepted in that very claim', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-p'))
    expect(s.data.get(`dictation:${DAY}:piece:${A}:piece-p`)).toEqual({ state: 'reserved', textLength: null })
    s.setNow(1_000_000 + 120_001)
    const retry = okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-p'))
    expect(retry.secondsLeft).toBe(7)
    // The old reservation was refunded and the new one charged: three used, not six.
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(3)
    expect(s.data.get(`dictation:${DAY}:total`)).toBe(3)
    expect(s.data.get(`dictation:${DAY}:piece:${A}:piece-p`)).toEqual({ state: 'reserved', textLength: null })
    expect(Object.keys(s.data.get(`dictation:${DAY}:open`) as object)).toHaveLength(1)
  })

  it('yesterday\'s stale undispatched reservation is swept before today is judged, so the retry is accepted', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(Date.parse('2026-12-15T20:00:00Z'))
    okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-y'))
    expect(s.data.has(`dictation:${DAY}:claim:c1`)).toBe(true)
    s.setNow(Date.parse('2026-12-16T00:00:05Z'))
    const retry = okClaim(s.claim(A, NEXT, 3, l, undefined, 'piece-y'))
    expect(retry.secondsLeft).toBe(7)
    // Yesterday's stale reservation was swept: its claim, piece and counters are gone.
    expect(s.data.has(`dictation:${DAY}:claim:c1`)).toBe(false)
    expect(s.data.has(`dictation:${DAY}:piece:${A}:piece-y`)).toBe(false)
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(0)
    expect(s.data.get(`dictation:${DAY}:total`)).toBe(0)
    expect(s.data.get(`dictation:${DAY}:open`)).toEqual({})
    // Today's piece is reserved for the retried piece id.
    expect(s.data.get(`dictation:${NEXT}:piece:${A}:piece-y`)).toEqual({ state: 'reserved', textLength: null })
    expect(s.data.get(`dictation:${NEXT}:account:${A}`)).toBe(3)
  })

  it('a yesterday reservation still inside its grace time is pending, not charged', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(Date.parse('2026-12-15T23:59:50Z'))
    okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-f'))
    s.setNow(Date.parse('2026-12-16T00:00:10Z'))
    // Decision (third review, item 8): a live reservation is pending (retryable), not already charged.
    expect(s.claim(A, NEXT, 1, l, undefined, 'piece-f')).toMatchObject({
      ok: false, refused: 'piece_pending', pieceState: 'reserved',
    })
    // A reservation still within its grace time is not swept: yesterday's claim is still there.
    expect(s.data.has(`dictation:${DAY}:claim:c1`)).toBe(true)
  })

  it('a yesterday piece that was dispatched is still refused across midnight and is never swept', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(Date.parse('2026-12-15T20:00:00Z'))
    const first = okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-d'))
    s.dispatch(A, DAY, first.claimId, 'piece-d')
    s.setNow(Date.parse('2026-12-16T00:00:05Z'))
    expect(s.claim(A, NEXT, 1, l, undefined, 'piece-d')).toMatchObject({
      ok: false, refused: 'piece_charged', pieceState: 'dispatched',
    })
    expect(s.data.has(`dictation:${DAY}:claim:${first.claimId}`)).toBe(true)
  })

  it('over the real object a stale reservation is accepted on the first retry that sweeps it', async () => {
    const o = object()
    const l = limits(10, 10)
    const first = await o.ledger.claimDictation(A, DAY, 3, l, 'piece-do')
    if (!first.ok) throw new Error('expected claim')
    const staleAt = Date.now() - 120_001
    const claimKey = `dictation:${DAY}:claim:${first.claimId}`
    const record = JSON.parse(o.data.get(claimKey) ?? '{}') as Record<string, unknown>
    o.data.set(claimKey, JSON.stringify({ ...record, madeAtMs: staleAt }))
    const openKey = `dictation:${DAY}:open`
    const open = JSON.parse(o.data.get(openKey) ?? '{}') as Record<string, Record<string, unknown>>
    open[first.claimId] = { ...open[first.claimId], madeAtMs: staleAt }
    o.data.set(openKey, JSON.stringify(open))

    const retry = await o.ledger.claimDictation(A, DAY, 3, l, 'piece-do')
    expect(retry).toMatchObject({ ok: true, secondsLeft: 7 })
    expect(o.data.has(claimKey)).toBe(false)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:account:${A}`) ?? 'null')).toBe(3)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(3)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:piece:${A}:piece-do`) ?? 'null')).toEqual({
      state: 'reserved', textLength: null,
    })
  })
})

describe('a live reservation is pending and a refunded piece is new across midnight UTC (Sol 8)', () => {
  it('a live reservation answers piece_pending without a second charge, and its own request still settles', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    const first = okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-live'))
    const before = s.snapshot()
    expect(s.claim(A, DAY, 3, l, undefined, 'piece-live')).toEqual({
      ok: false, secondsLeft: 7, refused: 'piece_pending', pieceState: 'reserved',
    })
    // No second charge and no second reservation: the retry wrote nothing.
    expect(s.snapshot()).toBe(before)
    s.dispatch(A, DAY, first.claimId, 'piece-live')
    s.settle(A, DAY, first.claimId, 'piece-live', 4)
    expect(s.claim(A, DAY, 3, l, undefined, 'piece-live')).toMatchObject({
      ok: false, refused: 'piece_charged', pieceState: 'settled',
    })
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(3)
  })

  it('a refund recorded yesterday does not block a next-day retry: the retry is new and charged once', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(Date.parse('2026-12-15T23:59:50Z'))
    const first = okClaim(s.claim(A, DAY, 3, l, undefined, 'piece-rf-y'))
    s.dispatch(A, DAY, first.claimId, 'piece-rf-y')
    s.markRefund(A, DAY, first.claimId, 'piece-rf-y')
    expect(s.data.has(`dictation:${DAY}:refund:${A}`)).toBe(true)
    expect(s.data.get(`dictation:${DAY}:piece:${A}:piece-rf-y`)).toEqual({ state: 'dispatched', textLength: null })
    s.setNow(Date.parse('2026-12-16T00:00:10Z'))
    const retry = okClaim(s.claim(A, NEXT, 3, l, undefined, 'piece-rf-y'))
    expect(retry.secondsLeft).toBe(7)
    // Yesterday's refund is completed: counters, claim, piece and marker are gone.
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(0)
    expect(s.data.get(`dictation:${DAY}:total`)).toBe(0)
    expect(s.data.has(`dictation:${DAY}:claim:${first.claimId}`)).toBe(false)
    expect(s.data.has(`dictation:${DAY}:piece:${A}:piece-rf-y`)).toBe(false)
    expect(s.data.has(`dictation:${DAY}:refund:${A}`)).toBe(false)
    expect(s.data.get(`dictation:${DAY}:open`)).toEqual({})
    // Today's retry is charged exactly once and reserves the piece under today.
    expect(s.data.get(`dictation:${NEXT}:account:${A}`)).toBe(3)
    expect(s.data.get(`dictation:${NEXT}:total`)).toBe(3)
    expect(s.data.get(`dictation:${NEXT}:piece:${A}:piece-rf-y`)).toEqual({ state: 'reserved', textLength: null })
  })

  it('over the real object a refund recorded yesterday is completed before the next-day retry is judged', async () => {
    const o = object()
    const l = limits(10, 10)
    const first = await o.ledger.claimDictation(A, DAY, 4, l, 'piece-rf-real')
    if (!first.ok) throw new Error('expected claim')
    await o.ledger.dispatchDictation(A, DAY, first.claimId, 'piece-rf-real')
    await o.ledger.markDictationRefund(A, DAY, first.claimId, 'piece-rf-real')
    expect(o.data.has(`dictation:${DAY}:refund:${A}`)).toBe(true)
    const retry = await o.ledger.claimDictation(A, NEXT, 4, l, 'piece-rf-real')
    expect(retry).toMatchObject({ ok: true, secondsLeft: 6 })
    expect(o.data.has(`dictation:${DAY}:refund:${A}`)).toBe(false)
    expect(o.data.has(`dictation:${DAY}:claim:${first.claimId}`)).toBe(false)
    expect(o.data.has(`dictation:${DAY}:piece:${A}:piece-rf-real`)).toBe(false)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:account:${A}`) ?? 'null')).toBe(0)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(0)
    expect(JSON.parse(o.data.get(`dictation:${NEXT}:account:${A}`) ?? 'null')).toBe(4)
    expect(JSON.parse(o.data.get(`dictation:${NEXT}:total`) ?? 'null')).toBe(4)
    expect(JSON.parse(o.data.get(`dictation:${NEXT}:piece:${A}:piece-rf-real`) ?? 'null')).toEqual({
      state: 'reserved', textLength: null,
    })
  })
})

describe('a refund_pending marker completes the give-back on the next operation (Opus 5 / Sol)', () => {
  it('a marked claim is refunded and forgotten by the next status read for that account and day', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    const r = okClaim(s.claim(A, DAY, 5, l, undefined, 'piece-rf'))
    s.dispatch(A, DAY, r.claimId, 'piece-rf')
    expect(s.left(A, DAY, l)).toBe(5)
    s.markRefund(A, DAY, r.claimId, 'piece-rf')
    const markerKey = `dictation:${DAY}:refund:${A}`
    expect(s.data.has(markerKey)).toBe(true)
    expect(s.data.get(`dictation:${DAY}:piece:${A}:piece-rf`)).toEqual({ state: 'dispatched', textLength: null })
    expect(s.left(A, DAY, l)).toBe(10)
    expect(s.data.has(markerKey)).toBe(false)
    expect(s.data.has(`dictation:${DAY}:claim:${r.claimId}`)).toBe(false)
    expect(s.data.has(`dictation:${DAY}:piece:${A}:piece-rf`)).toBe(false)
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(0)
    expect(s.data.get(`dictation:${DAY}:total`)).toBe(0)
    expect(s.data.get(`dictation:${DAY}:open`)).toEqual({})
  })

  it('the pending refund is completed before the next claim is judged, so the room is usable at once', () => {
    const s = pureStore()
    const l = limits(5, 5)
    s.setNow(1_000_000)
    const r = okClaim(s.claim(A, DAY, 5, l))
    s.dispatch(A, DAY, r.claimId)
    expect(s.claim(A, DAY, 5, l)).toEqual({ ok: false, secondsLeft: 0 })
    s.markRefund(A, DAY, r.claimId)
    const next = okClaim(s.claim(A, DAY, 5, l))
    expect(next.secondsLeft).toBe(0)
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(5)
  })

  it('a pending marker whose claim is already gone refunds nothing a second time', () => {
    const s = pureStore()
    const l = limits(10, 10)
    s.setNow(1_000_000)
    const r = okClaim(s.claim(A, DAY, 4, l, undefined, 'piece-twice'))
    s.dispatch(A, DAY, r.claimId, 'piece-twice')
    s.release(A, DAY, r.claimId, 'piece-twice')
    expect(s.left(A, DAY, l)).toBe(10)
    s.markRefund(A, DAY, r.claimId, 'piece-twice')
    expect(s.left(A, DAY, l)).toBe(10)
    expect(s.data.get(`dictation:${DAY}:account:${A}`)).toBe(0)
    expect(s.data.get(`dictation:${DAY}:total`)).toBe(0)
    expect(s.data.has(`dictation:${DAY}:refund:${A}`)).toBe(false)
  })

  it('a marker is kept for its own account and day only and refunds only that claim', () => {
    const s = pureStore()
    const l = limits(100, 100)
    s.setNow(1_000_000)
    const a = okClaim(s.claim(A, DAY, 4, l))
    const b = okClaim(s.claim(B, DAY, 3, l))
    s.dispatch(A, DAY, a.claimId)
    s.dispatch(B, DAY, b.claimId)
    s.markRefund(A, DAY, a.claimId)
    // B's status read does not complete A's marker.
    expect(s.left(B, DAY, l)).toBe(93)
    expect(s.data.has(`dictation:${DAY}:refund:${A}`)).toBe(true)
    expect(s.data.has(`dictation:${DAY}:claim:${a.claimId}`)).toBe(true)
    // A's own next operation does.
    expect(s.left(A, DAY, l)).toBe(97)
    expect(s.data.has(`dictation:${DAY}:refund:${A}`)).toBe(false)
    expect(s.data.get(`dictation:${DAY}:total`)).toBe(3)
  })

  it('over the real object a marker is completed by the next status read and claim', async () => {
    const o = object()
    const l = limits(10, 10)
    const claim = await o.ledger.claimDictation(A, DAY, 5, l, 'piece-rf')
    if (!claim.ok) throw new Error('expected claim')
    await o.ledger.dispatchDictation(A, DAY, claim.claimId, 'piece-rf')
    await o.ledger.markDictationRefund(A, DAY, claim.claimId, 'piece-rf')
    const markerKey = `dictation:${DAY}:refund:${A}`
    expect(o.data.has(markerKey)).toBe(true)
    expect(await o.ledger.dictationLeft(A, DAY, l)).toBe(10)
    expect(o.data.has(markerKey)).toBe(false)
    expect(o.data.has(`dictation:${DAY}:claim:${claim.claimId}`)).toBe(false)
    expect(o.data.has(`dictation:${DAY}:piece:${A}:piece-rf`)).toBe(false)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:account:${A}`) ?? 'null')).toBe(0)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(0)
    // The room is really there again for the next claim.
    const next = await o.ledger.claimDictation(A, DAY, 10, l)
    expect(next).toMatchObject({ ok: true, secondsLeft: 0 })
  })
})

describe('UsageLedgerDO writes run inside storage.transaction when the storage offers one', () => {
  type Staged = { kind: 'put'; entries: Record<string, unknown> } | { kind: 'delete'; keys: string[] }

  function transactionalObject() {
    const data = new Map<string, string>()
    let failOnPutKey: string | null = null
    let transactions = 0
    const storage = {
      async get(key: string | string[]) {
        await tick()
        if (Array.isArray(key)) {
          const out = new Map<string, unknown>()
          for (const k of key) {
            const raw = data.get(k)
            if (raw !== undefined) out.set(k, JSON.parse(raw) as unknown)
          }
          return out
        }
        const raw = data.get(key)
        return raw === undefined ? undefined : (JSON.parse(raw) as unknown)
      },
      async put(key: string | Record<string, unknown>, value?: unknown) {
        await tick()
        if (typeof key === 'string') {
          if (key === failOnPutKey) throw new Error('storage failure')
          data.set(key, JSON.stringify(value))
        } else {
          if (failOnPutKey !== null && Object.hasOwn(key, failOnPutKey)) throw new Error('storage failure')
          for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(v))
        }
      },
      async delete(key: string | string[]) {
        await tick()
        const keys = Array.isArray(key) ? key : [key]
        for (const k of keys) data.delete(k)
      },
      async transaction<T>(closure: (txn: { put(entries: Record<string, unknown>): void; delete(keys: string[]): void }) => Promise<T>): Promise<T> {
        transactions += 1
        await tick()
        const staged: Staged[] = []
        const txn = {
          put(entries: Record<string, unknown>) {
            if (failOnPutKey !== null && Object.hasOwn(entries, failOnPutKey)) throw new Error('storage failure')
            staged.push({ kind: 'put', entries })
          },
          delete(keys: string[]) {
            staged.push({ kind: 'delete', keys })
          },
        }
        const result = await closure(txn)
        // Commit only when the closure finished without throwing: a failed transaction is rolled back.
        for (const op of staged) {
          if (op.kind === 'delete') {
            for (const k of op.keys) data.delete(k)
          } else {
            for (const [k, v] of Object.entries(op.entries)) data.set(k, JSON.stringify(v))
          }
        }
        return result
      },
    }
    const state = {
      id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
      storage,
      waitUntil: () => undefined,
      blockConcurrencyWhile: async <T>(fn: () => Promise<T>): Promise<T> => fn(),
    } as unknown as DurableObjectState
    const instance = new UsageLedgerDO(state, {})
    const ns = {
      idFromName: (name: string) => ({ name }),
      get: (id: { name: string }) => ({
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          const request = input instanceof Request ? input : new Request(input, init)
          return instance.fetch(request)
        },
      }),
    }
    const ledger = createDictationLedger(ns as unknown as DurableObjectNamespace)
    const snapshot = (): string => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
    return {
      data, ledger, snapshot,
      failOn: (key: string | null) => { failOnPutKey = key },
      transactions: () => transactions,
    }
  }

  it('a failed release batch is rolled back whole, leaving the claim and its counters exactly as they were', async () => {
    const o = transactionalObject()
    const l = limits(10, 10)
    const claim = await o.ledger.claimDictation(A, DAY, 5, l, 'piece-tx')
    if (!claim.ok) throw new Error('expected claim')
    await o.ledger.dispatchDictation(A, DAY, claim.claimId, 'piece-tx')
    const before = o.snapshot()
    const usedBefore = o.transactions()

    o.failOn(`dictation:${DAY}:account:${A}`)
    await expect(o.ledger.releaseDictation(A, DAY, claim.claimId, 'piece-tx')).rejects.toThrow()
    // Nothing of the failed batch landed: the claim is still live and counted, its piece still dispatched.
    expect(o.snapshot()).toBe(before)
    expect(o.data.has(`dictation:${DAY}:claim:${claim.claimId}`)).toBe(true)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:account:${A}`) ?? 'null')).toBe(5)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:piece:${A}:piece-tx`) ?? 'null')).toEqual({
      state: 'dispatched', textLength: null,
    })
    expect(o.transactions()).toBeGreaterThan(usedBefore)

    o.failOn(null)
    await o.ledger.releaseDictation(A, DAY, claim.claimId, 'piece-tx')
    expect(o.data.has(`dictation:${DAY}:claim:${claim.claimId}`)).toBe(false)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:account:${A}`) ?? 'null')).toBe(0)
    expect(JSON.parse(o.data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(0)
  })
})

describe('dictation claims carry the parsed override cap factor (AF-1)', () => {
  const withFactor = (factor?: number, perAccount = 1800, total = 100_000): DictationLimits => ({
    secondsPerDayPerAccount: perAccount, secondsPerDayTotal: total,
    ...(factor === undefined ? {} : { overrideMaxFactor: factor }),
  })

  it('a stored 7200 override with base 1800 and factor 2 caps at 3600 in claimDictation and dictationLeft', () => {
    const s = pureStore()
    s.data.set(overrideKey(A), { secondsPerDayPerAccount: 7200 })
    const l = withFactor(2)
    expect(s.left(A, DAY, l)).toBe(3600)
    expect(s.claim(A, DAY, 3601, l)).toEqual({ ok: false, secondsLeft: 3600 })
    expect(okClaim(s.claim(A, DAY, 3600, l)).secondsLeft).toBe(0)
    expect(s.left(A, DAY, l)).toBe(0)
  })

  it('with factor 6 a stored 10800 override is honoured', () => {
    const s = pureStore()
    s.data.set(overrideKey(A), { secondsPerDayPerAccount: 10800 })
    const l = withFactor(6)
    expect(s.left(A, DAY, l)).toBe(10800)
    expect(okClaim(s.claim(A, DAY, 10800, l)).secondsLeft).toBe(0)
  })

  it('without the factor the default 4x cap stands: a 7200 override on base 1800 is honoured', () => {
    const s = pureStore()
    s.data.set(overrideKey(A), { secondsPerDayPerAccount: 7200 })
    expect(s.left(A, DAY, withFactor(undefined))).toBe(7200)
  })

  it('a present overrideMaxFactor that is not a whole number 1-20 is refused with RangeError', () => {
    const s = pureStore()
    const bad: unknown[] = [0, 21, 1.5, -1, '2', null]
    for (const value of bad) {
      const l = { secondsPerDayPerAccount: 1800, secondsPerDayTotal: 100_000, overrideMaxFactor: value } as DictationLimits
      expect(() => s.left(A, DAY, l), JSON.stringify(value)).toThrow(RangeError)
      expect(() => s.claim(A, DAY, 1, l), JSON.stringify(value)).toThrow(RangeError)
    }
  })
})
