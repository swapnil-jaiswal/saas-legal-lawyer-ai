// Dictation ledger: the pure step and the real Durable Object. Made-up accounts, days and seconds only.
import { describe, expect, it } from 'vitest'
import type { DictationClaim, DictationLimits } from '@arzi/core/apiDictation'
import {
  applyDictationLedgerOp,
  dictationDayOf,
  dictationLedgerKeys,
  staleDictationKeys,
  sweepAccountKeys,
  type DictationLedgerOp,
  type DictationLedgerResults,
  type DictationLedgerWithSettle,
} from './ledgerDictation'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDictationLedger } from './ledgerDo'
import { ledgerKeys } from './ledger'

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
    if (op.op === 'claimDictation' || op.op === 'dictationLeft') {
      for (const key of sweepAccountKeys(values, op.day, op.nowMs)) {
        if (data.has(key)) values.set(key, data.get(key))
      }
    }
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
  const snapshot = (): string => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  return { data, run, claim, dispatch, release, settle, left, snapshot, setNow: (value: number) => { nowMs = value }, now: () => nowMs }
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

  it('every key of every dictation op starts with dictation: and no money key does', () => {
    const ops: DictationLedgerOp[] = [
      { op: 'claimDictation', account: A, day: DAY, seconds: 1, limits: limits(10, 10), claimId: 'c1', nowMs: 1_000_000 },
      { op: 'releaseDictation', account: A, day: DAY, claimId: 'c1' },
      { op: 'settleDictation', account: A, day: DAY, claimId: 'c1' },
      { op: 'dictationLeft', account: A, day: DAY, limits: limits(10, 10), nowMs: 1_000_000 },
    ]
    for (const op of ops) {
      const keys = dictationLedgerKeys(op)
      expect(keys.length).toBeGreaterThan(0)
      expect(keys.every((key) => key.startsWith('dictation:'))).toBe(true)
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

    expect(o.access.gets.every((k) => k.startsWith('dictation:'))).toBe(true)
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
    expect(s.claim(A, DAY, 4, l, undefined, 'piece-1')).toMatchObject({
      ok: false, secondsLeft: 16, refused: 'piece_charged', pieceState: 'reserved',
    })
    expect(s.snapshot()).toBe(before)
    // Another account is a separate piece.
    expect(okClaim(s.claim(B, DAY, 1, l, undefined, 'piece-1')).ok).toBe(true)
    // A retry that crosses midnight UTC still finds yesterday's piece and is refused.
    expect(s.claim(A, NEXT, 1, l, undefined, 'piece-1')).toMatchObject({
      ok: false, refused: 'piece_charged', pieceState: 'reserved',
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
    const allowed = new Set([`dictation:${DAY}:account:${A}`, `dictation:${DAY}:total`, `dictation:${DAY}:open`])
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
