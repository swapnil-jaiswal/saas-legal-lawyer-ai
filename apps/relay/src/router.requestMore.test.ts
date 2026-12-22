// PLAN3 3c, W6: the Request more route and the /v1/me allowance block through router.ts and the REAL Durable Object
// (UsageLedgerDO, fake storage). Covers: one open request keeps askedMs, the mail slot called once, the fifth request
// a day is the last and the sixth is 429, the note never in an answer or a log, and the allowance read only while
// LIMITS_JSON sets draftPeriod.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { RouterDeps } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO } from './ledgerDo'
import { handleRequest } from './router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-0001'
const GOOD_TOKEN = 'good-' + 'token'
const NOW = Date.UTC(2030, 0, 15, 12, 0, 0)
const DAY_MS = 86_400_000
const SECRET = 'PRIVATE NOTE MARKER Q'

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const PERIOD_LIMITS: Limits = {
  ...limits,
  draftPeriod: {
    rule: 'on', microUsd: 10_000_000, drafts: 10, days: 10, perDocumentMicroUsd: 3_000_000,
    perHourMicroUsd: 2_000_000, perDayMicroUsd: 4_000_000, draftsPerDay: 5, autoRenew: false,
  },
}
const PLAN = {
  microUsd: 10_000_000, drafts: 10, days: 10, perDocumentMicroUsd: 3_000_000,
  perHourMicroUsd: 2_000_000, perDayMicroUsd: 4_000_000, draftsPerDay: 5, autoRenew: false,
}

/** Fake DurableObjectState: async storage with get/put/delete/list, no gates; values copied through JSON. */
function fakeState(data: Map<string, string>): DurableObjectState {
  const raw = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown
  const storage: Record<string, unknown> = {
    async get(key: string | string[]) {
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) if (data.has(k)) out.set(k, JSON.parse(data.get(k) as string))
        return out
      }
      return data.has(key) ? JSON.parse(data.get(key) as string) : undefined
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      if (typeof key === 'string') data.set(key, JSON.stringify(raw(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(raw(v)))
    },
    async delete(key: string | string[]) {
      for (const k of Array.isArray(key) ? key : [key]) data.delete(k)
    },
    async list(opts: { prefix: string }) {
      const out = new Map<string, unknown>()
      for (const [k, v] of data) if (k.startsWith(opts.prefix)) out.set(k, JSON.parse(v))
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

function fakeNamespace() {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const dataFor = (name: string) => {
    let data = storages.get(name)
    if (!data) storages.set(name, (data = new Map()))
    return data
  }
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      inst = new UsageLedgerDO(fakeState(dataFor(name)), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName(name: string) { return { name, toString: () => 'id-' + name } },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          const req = input instanceof Request ? input : new Request(input, init)
          return instance(id.name).fetch(req)
        },
      }
    },
  }
  return { ns: ns as unknown as DurableObjectNamespace, dataFor }
}

const clock = { now: NOW }
const record = (month: string): UsageRecord => ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

function depsOf(o: { onMoreRequest?: RouterDeps['onMoreRequest'] } = {}): RouterDeps {
  return {
    verify: async (token) => token === GOOD_TOKEN
      ? { ok: true, identity: { email: EMAIL, sub: SUB } }
      : { ok: false, reason: 'missing' },
    fetchJwks: async () => [],
    allowList: { isAllowed: async () => true },
    now: () => new Date(clock.now),
    ledger: {
      getUsage: async (_account, month) => record(month),
      claim: async () => { throw new Error('claim not used in this test') },
      claimIk: async () => { throw new Error('claimIk not used in this test') },
      settle: async () => undefined,
      release: async () => undefined,
      totalSpend: async () => 0,
    },
    ...(o.onMoreRequest === undefined ? {} : { onMoreRequest: o.onMoreRequest }),
  }
}

const envOf = (ns: DurableObjectNamespace, withPeriod: boolean): Env => ({
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: ns,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: JSON.stringify(withPeriod ? PERIOD_LIMITS : limits),
  RELEASE_VERSION: '0.1.0-test',
})

const req = (path: string, o: { method?: string; body?: unknown; token?: string } = {}): Request => {
  const headers: Record<string, string> = { Origin: ORIGIN }
  if (o.token !== undefined) headers.Authorization = 'Bearer ' + o.token
  if (o.body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request(BASE + path, {
    method: o.method ?? (o.body === undefined ? 'GET' : 'POST'),
    headers,
    ...(o.body === undefined ? {} : { body: JSON.stringify(o.body) }),
  })
}

afterEach(() => {
  clock.now = NOW
  vi.restoreAllMocks()
})

describe('POST /v1/me/request-more through router.ts and the real Durable Object', () => {
  it('stores the request, keeps askedMs of an open one, and calls onMoreRequest once per request', async () => {
    const fake = fakeNamespace()
    const env = envOf(fake.ns, false)
    const rows: unknown[] = []
    const onMoreRequest = vi.fn(async (row: unknown) => { rows.push(row) })
    const deps = depsOf({ onMoreRequest })
    clock.now = NOW

    const first = await handleRequest(req('/v1/me/request-more', {
      token: GOOD_TOKEN, body: { limit: 'day_dollars', note: '  please raise my limit  ' },
    }), env, deps)
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ state: 'open', askedMs: NOW })
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    expect(JSON.parse(data.get(`moreReq:${SUB}`) as string)).toEqual({
      v: 1, askedMs: NOW, limit: 'day_dollars', note: 'please raise my limit', state: 'open',
    })
    expect(JSON.parse(data.get(`moreReqDay:${SUB}`) as string)).toEqual({ v: 1, day: '2030-01-15', n: 1 })

    clock.now = NOW + 30_000
    const second = await handleRequest(req('/v1/me/request-more', {
      token: GOOD_TOKEN, body: { limit: null, note: 'a second note' },
    }), env, deps)
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual({ state: 'open', askedMs: NOW })
    expect(JSON.parse(data.get(`moreReq:${SUB}`) as string)).toEqual({
      v: 1, askedMs: NOW, limit: null, note: 'a second note', state: 'open',
    })
    expect(JSON.parse(data.get(`moreReqDay:${SUB}`) as string)).toEqual({ v: 1, day: '2030-01-15', n: 2 })
    expect(onMoreRequest).toHaveBeenCalledTimes(2)
    expect(rows).toEqual([
      { email: EMAIL, askedMs: NOW, limit: 'day_dollars', note: 'please raise my limit' },
      { email: EMAIL, askedMs: NOW, limit: null, note: 'a second note' },
    ])
  })

  it('two identical requests one second apart write once and call onMoreRequest once', async () => {
    const fake = fakeNamespace()
    const env = envOf(fake.ns, false)
    const onMoreRequest = vi.fn(async () => undefined)
    const deps = depsOf({ onMoreRequest })
    const body = { limit: 'day_dollars', note: 'Please raise my day limit.' }
    clock.now = NOW
    const first = await handleRequest(req('/v1/me/request-more', { token: GOOD_TOKEN, body }), env, deps)
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ state: 'open', askedMs: NOW })
    clock.now = NOW + 1_000
    const second = await handleRequest(req('/v1/me/request-more', { token: GOOD_TOKEN, body }), env, deps)
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual({ state: 'open', askedMs: NOW })
    expect(onMoreRequest).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fake.dataFor(LEDGER_OBJECT_NAME).get(`moreReqDay:${SUB}`) as string))
      .toEqual({ v: 1, day: '2030-01-15', n: 1 })
  })

  it('without onMoreRequest the request is stored and 200 is answered (the slot is a no-op)', async () => {
    const fake = fakeNamespace()
    const env = envOf(fake.ns, false)
    clock.now = NOW
    const res = await handleRequest(req('/v1/me/request-more', {
      token: GOOD_TOKEN, body: { limit: null, note: 'no mail slot here' },
    }), env, depsOf())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ state: 'open', askedMs: NOW })
    expect(JSON.parse(fake.dataFor(LEDGER_OBJECT_NAME).get(`moreReq:${SUB}`) as string)).toMatchObject({
      note: 'no mail slot here', state: 'open',
    })
  })

  it('five requests a day pass and the sixth is 429 rate_limited; the note never reaches the answer or a log', async () => {
    const fake = fakeNamespace()
    const env = envOf(fake.ns, false)
    const spies = [
      vi.spyOn(console, 'log').mockImplementation(() => undefined),
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      vi.spyOn(console, 'info').mockImplementation(() => undefined),
      vi.spyOn(console, 'debug').mockImplementation(() => undefined),
    ]
    try {
      const deps = depsOf({ onMoreRequest: async () => undefined })
      for (let i = 0; i < 5; i += 1) {
        clock.now = NOW + i * 60_000
        const ok = await handleRequest(req('/v1/me/request-more', {
          token: GOOD_TOKEN, body: { limit: null, note: `ask number ${i + 1}` },
        }), env, deps)
        expect(ok.status, 'ask ' + String(i + 1)).toBe(200)
      }
      clock.now = NOW + 5 * 60_000
      const sixth = await handleRequest(req('/v1/me/request-more', {
        token: GOOD_TOKEN, body: { limit: null, note: `${SECRET} sixth` },
      }), env, deps)
      expect(sixth.status).toBe(429)
      const text = await sixth.text()
      expect(text).toContain('"rate_limited"')
      expect(text).not.toContain(SECRET)
      expect(text).not.toContain('ask number')
      // The stored request is still the fifth; the day count is five.
      const data = fake.dataFor(LEDGER_OBJECT_NAME)
      expect(JSON.parse(data.get(`moreReq:${SUB}`) as string)).toMatchObject({ note: 'ask number 5' })
      expect(JSON.parse(data.get(`moreReqDay:${SUB}`) as string)).toEqual({ v: 1, day: '2030-01-15', n: 5 })
      // A damaged body with the note is refused before the ledger, with a fixed text.
      const bad = await handleRequest(req('/v1/me/request-more', {
        token: GOOD_TOKEN, body: { limit: null, note: `${SECRET} ${'x'.repeat(201)}` },
      }), env, deps)
      expect(bad.status).toBe(400)
      expect(await bad.text()).not.toContain(SECRET)
      const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls))
      expect(logged).not.toContain(SECRET)
      expect(logged).not.toContain('ask number')
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })
})

describe('GET /v1/me allowance block', () => {
  it('carries the read-only allowance view while LIMITS_JSON sets draftPeriod, and is absent without it', async () => {
    const fake = fakeNamespace()
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    data.set(`period:${SUB}`, JSON.stringify({
      v: 1, n: 1, startMs: NOW, enforced: true, plan: PLAN,
      reservedMicroUsd: 0, settledMicroUsd: 8_000_000, calls: 3, drafts: 4,
      draftIds: ['m1', 'm2', 'm3', 'm4'], open: {}, docs: {},
      hour: { startMs: NOW, microUsd: 0 }, day: { day: '2030-01-15', microUsd: 0, drafts: 0 },
      papers: {}, usedDays: 2, lastUsedDay: '2030-01-15', endedMs: null, endedBy: null,
    }))
    data.set(`throttle:${SUB}`, JSON.stringify({
      day: '2030-01-15', dayMicroUsd: 2_000_000, dayDrafts: 2, dayDraftIds: ['a', 'b'],
      slots: [{ atMs: NOW - 600_000, microUsd: 900_000 }],
    }))
    clock.now = NOW
    const withPeriod = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), envOf(fake.ns, true), depsOf())
    expect(withPeriod.status).toBe(200)
    const body = (await withPeriod.json()) as { allowance?: unknown }
    expect(body.allowance).toEqual({
      period: {
        n: 1, startMs: NOW, endsMs: NOW + 10 * DAY_MS, enforced: true, plan: PLAN,
        spentMicroUsd: 8_000_000, settledMicroUsd: 8_000_000, calls: 3, drafts: 4, openDrafts: 0, usedDays: 2,
        endedMs: null, endedBy: null,
      },
      leftMicroUsd: 1_100_000,
      stops: [],
      pct: 80,
    })
    const without = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), envOf(fake.ns, false), depsOf())
    expect(without.status).toBe(200)
    expect('allowance' in (await without.json() as Record<string, unknown>)).toBe(false)
  })
})
