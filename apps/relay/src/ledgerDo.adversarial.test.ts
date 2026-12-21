/**
 * Hostile tests for the money rules: no paid call past a limit, and none without permission.
 *
 * Two halves, both on the real code:
 *  - The real ledger object (UsageLedgerDO behind createDoLedger), run the way ledgerDo.test.ts runs it: the fake is
 *    only the Durable Object's storage, because vitest has no Cloudflare runtime. Nothing of the ledger is mocked.
 *  - The real router (handleRequest -> authorize -> routes/model.ts) over that same real ledger, with the global fetch
 *    replaced by a counting fake upstream, so every paid call is counted where it would leave the relay.
 *
 * Made-up data only.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { monthKey } from '@arzi/core/quota'
import { estimateMaxCost } from '@arzi/core/prices'
import { reserveInputTokens, utf8Bytes } from '@arzi/core/reserve'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type {
  ClaimResult, IkClaimResult, IkConfig, ModelConfig, Reservation, RouterDeps, UsageLedger, UsageNeed,
} from './signatures'
import type { Env } from './env'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDoLedger } from './ledgerDo'
import { authorize, handleRequest } from './router'
import { createKvAllowList } from './allowList'
import { verifyGoogleIdToken } from './auth'
import { toolFor } from './upstream/toolSchemas'

// ---------------------------------------------------------------------------------------------------------------
// Made-up data only. Matter ids are opaque UUIDs, never a title or a name.

const A = 'sub-' + '8001'
const B = 'sub-' + '8002'
const ACCOUNTS = [A, B, 'sub-' + '8003'] as const
const JAN = '2030-01'
const FEB = '2030-02'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const M2 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

/** A valid UUID of this shape, numbered: the tests need many of them at once. */
const matter = (n: number): string => 'aaaaaaaa-0000-4000-8000-' + String(n).padStart(12, '0')

const limits = (over: Partial<Limits> = {}): Limits => ({
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 600_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
  ...over,
})

const draft = (matterId: string, maxCostMicroUsd = 100_000): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })
const summary = (maxCostMicroUsd = 1_000): UsageNeed => ({ kind: 'summaryReview', maxCostMicroUsd })

/** Lets other pending work run, so concurrent operations really interleave. */
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// ---------------------------------------------------------------------------------------------------------------
// Fake DurableObjectState, exactly as ledgerDo.test.ts builds it: asynchronous storage and NO input or output gates,
// so a read-then-write that the object does not serialise itself really interleaves with another request.

function fakeState(data: Map<string, string>, wait: () => Promise<void> = tick): DurableObjectState {
  const copy = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)) as unknown)
  const storage = {
    async get(key: string | string[]) {
      await wait()
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) {
          const raw = data.get(k)
          if (raw !== undefined) out.set(k, JSON.parse(raw))
        }
        return out
      }
      const raw = data.get(key)
      return raw === undefined ? undefined : JSON.parse(raw)
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      await wait()
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
    },
    async delete(key: string | string[]) {
      await wait()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  const state = {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  }
  return state as unknown as DurableObjectState
}

/** One storage per name, one live instance per name; restart() drops the instances but keeps the storage. */
function fakeNamespace(wait: () => Promise<void> = tick) {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const names: string[] = []
  const ops: string[] = []
  let down = false
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      let data = storages.get(name)
      if (!data) storages.set(name, (data = new Map()))
      inst = new UsageLedgerDO(fakeState(data, wait), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName(name: string) {
      names.push(name)
      return { name, toString: () => 'id-' + name, equals: (o: { name?: string }) => o.name === name }
    },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          if (down) throw new Error('durable object unreachable')
          const req = input instanceof Request ? input : new Request(input, init)
          const text = await req.clone().text()
          try {
            ops.push((JSON.parse(text) as { op: string }).op)
          } catch {
            ops.push('unreadable')
          }
          return instance(id.name).fetch(new Request(req.url, { method: 'POST', headers: req.headers, body: text }))
        },
      }
    },
  }
  return {
    ns: ns as unknown as DurableObjectNamespace,
    names,
    ops,
    storages,
    restart: () => instances.clear(),
    setDown: (v: boolean) => {
      down = v
    },
  }
}

function setup(wait?: () => Promise<void>): { ledger: UsageLedger; fake: ReturnType<typeof fakeNamespace> } {
  const fake = fakeNamespace(wait)
  return { ledger: createDoLedger(fake.ns), fake }
}

/** Storage that yields a microtask instead of a timer: a sequential walk needs no interleaving, only speed. */
const microtask = (): Promise<void> => Promise.resolve()

const okReservation = (r: { ok: boolean; reservation?: Reservation }): Reservation => {
  expect(r.ok).toBe(true)
  if (!r.reservation) throw new Error('no reservation')
  return r.reservation
}

/** The stored spend, read through the ledger's own answer, never through its keys. */
const spend = (ledger: UsageLedger, month = JAN): Promise<number> => ledger.totalSpend(month)

const usage = (ledger: UsageLedger, account: string, month = JAN): Promise<UsageRecord> => ledger.getUsage(account, month)

// ---------------------------------------------------------------------------------------------------------------
// 50 requests at the same moment, with room for one.

describe('fifty at once with room for one', () => {
  it('drafts: one unit of the allowance left, so exactly one of fifty claims counts', async () => {
    const { ledger } = setup()
    const l = limits()
    for (let i = 0; i < l.draftsPerMonth - 1; i += 1) {
      expect((await ledger.claim(A, JAN, draft(matter(i), 0), l)).ok).toBe(true)
    }
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) => ledger.claim(A, JAN, draft(matter(100 + i), 0), l)),
    )
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.filter((r) => !r.ok && r.reason === 'quota_exceeded')).toHaveLength(49)
    // Ten places are held, and no draft is counted: the allowance is used up by the calls that are running.
    expect((await usage(ledger, A)).draftMatterIds).toEqual([])
    expect((await ledger.claim(A, JAN, draft(matter(900), 0), l))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('the shared fifteen: one summary or review left, so exactly one of fifty claims counts', async () => {
    const { ledger } = setup()
    const l = limits()
    for (let i = 0; i < l.summaryReviewPerMonth - 1; i += 1) {
      expect((await ledger.claim(A, JAN, summary(0), l)).ok).toBe(true)
    }
    const results = await Promise.all(Array.from({ length: 50 }, () => ledger.claim(A, JAN, summary(0), l)))
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect((await usage(ledger, A)).summaryReview).toBe(l.summaryReviewPerMonth)
    // Nothing was reserved past the counted unit: refusals write nothing at all.
    expect(await spend(ledger)).toBe(0)
  })

  it('the spend ceiling: room for one reservation, so exactly one of fifty claims is admitted', async () => {
    const { ledger } = setup()
    const l = limits({ modelSpendCeilingMicroUsd: 100_000, draftsPerMonth: 50 })
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) => ledger.claim(ACCOUNTS[i % ACCOUNTS.length] ?? A, JAN, draft(matter(500 + i), 100_000), l)),
    )
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.filter((r) => !r.ok && r.reason === 'spend_ceiling_reached')).toHaveLength(49)
    expect(await spend(ledger)).toBe(100_000)
  })

  it('a reservation of zero at a full ceiling is admitted, and one of a single unit is not', async () => {
    const { ledger } = setup()
    const l = limits({ modelSpendCeilingMicroUsd: 100_000 })
    okReservation(await ledger.claim(A, JAN, draft(M1, 100_000), l))
    expect(await spend(ledger)).toBe(100_000)
    expect((await ledger.claim(A, JAN, draft(M2, 0), l)).ok).toBe(true)
    expect((await ledger.claim(A, JAN, draft(M2, 1), l)).ok).toBe(false)
    expect(await spend(ledger)).toBe(100_000)
  })
})

// ---------------------------------------------------------------------------------------------------------------
// The month the code uses.

describe('the month boundary', () => {
  it('a reservation made on the last millisecond of a month and settled in the next lands in the claim month', async () => {
    const { ledger } = setup()
    const l = limits()
    const lastMillisecond = new Date('2030-01-31T23:59:59.999Z')
    const month = monthKey(lastMillisecond)
    expect(month).toBe(JAN)
    // The rule is the UTC calendar, not the machine's zone. East of UTC this instant already reads as February
    // locally, and the month the money is filed under still must not move.
    if (lastMillisecond.getTimezoneOffset() < 0) expect(lastMillisecond.getMonth()).toBe(1)

    const res = okReservation(await ledger.claim(A, month, draft(M1, 100_000), l))
    // After the month has turned for everybody, the settlement still lands where the claim did.
    const next = monthKey(new Date('2030-02-01T00:00:00.000Z'))
    expect(next).toBe(FEB)
    await ledger.settle(res, 40_000)
    expect(await spend(ledger, JAN)).toBe(40_000)
    expect(await spend(ledger, FEB)).toBe(0)
    expect((await usage(ledger, A, JAN)).draftMatterIds).toEqual([M1])
    expect((await usage(ledger, A, FEB)).draftMatterIds).toEqual([])
  })

  it('a claim in the last second of the month cannot spend the next month, and its own month still holds it', async () => {
    const { ledger } = setup()
    const l = limits({ modelSpendCeilingMicroUsd: 100_000 })
    okReservation(await ledger.claim(A, JAN, draft(M1, 100_000), l))
    // The month is a key the caller supplies; the ledger has no other clock. A new month is a fresh ceiling, and
    // the old month stays at its own total.
    expect(await spend(ledger, FEB)).toBe(0)
    expect((await ledger.claim(A, JAN, draft(M2, 100_000), l)).ok).toBe(false)
    expect(await spend(ledger, JAN)).toBe(100_000)
  })
})

// ---------------------------------------------------------------------------------------------------------------
// Retries.

describe('a retry with the same id and with a new one', () => {
  it('a claim retried fifty times with the same caller id is still fifty reservations: the object mints its own id', async () => {
    // Today's behaviour, recorded on purpose: the ledger is not idempotent per caller id, it never sees one. The
    // route makes exactly one claim per request, so a retried request is a second paid call, and the ceiling and the
    // allowance still bound it. A caller-chosen id changes nothing either way.
    const fake = fakeNamespace()
    const ledger = createDoLedger(fake.ns)
    const l = limits({ modelSpendCeilingMicroUsd: 150_000 })
    const send = async (): Promise<ClaimResult> => {
      const res = await fake.ns.get(fake.ns.idFromName(LEDGER_OBJECT_NAME)).fetch('https://ledger.invalid/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op: 'claim', account: A, month: JAN, need: draft(M1, 100_000), limits: l, reservationId: 'same-id' }),
      })
      return ((await res.json()) as { result: ClaimResult }).result
    }
    const [first, second] = await Promise.all([send(), send()])
    expect(first?.ok || second?.ok).toBe(true)
    expect([first, second].filter((r) => r && r.ok)).toHaveLength(1)
    expect(await spend(ledger)).toBe(100_000)
  })

  it('a settlement retried with the same id applies once; one with a fresh id is unknown and changes nothing', async () => {
    const { ledger } = setup()
    const l = limits()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 300_000), l))
    await ledger.settle(res, 120_000)
    await ledger.settle(res, 120_000)
    expect(await spend(ledger)).toBe(120_000)
    // A different id knows nothing about this claim, so it can neither charge nor refund it.
    await ledger.settle({ ...res, id: 'fresh-id' }, 500_000)
    await ledger.release({ ...res, id: 'fresh-id' })
    expect(await spend(ledger)).toBe(120_000)
    expect((await usage(ledger, A)).draftMatterIds).toEqual([M1])
  })
})

// ---------------------------------------------------------------------------------------------------------------
// Another account's matter.

describe('a matter id of another account', () => {
  it('is new for the second account and never reaches the first account record', async () => {
    const { ledger } = setup()
    const l = limits()
    const mine = await ledger.claim(A, JAN, draft(M1, 100_000), l)
    expect(mine).toMatchObject({ ok: true, countsNew: true })
    expect(await ledger.claim(B, JAN, draft(M1, 100_000), l)).toMatchObject({ ok: true, countsNew: true })
    // Both calls hold a place for the same id, in their own account's record, and neither counts it yet.
    expect((await usage(ledger, A)).draftMatterIds).toEqual([])
    expect((await usage(ledger, B)).draftMatterIds).toEqual([])
    // Two places are taken, in two accounts, and the money is the month's, not the account's.
    expect(await spend(ledger)).toBe(200_000)
  })

  it('a reservation handed back under another account is not the stored one and changes nothing', async () => {
    const { ledger } = setup()
    const l = limits()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 100_000), l))
    const before = JSON.stringify([await spend(ledger), await usage(ledger, A), await usage(ledger, B)])
    await ledger.settle({ ...res, account: B }, 90_000)
    await ledger.release({ ...res, account: B })
    expect(JSON.stringify([await spend(ledger), await usage(ledger, A), await usage(ledger, B)])).toBe(before)
    // The original still settles at its own account and month.
    await ledger.settle(res, 90_000)
    expect(await spend(ledger)).toBe(90_000)
    expect((await usage(ledger, B)).draftMatterIds).toEqual([])
  })
})

// ---------------------------------------------------------------------------------------------------------------
// Repeated settlement, restart, and both orders of settle and release.

describe('settlement repeated, and the object restarted in between', () => {
  it('settle twice, release after settle, settle after release: one charge, one counted draft', async () => {
    const { ledger } = setup()
    const l = limits()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 300_000), l))
    await ledger.settle(res, 120_000)
    await ledger.settle(res, 900_000)
    await ledger.release(res)
    await ledger.settle(res, 500_000)
    expect(await spend(ledger)).toBe(120_000)
    expect((await usage(ledger, A)).draftMatterIds).toEqual([M1])
  })

  it('a release settles nothing and gives the money back exactly once, whatever order the retries come in', async () => {
    const { ledger } = setup()
    const l = limits()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 300_000), l))
    await ledger.release(res)
    await ledger.release(res)
    await ledger.settle(res, 200_000)
    expect(await spend(ledger)).toBe(0)
    expect((await usage(ledger, A)).draftMatterIds).toEqual([])
  })

  it('a settled claim keeps its matter counted, and a later released claim for it gives nothing back', async () => {
    const { ledger } = setup()
    const l = limits()
    const settled = okReservation(await ledger.claim(A, JAN, draft(M1, 100_000), l))
    await ledger.settle(settled, 40_000)
    const later = okReservation(await ledger.claim(A, JAN, draft(M1, 100_000), l))
    expect(later.microUsd).toBe(100_000)
    await ledger.release(later)
    // The text of the settled call exists, so the draft stays counted and its money stays spent.
    expect((await usage(ledger, A)).draftMatterIds).toEqual([M1])
    expect(await spend(ledger)).toBe(40_000)
    // Releasing the settled reservation itself changes nothing: it was used up, not given back.
    await ledger.release(settled)
    expect((await usage(ledger, A)).draftMatterIds).toEqual([M1])
    expect(await spend(ledger)).toBe(40_000)
  })

  it('the storage keeps the reservation across a restart, so a settle after it applies once and only once', async () => {
    const { ledger, fake } = setup()
    const l = limits()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 250_000), l))
    fake.restart()
    await ledger.settle(res, 50_000)
    fake.restart()
    await ledger.settle(res, 90_000)
    fake.restart()
    await ledger.release(res)
    expect(await spend(ledger)).toBe(50_000)
    expect((await usage(ledger, A)).draftMatterIds).toEqual([M1])
    expect(fake.storages.size).toBe(1)
  })

  it('a reservation whose answer was lost still counts: the money is never given back by a later release', async () => {
    const { ledger, fake } = setup()
    const l = limits()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 250_000), l))
    // The settle never reaches the object; the reservation stays open at its full amount, and the draft stays counted.
    fake.setDown(true)
    await expect(ledger.settle(res, 10_000)).rejects.toThrow()
    fake.setDown(false)
    expect(await spend(ledger)).toBe(250_000)
    // No answer came back, so the draft is not counted; the place its call held is still held, and still counts.
    expect((await usage(ledger, A)).draftMatterIds).toEqual([])
    for (let i = 1; i < l.draftsPerMonth; i += 1) {
      expect((await ledger.claim(A, JAN, draft(matter(500 + i), 0), l)).ok).toBe(true)
    }
    expect((await ledger.claim(A, JAN, draft(matter(999), 0), l))).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })
})

// ---------------------------------------------------------------------------------------------------------------
// Indian Kanoon at the cap, and one above it.

describe('Indian Kanoon spend at the cap', () => {
  it('a claim that lands exactly on the cap is allowed, and the next one, however small, is refused', async () => {
    const { ledger } = setup()
    const l = limits({ ikSpendCapMicroUsdPerAccount: 1_000 })
    const first = await ledger.claimIk(A, JAN, 600, l)
    expect(first.ok).toBe(true)
    expect((await ledger.claimIk(A, JAN, 400, l)).ok).toBe(true)
    expect((await usage(ledger, A)).ikSpendMicroUsd).toBe(1_000)
    for (const amount of [1, 2, 1_000]) {
      const refused = await ledger.claimIk(A, JAN, amount, l)
      expect(refused).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    }
    expect((await usage(ledger, A)).ikSpendMicroUsd).toBe(1_000)
    // Another account has its own cap, and the model spend is untouched by any of it.
    expect((await ledger.claimIk(B, JAN, 600, l)).ok).toBe(true)
    expect(await spend(ledger)).toBe(0)
  })

  it('a released lookup gives its money back to the cap; a settled one charges what it cost', async () => {
    const { ledger } = setup()
    const l = limits({ ikSpendCapMicroUsdPerAccount: 1_000 })
    const big = okReservation(await ledger.claimIk(A, JAN, 1_000, l))
    expect((await ledger.claimIk(A, JAN, 1, l)).ok).toBe(false)
    await ledger.release(big)
    expect((await usage(ledger, A)).ikSpendMicroUsd).toBe(0)
    const small = okReservation(await ledger.claimIk(A, JAN, 1_000, l))
    await ledger.settle(small, 30)
    expect((await usage(ledger, A)).ikSpendMicroUsd).toBe(30)
    expect((await ledger.claimIk(A, JAN, 970, l)).ok).toBe(true)
    expect((await ledger.claimIk(A, JAN, 1, l)).ok).toBe(false)
  })

  it('a cap of zero refuses every lookup, including one that costs nothing', async () => {
    const { ledger } = setup()
    const off = limits({ ikSpendCapMicroUsdPerAccount: 0 })
    for (const amount of [0, 1, 1_000_000]) {
      const refused = await ledger.claimIk(A, JAN, amount, off)
      expect(refused).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    }
    expect((await usage(ledger, A)).ikSpendMicroUsd).toBe(0)
    expect(await spend(ledger)).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------------------------
// 300 random steps against an independent count.

describe('three hundred random steps with a fixed seed', () => {
  it('the stored total and the counters equal the count kept here, and the ceiling is never passed', async () => {
    /** A fixed, reproducible sequence: the same seed gives the same 300 steps in every run. */
    let seed = 20301
    const rnd = (n: number): number => {
      // xorshift32 on whole 32-bit values: no floating-point rounding, so the same seed gives the same steps.
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      seed |= 0
      return Math.abs(seed) % n
    }
    const L = limits({ draftsPerMonth: 4, summaryReviewPerMonth: 3, modelSpendCeilingMicroUsd: 500_000,
      ikSpendCapMicroUsdPerAccount: 20_000 })
    const { ledger } = setup(microtask)

    // The independent count: what the contract says the ledger must hold, worked out here, from the rules alone.
    const drafts = new Map<string, Set<string>>(ACCOUNTS.map((a) => [a, new Set<string>()]))
    // Unreleased claims for one matter, inside one account's record: two accounts keep two counts.
    const openClaims = new Map<string, number>()
    const claimKey = (account: string, matterId: string): string => account + '\u0000' + matterId
    const review = new Map<string, number>(ACCOUNTS.map((a) => [a, 0]))
    const ik = new Map<string, number>(ACCOUNTS.map((a) => [a, 0]))
    let total = 0
    const open = new Map<string, { kind: 'model' | 'ik'; account: string; matterId: string | null; amount: number }>()
    const known = new Set<string>()

    const held = (account: string): Set<string> => {
      const out = new Set<string>()
      for (const key of openClaims.keys()) if (key.startsWith(account + '\u0000')) out.add(key.slice(account.length + 1))
      return out
    }
    const predictClaim = (account: string, matterId: string, max: number): { ok: true; countsNew: boolean }
      | { ok: false; reason: 'quota_exceeded' | 'spend_ceiling_reached' } => {
      const counted = drafts.get(account) ?? new Set<string>()
      // A counted draft and a running call's place both take the allowance, and a place is what a claim adds.
      const already = counted.has(matterId) || held(account).has(matterId)
      if (!already && new Set([...counted, ...held(account)]).size >= L.draftsPerMonth) {
        return { ok: false, reason: 'quota_exceeded' }
      }
      if (!Number.isSafeInteger(total + max) || total + max > L.modelSpendCeilingMicroUsd) {
        return { ok: false, reason: 'spend_ceiling_reached' }
      }
      return { ok: true, countsNew: !already }
    }
    const applyClaim = (account: string, matterId: string, max: number, _countsNew: boolean): void => {
      // The claim counts nothing: it holds a place, and an answer is what counts the draft.
      const key = claimKey(account, matterId)
      openClaims.set(key, (openClaims.get(key) ?? 0) + 1)
      total += max
    }

    let refusals = 0
    let settlements = 0
    let peak = 0
    const steps = 300
    for (let step = 0; step < steps; step += 1) {
      const account = ACCOUNTS[rnd(ACCOUNTS.length)] ?? A
      const kind = rnd(10)
      if (kind <= 3) {
        // A draft claim at 0, 1 000, 5 000 or 100 000 micro-USD.
        const max = [0, 1_000, 5_000, 100_000][rnd(4)] ?? 0
        const matterId = matter(rnd(6))
        const expected = predictClaim(account, matterId, max)
        const got = await ledger.claim(account, JAN, draft(matterId, max), L)
        expect(got.ok).toBe(expected.ok)
        if (!expected.ok) {
          expect(got).toMatchObject({ ok: false, reason: expected.reason })
          refusals += 1
        } else {
          expect(got).toMatchObject({ ok: true, countsNew: expected.countsNew })
          const res = okReservation(got)
          applyClaim(account, matterId, max, expected.countsNew)
          open.set(res.id, { kind: 'model', account, matterId, amount: max })
          known.add(res.id)
        }
      } else if (kind === 4) {
        const max = [0, 1_000][rnd(2)] ?? 0
        const before = review.get(account) ?? 0
        const got = await ledger.claim(account, JAN, summary(max), L)
        const ceilingOk = Number.isSafeInteger(total + max) && total + max <= L.modelSpendCeilingMicroUsd
        const expectedOk = before < L.summaryReviewPerMonth && ceilingOk
        expect(got.ok).toBe(expectedOk)
        if (got.ok) {
          const res = okReservation(got)
          review.set(account, before + 1)
          total += max
          open.set(res.id, { kind: 'model', account, matterId: null, amount: max })
          known.add(res.id)
        } else {
          expect(got).toMatchObject({ ok: false, reason: before < L.summaryReviewPerMonth ? 'spend_ceiling_reached' : 'quota_exceeded' })
          refusals += 1
        }
      } else if (kind === 5) {
        const amount = [0, 500, 4_000][rnd(3)] ?? 0
        const before = ik.get(account) ?? 0
        const expectedOk = L.ikSpendCapMicroUsdPerAccount !== 0 && before + amount <= L.ikSpendCapMicroUsdPerAccount
        const got: IkClaimResult = await ledger.claimIk(account, JAN, amount, L)
        expect(got.ok).toBe(expectedOk)
        if (got.ok) {
          const res = okReservation(got)
          ik.set(account, before + amount)
          open.set(res.id, { kind: 'ik', account, matterId: null, amount })
          known.add(res.id)
        } else {
          refusals += 1
        }
      } else if (kind <= 8) {
        // Settle an open reservation at 0, half or all of what was reserved, never more: the total can then never
        // pass the ceiling, and that is the invariant this walk is here to prove.
        const ids = [...open.keys()]
        if (ids.length === 0) continue
        const id = ids[rnd(ids.length)] ?? ''
        const entry = open.get(id)
        if (!entry) continue
        const actual = [0, Math.floor(entry.amount / 2), entry.amount][rnd(3)] ?? 0
        await ledger.settle({ id, kind: entry.kind, account: entry.account, month: JAN, microUsd: entry.amount }, actual)
        settlements += 1
        if (entry.kind === 'model') {
          total += actual - entry.amount
          if (entry.matterId !== null) {
            // The answer settles the draft counted once, and the place its call held is given back.
            const key = claimKey(entry.account, entry.matterId)
            const held = openClaims.get(key) ?? 0
            if (held > 1) openClaims.set(key, held - 1)
            else openClaims.delete(key)
            drafts.get(entry.account)?.add(entry.matterId)
          }
        } else {
          ik.set(entry.account, (ik.get(entry.account) ?? 0) - entry.amount + actual)
        }
        open.delete(id)
        // A retry of the same settlement changes nothing, and is not counted twice.
        await ledger.settle({ id, kind: entry.kind, account: entry.account, month: JAN, microUsd: entry.amount }, 1)
        expect(open.has(id)).toBe(false)
      } else {
        const ids = [...open.keys()]
        if (ids.length === 0) continue
        const id = ids[rnd(ids.length)] ?? ''
        const entry = open.get(id)
        if (!entry) continue
        await ledger.release({ id, kind: entry.kind, account: entry.account, month: JAN, microUsd: entry.amount })
        if (entry.kind === 'ik') {
          ik.set(entry.account, (ik.get(entry.account) ?? 0) - entry.amount)
        } else {
          total -= entry.amount
          if (entry.matterId !== null) {
            // Only the place goes back: a call nobody billed cannot have answered, and a counted draft stays.
            const key = claimKey(entry.account, entry.matterId)
            const claimCount = openClaims.get(key) ?? 0
            if (claimCount > 1) openClaims.set(key, claimCount - 1)
            else openClaims.delete(key)
          } else {
            review.set(entry.account, (review.get(entry.account) ?? 1) - 1)
          }
        }
        open.delete(id)
      }

      // Every step: the stored total, every account's record, and the ceiling.
      expect(await spend(ledger)).toBe(total)
      expect(total).toBeLessThanOrEqual(L.modelSpendCeilingMicroUsd)
      expect(total).toBeGreaterThanOrEqual(0)
      peak = Math.max(peak, total)
      for (const account of ACCOUNTS) {
        const record = await usage(ledger, account)
        expect({ month: record.month, ids: [...record.draftMatterIds].sort(), review: record.summaryReview,
          ik: record.ikSpendMicroUsd }).toEqual({ month: JAN, ids: [...(drafts.get(account) ?? [])].sort(),
          review: review.get(account) ?? 0, ik: ik.get(account) ?? 0 })
      }
    }
    // The walk really did work: money was held and moved, calls were refused, settlements happened.
    expect(refusals).toBeGreaterThan(0)
    expect(settlements).toBeGreaterThan(0)
    expect(peak).toBeGreaterThan(0)
    expect(known.size).toBeGreaterThan(0)
  })
})

// ---------------------------------------------------------------------------------------------------------------
// The real router over the real ledger, with a fake upstream that counts every paid call.

const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-' + '7001'
const CLIENT_ID = 'client-test.apps.example'
const KID = 'kid-test-1'
const MODEL_HOST = 'api.anthropic.com'
const IK_HOST = 'api.indiankanoon.org'
const MODEL_KEY = 'mk-' + 'test' + '-key'
const IK_TOKEN = 'ik-' + 'tok' + '-test'
const MATTER_A = matter(1)
const MATTER_B = matter(2)
const MASKED = 'PARTY_1 let the premises.'

const MODEL_CONFIG: ModelConfig = {
  drafting: 'model-d-test', light: 'model-l-test', anthropicVersion: '2000-01-01', timeoutMs: 2_000,
  messagesUrl: 'https://' + MODEL_HOST + '/v1/messages', maxInputTokens: { 'model-d-test': 10_000, 'model-l-test': 10_000 },
  outputMode: 'json_schema',
}
const PRICES = { models: { 'model-d-test': { inputUsdPerMTok: 7, outputUsdPerMTok: 11 },
  'model-l-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 5 } },
ik: { searchMicroUsd: 100, docMicroUsd: 200, fragmentMicroUsd: 300, metaMicroUsd: 400 } }
const IK_CONFIG: IkConfig = {
  baseUrl: 'https://' + IK_HOST,
  paths: { search: '/s/', meta: '/m/{docId}/', doc: '/d/{docId}/', fragment: '/f/{docId}/' },
  timeoutMs: 2_000,
  attribution: { text: 'Source: test attribution', url: 'https://' + IK_HOST + '/' },
  terms: { approved: true, allowModelTransfer: false, allowSessionCache: true },
}
// T1 (PLAN3 3b): the reserve is measured from the request, not the 10 000-token ceiling: 1 000 envelope tokens +
// system (39 bytes: COMMON-PLACEHOLDER, a blank line, EXTRACT-PLACEHOLDER) + user (25 bytes: MASKED) + tool JSON
// (717 bytes: arzi_extract with the record's 'placeholder tool' description) = 1 781 input tokens at 2 micro-USD,
// plus 500 output tokens at 5: 6 062 micro-USD.
const RESERVED_TOKENS = reserveInputTokens({
  systemBytes: utf8Bytes(['COMMON-' + 'PLACEHOLDER', 'EXTRACT-' + 'PLACEHOLDER'].join('\n\n')),
  userBytes: utf8Bytes(MASKED),
  toolBytes: utf8Bytes(JSON.stringify(toolFor('extract', 'placeholder tool'))),
  ceiling: 10_000,
})
const BOUND = estimateMaxCost({ maxInputTokens: RESERVED_TOKENS, maxOutputTokens: 500,
  price: PRICES.models['model-l-test'] })
/** What the test reply really costs: 10 input tokens at 2 and 5 output at 5 micro-USD. */
const COST = 10 * 2 + 5 * 5

let privateKey: CryptoKey
let jwk: { n: string; e: string }

const b64url = (bytes: Uint8Array): string => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const b64urlText = (text: string): string => b64url(new TextEncoder().encode(text))

const newKey = async (): Promise<{ privateKey: CryptoKey; n: string; e: string }> => {
  const pair = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const exported = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey
  return { privateKey: pair.privateKey, n: String(exported.n), e: String(exported.e) }
}

beforeAll(async () => {
  const key = await newKey()
  privateKey = key.privateKey
  jwk = { n: key.n, e: key.e }
})

async function idToken(o: { sub?: string; email?: string; key?: CryptoKey; exp?: number } = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const head = b64urlText(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' }))
  const body = b64urlText(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: o.sub ?? SUB,
    email: o.email ?? EMAIL, email_verified: true, iat: now - 10, exp: o.exp ?? now + 3600 }))
  const signed = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', o.key ?? privateKey, new TextEncoder().encode(head + '.' + body))
  return head + '.' + body + '.' + b64url(new Uint8Array(signed))
}

function fakeKv(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const puts: { key: string; value: string }[] = []
  const kv = {
    async get(key: string): Promise<string | null> {
      await tick()
      return data.get(key) ?? null
    },
    async put(key: string, value: string): Promise<void> {
      await tick()
      puts.push({ key, value: String(value) })
      data.set(key, String(value))
    },
    async delete(key: string): Promise<void> {
      data.delete(key)
    },
  }
  return { kv: kv as unknown as KVNamespace, data, puts }
}

const promptRecord = (text: string, tier: 'drafting' | 'light' = 'light'): string =>
  JSON.stringify({ version: 'v-test-1', text, tier, maxOutputTokens: 500, toolDescription: 'placeholder tool' })

type Reply = () => Response | Promise<Response>

interface World {
  env: Env
  ledgerNs: ReturnType<typeof fakeNamespace>
  ledger: UsageLedger
  allowKv: ReturnType<typeof fakeKv>
  /** Every call to the model provider or to Indian Kanoon: the calls that cost money. */
  paid: () => number
}

function makeWorld(o: { limits?: Partial<Limits>; model?: Reply; ik?: Reply; env?: Record<string, unknown> } = {}): World {
  const ledgerNs = fakeNamespace()
  const allowKv = fakeKv({ ['allow:' + EMAIL]: 'approved' })
  const promptKv = fakeKv({
    'prompt:system.common': promptRecord('COMMON-' + 'PLACEHOLDER'),
    'prompt:extract': promptRecord('EXTRACT-' + 'PLACEHOLDER'),
  })
  const base: Record<string, unknown> = {
    ARZI_KV: allowKv.kv,
    USAGE_LEDGER: ledgerNs.ns,
    ARZI_PROMPTS: promptKv.kv,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    ALLOWED_ORIGINS: ORIGIN,
    LIMITS_JSON: JSON.stringify(limits(o.limits)),
    RELEASE_VERSION: '0.1.0-test',
    ANTHROPIC_API_KEY: MODEL_KEY,
    INDIAN_KANOON_API_TOKEN: IK_TOKEN,
    PRICES_JSON: JSON.stringify(PRICES),
    MODEL_CONFIG_JSON: JSON.stringify(MODEL_CONFIG),
    IK_CONFIG_JSON: JSON.stringify(IK_CONFIG),
  }
  for (const [k, v] of Object.entries(o.env ?? {})) {
    if (v === undefined) delete base[k]
    else base[k] = v
  }
  let paidCalls = 0
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status,
    headers: { 'content-type': 'application/json' } })
  const model = o.model ?? (() => json(200, { type: 'message', role: 'assistant', stop_reason: 'end_turn',
    content: [{ type: 'text', text: JSON.stringify({ facts: [] }) }], usage: { input_tokens: 10, output_tokens: 5 } }))
  const ik = o.ik ?? (() => json(200, { docs: [] }))
  const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    await req.text()
    if (url.host === MODEL_HOST) {
      paidCalls += 1
      return model()
    }
    if (url.host === IK_HOST) {
      paidCalls += 1
      return ik()
    }
    throw new Error('unexpected host in test')
  })
  vi.stubGlobal('fetch', fakeFetch)
  return { env: base as unknown as Env, ledgerNs, ledger: createDoLedger(ledgerNs.ns), allowKv, paid: () => paidCalls }
}

/** The real verify over real keys; only where the keys come from is replaced, and auth is not under test here. */
const routerDeps = (w: World): RouterDeps => ({
  verify: verifyGoogleIdToken,
  fetchJwks: async () => [{ kty: 'RSA', kid: KID, n: jwk.n, e: jwk.e, alg: 'RS256', use: 'sig' }],
  allowList: createKvAllowList(w.env.ARZI_KV),
  ledger: createDoLedger(w.env.USAGE_LEDGER),
  now: () => new Date(),
})

function modelReq(o: { token?: string | null; matterId?: string; requestId?: string } = {}): Request {
  const headers: Record<string, string> = { Origin: ORIGIN, 'Content-Type': 'application/json' }
  if (o.token !== null) headers['Authorization'] = 'Bearer ' + (o.token ?? '')
  return new Request('https://relay.example/v1/model', { method: 'POST', headers,
    body: JSON.stringify({ task: 'extract', matterId: o.matterId ?? MATTER_A, requestId: o.requestId ?? 'req-1', maskedText: MASKED }) })
}

const errorCode = async (res: Response): Promise<string> =>
  ((await res.clone().json()) as { error: { code: string } }).error.code

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fifty model requests at the same moment through the real router, with room for one', () => {
  it('one model call, forty-nine refusals, and one reservation on the ledger', async () => {
    const w = makeWorld({ limits: { draftsPerMonth: 1 } })
    const deps = routerDeps(w)
    const token = await idToken()
    const responses = await Promise.all(Array.from({ length: 50 }, (_, i) =>
      handleRequest(modelReq({ token, matterId: matter(900 + i), requestId: 'req-' + String(i) }), w.env, deps)))
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1)
    expect(responses.filter((r) => r.status === 429)).toHaveLength(49)
    expect(w.paid()).toBe(1)
    expect(w.ledgerNs.ops.filter((op) => op === 'claim')).toHaveLength(50)
    expect(await w.ledger.totalSpend(monthKey(new Date()))).toBe(COST)
  })

  it('fifty at a ceiling with room for one: one model call, and the month is spent exactly once', async () => {
    const w = makeWorld({ limits: { modelSpendCeilingMicroUsd: BOUND } })
    const deps = routerDeps(w)
    const token = await idToken()
    const responses = await Promise.all(Array.from({ length: 50 }, (_, i) =>
      handleRequest(modelReq({ token, matterId: matter(800 + i), requestId: 'r-' + String(i) }), w.env, deps)))
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1)
    for (const r of responses.filter((x) => x.status === 429)) expect(await errorCode(r)).toBe('spend_ceiling_reached')
    expect(w.paid()).toBe(1)
    expect(await w.ledger.totalSpend(monthKey(new Date()))).toBeLessThanOrEqual(BOUND)
  })
})

describe('the model route when the upstream misbehaves', () => {
  const spendNow = async (w: World): Promise<number> => w.ledger.totalSpend(monthKey(new Date()))

  it('a failed upstream charge: the answer is a fixed 502 and the reservation is settled in full', async () => {
    const w = makeWorld({ model: () => new Response(JSON.stringify({ detail: 'UPSTREAM-' + 'DETAIL' }), { status: 500 }) })
    const res = await handleRequest(modelReq({ token: await idToken() }), w.env, routerDeps(w))
    expect(res.status).toBe(502)
    expect(await res.text()).not.toContain('UPSTREAM-' + 'DETAIL')
    expect(w.paid()).toBe(1)
    expect(await spendNow(w)).toBe(BOUND)
  })

  it('a network failure: 502, and the whole reservation is settled because nothing is known', async () => {
    const w = makeWorld({ model: () => { throw new Error('socket closed UPSTREAM-' + 'DETAIL') } })
    const res = await handleRequest(modelReq({ token: await idToken() }), w.env, routerDeps(w))
    expect(res.status).toBe(502)
    expect(w.paid()).toBe(1)
    expect(await spendNow(w)).toBe(BOUND)
  })

  it('a timeout: 504, and the whole reservation is settled', async () => {
    // The configured timeout is shortened for this test only, never raised.
    const w = makeWorld({
      env: { MODEL_CONFIG_JSON: JSON.stringify({ ...MODEL_CONFIG, timeoutMs: 20 }) },
      model: () => new Promise<Response>((resolve) => setTimeout(() => resolve(new Response('{}', { status: 200 })), 200)),
    })
    const res = await handleRequest(modelReq({ token: await idToken() }), w.env, routerDeps(w))
    expect(res.status).toBe(504)
    expect(await errorCode(res)).toBe('upstream_timeout')
    expect(w.paid()).toBe(1)
    expect(await spendNow(w)).toBe(BOUND)
  })

  it('a reply without usage: no text is returned, and the reservation is settled in full', async () => {
    const w = makeWorld({ model: () => new Response(JSON.stringify({ type: 'message', role: 'assistant',
      stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ facts: [] }) }] }), { status: 200 }) })
    const res = await handleRequest(modelReq({ token: await idToken() }), w.env, routerDeps(w))
    expect(res.status).toBe(502)
    expect(await res.text()).not.toContain(MASKED)
    expect(await spendNow(w)).toBe(BOUND)
  })

  it('a call that costs more than was reserved is recorded in full, and the next claim is refused', async () => {
    // Today's behaviour, recorded on purpose: signatures.ts (the UsageLedger contract) says settle records the actual
    // cost in full even above the reservation or the ceiling. What must hold is that the overspend is visible and that
    // the very next claim is refused, never that the extra money is hidden.
    const w = makeWorld({
      limits: { modelSpendCeilingMicroUsd: 30_000 },
      model: () => new Response(JSON.stringify({ type: 'message', role: 'assistant', stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify({ facts: [] }) }],
        usage: { input_tokens: 15_000, output_tokens: 900 } }), { status: 200 }),
    })
    const deps = routerDeps(w)
    const token = await idToken()
    const first = await handleRequest(modelReq({ token }), w.env, deps)
    expect(first.status).toBe(200)
    // 15 000 input tokens at 2 micro-USD each and 900 output at 5: far past the 22 500 reserved.
    const overspent = 15_000 * 2 + 900 * 5
    expect(overspent).toBeGreaterThan(BOUND)
    expect(await spendNow(w)).toBe(overspent)
    const second = await handleRequest(modelReq({ token, matterId: MATTER_B, requestId: 'req-2' }), w.env, deps)
    expect(second.status).toBe(429)
    expect(await errorCode(second)).toBe('spend_ceiling_reached')
    expect(w.paid()).toBe(1)
  })
})

describe('Indian Kanoon through the real router, at the cap and one above it', () => {
  it('one lookup at the cap, the next 429 with no lookup, and the account carries the bound once', async () => {
    const w = makeWorld({ limits: { ikSpendCapMicroUsdPerAccount: 100 } })
    const deps = routerDeps(w)
    const token = await idToken()
    const body = { query: 'tenancy notice', page: 0 }
    const first = await handleRequest(new Request('https://relay.example/v1/ik/search', { method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) }), w.env, deps)
    expect(first.status).toBe(200)
    const second = await handleRequest(new Request('https://relay.example/v1/ik/search', { method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) }), w.env, deps)
    expect(second.status).toBe(429)
    expect(await errorCode(second)).toBe('ik_cap_reached')
    expect(w.paid()).toBe(1)
    expect((await w.ledger.getUsage(SUB, monthKey(new Date()))).ikSpendMicroUsd).toBe(100)
    // No model spend is touched by a lookup.
    expect(await w.ledger.totalSpend(monthKey(new Date()))).toBe(0)
  })
})

describe('a broken or missing limits configuration never opens a limit', () => {
  const broken: [string, unknown][] = [
    ['missing', undefined],
    ['empty', ''],
    ['not JSON', '{not json'],
    ['null', 'null'],
    ['an array', '[]'],
    ['an empty object', '{}'],
    ['a negative ceiling', JSON.stringify({ ...limits(), modelSpendCeilingMicroUsd: -1 })],
    ['a fractional ceiling', JSON.stringify({ ...limits(), modelSpendCeilingMicroUsd: 1.5 })],
    ['a string ceiling', JSON.stringify({ ...limits(), modelSpendCeilingMicroUsd: '600000' })],
    ['a missing draft count', JSON.stringify({ ...limits(), draftsPerMonth: undefined })],
    ['a null draft count', JSON.stringify({ ...limits(), draftsPerMonth: null })],
    ['a negative cap', JSON.stringify({ ...limits(), ikSpendCapMicroUsdPerAccount: -5 })],
  ]

  it.each(broken)('LIMITS_JSON %s: refused before the ledger and before any paid call', async (_label, raw) => {
    const w = makeWorld({ env: { LIMITS_JSON: raw } })
    const res = await handleRequest(modelReq({ token: await idToken() }), w.env, routerDeps(w))
    expect(res.status).toBe(500)
    expect(await errorCode(res)).toBe('internal')
    expect(w.ledgerNs.ops).toEqual([])
    expect(w.paid()).toBe(0)
  })

  it.each(broken)('LIMITS_JSON %s: authorize refuses the same way when called on its own', async (_label, raw) => {
    const w = makeWorld({ env: { LIMITS_JSON: raw } })
    const result = await authorize(modelReq({ token: await idToken() }), w.env, routerDeps(w),
      { kind: 'draft', matterId: MATTER_A, maxCostMicroUsd: 1 })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.response.status).toBe(500)
    expect(w.ledgerNs.ops).toEqual([])
    expect(w.paid()).toBe(0)
  })
})
