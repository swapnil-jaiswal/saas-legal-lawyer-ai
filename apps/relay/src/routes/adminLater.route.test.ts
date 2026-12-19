// Admin page LATER items, piece AL-4: the four new admin paths through v1's gate (routes/admin.ts → routes/adminLater.ts),
// with the DO client replaced by a fake, so the route's own work is what is tested here: the gate (every failure 404),
// body checks, the advocate and limits handed to the ledger, the body hash and the refusal mapping.
import { describe, expect, it, vi, beforeAll } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { AdminActResponse } from '@arzi/core/apiAdmin'
import type { AdminErrorsResponse, AdminLaterPath, AdminRefusalsResponse } from '@arzi/core/apiAdminLater'
import { announcementText } from '@arzi/core/announcement'
import type { Env } from '../env'
import type { AllowList } from '../signatures'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterAct, AdminLaterLedger, AdminLaterRead } from '../signaturesAdminLater'
import { issueAdminNonce } from '../admin/adminNonce'
import { adminOperation, handleAdminRoute } from './admin'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const CLIENT_ID = 'admin-client-1.apps.example'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const ADMIN_SUB = 'admin-sub-1'
const ADVOCATE = 'advocate@example.com'
const ADVOCATE_SUB = 'sub-1'
const UNBOUND = 'unbound' + '@' + 'example.com'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW_S = NOW_MS / 1000
const ISSUED_MS = NOW_MS - 60_000
const NONCE_KEY = 'fake-secret-1'
const ID = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const limitsJson = JSON.stringify({ ...limits, dictationSecondsPerDayPerAccount: 120, dictationSecondsPerDayTotal: 1200 })
const parsedLimits: Limits = { ...limits, overrideMaxFactor: 4, overrideAccountsMax: 25 }
const dictationLimits = { secondsPerDayPerAccount: 120, secondsPerDayTotal: 1200 }

const env: Env = {
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ADMIN_GOOGLE_CLIENT_ID: CLIENT_ID,
  ADMIN_NONCE_SECRET: 'fake-secret-1',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: limitsJson,
  RELEASE_VERSION: '0.1.0-test',
}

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

const verify = async (token: string | null, d: { clientId: string }) => {
  if (token === null) return { ok: false as const, reason: 'malformed' as const }
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false as const, reason: 'malformed' as const }
  const claims = decodeJson(parts[1] as string)
  if (claims.aud !== undefined && claims.aud !== d.clientId) return { ok: false as const, reason: 'wrong_audience' as const }
  return {
    ok: true as const,
    identity: {
      email: String(claims.email).toLowerCase(), sub: String(claims.sub),
      nonce: typeof claims.nonce === 'string' ? claims.nonce : undefined,
      iatSec: typeof claims.iat === 'number' ? claims.iat : undefined,
    },
  }
}

const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** In-memory KV, get/put/delete/list over a Map. */
function memoryKv(entries: Record<string, string> = {}) {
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

const baseEntries = (over: Record<string, string> = {}): Record<string, string> => ({
  ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }),
  ['allow:' + ADVOCATE]: 'approved',
  ['bind:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }),
  ['allow:' + UNBOUND]: 'approved',
  ...over,
})

const respond = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

type LaterFake = AdminLaterLedger & {
  read: ReturnType<typeof vi.fn>
  act: ReturnType<typeof vi.fn>
  noteOutcome: ReturnType<typeof vi.fn>
  getMeAdmin: ReturnType<typeof vi.fn>
}

function fakeLaterLedger(o: { read?: AdminLaterLedger['read']; act?: AdminLaterLedger['act'] } = {}): LaterFake {
  const read: AdminLaterLedger['read'] = async () => ({
    ok: true, value: { email: ADVOCATE, days: [], override: {}, base: {}, overrideMaxFactor: 4, overrideAccountsMax: 25 } as AdminRefusalsResponse,
  })
  const act: AdminLaterLedger['act'] = async () => ({
    ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 12 } }, kvStep: null,
  })
  return {
    read: vi.fn(o.read ?? read),
    act: vi.fn(o.act ?? act),
    noteOutcome: vi.fn(async () => undefined),
    getMeAdmin: vi.fn(async () => ({ bonus: { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }, announcement: null })),
  } as unknown as LaterFake
}

function depsFor(kv: KVNamespace, laterLedger: AdminLaterLedger | null | undefined): AdminRouteDeps & {
  laterLedger: AdminLaterLedger | null
} {
  const base = {
    verify: async () => ({ ok: false, reason: 'malformed' }),
    fetchJwks: async () => [],
    allowList: { isAllowed: async () => false } satisfies AllowList,
    ledger: null,
    now: () => new Date(NOW_MS),
    authorize: async () => ({ ok: false, response: new Response() }),
    respond,
    waitUntil: () => undefined,
    auth: { verify: verify as unknown as AdminRouteDeps['auth']['verify'], fetchJwks: async () => [], kv, nowMs: () => NOW_MS, sha256Hex },
    adminLedger: null,
    kv,
    ...(laterLedger === undefined ? {} : { laterLedger }),
  }
  return base as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null }
}

function post(path: string, body: unknown, over: { token?: string | null; origin?: string | null } = {}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const origin = over.origin === undefined ? ORIGIN : over.origin
  if (origin !== null) headers['Origin'] = origin
  const token = over.token === undefined ? ADMIN_TOKEN : over.token
  if (token !== null) headers['Authorization'] = 'Bearer ' + token
  return new Request(BASE + '/v1/admin/' + path, { method: 'POST', headers, body: JSON.stringify(body) })
}

async function errorOf(res: Response): Promise<{ code: string; message: string }> {
  return ((await res.json()) as { error: { code: string; message: string } }).error
}

// Announcement tests that need AL-2's real check run only once packages/core/src/announcement.ts lands.
const announcementReady = (() => {
  try {
    return announcementText('Office closed on Monday.') === 'Office closed on Monday.'
  } catch {
    return false
  }
})()

describe('adminLater: the gate first', () => {
  it('admin off (each secret missing): every later path is 404 and the later ledger is not touched', async () => {
    const paths = ['refusals', 'errors', 'set-override', 'announce'] as const
    const bodies: Record<(typeof paths)[number], unknown> = {
      refusals: { email: ADVOCATE },
      errors: {},
      'set-override': { email: ADVOCATE, override: {}, idempotencyId: ID },
      announce: { text: 42, idempotencyId: ID },
    }
    for (const off of [{ ...env, ADMIN_GOOGLE_CLIENT_ID: undefined }, { ...env, ADMIN_NONCE_SECRET: undefined }]) {
      for (const path of paths) {
        const ledger = fakeLaterLedger()
        const res = await handleAdminRoute(post(path, bodies[path]), off, depsFor(memoryKv(baseEntries()).kv, ledger), path)
        expect(res.status, path).toBe(404)
        expect((await errorOf(res)).code).toBe('not_found')
        expect(ledger.read).not.toHaveBeenCalled()
        expect(ledger.act).not.toHaveBeenCalled()
      }
    }
  })

  it('no token, or an unlisted origin: 404 and no ledger call', async () => {
    const mem = memoryKv(baseEntries())
    for (const req of [post('errors', {}, { token: null }), post('errors', {}, { origin: 'https://evil.example' })]) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(req, env, depsFor(mem.kv, ledger), 'errors')
      expect(res.status).toBe(404)
      expect((await errorOf(res)).code).toBe('not_found')
      expect(ledger.read).not.toHaveBeenCalled()
    }
  })

  it('a missing or null laterLedger (old router): 404, never a hint', async () => {
    const mem = memoryKv(baseEntries())
    for (const ledger of [undefined, null] as const) {
      const res = await handleAdminRoute(post('errors', {}), env, depsFor(mem.kv, ledger), 'errors')
      expect(res.status).toBe(404)
      expect((await errorOf(res)).code).toBe('not_found')
    }
  })

  it('adminOperation recognises the four later paths (and nothing near them)', () => {
    for (const path of ['refusals', 'errors', 'set-override', 'announce'] as const) {
      expect(adminOperation('/v1/admin/' + path)).toBe(path)
    }
    expect(adminOperation('/v1/admin/set-override/')).toBeNull()
  })
})

describe('adminLater: body checks', () => {
  it('each bad body is 400 bad_request and touches no ledger', async () => {
    const mem = memoryKv(baseEntries())
    const bad: [AdminLaterPath, unknown][] = [
      ['refusals', { email: 'not an email' }],
      ['refusals', { email: ADVOCATE, extra: 1 }],
      ['errors', { day: '2030-01-15' }],
      ['set-override', { email: ADVOCATE, override: { draftsPerMonth: -1 }, idempotencyId: ID }],
      ['set-override', { email: ADVOCATE, override: { modelSpendCeilingMicroUsd: 5 }, idempotencyId: ID }],
      ['set-override', { email: ADVOCATE, override: {}, idempotencyId: 'nope' }],
      ['announce', { text: 42, idempotencyId: ID }],
      ['announce', { text: 42, idempotencyId: ID, extra: 1 }],
    ]
    for (const [path, body] of bad) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(post(path, body), env, depsFor(mem.kv, ledger), path)
      expect(res.status, path + ' ' + JSON.stringify(body)).toBe(400)
      expect((await errorOf(res)).code).toBe('bad_request')
      expect(ledger.read).not.toHaveBeenCalled()
      expect(ledger.act).not.toHaveBeenCalled()
    }
  })

  it('an address with no bound account: set-override is 400 bad_request and writes nothing', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger()
    const res = await handleAdminRoute(
      post('set-override', { email: UNBOUND, override: { draftsPerMonth: 4 }, idempotencyId: ID }),
      env, depsFor(mem.kv, ledger), 'set-override',
    )
    expect(res.status).toBe(400)
    expect((await errorOf(res)).code).toBe('bad_request')
    expect(ledger.act).not.toHaveBeenCalled()
  })
})

describe('adminLater: the two reads', () => {
  it('refusals hands the ledger the advocate ref and the month, day and limits (as preview-bonus builds them)', async () => {
    const mem = memoryKv(baseEntries())
    const value: AdminRefusalsResponse = {
      email: ADVOCATE, days: [{ day: '2030-01-15', counts: { quota_exceeded: 2 } }], override: {}, base: {},
      overrideMaxFactor: 4, overrideAccountsMax: 25,
    }
    const ledger = fakeLaterLedger({ read: async () => ({ ok: true, value }) })
    const res = await handleAdminRoute(post('refusals', { email: 'Advocate@Example.com' }), env, depsFor(mem.kv, ledger), 'refusals')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(value)
    const expectedRead: AdminLaterRead = {
      view: 'refusals',
      advocate: { email: ADVOCATE, account: ADVOCATE_SUB, allowed: true, bound: true },
      month: '2030-01', day: '2030-01-15', limits: parsedLimits, dictationLimits,
    }
    expect(ledger.read).toHaveBeenCalledTimes(1)
    const [session, nowMs, read] = ledger.read.mock.calls[0] as [AdminSessionClaim, number, AdminLaterRead]
    expect(session.email).toBe(ADMIN_EMAIL)
    expect(session.sub).toBe(ADMIN_SUB)
    expect(nowMs).toBe(NOW_MS)
    expect(read).toEqual(expectedRead)
  })

  it('errors reads the aggregate days', async () => {
    const mem = memoryKv(baseEntries())
    const value: AdminErrorsResponse = { days: [{ day: '2030-01-15', counts: { internal: 1 } }] }
    const ledger = fakeLaterLedger({ read: async () => ({ ok: true, value }) })
    const res = await handleAdminRoute(post('errors', {}), env, depsFor(mem.kv, ledger), 'errors')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(value)
    expect(ledger.read.mock.calls[0]?.[2]).toEqual({ view: 'errors' })
  })
})

describe('adminLater: the two acts', () => {
  it('set-override sends the advocate with its account, the override, limits, idempotencyId and v1 body hash', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger()
    const override = { draftsPerMonth: 12 }
    const res = await handleAdminRoute(
      post('set-override', { email: ADVOCATE, override, idempotencyId: ID }),
      env, depsFor(mem.kv, ledger), 'set-override',
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: 'applied', before: {}, after: { draftsPerMonth: 12 } })
    expect(ledger.act).toHaveBeenCalledTimes(1)
    const [session, nowMs, idempotencyId, act, hash] = ledger.act.mock.calls[0] as
      [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(session.sub).toBe(ADMIN_SUB)
    expect(nowMs).toBe(NOW_MS)
    expect(idempotencyId).toBe(ID)
    const expectedAct: AdminLaterAct = {
      act: 'setOverride',
      advocate: { email: ADVOCATE, account: ADVOCATE_SUB, allowed: true, bound: true },
      override, month: '2030-01', day: '2030-01-15', limits: parsedLimits, dictationLimits,
    }
    expect(act).toEqual(expectedAct)
    const canonical = '{"email":"' + ADVOCATE + '","override":{"draftsPerMonth":12}}'
    expect(hash).toBe(await sha256Hex('set-override\n' + canonical))
  })

  it('a ledger refusal maps as v1: bonus_cap_reached 409, rate_limited 429, no_session 404, bad_request 400', async () => {
    const mem = memoryKv(baseEntries())
    const cases = [
      ['bonus_cap_reached', 409, 'bonus_cap_reached'],
      ['rate_limited', 429, 'rate_limited'],
      ['no_session', 404, 'not_found'],
      ['bad_request', 400, 'bad_request'],
    ] as const
    for (const [reason, status, code] of cases) {
      const ledger = fakeLaterLedger({ act: async () => ({ ok: false, reason } as const) })
      const res = await handleAdminRoute(
        post('set-override', { email: ADVOCATE, override: { draftsPerMonth: 99 }, idempotencyId: ID }),
        env, depsFor(mem.kv, ledger), 'set-override',
      )
      expect(res.status, reason).toBe(status)
      expect((await errorOf(res)).code, reason).toBe(code)
    }
  })

  it('a rejected ledger is 503 upstream_unavailable for a read and for an act', async () => {
    const mem = memoryKv(baseEntries())
    const upstream = {
      error: { code: 'upstream_unavailable', message: 'A service the relay needs could not be reached.' },
    }
    const readDown = fakeLaterLedger({ read: async () => { throw new Error('do down') } })
    const readRes = await handleAdminRoute(post('errors', {}), env, depsFor(mem.kv, readDown), 'errors')
    expect(readRes.status).toBe(503)
    expect(await readRes.json()).toEqual(upstream)
    // The answer is this route's own: the fake's read ran and rejected. An unwired or stub path would answer the
    // same status without ever calling it (or throw "not built yet"), so the call is what proves the route is live.
    expect(readDown.read).toHaveBeenCalledTimes(1)
    expect(readDown.read.mock.calls[0]?.[2]).toEqual({ view: 'errors' })
    const actDown = fakeLaterLedger({ act: async () => { throw new Error('do down') } })
    const actRes = await handleAdminRoute(
      post('set-override', { email: ADVOCATE, override: {}, idempotencyId: ID }),
      env, depsFor(mem.kv, actDown), 'set-override',
    )
    expect(actRes.status).toBe(503)
    expect(await actRes.json()).toEqual(upstream)
    expect(actDown.act).toHaveBeenCalledTimes(1)
    expect(actDown.act.mock.calls[0]?.[2]).toBe(ID)
  })

  it('no answer echoes the announcement text back in an error', async () => {
    const mem = memoryKv(baseEntries())
    const text = 'Office closed on Monday for maintenance; check the notice board.'
    for (const ledger of [
      fakeLaterLedger({ act: async () => ({ ok: false, reason: 'rate_limited' } as const) }),
      fakeLaterLedger({ act: async () => { throw new Error('do down') } }),
    ]) {
      const res = await handleAdminRoute(post('announce', { text, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'announce')
      expect(res.status).toBeGreaterThanOrEqual(400)
      const raw = await res.text()
      expect(raw).not.toContain('Office closed on Monday')
      expect(raw).not.toContain('maintenance')
    }
    // Positive control: the same text does appear where it should (the applied announce answer) and does reach the
    // ledger, so the negative checks above are not vacuous.
    const value: AdminActResponse<string> = { result: 'applied', before: '', after: text }
    const okLedger = fakeLaterLedger({ act: async () => ({ ok: true, value, kvStep: null }) })
    const okRes = await handleAdminRoute(
      post('announce', { text, idempotencyId: ID }), env, depsFor(mem.kv, okLedger), 'announce',
    )
    expect(okRes.status).toBe(200)
    expect(await okRes.text()).toContain('Office closed on Monday')
    const [, , , act] = okLedger.act.mock.calls[0] as [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(act).toEqual({ act: 'announce', text })
  })

  it.skipIf(!announcementReady)('announce: the trimmed text goes to the ledger under the body hash', async () => {
    const mem = memoryKv(baseEntries())
    const value: AdminActResponse<string> = { result: 'applied', before: '', after: 'Office closed on Monday.' }
    const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value, kvStep: null }) })
    const res = await handleAdminRoute(
      post('announce', { text: '  Office closed on Monday.  ', idempotencyId: ID }),
      env, depsFor(mem.kv, ledger), 'announce',
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(value)
    const [, , idempotencyId, act, hash] = ledger.act.mock.calls[0] as
      [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(idempotencyId).toBe(ID)
    expect(act).toEqual({ act: 'announce', text: 'Office closed on Monday.' })
    const canonical = '{"text":"  Office closed on Monday.  "}'
    expect(hash).toBe(await sha256Hex('announce\n' + canonical))
  })
})
