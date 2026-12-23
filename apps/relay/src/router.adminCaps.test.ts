// PLAN3 3b/3c: the six ADMIN_CAPS_PATHS (core limits.ts) through the REAL router: handleRequest -> routes/admin.ts
// (adminOperation, checkAdmin gate) -> routes/adminLater.ts (handleAdminCaps) -> createAdminLaterLedger ->
// UsageLedgerDO -> ledgerAdminLater/ledgerAdminPeriod/ledgerCaps. The DO namespace is an in-memory fake around the
// real UsageLedgerDO class, so idempotency, the body hash and the audit rows are the real code.
import { beforeAll, describe, expect, it } from 'vitest'
import { ADMIN_CAPS_PATHS } from '@arzi/core/limits'
import type { AdminCapsPath } from '@arzi/core/limits'
import type { Env } from './env'
import type { RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO } from './ledgerDo'
import { issueAdminNonce } from './admin/adminNonce'
import { adminOperation } from './routes/admin'
import { handleRequest } from './router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const CLIENT_ID = 'admin-client-1.apps.example'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const ADMIN_SUB = 'admin-sub-1'
const ADVOCATE = 'advocate@example.com'
const ADVOCATE_SUB = 'acct-secret-444'
const ADVOCATE2 = 'advocate2' + '@' + 'example.com'
const ADVOCATE2_SUB = 'acct-secret-555'
const STRANGER = 'stranger' + '@' + 'example.com'
const NONCE_KEY = 'fake-secret-1'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW_S = NOW_MS / 1000
const ISSUED_MS = NOW_MS - 60_000
const ID_A = '0f0e0d0c-0b0a-4908-8706-050403020100'
const ID_B = '1f0e0d0c-0b0a-4908-8706-050403020101'
const ID_C = '2f0e0d0c-0b0a-4908-8706-050403020102'
const ID_D = '3f0e0d0c-0b0a-4908-8706-050403020103'
const ID_E = '4f0e0d0c-0b0a-4908-8706-050403020104'
const SENTINEL_MATTER = 'matter-secret-777'
const SENTINEL_DOC = 'doc-secret-888'
const SENTINEL_DRAFT_TEXT = 'draft-secret-text-999'

const LIMITS = JSON.stringify({
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
})

const enc = new TextEncoder()
const b64urlJson = (value: unknown): string => {
  let binary = ''
  for (const b of enc.encode(JSON.stringify(value))) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const tokenFor = (claims: Record<string, unknown>): string =>
  b64urlJson({ alg: 'RS256', kid: 'k1' }) + '.' +
  b64urlJson({ sub: ADMIN_SUB, email: ADMIN_EMAIL, exp: NOW_S + 3600, ...claims }) + '.sig'
let ADMIN_TOKEN = ''
beforeAll(async () => {
  const nonce = (await issueAdminNonce(NONCE_KEY, ISSUED_MS)).nonce
  ADMIN_TOKEN = tokenFor({ nonce, iat: NOW_S - 30 })
})

function decodeJson(segment: string): Record<string, unknown> {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))) as Record<string, unknown>
}

const verify: VerifyGoogleIdToken = async (token, d) => {
  if (token === null) return { ok: false, reason: 'malformed' }
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false, reason: 'malformed' }
  const claims = decodeJson(parts[1] as string)
  if (claims.aud !== undefined && claims.aud !== d.clientId) return { ok: false, reason: 'wrong_audience' }
  return {
    ok: true,
    identity: {
      email: String(claims.email).toLowerCase(), sub: String(claims.sub),
      nonce: typeof claims.nonce === 'string' ? claims.nonce : undefined,
      iatSec: typeof claims.iat === 'number' ? claims.iat : undefined,
    },
  }
}

interface AlarmBox { at: number | null; sets: number[] }

/** Fake DurableObjectState over a Map: the same harness ledgerDoAdminLater.test.ts uses. */
function fakeState(data: Map<string, string>, alarms: AlarmBox): DurableObjectState {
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
    async transaction<T>(fn: (txn: unknown) => Promise<T>): Promise<T> {
      const snapshot = new Map(data)
      const txn = {
        put: (entries: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(entries)) data.set(k, JSON.stringify(raw(v)))
        },
        delete: (keys: string | string[]) => {
          for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k)
        },
      }
      try {
        return await fn(txn)
      } catch (error) {
        data.clear()
        for (const [k, v] of snapshot) data.set(k, v)
        throw error
      }
    },
    async getAlarm() { return alarms.at },
    async setAlarm(at: number) {
      alarms.at = at
      alarms.sets.push(at)
    },
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  } as unknown as DurableObjectState
}

/** An in-memory KV. */
function memoryKv(entries: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(entries))
  const fake = {
    async get(key: string) { return store.get(key) ?? null },
    async put(key: string, value: string) { store.set(key, value) },
    async delete(key: string) { store.delete(key) },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? ''
      return {
        keys: [...store.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })),
        list_complete: true, cacheStatus: null,
      }
    },
  }
  return { kv: fake as unknown as KVNamespace, store }
}

const baseEntries = (): Record<string, string> => ({
  ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }),
  ['allow:' + ADVOCATE]: 'approved',
  ['bind:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }),
  ['allow:' + ADVOCATE2]: 'approved',
  ['bind:' + ADVOCATE2]: JSON.stringify({ sub: ADVOCATE2_SUB }),
})

/** A complete world: real router, real DO class behind an in-memory namespace, real admin gate. */
function world(over: Partial<Env> = {}) {
  const data = new Map<string, string>()
  const alarms: AlarmBox = { at: null, sets: [] }
  const instance = new UsageLedgerDO(fakeState(data, alarms), {})
  const ns = {
    idFromName(name: string) { return { name, toString: () => 'id-' + name } },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          const req = input instanceof Request ? input : new Request(input, init)
          return instance.fetch(req)
        },
      }
    },
  }
  const mem = memoryKv(baseEntries())
  const env: Env = {
    ARZI_KV: mem.kv,
    USAGE_LEDGER: ns as unknown as DurableObjectNamespace,
    GOOGLE_CLIENT_ID: 'client-1.apps.example',
    ADMIN_GOOGLE_CLIENT_ID: CLIENT_ID,
    ADMIN_NONCE_SECRET: 'fake-secret-1',
    ALLOWED_ORIGINS: ORIGIN,
    LIMITS_JSON: LIMITS,
    RELEASE_VERSION: '0.1.0-test',
    ...over,
  }
  const deps: RouterDeps = {
    verify,
    fetchJwks: async () => [],
    allowList: { isAllowed: async () => true },
    ledger: null as UsageLedger | null,
    now: () => new Date(NOW_MS),
  }
  return { env, deps, data, alarms, store: mem.store }
}

function post(path: string, body: unknown, o: { token?: string | null; origin?: string | null } = {}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const origin = o.origin === undefined ? ORIGIN : o.origin
  if (origin !== null) headers['Origin'] = origin
  const token = o.token === undefined ? ADMIN_TOKEN : o.token
  if (token !== null) headers['Authorization'] = 'Bearer ' + token
  return new Request(BASE + '/v1/admin/' + path, { method: 'POST', headers, body: JSON.stringify(body) })
}

const errorCodeOf = async (res: Response): Promise<string> =>
  ((await res.json()) as { error: { code: string } }).error.code

interface PathCase {
  path: AdminCapsPath
  good: Record<string, unknown>
  bad: unknown[]
  /** a valid body for the same idempotencyId but other content (acts only) */
  changed?: Record<string, unknown>
  hasEmail: boolean
  act: boolean
}

const CASES: PathCase[] = [
  {
    path: 'renew-period',
    good: { idempotencyId: ID_A, email: ADVOCATE, seenN: 0, plan: { drafts: 12 } },
    changed: { idempotencyId: ID_A, email: ADVOCATE, seenN: 0, plan: { drafts: 13 } },
    bad: [
      { idempotencyId: ID_A, email: ADVOCATE, plan: { drafts: -1 } },
      { idempotencyId: ID_A, email: ADVOCATE, extra: 1 },
    ],
    hasEmail: true, act: true,
  },
  {
    path: 'set-advocate-plan',
    good: { idempotencyId: ID_A, email: ADVOCATE, change: { drafts: 12 } },
    changed: { idempotencyId: ID_A, email: ADVOCATE, change: { drafts: 13 } },
    bad: [
      { idempotencyId: ID_A, email: ADVOCATE, change: { nope: 1 } },
      { idempotencyId: ID_A, email: ADVOCATE, change: 'x' },
    ],
    hasEmail: true, act: true,
  },
  {
    path: 'period-history',
    good: { email: ADVOCATE },
    bad: [{ email: 'not an email' }, {}],
    hasEmail: true, act: false,
  },
  {
    path: 'more-requests',
    good: {},
    bad: [{ email: ADVOCATE }],
    hasEmail: false, act: false,
  },
  {
    path: 'close-request',
    good: { idempotencyId: ID_A, email: ADVOCATE },
    changed: { idempotencyId: ID_A, email: ADVOCATE2 },
    bad: [{ email: ADVOCATE }, { idempotencyId: '', email: ADVOCATE }],
    hasEmail: true, act: true,
  },
  {
    path: 'reset-counter',
    good: { idempotencyId: ID_A, email: ADVOCATE, counter: 'hour_dollars' },
    changed: { idempotencyId: ID_A, email: ADVOCATE, counter: 'day_dollars' },
    bad: [
      { idempotencyId: ID_A, email: ADVOCATE, counter: 'period_dollars' },
      { idempotencyId: ID_A, email: ADVOCATE, counter: 'hour_dollars', extra: 1 },
    ],
    hasEmail: true, act: true,
  },
]

describe('admin caps paths: routing and the gate', () => {
  it('every ADMIN_CAPS_PATHS path is recognised by adminOperation (and near misses are not)', () => {
    expect(ADMIN_CAPS_PATHS).toHaveLength(6)
    for (const path of ADMIN_CAPS_PATHS) expect(adminOperation('/v1/admin/' + path)).toBe(path)
    for (const bad of ['/v1/admin/renew-periods', '/v1/admin/renew-period/', '/v1/admin/more-requests/1']) {
      expect(adminOperation(bad)).toBeNull()
    }
  })

  it('no token: 404 not_found for every path', async () => {
    for (const c of CASES) {
      const { env, deps } = world()
      const res = await handleRequest(post(c.path, c.good, { token: null }), env, deps)
      expect(res.status, c.path).toBe(404)
      expect(await errorCodeOf(res), c.path).toBe('not_found')
    }
  })

  it('wrong origin: 404 not_found for every path', async () => {
    for (const c of CASES) {
      const { env, deps } = world()
      const res = await handleRequest(post(c.path, c.good, { origin: 'https://evil.example' }), env, deps)
      expect(res.status, c.path).toBe(404)
      expect(await errorCodeOf(res), c.path).toBe('not_found')
    }
  })

  it('admin page off (each secret missing): 404 not_found for every path and nothing written', async () => {
    for (const off of [{ ADMIN_GOOGLE_CLIENT_ID: undefined }, { ADMIN_NONCE_SECRET: undefined }] as const) {
      for (const c of CASES) {
        const { env, deps, data } = world(off)
        const res = await handleRequest(post(c.path, c.good), env, deps)
        expect(res.status, c.path).toBe(404)
        expect(await errorCodeOf(res), c.path).toBe('not_found')
        expect(data.size, c.path).toBe(0)
      }
    }
  })
})

describe('admin caps paths: body checks', () => {
  it('a damaged body: 400 bad_request for every path and nothing written', async () => {
    for (const c of CASES) {
      for (const body of c.bad) {
        const { env, deps, data } = world()
        const res = await handleRequest(post(c.path, body), env, deps)
        expect(res.status, c.path + ' ' + JSON.stringify(body)).toBe(400)
        expect(await errorCodeOf(res), c.path).toBe('bad_request')
        expect(data.size, c.path).toBe(0)
      }
    }
  })

  it('an advocate not on the allow list: 400 bad_request and nothing written', async () => {
    for (const c of CASES) {
      // An open request of an advocate who was removed can still be closed (the next test).
      if (!c.hasEmail || c.path === 'close-request') continue
      const body = { ...c.good, email: STRANGER }
      const { env, deps, data } = world()
      const res = await handleRequest(post(c.path, body), env, deps)
      expect(res.status, c.path).toBe(400)
      expect(await errorCodeOf(res), c.path).toBe('bad_request')
      expect(data.size, c.path).toBe(0)
    }
  })

  it('close-request is the only one that goes through for an advocate not on the allow list', async () => {
    const { env, deps } = world()
    const res = await handleRequest(post('close-request', { idempotencyId: ID_A, email: STRANGER }), env, deps)
    expect(res.status).toBe(200)
    expect(((await res.json()) as Record<string, unknown>).result).toBe('applied')
  })
})

describe('admin caps paths: a good change, repeats and changed bodies', () => {
  it('a good request answers 200 with the value for every path', async () => {
    for (const c of CASES) {
      const { env, deps } = world()
      const res = await handleRequest(post(c.path, c.good), env, deps)
      expect(res.status, c.path).toBe(200)
      const body = (await res.json()) as Record<string, unknown>
      if (c.act) {
        expect(body.result, c.path).toBe('applied')
        expect(body, c.path).toHaveProperty('before')
        expect(body, c.path).toHaveProperty('after')
      } else if (c.path === 'period-history') {
        expect(body).toEqual({ email: ADVOCATE, periods: [] })
      } else {
        expect(body).toEqual({ rows: [] })
      }
    }
  })

  it('the same id twice gives the first answer (repeat with the same before/after)', async () => {
    for (const c of CASES.filter((x) => x.act)) {
      const { env, deps } = world()
      const first = await handleRequest(post(c.path, c.good), env, deps)
      expect(first.status, c.path).toBe(200)
      const firstBody = (await first.json()) as Record<string, unknown>
      const second = await handleRequest(post(c.path, c.good), env, deps)
      expect(second.status, c.path).toBe(200)
      const secondBody = (await second.json()) as Record<string, unknown>
      expect(secondBody, c.path).toEqual({ ...firstBody, result: 'repeat' })
    }
  })

  it('a changed body with the same id is refused 400 bad_request and writes nothing', async () => {
    for (const c of CASES.filter((x) => x.act && x.changed !== undefined)) {
      const { env, deps, data } = world()
      const first = await handleRequest(post(c.path, c.good), env, deps)
      expect(first.status, c.path).toBe(200)
      const snapshot = JSON.stringify([...data.entries()].sort())
      const changed = await handleRequest(post(c.path, c.changed), env, deps)
      expect(changed.status, c.path).toBe(400)
      expect(await errorCodeOf(changed), c.path).toBe('bad_request')
      expect(JSON.stringify([...data.entries()].sort()), c.path).toBe(snapshot)
    }
  })
})

describe('admin caps paths: answers never carry ids or draft text', () => {
  it('a seeded period, an open request and a stored draft: no answer contains a matter id, document id, account id or draft text', async () => {
    const { env, deps, data, store } = world()
    // A real period first (renew on a fresh account), then seed the ids and text the ledger may hold.
    const created = await handleRequest(post('renew-period', { idempotencyId: ID_A, email: ADVOCATE, seenN: 0, plan: { drafts: 12 } }), env, deps)
    expect(created.status).toBe(200)
    const periodRaw = data.get('period:' + ADVOCATE_SUB)
    expect(periodRaw).toBeDefined()
    const record = JSON.parse(periodRaw as string) as Record<string, unknown>
    record.draftIds = [SENTINEL_MATTER]
    record.docs = { [SENTINEL_DOC]: 10 }
    record.papers = { [SENTINEL_DOC]: { calls: 1, microUsd: 10, drafts: 0 } }
    record.open = { [SENTINEL_MATTER]: 5 }
    data.set('period:' + ADVOCATE_SUB, JSON.stringify(record))
    data.set('moreReq:' + ADVOCATE_SUB, JSON.stringify({
      v: 1, askedMs: NOW_MS - 1000, limit: 'period_dollars', note: 'Please raise the drafts.', state: 'open',
    }))
    store.set('draft:' + SENTINEL_MATTER, SENTINEL_DRAFT_TEXT)

    const calls: [AdminCapsPath, Record<string, unknown>][] = [
      ['more-requests', {}],
      ['period-history', { email: ADVOCATE }],
      ['set-advocate-plan', { idempotencyId: ID_C, email: ADVOCATE, change: { drafts: 12 } }],
      ['reset-counter', { idempotencyId: ID_E, email: ADVOCATE, counter: 'hour_dollars' }],
      ['renew-period', { idempotencyId: ID_B, email: ADVOCATE, seenN: 1 }],
      ['close-request', { idempotencyId: ID_D, email: ADVOCATE }],
      ['period-history', { email: ADVOCATE }],
    ]
    const texts: string[] = []
    for (const [path, body] of calls) {
      const res = await handleRequest(post(path, body), env, deps)
      expect(res.status, path).toBe(200)
      texts.push(await res.text())
    }
    // Positive control: the open request's row does carry its email and note, so the answers are real.
    const more = JSON.parse(texts[0] as string) as { rows: Array<{ email: string; note: string }> }
    expect(more.rows).toEqual([{ email: ADVOCATE, askedMs: NOW_MS - 1000, limit: 'period_dollars', note: 'Please raise the drafts.' }])
    // The renewal moved the seeded period (its draft id, doc id and papers) into history: the last read shows it.
    const history = JSON.parse(texts[texts.length - 1] as string) as { periods: Array<{ n: number }> }
    expect(history.periods).toHaveLength(1)
    for (const text of texts) {
      expect(text).not.toContain(SENTINEL_MATTER)
      expect(text).not.toContain(SENTINEL_DOC)
      expect(text).not.toContain(ADVOCATE_SUB)
      expect(text).not.toContain(SENTINEL_DRAFT_TEXT)
    }
  })
})

describe('renew-period seenN through the real router', () => {
  it('a second renewal with another id and the same seenN answers 409 bonus_cap_reached and writes nothing', async () => {
    const { env, deps, data } = world()
    const first = await handleRequest(post('renew-period', { idempotencyId: ID_A, email: ADVOCATE, seenN: 0 }), env, deps)
    expect(first.status).toBe(200)
    const afterFirst = data.get('period:' + ADVOCATE_SUB)
    const auditBefore = JSON.stringify([...data.entries()].filter(([k]) => k.startsWith('audit:')))
    const second = await handleRequest(post('renew-period', { idempotencyId: ID_B, email: ADVOCATE, seenN: 0 }), env, deps)
    expect(second.status).toBe(409)
    expect(await errorCodeOf(second)).toBe('bonus_cap_reached')
    expect(data.get('period:' + ADVOCATE_SUB)).toBe(afterFirst)
    expect(JSON.stringify([...data.entries()].filter(([k]) => k.startsWith('audit:')))).toBe(auditBefore)
  })
})
