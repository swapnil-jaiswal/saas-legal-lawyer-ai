import { describe, expect, it, vi } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { Reservation, UsageLedger, UsageNeed } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDictationLedger, createDoLedger } from './ledgerDo'

const A = 'sub-0001'
const JAN = '2030-01'
const FEB = '2030-02'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const M2 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const M3 = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 600_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

const draft = (matterId: string, maxCostMicroUsd = 100_000): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })

/** Lets other pending work run, so concurrent operations really interleave. */
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * Fake DurableObjectState. Storage is asynchronous (every call yields to the event loop before it reads or
 * writes) and has NO input or output gates, so a read-then-write that is not serialised by the object itself
 * interleaves with other requests. Only get, put, delete (single key, array of keys, or entries object) and
 * blockConcurrencyWhile are provided. Values are copied through JSON, like real storage.
 */
function fakeState(data: Map<string, string>, writeLog?: { turn: number }[]): DurableObjectState {
  // turn moves on every time a storage call resolves; writes issued with no await between them share one turn.
  let turn = 0
  const copy = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)) as unknown)
  const storage = {
    async get(key: string | string[]) {
      await tick()
      turn += 1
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
      writeLog?.push({ turn })
      await tick()
      turn += 1
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
    },
    async delete(key: string | string[]) {
      writeLog?.push({ turn })
      await tick()
      turn += 1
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

/** Fake namespace: one storage per name, one live instance per name; restart() drops the instances. */
function fakeNamespace(writeLog?: { turn: number }[]) {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const names: string[] = []
  let down = false
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      let data = storages.get(name)
      if (!data) storages.set(name, (data = new Map()))
      inst = new UsageLedgerDO(fakeState(data, writeLog), {})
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
          return instance(id.name).fetch(req)
        },
      }
    },
  }
  return {
    ns: ns as unknown as DurableObjectNamespace,
    names,
    storages,
    restart: () => instances.clear(),
    setDown: (v: boolean) => {
      down = v
    },
  }
}

function setup(): { ledger: UsageLedger; fake: ReturnType<typeof fakeNamespace> } {
  const fake = fakeNamespace()
  return { ledger: createDoLedger(fake.ns), fake }
}

function okReservation(r: { ok: boolean; reservation?: Reservation }): Reservation {
  expect(r.ok).toBe(true)
  if (!r.reservation) throw new Error('no reservation')
  return r.reservation
}

describe('UsageLedgerDO and createDoLedger', () => {
  it('20 parallel claims against a ceiling that fits 6 give exactly 6', async () => {
    const { ledger } = setup()
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => ledger.claim('sub-' + String(i), JAN, draft(M1, 100_000), limits)),
    )
    expect(results.filter((r) => r.ok)).toHaveLength(6)
    expect(results.filter((r) => !r.ok && r.reason === 'spend_ceiling_reached')).toHaveLength(14)
    expect(await ledger.totalSpend(JAN)).toBe(600_000)
    // Each accepted claim holds a place for its draft; a place counts as a draft, and only an answer counts one.
    let counted = 0
    for (let i = 0; i < 20; i++) counted += (await ledger.getUsage('sub-' + String(i), JAN)).draftMatterIds.length
    expect(counted).toBe(0)
    for (const r of results) if (r.ok) await ledger.settle(r.reservation, 100_000)
    counted = 0
    for (let i = 0; i < 20; i++) counted += (await ledger.getUsage('sub-' + String(i), JAN)).draftMatterIds.length
    expect(counted).toBe(6)
  })

  it('two parallel claims for the last unit give one', async () => {
    const { ledger } = setup()
    for (let i = 0; i < limits.draftsPerMonth - 1; i++) await ledger.claim(A, JAN, draft('m-' + String(i), 0), limits)
    const [x, y] = await Promise.all([ledger.claim(A, JAN, draft(M1, 0), limits), ledger.claim(A, JAN, draft(M2, 0), limits)])
    expect([x?.ok, y?.ok].filter(Boolean)).toHaveLength(1)
    expect([x, y].some((r) => r && !r.ok && r.reason === 'quota_exceeded')).toBe(true)
    // The tenth place was taken by one of the two calls, so the tenth draft counts once it answers.
    const won = [x, y].find((r) => r?.ok)
    if (won?.ok) await ledger.settle(won.reservation, 0)
    expect((await ledger.getUsage(A, JAN)).draftMatterIds).toHaveLength(1)
    expect(await ledger.claim(A, JAN, draft(M3, 0), limits)).toMatchObject({ ok: false, reason: 'quota_exceeded' })
  })

  it('two parallel claims for one matter hold one place, and one answer counts it once', async () => {
    const { ledger } = setup()
    const results = await Promise.all([ledger.claim(A, JAN, draft(M1), limits), ledger.claim(A, JAN, draft(M1), limits)])
    expect(results.every((r) => r.ok)).toBe(true)
    expect(results.filter((r) => r.ok && r.countsNew)).toHaveLength(1)
    expect((await ledger.getUsage(A, JAN)).draftMatterIds).toEqual([])
    expect(await ledger.totalSpend(JAN)).toBe(200_000)
    // A success from either call counts the draft once, and a failure from the other takes nothing back.
    const [first, second] = results
    if (!first?.ok || !second?.ok) return
    await ledger.settle(first.reservation, 1_000)
    await ledger.settle(second.reservation, 1_000, 'failed')
    expect((await ledger.getUsage(A, JAN)).draftMatterIds).toEqual([M1])
  })

  it('parallel settle and release of one reservation apply once', async () => {
    const { ledger } = setup()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 300_000), limits))
    await Promise.all([ledger.settle(res, 100_000), ledger.settle(res, 100_000), ledger.release(res)])
    const total = await ledger.totalSpend(JAN)
    const counted = (await ledger.getUsage(A, JAN)).draftMatterIds
    // Either the settle won (100 000 spent, unit kept) or the release won (nothing spent, unit given back).
    expect([JSON.stringify([100_000, [M1]]), JSON.stringify([0, []])]).toContain(JSON.stringify([total, counted]))
  })

  it('two releases of one matter count nothing, and a later answer counts it once', async () => {
    const { ledger } = setup()
    const first = okReservation(await ledger.claim(A, JAN, draft(M1), limits))
    const later = okReservation(await ledger.claim(A, JAN, draft(M1), limits))
    await ledger.release(later)
    expect((await ledger.getUsage(A, JAN)).draftMatterIds).toEqual([])
    await ledger.release(first)
    expect((await ledger.getUsage(A, JAN)).draftMatterIds).toEqual([])
    expect(await ledger.totalSpend(JAN)).toBe(0)
    const third = okReservation(await ledger.claim(A, JAN, draft(M1), limits))
    await ledger.settle(third, 5_000)
    expect((await ledger.getUsage(A, JAN)).draftMatterIds).toEqual([M1])
  })

  it('settle twice changes nothing the second time; release after settle changes nothing', async () => {
    const { ledger } = setup()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 300_000), limits))
    await ledger.settle(res, 120_000)
    await ledger.settle(res, 500_000)
    await ledger.release(res)
    expect(await ledger.totalSpend(JAN)).toBe(120_000)
    expect((await ledger.getUsage(A, JAN)).draftMatterIds).toEqual([M1])
  })

  it('a claim made in one month and settled in the next lands in the first', async () => {
    const { ledger } = setup()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 100_000), limits))
    await ledger.claim(A, FEB, draft(M2, 10_000), limits)
    await ledger.settle(res, 40_000)
    expect(await ledger.totalSpend(JAN)).toBe(40_000)
    expect(await ledger.totalSpend(FEB)).toBe(10_000)
  })

  it('the refused claim changes nothing', async () => {
    const { ledger, fake } = setup()
    await ledger.claim(A, JAN, draft(M1, 600_000), limits)
    const before = JSON.stringify([...fake.storages].map(([n, d]) => [n, [...d].sort()]))
    const r = await ledger.claim(A, JAN, draft(M2, 1), limits)
    expect(r).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(JSON.stringify([...fake.storages].map(([n, d]) => [n, [...d].sort()]))).toBe(before)
  })

  it('the object makes its own reservation id, whatever the caller sends', async () => {
    const fake = fakeNamespace()
    const ledger = createDoLedger(fake.ns)
    const send = async (): Promise<{ ok: boolean; reservation?: Reservation }> => {
      const res = await fake.ns.get(fake.ns.idFromName(LEDGER_OBJECT_NAME)).fetch('https://ledger.invalid/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op: 'claim', account: A, month: JAN, need: draft(M1, 100_000), limits, reservationId: 'caller-chosen' }),
      })
      return ((await res.json()) as { result: { ok: boolean; reservation?: Reservation } }).result
    }
    const first = okReservation(await send())
    const second = okReservation(await send())
    expect(first.id).not.toBe('caller-chosen')
    expect(second.id).not.toBe('caller-chosen')
    expect(first.id).not.toBe(second.id)
    // Both reservations stand: settling the first leaves the second reserved at its own amount.
    await ledger.settle(first, 10_000)
    expect(await ledger.totalSpend(JAN)).toBe(110_000)
  })

  it('state survives a new instance over the same storage', async () => {
    const { ledger, fake } = setup()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 250_000), limits))
    await ledger.claim(A, JAN, { kind: 'summaryReview', maxCostMicroUsd: 1_000 }, limits)
    await ledger.claimIk(A, JAN, 5_000, limits)
    fake.restart()
    // The draft's place and the review's unit survive the restart; the draft itself counts on the answer.
    expect(await ledger.getUsage(A, JAN)).toEqual({ month: JAN, draftMatterIds: [], summaryReview: 1, ikSpendMicroUsd: 5_000 })
    expect(await ledger.totalSpend(JAN)).toBe(251_000)
    await ledger.settle(res, 50_000)
    expect(await ledger.getUsage(A, JAN)).toEqual({ month: JAN, draftMatterIds: [M1], summaryReview: 1, ikSpendMicroUsd: 5_000 })
    fake.restart()
    await ledger.settle(res, 90_000) // still known as settled after another restart
    expect(await ledger.totalSpend(JAN)).toBe(51_000)
  })

  it('one instance for all accounts and months', async () => {
    const { ledger, fake } = setup()
    await ledger.claim(A, JAN, draft(M1), limits)
    await ledger.claim('sub-0002', FEB, draft(M2), limits)
    await ledger.getUsage(A, FEB)
    await ledger.totalSpend(JAN)
    expect(new Set(fake.names)).toEqual(new Set([LEDGER_OBJECT_NAME]))
    expect(fake.storages.size).toBe(1)
  })

  it('bad amounts are refused with RangeError and change nothing', async () => {
    const { ledger, fake } = setup()
    const res = okReservation(await ledger.claim(A, JAN, draft(M1, 100_000), limits))
    const before = JSON.stringify([...(fake.storages.get(LEDGER_OBJECT_NAME) ?? [])].sort())
    for (const bad of [-1, 1.5, Number.NaN, 2 ** 53] as number[]) {
      await expect(ledger.claim(A, JAN, draft(M2, bad), limits)).rejects.toThrow(RangeError)
      await expect(ledger.claimIk(A, JAN, bad, limits)).rejects.toThrow(RangeError)
      await expect(ledger.settle(res, bad)).rejects.toThrow(RangeError)
    }
    expect(JSON.stringify([...(fake.storages.get(LEDGER_OBJECT_NAME) ?? [])].sort())).toBe(before)
  })

  it('an unreachable Durable Object rejects', async () => {
    const { ledger, fake } = setup()
    fake.setDown(true)
    await expect(ledger.getUsage(A, JAN)).rejects.toThrow()
    await expect(ledger.claim(A, JAN, draft(M1), limits)).rejects.toThrow()
  })

  it('a non-200 answer rejects', async () => {
    const fake = fakeNamespace()
    const ns = {
      idFromName: fake.ns.idFromName.bind(fake.ns),
      get: () => ({ fetch: vi.fn(async () => new Response('{}', { status: 500 })) }),
    } as unknown as DurableObjectNamespace
    const ledger = createDoLedger(ns)
    await expect(ledger.totalSpend(JAN)).rejects.toThrow()
  })
})

describe('UsageLedgerDO writes and stored values', () => {
  it('issues all writes of one op in one storage call, or together with no await between them', async () => {
    const log: { turn: number }[] = []
    const fake = fakeNamespace(log)
    const ledger = createDoLedger(fake.ns)
    const steps: (() => Promise<unknown>)[] = []
    let res: Reservation | null = null
    let res2: Reservation | null = null
    let ik: Reservation | null = null
    steps.push(async () => { const r = await ledger.claim(A, JAN, draft(M1), limits); if (r.ok) res = r.reservation })
    steps.push(async () => { const r = await ledger.claim(A, JAN, draft(M2), limits); if (r.ok) res2 = r.reservation })
    steps.push(async () => { const r = await ledger.claimIk(A, JAN, 1_000, limits); if (r.ok) ik = r.reservation })
    steps.push(async () => { if (res) await ledger.settle(res, 50_000) })
    steps.push(async () => { if (res2) await ledger.release(res2) })
    steps.push(async () => { if (ik) await ledger.release(ik) })
    let ops = 0
    for (const step of steps) {
      log.length = 0
      await step()
      const turns = new Set(log.map((w) => w.turn))
      expect(turns.size).toBeLessThanOrEqual(1)
      if (log.length > 0) ops += 1
    }
    expect(ops).toBe(steps.length)
  })

  it('applies a dictation sweep (counters, index, claim delete, piece delete) in one storage batch', async () => {
    const log: { turn: number }[] = []
    const fake = fakeNamespace(log)
    const ledger = createDictationLedger(fake.ns)
    const dictLimits = { secondsPerDayPerAccount: 10, secondsPerDayTotal: 20 }
    const day = '2030-01-15'
    const claim = await ledger.claimDictation(A, day, 4, dictLimits, 'piece-w')
    if (!claim.ok) throw new Error('expected claim')
    const data = fake.storages.get(LEDGER_OBJECT_NAME)
    if (data === undefined) throw new Error('no storage')
    const staleAt = Date.now() - 120_001
    const claimKey = `dictation:${day}:claim:${claim.claimId}`
    const record = JSON.parse(data.get(claimKey) ?? '{}') as Record<string, unknown>
    data.set(claimKey, JSON.stringify({ ...record, madeAtMs: staleAt }))
    const openKey = `dictation:${day}:open`
    const open = JSON.parse(data.get(openKey) ?? '{}') as Record<string, Record<string, unknown>>
    open[claim.claimId] = { ...open[claim.claimId], madeAtMs: staleAt }
    data.set(openKey, JSON.stringify(open))

    log.length = 0
    expect(await ledger.dictationLeft(A, day, dictLimits)).toBe(10)
    // Both puts (counters, open index) and deletes (claim, piece) go out with no await between them.
    expect(log.length).toBeGreaterThanOrEqual(2)
    expect(new Set(log.map((w) => w.turn)).size).toBe(1)
    expect(data.has(`dictation:${day}:piece:${A}:piece-w`)).toBe(false)
    expect(data.has(claimKey)).toBe(false)
  })

  it('a stored value that cannot be read rejects the op and is never read as 0', async () => {
    const { ledger, fake } = setup()
    okReservation(await ledger.claim(A, JAN, draft(M1, 100_000), limits))
    for (const data of fake.storages.values()) for (const key of [...data.keys()]) data.set(key, JSON.stringify('garbage'))
    const before = JSON.stringify([...fake.storages].map(([n, d]) => [n, [...d].sort()]))
    await expect(ledger.getUsage(A, JAN)).rejects.toThrow()
    await expect(ledger.totalSpend(JAN)).rejects.toThrow()
    await expect(ledger.claim(A, JAN, draft(M2, 1_000), limits)).rejects.toThrow()
    expect(JSON.stringify([...fake.storages].map(([n, d]) => [n, [...d].sort()]))).toBe(before)
  })
})

// ---------------------------------------------------------------------------------------------------------------
// The owner's Indian Kanoon amount: one month total for every account, reserved in the same atomic step as the
// account's own cap. These run over the real object and its one queue, so "at the same moment" means something.

const ikLimits = (perAccount: number, total: number | undefined): Limits => {
  const next: Limits = { ...limits, ikSpendCapMicroUsdPerAccount: perAccount }
  if (total === undefined) delete next.ikSpendCapMicroUsdTotal
  else next.ikSpendCapMicroUsdTotal = total
  return next
}

const ACCOUNTS_50 = Array.from({ length: 5 }, (_, i) => 'sub-00' + String(i + 10))

describe('Indian Kanoon spend over all accounts together', () => {
  it('50 reservations at the same moment from 5 accounts: the owner s amount is granted exactly once over', async () => {
    const { ledger, fake } = setup()
    const l = ikLimits(20_000, 50_000)
    const results = await Promise.all(ACCOUNTS_50.flatMap((account) =>
      Array.from({ length: 10 }, () => ledger.claimIk(account, JAN, 1_000, l))))
    expect(results.filter((r) => r.ok)).toHaveLength(50)
    expect(results.filter((r) => !r.ok && r.reason === 'ik_cap_reached')).toHaveLength(0)
    const data = fake.storages.get(LEDGER_OBJECT_NAME) ?? new Map<string, string>()
    expect(JSON.parse(data.get('ikSpend:' + JAN) ?? 'null')).toBe(50_000)

    // Every account still has room under its own cap, and the owner's amount is spent: all are refused by it.
    const more = await Promise.all(ACCOUNTS_50.map((account) => ledger.claimIk(account, JAN, 1, l)))
    expect(more.every((r) => !r.ok && r.reason === 'ik_cap_reached')).toBe(true)
    expect(JSON.parse(data.get('ikSpend:' + JAN) ?? 'null')).toBe(50_000)
  })

  it('50 reservations at one micro-USD with an amount of one: exactly one is granted', async () => {
    const { ledger, fake } = setup()
    const l = ikLimits(20_000, 1)
    const results = await Promise.all(ACCOUNTS_50.flatMap((account) =>
      Array.from({ length: 10 }, () => ledger.claimIk(account, JAN, 1, l))))
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    const data = fake.storages.get(LEDGER_OBJECT_NAME) ?? new Map<string, string>()
    expect(JSON.parse(data.get('ikSpend:' + JAN) ?? 'null')).toBe(1)
  })

  it('a settle and a release keep the account and the month total in step, over the real object', async () => {
    const { ledger, fake } = setup()
    const l = ikLimits(20_000, 20_000)
    const a = okReservation(await ledger.claimIk(A, JAN, 6_000, l))
    const b = okReservation(await ledger.claimIk('sub-0002', JAN, 6_000, l))
    const data = () => fake.storages.get(LEDGER_OBJECT_NAME) ?? new Map<string, string>()
    const total = (): unknown => JSON.parse(data().get('ikSpend:' + JAN) ?? 'null')
    expect(total()).toBe(12_000)
    await ledger.settle(a, 2_000)
    expect(total()).toBe(8_000)
    await ledger.release(b)
    expect(total()).toBe(2_000)
    await ledger.settle(b, 1)
    expect(total()).toBe(2_000) // a settle of a released reservation changes nothing, twice over
    await ledger.settle(a, 5_000)
    expect(total()).toBe(2_000) // and a repeated settle of a settled one changes nothing either
    fake.restart()
    expect(total()).toBe(2_000) // the total survives a new instance over the same storage
  })

  it('a month written by the old build starts from its spend, not from 0', async () => {
    const { ledger, fake } = setup()
    await ledger.getUsage(A, JAN) // creates the one storage the object uses
    const data = fake.storages.get(LEDGER_OBJECT_NAME)
    if (data === undefined) throw new Error('no storage')
    data.set('usage:' + JAN + ':' + A, JSON.stringify({
      month: JAN, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 7_000, openClaims: {},
    }))
    expect(data.get('ikSpend:' + JAN)).toBeUndefined()
    const l = ikLimits(20_000, 10_000)
    expect(await ledger.claimIk(A, JAN, 4_000, l)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect((await ledger.claimIk(A, JAN, 3_000, l)).ok).toBe(true)
    expect(JSON.parse(data.get('ikSpend:' + JAN) ?? 'null')).toBe(10_000)
  })

  it('a missing field turns lookups off and leaves every other limit working', async () => {
    const { ledger } = setup()
    expect(await ledger.claimIk(A, JAN, 0, ikLimits(20_000, undefined))).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    expect(await ledger.claimIk(A, JAN, 1_000, ikLimits(20_000, 0))).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
    // The draft allowance and the model ceiling are untouched by the missing lookup amount.
    expect((await ledger.claim(A, JAN, draft(M1, 100_000), ikLimits(20_000, undefined))).ok).toBe(true)
    expect(await ledger.totalSpend(JAN)).toBe(100_000)
  })
})
