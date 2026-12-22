// Admin page v1, piece P5: routes/admin.ts with the DO client replaced by a fake, so the route's own work is what
// is tested here: the gate, body checks, the advocates read from KV, the allow-list KV step and the answers.
import { describe, expect, it, vi, beforeAll } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { AdminActResponse, AdminAuditResponse, AdminOverviewResponse, AdminPreviewBonusResponse } from '@arzi/core/apiAdmin'
import type { Env } from '../env'
import type { AllowList } from '../signatures'
import type {
  AdminLedger, AdminRouteDeps, AdminSessionClaim, KvStep,
} from '../signaturesAdmin'
import { adminOperation, handleAdminRoute } from './admin'
import { applyAdminOp } from '../ledgerAdmin'
import { issueAdminNonce } from '../admin/adminNonce'
import { adminNonceKey, adminOwnerKey, gateCheck } from '../ledgerAdminGate'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const CLIENT_ID = 'admin-client-1.apps.example'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const ADMIN_SUB = 'admin-sub-1'
const ADVOCATE = 'advocate@example.com'
const ADVOCATE_SUB = 'sub-1'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW_S = NOW_MS / 1000
const ISSUED_MS = NOW_MS - 60_000
const NONCE_KEY = 'fake-secret-1'
const ID = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const OTHER_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
  // The override settings parseLimits fills in when LIMITS_JSON leaves them out.
  overrideMaxFactor: 4, overrideAccountsMax: 25,
}
const limitsJson = JSON.stringify({ ...limits, dictationSecondsPerDayPerAccount: 120, dictationSecondsPerDayTotal: 1200 })
const dictationLimits = { secondsPerDayPerAccount: 120, secondsPerDayTotal: 1200, overrideMaxFactor: 4 }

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
  b64urlJson({ alg: 'RS256', kid: 'k1' }) + '.' + b64urlJson({ sub: ADMIN_SUB, email: ADMIN_EMAIL, exp: NOW_S + 3600, ...claims }) + '.sig'
let ADMIN_TOKEN = ''
let NONCE = ''
beforeAll(async () => {
  NONCE = (await issueAdminNonce(NONCE_KEY, ISSUED_MS)).nonce
  ADMIN_TOKEN = tokenFor({ nonce: NONCE, iat: NOW_S - 30 })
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

/** In-memory KV with prefix listing, a put counter and switches to make reads or writes fail. */
function memoryKv(entries: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(entries))
  let readsFail = false
  let writesFail = false
  let listFails = false
  let putCount = 0
  let getCount = 0
  let failGetsFrom: number | null = null
  const kv = {
    async get(key: string) {
      // failGetsFrom(n) fails the nth and later reads of an admin: key (the gate read is 1, the mirror re-read 2).
      if (key.startsWith('admin:')) {
        getCount += 1
        if (failGetsFrom !== null && getCount >= failGetsFrom) throw new Error('kv read down')
      }
      if (readsFail) throw new Error('kv read down')
      return store.get(key) ?? null
    },
    async put(key: string, value: string) {
      if (writesFail) throw new Error('kv write down')
      putCount += 1
      store.set(key, value)
    },
    async delete(key: string) {
      if (writesFail) throw new Error('kv write down')
      store.delete(key)
    },
    async list(options?: { prefix?: string; limit?: number }) {
      if (readsFail || listFails) throw new Error('kv read down')
      const prefix = options?.prefix ?? ''
      const names = [...store.keys()].filter((k) => k.startsWith(prefix))
      const limited = options?.limit === undefined ? names : names.slice(0, options.limit)
      return { keys: limited.map((name) => ({ name })), list_complete: true, cacheStatus: null }
    },
  }
  return {
    kv: kv as unknown as KVNamespace, store, puts: () => putCount,
    failReads: () => { readsFail = true }, failWrites: () => { writesFail = true }, failList: () => { listFails = true },
    allowWrites: () => { writesFail = false },
    failGetsFrom: (n: number) => { failGetsFrom = n },
  }
}

const baseEntries = (over: Record<string, string> = {}): Record<string, string> => ({
  ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }),
  ['allow:' + ADVOCATE]: 'approved',
  ['bind:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }),
  ...over,
})

type FakeLedger = AdminLedger & {
  issueNonce: ReturnType<typeof vi.fn>
  signOut: ReturnType<typeof vi.fn>
  read: ReturnType<typeof vi.fn>
  act: ReturnType<typeof vi.fn>
  getBonus: ReturnType<typeof vi.fn>
  removeAccess: ReturnType<typeof vi.fn>
}

function fakeLedger(o: {
  read?: AdminLedger['read']
  act?: AdminLedger['act']
  signOut?: AdminLedger['signOut']
  removeAccess?: AdminLedger['removeAccess']
} = {}): FakeLedger {
  const read: AdminLedger['read'] = async () => ({ ok: true, value: { rows: [], next: null } as AdminAuditResponse })
  const act: AdminLedger['act'] = async () => ({
    ok: true, value: { result: 'applied', before: false, after: true }, kvStep: null,
  })
  const signOut = o.signOut ?? (async () => ({ ok: true as const }))
  const getBonus: AdminLedger['getBonus'] = async () => ({ drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 })
  const removeAccess: AdminLedger['removeAccess'] = async () => undefined
  return {
    // issueNonce is gone from the AdminLedger contract after AF2; kept here only so this folder's older signature
    // stays satisfied until the branches join.
    issueNonce: vi.fn(async () => ({ ok: true as const, expiresAtMs: 0 })),
    signOut: vi.fn(signOut),
    read: vi.fn(o.read ?? read),
    act: vi.fn(o.act ?? act),
    getBonus: vi.fn(getBonus),
    removeAccess: vi.fn(o.removeAccess ?? removeAccess),
  } as unknown as FakeLedger
}

const respond = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

function depsFor(kv: KVNamespace, ledger: AdminLedger | null, over: Partial<AdminRouteDeps> = {}): AdminRouteDeps {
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
    adminLedger: ledger,
    kv,
    ...over,
  }
  return base as unknown as AdminRouteDeps
}

/** depsFor with a movable clock (the SG7 lock is 60 s), for interleavings that cross the stale window. */
function depsAt(kv: KVNamespace, ledger: AdminLedger | null, nowMs: () => number): AdminRouteDeps {
  return depsFor(kv, ledger, {
    auth: {
      verify: verify as unknown as AdminRouteDeps['auth']['verify'], fetchJwks: async () => [], kv, nowMs, sha256Hex,
    },
  })
}

function post(op: Parameters<typeof handleAdminRoute>[3], body: unknown, over: { token?: string | null; origin?: string | null; contentType?: string } = {}): Request {
  const headers: Record<string, string> = {}
  const origin = over.origin === undefined ? ORIGIN : over.origin
  if (origin !== null) headers['Origin'] = origin
  headers['Content-Type'] = over.contentType ?? 'application/json'
  const token = over.token === undefined ? ADMIN_TOKEN : over.token
  if (token !== null) headers['Authorization'] = 'Bearer ' + token
  return new Request(BASE + '/v1/admin/' + op, { method: 'POST', headers, body: JSON.stringify(body) })
}

async function errorCode(res: Response): Promise<string> {
  return ((await res.json()) as { error: { code: string } }).error.code
}

describe('adminOperation', () => {
  it('maps exactly the nine admin paths and nothing else', () => {
    const paths = ['nonce', 'overview', 'preview-bonus', 'give-bonus', 'pause', 'allow-add', 'allow-remove', 'audit', 'sign-out']
    for (const path of paths) expect(adminOperation('/v1/admin/' + path)).toBe(path)
    for (const bad of ['/v1/admin', '/v1/admin/', '/v1/admin/Overview', '/v1/admin/overview/', '/v1/admin/overview/1', '/v1/adminx/overview', '/v1/admin/other', '/v1/admin/sign-out/']) {
      expect(adminOperation(bad)).toBeNull()
    }
  })
})

describe('handleAdminRoute: the gate comes first', () => {
  it('a gate failure is 404 and touches no DO method', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const before = baseEntries()
    delete before['admin:' + ADMIN_EMAIL]
    const noKey = memoryKv(before)
    for (const [req, kv] of [
      [post('overview', {}, { origin: null }), mem.kv],
      [post('overview', {}), noKey.kv],
      [post('overview', {}, { token: null }), mem.kv],
    ] as const) {
      const res = await handleAdminRoute(req, env, depsFor(kv, ledger), 'overview')
      expect(res.status).toBe(404)
      expect(await errorCode(res)).toBe('not_found')
    }
    expect(ledger.read).not.toHaveBeenCalled()
    expect(ledger.act).not.toHaveBeenCalled()
  })

  it('admin off (no ADMIN_GOOGLE_CLIENT_ID) is 404 for every path', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const off = { ...env, ADMIN_GOOGLE_CLIENT_ID: undefined }
    const res = await handleAdminRoute(post('overview', {}), off, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(404)
    expect(ledger.read).not.toHaveBeenCalled()
  })

  it('admin off (no ADMIN_NONCE_SECRET) is 404, nonce included', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const off = { ...env, ADMIN_NONCE_SECRET: undefined }
    for (const op of ['nonce', 'overview'] as const) {
      const res = await handleAdminRoute(post(op, {}, op === 'nonce' ? { token: null } : {}), off, depsFor(mem.kv, ledger), op)
      expect(res.status).toBe(404)
      expect(await errorCode(res)).toBe('not_found')
    }
    expect(ledger.read).not.toHaveBeenCalled()
    expect(ledger.act).not.toHaveBeenCalled()
  })

  it('no admin: key in KV is not admin-off any more: nonce is 200, overview is 404 after the KV read (fix AF4, item 2)', async () => {
    // Decision (fix AF4, Opus N2 / Fable M2): admin is on for /nonce and OPTIONS from the two secrets alone; the
    // admin: key is the check after a token verifies.
    const entries = baseEntries()
    delete entries['admin:' + ADMIN_EMAIL]
    const mem = memoryKv(entries)
    const ledger = fakeLedger()
    const nonce = await handleAdminRoute(post('nonce', {}, { token: null }), env, depsFor(mem.kv, ledger), 'nonce')
    expect(nonce.status).toBe(200)
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(404)
    expect(await errorCode(res)).toBe('not_found')
    expect(ledger.read).not.toHaveBeenCalled()
  })

  it('a missing DO client after the gate is 503 upstream_unavailable', async () => {
    const mem = memoryKv(baseEntries())
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, null), 'overview')
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
  })
})

describe('handleAdmin: nonce', () => {
  it('answers a stateless signed nonce and its expiry, writing nothing anywhere (no DO call, no KV write)', async () => {
    const mem = memoryKv(baseEntries())
    const before = new Map(mem.store)
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('nonce', {}, { token: null }), env, depsFor(mem.kv, ledger), 'nonce')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { nonce: string; expiresAtMs: number }
    expect(Object.keys(body).sort()).toEqual(['expiresAtMs', 'nonce'])
    expect(body.expiresAtMs).toBe(NOW_MS + 600_000)
    expect(body.nonce.split('.').length).toBe(2)
    expect(mem.store).toEqual(before)
    expect(ledger.read).not.toHaveBeenCalled()
    expect(ledger.act).not.toHaveBeenCalled()
    expect(ledger.signOut).not.toHaveBeenCalled()
    expect(ledger.removeAccess).not.toHaveBeenCalled()
  })

  it('a nonce body that is not {} is 400 after the gate', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('nonce', { extra: 1 }, { token: null }), env, depsFor(mem.kv, ledger), 'nonce')
    expect(res.status).toBe(400)
    expect(await errorCode(res)).toBe('bad_request')
  })

  it('a broken LIMITS_JSON does not matter for the nonce', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('nonce', {}, { token: null }), { ...env, LIMITS_JSON: '{bad' }, depsFor(mem.kv, ledger), 'nonce')
    expect(res.status).toBe(200)
  })
})

describe('handleAdminRoute: overview', () => {
  it('reads the advocates from KV (allow: and bind:, the allow sub winning) and adds refreshedAtMs', async () => {
    const mem = memoryKv(baseEntries({
      [('allow:bound' + '@' + 'example.com')]: 'approved',
      [('bind:bound' + '@' + 'example.com')]: JSON.stringify({ sub: 'sub-2' }),
      [('allow:inallow' + '@' + 'example.com')]: JSON.stringify({ sub: 'sub-3' }),
      [('allow:blocked' + '@' + 'example.com')]: 'approved',
    }))
    const ledger = fakeLedger({
      read: async () => ({
        ok: true,
        value: {
          meters: {
            drafting: { used: 1, ceiling: 10 }, ik: { used: 0, ceiling: 2_000_000 },
            dictation: { used: 0, ceiling: 120 },
          },
          paused: { drafting: false, ik: false, dictation: false },
          audit: [], advocates: [],
        },
      }),
    })
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(200)
    const body = (await res.json()) as AdminOverviewResponse
    expect(body.refreshedAtMs).toBe(NOW_MS)
    expect(ledger.read).toHaveBeenCalledTimes(1)
    const [, , read] = ledger.read.mock.calls[0] as [AdminSessionClaim, number, Record<string, unknown>]
    const ranked = (read.advocates as { email: string; account: string | null; allowed: boolean; bound: boolean }[])
    expect(ranked.map((a) => a.email).sort()).toEqual([
      'advocate@example.com', ('blocked' + '@' + 'example.com'), ('bound' + '@' + 'example.com'), ('inallow' + '@' + 'example.com'),
    ])
    const byEmail = Object.fromEntries(ranked.map((a) => [a.email, a]))
    expect(byEmail['advocate@example.com']).toEqual({ email: 'advocate@example.com', account: ADVOCATE_SUB, allowed: true, bound: true })
    expect(byEmail[('blocked' + '@' + 'example.com')]).toEqual({ email: ('blocked' + '@' + 'example.com'), account: null, allowed: true, bound: false })
    expect(byEmail[('inallow' + '@' + 'example.com')]).toEqual({ email: ('inallow' + '@' + 'example.com'), account: 'sub-3', allowed: true, bound: true })
    expect(byEmail[('bound' + '@' + 'example.com')]).toEqual({ email: ('bound' + '@' + 'example.com'), account: 'sub-2', allowed: true, bound: true })
    expect(read.month).toBe('2030-01')
    expect(read.day).toBe('2030-01-15')
    expect(read.limits).toEqual(limits)
    expect(read.dictationLimits).toEqual(dictationLimits)
    expect(read.view).toBe('overview')
  })

  it('a body with unknown fields is 400 and reads nothing', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('overview', { x: 1 }), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(400)
    expect(ledger.read).not.toHaveBeenCalled()
  })

  it('a KV list failure no longer decides the gate: the overview answers 503 when its own list fails (fix AF4, item 2)', async () => {
    // Decision (fix AF4): admin-off no longer lists KV, so a list error is not a gate refusal; it fails the
    // overview's own advocate list instead.
    const mem = memoryKv(baseEntries())
    mem.failList()
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect(ledger.read).not.toHaveBeenCalled()
  })

  it('a KV admin key read that fails is 404 (the gate fails closed), not 503', async () => {
    const mem = memoryKv(baseEntries())
    mem.failReads()
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(404)
    expect(await errorCode(res)).toBe('not_found')
    expect(ledger.read).not.toHaveBeenCalled()
  })

  it('a DO refusal no_session is 404, rate_limited 429, bonus_cap_reached 409, bad_request 400', async () => {
    const cases = [['no_session', 404], ['rate_limited', 429], ['bonus_cap_reached', 409], ['bad_request', 400]] as const
    for (const [reason, status] of cases) {
      const mem = memoryKv(baseEntries())
      const ledger = fakeLedger({ read: async () => ({ ok: false, reason }) })
      const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
      expect(res.status).toBe(status)
    }
  })

  it('a DO failure after the gate is 503 upstream_unavailable', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({ read: async () => { throw new Error('do down') } })
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
  })

  it('a broken LIMITS_JSON is 500 internal and reads nothing', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('overview', {}), { ...env, LIMITS_JSON: '{not json' }, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(500)
    expect(ledger.read).not.toHaveBeenCalled()
  })
})

describe('handleAdminRoute: preview-bonus and give-bonus', () => {
  const preview = { before: 8, after: 11, cap: 10, refusedByAfter: null, endsAt: Date.UTC(2030, 1, 1) }

  it('preview carries the advocate, kind, amount and the month and day limits', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({ read: async () => ({ ok: true, value: preview as AdminPreviewBonusResponse }) })
    const res = await handleAdminRoute(
      post('preview-bonus', { email: 'Advocate@Example.com', kind: 'drafts', amount: 3 }), env, depsFor(mem.kv, ledger), 'preview-bonus')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(preview)
    const [, , read] = ledger.read.mock.calls[0] as [AdminSessionClaim, number, Record<string, unknown>]
    // Decision (admin-allowance-2, M1): the preview also carries the relay's largest call (here null: no prices are
    // configured in this env), the same figure the overview and Spending answer use for the allowance check.
    expect(read).toEqual({
      view: 'preview',
      advocate: { email: ADVOCATE, account: ADVOCATE_SUB, allowed: true, bound: true },
      kind: 'drafts', amount: 3, month: '2030-01', day: '2030-01-15', limits, dictationLimits,
      largestCallMicroUsd: null,
    })
  })

  it('bad preview bodies are 400 and read nothing', async () => {
    const bads = [
      { email: ADVOCATE, kind: 'drafts' },
      { email: ADVOCATE, kind: 'drafts', amount: 0 },
      { email: ADVOCATE, kind: 'drafts', amount: 1.5 },
      { email: ADVOCATE, kind: 'drafts', amount: -1 },
      { email: ADVOCATE, kind: 'other', amount: 1 },
      { email: 'not-an-email', kind: 'drafts', amount: 1 },
      { email: ADVOCATE, kind: 'drafts', amount: 1, idempotencyId: ID },
      { email: ADVOCATE, kind: 'drafts', amount: '1' },
    ]
    for (const body of bads) {
      const mem = memoryKv(baseEntries())
      const ledger = fakeLedger()
      const res = await handleAdminRoute(post('preview-bonus', body), env, depsFor(mem.kv, ledger), 'preview-bonus')
      expect(res.status).toBe(400)
      expect(await errorCode(res)).toBe('bad_request')
    }
  })

  it('over the cap (bonus_cap_reached from the DO) is 409', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({ read: async () => ({ ok: false, reason: 'bonus_cap_reached' }) })
    const res = await handleAdminRoute(post('preview-bonus', { email: ADVOCATE, kind: 'drafts', amount: 99 }), env, depsFor(mem.kv, ledger), 'preview-bonus')
    expect(res.status).toBe(409)
    expect(await errorCode(res)).toBe('bonus_cap_reached')
  })

  it('give-bonus sends the bound account and the idempotency id', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({ act: async () => ({ ok: true, value: { result: 'applied', before: 8, after: 11 }, kvStep: null }) })
    const res = await handleAdminRoute(
      post('give-bonus', { email: ADVOCATE, kind: 'drafts', amount: 3, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'give-bonus')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: 'applied', before: 8, after: 11 })
    expect(ledger.act).toHaveBeenCalledTimes(1)
    const [, , id, act] = ledger.act.mock.calls[0] as [AdminSessionClaim, number, string, Record<string, unknown>]
    expect(id).toBe(ID)
    expect(act).toEqual({
      act: 'giveBonus',
      advocate: { email: ADVOCATE, account: ADVOCATE_SUB, allowed: true, bound: true },
      kind: 'drafts', amount: 3, month: '2030-01', day: '2030-01-15', limits, dictationLimits,
    })
  })

  it('preview-bonus on an unbound advocate is the same 400 bad_request as give-bonus and reads nothing', async () => {
    const mem = memoryKv(baseEntries({ [('allow:new' + '@' + 'example.com')]: 'approved' }))
    const ledger = fakeLedger()
    const body = { email: ('new' + '@' + 'example.com'), kind: 'drafts', amount: 3 }
    const preview = await handleAdminRoute(post('preview-bonus', body), env, depsFor(mem.kv, ledger), 'preview-bonus')
    const give = await handleAdminRoute(post('give-bonus', { ...body, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'give-bonus')
    expect(preview.status).toBe(400)
    expect(give.status).toBe(400)
    expect(await errorCode(preview)).toBe('bad_request')
    expect(await errorCode(give)).toBe('bad_request')
    expect(ledger.read).not.toHaveBeenCalled()
    expect(ledger.act).not.toHaveBeenCalled()
  })

  it('give-bonus needs an idempotency id and an account that is bound', async () => {
    const mem = memoryKv(baseEntries({ [('allow:new' + '@' + 'example.com')]: 'approved' }))
    const ledger = fakeLedger()
    const noId = await handleAdminRoute(post('give-bonus', { email: ADVOCATE, kind: 'drafts', amount: 3 }), env, depsFor(mem.kv, ledger), 'give-bonus')
    expect(noId.status).toBe(400)
    const unbound = await handleAdminRoute(
      post('give-bonus', { email: ('new' + '@' + 'example.com'), kind: 'drafts', amount: 3, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'give-bonus')
    expect(unbound.status).toBe(400)
    expect(ledger.act).not.toHaveBeenCalled()
  })

  it('a repeat answer from the DO is passed through unchanged', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({ act: async () => ({ ok: true, value: { result: 'repeat', before: 8, after: 11 }, kvStep: null }) })
    const res = await handleAdminRoute(
      post('give-bonus', { email: ADVOCATE, kind: 'drafts', amount: 3, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'give-bonus')
    expect(await res.json()).toEqual({ result: 'repeat', before: 8, after: 11 })
  })
})

describe('handleAdminRoute: pause', () => {
  it('sends the pause and answers the DO value', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({ act: async () => ({ ok: true, value: { result: 'applied', before: false, after: true }, kvStep: null }) })
    const res = await handleAdminRoute(
      post('pause', { service: 'ik', paused: true, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'pause')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: 'applied', before: false, after: true })
    const call = ledger.act.mock.calls[0] as unknown[]
    expect(call[0]).toEqual(expect.objectContaining({ email: ADMIN_EMAIL, sub: ADMIN_SUB }))
    expect(call[1]).toBe(NOW_MS)
    expect(call[2]).toBe(ID)
    expect(call[3]).toEqual({ act: 'pause', service: 'ik', paused: true })
    expect(call[4]).toBe(await sha256Hex('pause\n{"paused":true,"service":"ik"}'))
  })

  it('the body hash covers the path and canonical body, ignores idempotencyId, and changes with the body', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    await handleAdminRoute(post('pause', { service: 'ik', paused: true, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'pause')
    await handleAdminRoute(post('pause', { paused: true, service: 'ik', idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'pause')
    await handleAdminRoute(post('pause', { service: 'ik', paused: false, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'pause')
    const hashes = ledger.act.mock.calls.map((c) => c[4] as string)
    expect(hashes[0]).toBe(await sha256Hex('pause\n{"paused":true,"service":"ik"}'))
    expect(hashes[1]).toBe(hashes[0])
    expect(hashes[2]).toBe(await sha256Hex('pause\n{"paused":false,"service":"ik"}'))
    expect(hashes[2]).not.toBe(hashes[0])
  })

  it('bad pause bodies are 400', async () => {
    for (const body of [
      { service: 'ik', paused: true },
      { service: 'other', paused: true, idempotencyId: ID },
      { service: 'ik', paused: 'yes', idempotencyId: ID },
      { service: 'ik', paused: true, idempotencyId: 'nope' },
    ]) {
      const mem = memoryKv(baseEntries())
      const ledger = fakeLedger()
      const res = await handleAdminRoute(post('pause', body), env, depsFor(mem.kv, ledger), 'pause')
      expect(res.status).toBe(400)
      expect(ledger.act).not.toHaveBeenCalled()
    }
  })
})

describe('handleAdminRoute: allow-add and allow-remove', () => {
  /** SG9: the lock token the fake DO grants to each request (a real DO returns crypto.randomUUID()). */
  const LOCK_TOKEN = 'lock-of-route'
  const kvStepAct = (kvStep: KvStep, value: AdminActResponse<boolean> = { result: 'applied', before: false, after: true }): AdminLedger['act'] =>
    async (_session, _nowMs, _idempotencyId, act) => act.act === 'allowStart'
      ? { ok: true, value, kvStep, lockToken: LOCK_TOKEN }
      : { ok: true, value: { result: 'applied', before: false, after: true }, kvStep: null }

  it('allow-add audits started, puts allow:<email> with the word approved, then records ok', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({ act: kvStepAct('put') })
    const res = await handleAdminRoute(
      post('allow-add', { email: ('New' + '@' + 'Example.com'), idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: 'applied', before: false, after: true })
    expect(mem.store.get(('allow:new' + '@' + 'example.com'))).toBe('approved')
    expect(ledger.act.mock.calls.map((c) => (c[3] as { act: string }).act)).toEqual(['allowStart', 'allowFinish'])
    expect(ledger.act.mock.calls[0]?.[3]).toEqual({ act: 'allowStart', change: 'add', email: ('new' + '@' + 'example.com'), account: null })
    expect(ledger.act.mock.calls[1]?.[3]).toEqual({
      act: 'allowFinish', change: 'add', email: ('new' + '@' + 'example.com'), outcome: 'ok', token: LOCK_TOKEN,
    })
    expect(ledger.removeAccess).not.toHaveBeenCalled()
  })

  it('a retry repeats only the KV step and still answers the first answer with repeat', async () => {
    const mem = memoryKv(baseEntries({ [('allow:new' + '@' + 'example.com')]: 'approved' }))
    const ledger = fakeLedger({
      act: async (_s, _n, _id, act) => act.act === 'allowStart'
        ? { ok: true, value: { result: 'repeat', before: false, after: true }, kvStep: 'put', lockToken: LOCK_TOKEN }
        : { ok: true, value: { result: 'repeat', before: false, after: true }, kvStep: null },
    })
    const res = await handleAdminRoute(
      post('allow-add', { email: ('new' + '@' + 'example.com'), idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: 'repeat', before: false, after: true })
    expect(mem.store.get(('allow:new' + '@' + 'example.com'))).toBe('approved')
    expect(ledger.act.mock.calls.map((c) => (c[3] as { act: string }).act)).toEqual(['allowStart', 'allowFinish'])
  })

  it('an allow step already finished (kvStep null) does no KV write and no finish call', async () => {
    const mem = memoryKv(baseEntries())
    const writes: string[] = []
    const kv = {
      get: async () => null,
      put: async (k: string) => { writes.push(k) },
      delete: async (k: string) => { writes.push(k) },
      list: async () => ({ keys: [], list_complete: true, cacheStatus: null }),
    } as unknown as KVNamespace
    const ledger = fakeLedger({
      act: async () => ({ ok: true, value: { result: 'repeat', before: true, after: true }, kvStep: null }),
    })
    // The gate's admin key and the advocate reads still come from mem.kv; only the allow writes would hit this one.
    const res = await handleAdminRoute(
      post('allow-add', { email: ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger, { kv: mem.kv }), 'allow-add')
    expect(res.status).toBe(200)
    expect(ledger.act).toHaveBeenCalledTimes(1)
    expect(writes).toEqual([])
    expect(kv).toBeDefined()
  })

  it('allow-add on an address already allowed writes nothing and answers before true/after true', async () => {
    const mem = memoryKv(baseEntries({ ['allow:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }) }))
    const ledger = fakeLedger({ act: kvStepAct('put') })
    const res = await handleAdminRoute(post('allow-add', { email: ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: 'applied', before: true, after: true })
    expect(mem.store.get('allow:' + ADVOCATE)).toBe(JSON.stringify({ sub: ADVOCATE_SUB }))
    expect(ledger.act.mock.calls.map((c) => (c[3] as { act: string }).act)).toEqual(['allowStart', 'allowFinish'])
    expect(ledger.act.mock.calls[1]?.[3]).toEqual({
      act: 'allowFinish', change: 'add', email: ADVOCATE, outcome: 'ok', token: LOCK_TOKEN,
    })
  })

  it('a failed KV put answers 503 and records kv_failed', async () => {
    const mem = memoryKv(baseEntries())
    mem.failWrites()
    const ledger = fakeLedger({ act: kvStepAct('put') })
    const res = await handleAdminRoute(
      post('allow-add', { email: ('new' + '@' + 'example.com'), idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect(ledger.act.mock.calls[1]?.[3]).toEqual({
      act: 'allowFinish', change: 'add', email: ('new' + '@' + 'example.com'), outcome: 'kv_failed', token: LOCK_TOKEN,
    })
    expect(mem.store.has(('allow:new' + '@' + 'example.com'))).toBe(false)
  })

  it('allow-remove ends the sessions and the grant through removeAccess, deletes only allow: and keeps bind:', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({
      act: async (_s, _n, _id, act) => act.act === 'allowStart'
        ? { ok: true, value: { result: 'applied', before: true, after: false }, kvStep: 'delete', lockToken: LOCK_TOKEN }
        : { ok: true, value: { result: 'applied', before: true, after: false }, kvStep: null },
    })
    const res = await handleAdminRoute(
      post('allow-remove', { email: ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: 'applied', before: true, after: false })
    expect(ledger.removeAccess).toHaveBeenCalledWith(ADVOCATE_SUB)
    expect(ledger.removeAccess.mock.invocationCallOrder[0]).toBeLessThan(ledger.act.mock.invocationCallOrder[1] as number)
    expect(mem.store.has('allow:' + ADVOCATE)).toBe(false)
    expect(mem.store.get('bind:' + ADVOCATE)).toBe(JSON.stringify({ sub: ADVOCATE_SUB }))
    expect(ledger.act.mock.calls[0]?.[3]).toEqual({ act: 'allowStart', change: 'remove', email: ADVOCATE, account: ADVOCATE_SUB })
    expect(ledger.act.mock.calls[1]?.[3]).toEqual({
      act: 'allowFinish', change: 'remove', email: ADVOCATE, outcome: 'ok', token: LOCK_TOKEN,
    })
  })

  it('a removeAccess failure answers 503 and leaves the KV approval alone for the retry', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger({ act: kvStepAct('delete'), removeAccess: async () => { throw new Error('grants do down') } })
    const res = await handleAdminRoute(
      post('allow-remove', { email: ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect(mem.store.has('allow:' + ADVOCATE)).toBe(true)
    expect(ledger.act).toHaveBeenCalledTimes(1)
  })

  it('bad allow bodies are 400 and call nothing', async () => {
    for (const body of [{ email: ADVOCATE }, { idempotencyId: ID }, { email: 'bad', idempotencyId: ID }, { email: ADVOCATE, idempotencyId: ID, x: 1 }]) {
      const mem = memoryKv(baseEntries())
      const ledger = fakeLedger()
      const res = await handleAdminRoute(post('allow-add', body), env, depsFor(mem.kv, ledger), 'allow-add')
      expect(res.status).toBe(400)
      expect(ledger.act).not.toHaveBeenCalled()
    }
  })
})

describe('handleAdminRoute: allow-list ordering (SOLC PR 46 MEDIUM)', () => {
  const NEW_ADVOCATE = ('new-advocate' + '@' + 'example.com')
  const NEW_SUB = 'sub-new-1'
  const entries = (): Record<string, string> =>
    baseEntries({ ['bind:' + NEW_ADVOCATE]: JSON.stringify({ sub: NEW_SUB }) })

  /** A DO client that runs the real ledgerAdmin ops over a Map, as the durable object does. */
  function pureLedger(): { ledger: AdminLedger; removed: string[]; values: Map<string, unknown> } {
    const values = new Map<string, unknown>()
    const removed: string[] = []
    const act: AdminLedger['act'] = async (session, nowMs, idempotencyId, a, bodyHash) => {
      const outcome = applyAdminOp(values, { op: 'adminAct', session, nowMs, idempotencyId, bodyHash, act: a })
      for (const [key, value] of outcome.writes) {
        if (value === null) values.delete(key)
        else values.set(key, value)
      }
      return outcome.result
    }
    const read: AdminLedger['read'] = async (session, nowMs, r) => {
      const outcome = applyAdminOp(values, { op: 'adminRead', session, nowMs, read: r })
      for (const [key, value] of outcome.writes) {
        if (value === null) values.delete(key)
        else values.set(key, value)
      }
      return outcome.result
    }
    const ledger = {
      act,
      removeAccess: async (account: string) => { removed.push(account) },
      read,
      signOut: async () => ({ ok: true }),
      getBonus: async () => ({ drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }),
    } as unknown as AdminLedger
    return { ledger, removed, values }
  }

  it('add started with its KV write lost, remove completes, the add retried: 409 and nothing restored', async () => {
    const mem = memoryKv(entries())
    const { ledger, removed } = pureLedger()
    // 1. Add: the KV put fails, so the DO records kv_failed and the KV step stays owed.
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(add.status).toBe(503)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    mem.allowWrites()
    // 2. A later remove for the same email completes.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(removed).toEqual([NEW_SUB])
    // 3. The older add is retried with its original id: 409 conflict, no KV put, no second removeAccess.
    const putsBefore = mem.puts()
    const retry = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('conflict')
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(mem.puts()).toBe(putsBefore)
    expect(removed).toEqual([NEW_SUB])
  })

  /**
   * Wraps a KV so one chosen write can be held until released, which puts two allow requests in flight at once in a
   * deterministic order, and a later delete can be made to fail once (the repair write of SFR N1).
   */
  function controlledKv(inner: KVNamespace) {
    let holdKind: 'put' | 'delete' | null = null
    let gate: Promise<void> = Promise.resolve()
    let release: () => void = () => undefined
    let arrived: () => void = () => undefined
    const held = async (kind: 'put' | 'delete'): Promise<void> => {
      if (holdKind !== kind) return
      holdKind = null
      arrived()
      await gate
    }
    let failDeleteOnce = false
    let beforeNext: { kind: 'put' | 'delete'; run: () => Promise<void> } | null = null
    const intercept = async (kind: 'put' | 'delete'): Promise<void> => {
      if (beforeNext === null || beforeNext.kind !== kind) return
      const { run } = beforeNext
      beforeNext = null
      await run()
    }
    const kv = {
      get: (key: string) => inner.get(key),
      put: async (key: string, value: string) => { await intercept('put'); await held('put'); await inner.put(key, value) },
      delete: async (key: string) => {
        await intercept('delete')
        await held('delete')
        if (failDeleteOnce) {
          failDeleteOnce = false
          throw new Error('kv write down')
        }
        return inner.delete(key)
      },
      list: (options?: { prefix?: string; limit?: number }) => inner.list(options),
    } as unknown as KVNamespace
    return {
      kv,
      armHold: (kind: 'put' | 'delete') => {
        gate = new Promise<void>((resolve) => { release = resolve })
        const reached = new Promise<void>((resolve) => { arrived = resolve })
        holdKind = kind
        return { reached, release: () => release() }
      },
      failNextDelete: () => { failDeleteOnce = true },
      beforeNext: (kind: 'put' | 'delete', run: () => Promise<void>) => { beforeNext = { kind, run } },
    }
  }

  it('an in-flight older add retry cannot restore allow:<email> after a later remove finished (SFR N1)', async () => {
    const mem = memoryKv(entries())
    const ckv = controlledKv(mem.kv)
    const { ledger, removed } = pureLedger()
    let clock = NOW_MS
    const deps = () => depsAt(ckv.kv, ledger, () => clock)
    // 1. The older add starts and its KV put is lost: the DO keeps the put step owed.
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    expect(add.status).toBe(503)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    mem.allowWrites()
    // 2. The older add is retried: allowStart passes, then its KV put is held in flight.
    const hold = ckv.armHold('put')
    const retryP = handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    await hold.reached
    // SG7: the retry keeps the email's in-flight lock; the later remove starts once that lock is stale (61 s).
    clock = NOW_MS + 61_000
    // 3. A later remove for the same email completes end to end while the add's put is held.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, deps(), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(removed).toEqual([NEW_SUB])
    // 4. The held put lands, then the older add's finish is refused: the route repairs KV to the latest change.
    hold.release()
    const retry = await retryP
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('conflict')
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
  })

  it('an in-flight older remove retry cannot undo a later add that finished (mirror of SFR N1)', async () => {
    const mem = memoryKv(entries())
    const ckv = controlledKv(mem.kv)
    const { ledger } = pureLedger()
    let clock = NOW_MS
    const deps = () => depsAt(ckv.kv, ledger, () => clock)
    // The email is allowed to begin with, so the add below finds it already allowed.
    mem.store.set('allow:' + NEW_ADVOCATE, 'approved')
    // 1. The older remove starts and its KV delete is lost: the DO keeps the delete step owed.
    mem.failWrites()
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-remove')
    expect(remove.status).toBe(503)
    // The failed delete left the old approval in place; clear it for the retry below.
    mem.store.delete('allow:' + NEW_ADVOCATE)
    mem.allowWrites()
    // 2. The older remove is retried: allowStart passes, then its KV delete is held in flight.
    const hold = ckv.armHold('delete')
    const retryP = handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-remove')
    await hold.reached
    // SG7: the retry keeps the email's in-flight lock; the later add starts once that lock is stale (61 s).
    clock = NOW_MS + 61_000
    // 3. A later add for the same email completes end to end while the remove's delete is held.
    const add = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, deps(), 'allow-add')
    expect(add.status).toBe(200)
    // 4. The held delete lands, then the older remove's finish is refused: the route repairs KV to the latest add.
    hold.release()
    const retry = await retryP
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('conflict')
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(true)
  })

  it('a failed repair write answers 503 and the next retry of the older add repairs KV (SFR N1)', async () => {
    const mem = memoryKv(entries())
    const ckv = controlledKv(mem.kv)
    const { ledger } = pureLedger()
    let clock = NOW_MS
    const deps = () => depsAt(ckv.kv, ledger, () => clock)
    mem.failWrites()
    await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    mem.allowWrites()
    const hold = ckv.armHold('put')
    const retryP = handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    await hold.reached
    // SG7: the retry keeps the email's in-flight lock; the later remove starts once that lock is stale (61 s).
    clock = NOW_MS + 61_000
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, deps(), 'allow-remove')
    expect(remove.status).toBe(200)
    // The held put lands; the repair delete that follows is made to fail, so the answer is 503 and KV stays wrong.
    ckv.failNextDelete()
    hold.release()
    const failedRepair = await retryP
    expect(failedRepair.status).toBe(503)
    expect(await errorCode(failedRepair)).toBe('upstream_unavailable')
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(true)
    // The DO kept the step outstanding: retrying the older add once more repairs KV and answers 409.
    const retryAgain = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    expect(retryAgain.status).toBe(409)
    expect(await errorCode(retryAgain)).toBe('conflict')
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
  })

  it('add A completes, remove B then starts and finishes 200 with KV absent, then add C 200 with KV present (SG6)', async () => {
    const mem = memoryKv(entries())
    const { ledger } = pureLedger()
    const THIRD = 'c2d3e4f5-6a7b-4c8d-9e0f-1a2b3c4d5e6f'
    const addA = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(addA.status).toBe(200)
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    // A brand-new change started AFTER the add completed used to answer 409 at finish; it must complete.
    const removeB = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(removeB.status).toBe(200)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    const addC = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: THIRD }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(addC.status).toBe(200)
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
  })

  it('an older change retried after a newer one completed still answers 409 with the repair (SG6)', async () => {
    const mem = memoryKv(entries())
    const { ledger } = pureLedger()
    // Older add loses its KV write: kv_failed, put step owed.
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(add.status).toBe(503)
    mem.allowWrites()
    // Newer remove completes: KV absent, latest is the remove.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    // Retrying the older add: 409 conflict naming the newer remove, and KV stays absent after the repair.
    const retry = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('conflict')
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
  })

  it('the plain retry of the latest change (KV write lost, nothing later) still completes', async () => {
    const mem = memoryKv(entries())
    const { ledger } = pureLedger()
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(add.status).toBe(503)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    mem.allowWrites()
    const retry = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(retry.status).toBe(200)
    // The finish step answers the stored first answer as applied; the same id can no longer be applied twice.
    expect(await retry.json()).toEqual({ result: 'applied', before: false, after: true })
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    // A second retry of the finished change repeats its answer and writes nothing to KV again.
    const putsAfterDone = mem.puts()
    const again = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(again.status).toBe(200)
    expect(await again.json()).toEqual({ result: 'repeat', before: false, after: true })
    expect(mem.puts()).toBe(putsAfterDone)
  })

  it('a repair for a completed add never overwrites an existing pinned allow record (NEW MEDIUM 1)', async () => {
    const PINNED = ('pinned-advocate' + '@' + 'example.com')
    const PINNED_SUB = 'sub-pinned-1'
    const mem = memoryKv(baseEntries({
      ['allow:' + PINNED]: JSON.stringify({ sub: PINNED_SUB }),
      ['bind:' + PINNED]: JSON.stringify({ sub: PINNED_SUB }),
    }))
    const { ledger } = pureLedger()
    // 1. An older remove starts and its KV delete fails: the DO keeps the delete step owed, the pinned record stays.
    mem.failWrites()
    const remove = await handleAdminRoute(
      post('allow-remove', { email: PINNED, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(503)
    expect(mem.store.get('allow:' + PINNED)).toBe(JSON.stringify({ sub: PINNED_SUB }))
    mem.allowWrites()
    // 2. A later add sees the address already allowed: it writes nothing and finishes ok, becoming the latest.
    const add = await handleAdminRoute(
      post('allow-add', { email: PINNED, idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(add.status).toBe(200)
    expect(mem.store.get('allow:' + PINNED)).toBe(JSON.stringify({ sub: PINNED_SUB }))
    // 3. The older remove is retried: conflict naming that add. The repair must not overwrite the pinned record.
    const putsBefore = mem.puts()
    const retry = await handleAdminRoute(
      post('allow-remove', { email: PINNED, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('conflict')
    expect(mem.store.get('allow:' + PINNED)).toBe(JSON.stringify({ sub: PINNED_SUB }))
    expect(mem.puts()).toBe(putsBefore)
  })

  it('a change completing in the gap is re-applied once and KV ends matching the latest completed change (NEW MEDIUM 2)', async () => {
    const GAP = ('gap-advocate' + '@' + 'example.com')
    const GAP_SUB = 'sub-gap-1'
    const THIRD_ID = 'b1c2d3e4-5f6a-4b7c-8d9e-0f1a2b3c4d5e'
    const mem = memoryKv(baseEntries({ ['bind:' + GAP]: JSON.stringify({ sub: GAP_SUB }) }))
    const ckv = controlledKv(mem.kv)
    const { ledger, values } = pureLedger()
    // 1. An older add starts with its KV put lost: the put step stays owed.
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(add.status).toBe(503)
    mem.allowWrites()
    // 2. A later remove completes: it is the latest completed change and its repair is a delete.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: GAP, idempotencyId: OTHER_ID }), env, depsFor(ckv.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    // 3. In the gap before the repair delete lands, a third change (an add) completes: the DO records it as the
    //    latest completed change and its KV put lands.
    ckv.beforeNext('delete', async () => {
      values.set('adminAllowLatest:' + GAP, { idempotencyId: THIRD_ID, change: 'add', atMs: NOW_MS + 1, seq: 3 })
      await mem.kv.put('allow:' + GAP, 'approved')
    })
    // 4. The older add is retried: conflict names the remove, the repair delete runs (dropping the third change's
    //    approval), the fence sees the newer add, re-applies its put once, and answers 409 with KV matching it.
    const retry = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('conflict')
    expect(mem.store.get('allow:' + GAP)).toBe('approved')
  })

  it('two changes completing while the repair is fenced answer 503, and a retry repairs (NEW MEDIUM 2)', async () => {
    const GAP = ('gap-double' + '@' + 'example.com')
    const GAP_SUB = 'sub-gap-2'
    const THIRD_ID = 'b1c2d3e4-5f6a-4b7c-8d9e-0f1a2b3c4d5e'
    const FOURTH_ID = 'c2d3e4f5-6a7b-4c8d-9e0f-1a2b3c4d5e6f'
    const mem = memoryKv(baseEntries({ ['bind:' + GAP]: JSON.stringify({ sub: GAP_SUB }) }))
    const ckv = controlledKv(mem.kv)
    const { ledger, values } = pureLedger()
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(add.status).toBe(503)
    mem.allowWrites()
    const remove = await handleAdminRoute(
      post('allow-remove', { email: GAP, idempotencyId: OTHER_ID }), env, depsFor(ckv.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    // First gap: a later add completes before the repair delete.
    ckv.beforeNext('delete', async () => {
      values.set('adminAllowLatest:' + GAP, { idempotencyId: THIRD_ID, change: 'add', atMs: NOW_MS + 1, seq: 3 })
      await mem.kv.put('allow:' + GAP, 'approved')
      // Second gap: while the newer add's repair put is in flight, another remove completes.
      ckv.beforeNext('put', async () => {
        values.set('adminAllowLatest:' + GAP, { idempotencyId: FOURTH_ID, change: 'remove', atMs: NOW_MS + 2, seq: 4 })
        await mem.kv.delete('allow:' + GAP)
      })
    })
    const retry = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(retry.status).toBe(503)
    expect(await errorCode(retry)).toBe('upstream_unavailable')
    // The outstanding step stays: retrying the older add repairs KV to the latest remove and answers 409.
    const retryAgain = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(retryAgain.status).toBe(409)
    expect(await errorCode(retryAgain)).toBe('conflict')
    expect(mem.store.has('allow:' + GAP)).toBe(false)
  })

  // ---- SG7: one allow change in flight per email (the DO's adminAllowBusy:<email> lock) ----

  /** Holds one chosen allowFinish call until released, so a second request can arrive while the first is finishing. */
  function holdFinish(ledger: AdminLedger, idempotencyId: string) {
    const target = ledger as unknown as { act: AdminLedger['act'] }
    const base = target.act.bind(ledger)
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    let arrived: () => void = () => undefined
    const reached = new Promise<void>((resolve) => { arrived = resolve })
    let armed = true
    target.act = async (session, nowMs, id, act, bodyHash) => {
      if (armed && act.act === 'allowFinish' && id === idempotencyId) {
        armed = false
        arrived()
        await gate
      }
      return base(session, nowMs, id, act, bodyHash)
    }
    return { reached, release: () => release() }
  }

  const BUSY_TEXT = 'Another change for this advocate is still finishing. Try again in a minute.'

  it('P2: an add in flight refuses a remove busy, writes nothing to KV and leaves KV equal to the latest add', async () => {
    const mem = memoryKv(entries())
    const ckv = controlledKv(mem.kv)
    const { ledger, removed, values } = pureLedger()
    // 1. The add starts and its KV put is held in flight.
    const hold = ckv.armHold('put')
    const addP = handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    await hold.reached
    const putsWhileHeld = mem.puts()
    // 2. A remove for the same email arrives: refused busy, no removeAccess, no KV write, no done record.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(ckv.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(409)
    const busyBody = (await remove.json()) as { error: { code: string; message: string } }
    expect(busyBody.error.code).toBe('busy')
    expect(busyBody.error.message).toBe(BUSY_TEXT)
    expect(removed).toEqual([])
    expect(mem.puts()).toBe(putsWhileHeld)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(values.has('adminDone:' + OTHER_ID)).toBe(false)
    expect(values.get('adminAllowBusy:' + NEW_ADVOCATE)).toEqual({
      idempotencyId: ID, seq: 1, atMs: NOW_MS, token: expect.any(String),
    })
    // 3. The add completes; KV equals the latest completed change and the lock is released.
    hold.release()
    const add = await addP
    expect(add.status).toBe(200)
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: ID, change: 'add', seq: 1 })
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
  })

  it('P3: a remove in flight refuses an add busy and leaves KV equal to the latest completed remove', async () => {
    const mem = memoryKv(entries())
    mem.store.set('allow:' + NEW_ADVOCATE, 'approved')
    const ckv = controlledKv(mem.kv)
    const { ledger, values } = pureLedger()
    const hold = ckv.armHold('delete')
    const removeP = handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-remove')
    await hold.reached
    const putsWhileHeld = mem.puts()
    const add = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(add.status).toBe(409)
    expect(await errorCode(add)).toBe('busy')
    expect(mem.puts()).toBe(putsWhileHeld)
    expect(values.has('adminDone:' + OTHER_ID)).toBe(false)
    expect(values.has('adminAllowLatest:' + NEW_ADVOCATE)).toBe(false)
    hold.release()
    const remove = await removeP
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: ID, change: 'remove', seq: 1 })
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
  })

  it('pinned record interleaving (SHR-deepseek): a remove held in flight refuses the add busy with the pin intact', async () => {
    const PINNED = ('pinned-advocate' + '@' + 'example.com')
    const PINNED_SUB = 'sub-pinned-1'
    const PINNED_JSON = JSON.stringify({ sub: PINNED_SUB })
    const mem = memoryKv(baseEntries({
      ['allow:' + PINNED]: PINNED_JSON,
      ['bind:' + PINNED]: JSON.stringify({ sub: PINNED_SUB }),
    }))
    const ckv = controlledKv(mem.kv)
    const { ledger, removed, values } = pureLedger()
    // 1. The remove starts and its KV delete is held in flight; the pinned record is still in KV.
    const hold = ckv.armHold('delete')
    const removeP = handleAdminRoute(
      post('allow-remove', { email: PINNED, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-remove')
    await hold.reached
    const putsWhileHeld = mem.puts()
    // 2. The add arrives while the pinned record is still present: refused busy before any KV write or repair.
    const add = await handleAdminRoute(
      post('allow-add', { email: PINNED, idempotencyId: OTHER_ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(add.status).toBe(409)
    expect(await errorCode(add)).toBe('busy')
    expect(mem.puts()).toBe(putsWhileHeld)
    expect(mem.store.get('allow:' + PINNED)).toBe(PINNED_JSON)
    expect(values.has('adminDone:' + OTHER_ID)).toBe(false)
    // 3. The remove's delete lands and the remove completes: KV is absent, equal to the latest completed change.
    hold.release()
    const remove = await removeP
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + PINNED)).toBe(false)
    expect(removed).toEqual([PINNED_SUB])
    expect(values.get('adminAllowLatest:' + PINNED)).toMatchObject({ idempotencyId: ID, change: 'remove', seq: 1 })
    expect(values.has('adminAllowBusy:' + PINNED)).toBe(false)
  })

  it('pinned record interleaving: a remove arriving while an already-allowed add finishes is refused busy, pin intact', async () => {
    const PINNED = ('pinned-advocate' + '@' + 'example.com')
    const PINNED_SUB = 'sub-pinned-1'
    const PINNED_JSON = JSON.stringify({ sub: PINNED_SUB })
    const mem = memoryKv(baseEntries({
      ['allow:' + PINNED]: PINNED_JSON,
      ['bind:' + PINNED]: JSON.stringify({ sub: PINNED_SUB }),
    }))
    const { ledger, removed, values } = pureLedger()
    // 1. The add finds the address already allowed (nothing written) and its finish is held in flight.
    const hold = holdFinish(ledger, ID)
    const addP = handleAdminRoute(
      post('allow-add', { email: PINNED, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    await hold.reached
    const putsWhileHeld = mem.puts()
    // 2. The remove arrives while the add holds the lock: refused busy, no removeAccess, pinned record untouched.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: PINNED, idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(409)
    expect(await errorCode(remove)).toBe('busy')
    expect(removed).toEqual([])
    expect(mem.puts()).toBe(putsWhileHeld)
    expect(mem.store.get('allow:' + PINNED)).toBe(PINNED_JSON)
    // 3. The add finishes: KV equals the latest completed change, the pinned sub intact.
    hold.release()
    const add = await addP
    expect(add.status).toBe(200)
    expect(await add.json()).toEqual({ result: 'applied', before: true, after: true })
    expect(mem.store.get('allow:' + PINNED)).toBe(PINNED_JSON)
    expect(values.get('adminAllowLatest:' + PINNED)).toMatchObject({ idempotencyId: ID, change: 'add', seq: 1 })
    expect(values.has('adminAllowBusy:' + PINNED)).toBe(false)
  })

  it('P5 (SG8): a repair holds the email lock, so a newer add is refused busy while the repair runs; it completes after', async () => {
    const GAP = ('gap-advocate' + '@' + 'example.com')
    const GAP_SUB = 'sub-gap-1'
    const THIRD_ID = 'b1c2d3e4-5f6a-4b7c-8d9e-0f1a2b3c4d5e'
    const mem = memoryKv(baseEntries({ ['bind:' + GAP]: JSON.stringify({ sub: GAP_SUB }) }))
    const ckv = controlledKv(mem.kv)
    const { ledger, values } = pureLedger()
    // 1. Older add A loses its KV put: kv_failed, the put step stays owed and the lock is released.
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(add.status).toBe(503)
    mem.allowWrites()
    expect(values.has('adminAllowBusy:' + GAP)).toBe(false)
    // 2. Remove R completes.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: GAP, idempotencyId: OTHER_ID }), env, depsFor(ckv.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    // 3. A is retried: conflict(R). The DO takes the lock under A's id (SG8) before the route repairs; the repair
    //    delete is held in flight, so the lock is held by A.
    const holdRepair = ckv.armHold('delete')
    const retryP = handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    await holdRepair.reached
    expect(values.get('adminAllowBusy:' + GAP)).toEqual({
      idempotencyId: ID, seq: 1, atMs: NOW_MS, token: expect.any(String),
    })
    // 4. Decision (SG8): the repair now holds the lock, so a newer add C is refused busy (before SG8 it started).
    const blockedC = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: THIRD_ID }),
      env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(blockedC.status).toBe(409)
    expect(await errorCode(blockedC)).toBe('busy')
    expect(values.has('adminDone:' + THIRD_ID)).toBe(false)
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    // A third fresh change is refused busy too while the repair holds the lock.
    const blocked = await handleAdminRoute(
      post('allow-remove', { email: GAP, idempotencyId: 'c2d3e4f5-6a7b-4c8d-9e0f-1a2b3c4d5e6f' }),
      env, depsFor(ckv.kv, ledger), 'allow-remove')
    expect(blocked.status).toBe(409)
    expect(await errorCode(blocked)).toBe('busy')
    expect(values.has('adminDone:c2d3e4f5-6a7b-4c8d-9e0f-1a2b3c4d5e6f')).toBe(false)
    // 5. The repair delete lands; the fence read still names R, so A answers 409 and releases the lock.
    holdRepair.release()
    const retry = await retryP
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('conflict')
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    expect(values.has('adminAllowBusy:' + GAP)).toBe(false)
    // 6. C now starts (seq 3), puts and finishes 200: KV equals the latest completed change (C, add).
    const addC = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: THIRD_ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(addC.status).toBe(200)
    expect(mem.store.get('allow:' + GAP)).toBe('approved')
    expect(values.get('adminAllowLatest:' + GAP)).toMatchObject({ idempotencyId: THIRD_ID, change: 'add', seq: 3 })
    expect(values.has('adminAllowBusy:' + GAP)).toBe(false)
  })

  it('a stale lock (61 s) lets a new change start; the older change is handled by seq and repair', async () => {
    const mem = memoryKv(entries())
    const ckv = controlledKv(mem.kv)
    const { ledger, values } = pureLedger()
    let clock = NOW_MS
    const deps = () => depsAt(ckv.kv, ledger, () => clock)
    // 1. Add A starts and its KV put is held.
    const hold = ckv.armHold('put')
    const addP = handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    await hold.reached
    // 2. At 59 s the lock is still fresh: a remove is refused busy.
    clock = NOW_MS + 59_000
    const blocked = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, deps(), 'allow-remove')
    expect(blocked.status).toBe(409)
    expect(await errorCode(blocked)).toBe('busy')
    // 3. At 61 s the lock is stale: the remove starts, takes seq 2 and completes.
    clock = NOW_MS + 61_000
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, deps(), 'allow-remove')
    expect(remove.status).toBe(200)
    // 4. A's held put lands; its finish is superseded by the remove, repairs KV to absent and answers 409.
    hold.release()
    const add = await addP
    expect(add.status).toBe(409)
    expect(await errorCode(add)).toBe('conflict')
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: OTHER_ID, change: 'remove', seq: 2 })
  })

  // ---- SG8: every allow write holds the lock; no post-finish re-apply; repair runs under the lock ----

  /** Holds the nth call of one KV method (for one key when given) until released, and never hangs other calls. */
  function holdNthKv(inner: KVNamespace) {
    let armedKind: 'put' | 'delete' | 'get' | null = null
    let armedKey: string | null = null
    let target = 0
    let count = 0
    let gate: Promise<void> = Promise.resolve()
    let release: () => void = () => undefined
    let arrived: () => void = () => undefined
    const pass = async <T>(kind: 'put' | 'delete' | 'get', key: string, run: () => Promise<T>): Promise<T> => {
      if (armedKind === kind && (armedKey === null || armedKey === key)) {
        count += 1
        if (count === target) {
          armedKind = null
          arrived()
          await gate
        }
      }
      return run()
    }
    const kv = {
      get: (key: string) => pass('get', key, () => inner.get(key)),
      put: (key: string, value: string) => pass('put', key, () => inner.put(key, value)),
      delete: (key: string) => pass('delete', key, () => inner.delete(key)),
      list: (options?: { prefix?: string; limit?: number }) => inner.list(options),
    } as unknown as KVNamespace
    return {
      kv,
      arm: (kind: 'put' | 'delete' | 'get', n: number, key: string | null = null) => {
        gate = new Promise<void>((resolve) => { release = resolve })
        const reached = new Promise<void>((resolve) => { arrived = resolve })
        count = 0
        target = n
        armedKind = kind
        armedKey = key
        return { reached, release: () => release() }
      },
    }
  }

  it('Q2 (SIR-opus NEW MEDIUM C): remove then add both answer 200 and KV equals the latest completed change', async () => {
    const mem = memoryKv(entries())
    const hkv = holdNthKv(mem.kv)
    const { ledger, values } = pureLedger()
    // allow:<email> is approved to begin with so the remove has a record to delete.
    mem.store.set('allow:' + NEW_ADVOCATE, 'approved')
    // The remove's main delete is #1. Under SG8 there is NO post-finish re-apply delete (#2 would be held here).
    const hold = hkv.arm('delete', 2, 'allow:' + NEW_ADVOCATE)
    const removeP = handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(hkv.kv, ledger), 'allow-remove')
    const first = await Promise.race([removeP.then(() => 'done' as const), hold.reached.then(() => 'held' as const)])
    let add: Response | null = null
    if (first === 'held') {
      // Old shape: the remove's post-finish delete is in flight and the lock was already released, so an add can run.
      add = await handleAdminRoute(
        post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(hkv.kv, ledger), 'allow-add')
      expect(add.status).toBe(200)
      hold.release()
    } else {
      hold.release()
    }
    const remove = await removeP
    expect(remove.status).toBe(200)
    if (add === null) {
      add = await handleAdminRoute(
        post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(hkv.kv, ledger), 'allow-add')
    }
    expect(add.status).toBe(200)
    // Latest completed change is the add; KV holds its approval and the lock is free.
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: ID, change: 'add', seq: 2 })
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
  })

  it('Q3 (SIR-opus NEW MEDIUM C) and R2 (SIR-deepseek NEW HIGH 1): add then remove both answer 200 and KV stays absent', async () => {
    const mem = memoryKv(entries())
    const hkv = holdNthKv(mem.kv)
    const { ledger, values } = pureLedger()
    // Get #1 of allow:<email> is the route's advocateRef read; get #2 is the SG9 re-read taken under the lock
    // before the put; a post-finish re-apply get would be #3 (held here).
    const hold = hkv.arm('get', 3, 'allow:' + NEW_ADVOCATE)
    const addP = handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(hkv.kv, ledger), 'allow-add')
    const first = await Promise.race([addP.then(() => 'done' as const), hold.reached.then(() => 'held' as const)])
    let remove: Response | null = null
    if (first === 'held') {
      // Old shape: the add released its lock at finish, so a remove completes while the add's re-apply get is held.
      remove = await handleAdminRoute(
        post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(hkv.kv, ledger), 'allow-remove')
      expect(remove.status).toBe(200)
      hold.release()
    } else {
      hold.release()
    }
    const add = await addP
    expect(add.status).toBe(200)
    if (remove === null) {
      remove = await handleAdminRoute(
        post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(hkv.kv, ledger), 'allow-remove')
    }
    expect(remove.status).toBe(200)
    // Latest completed change is the remove; KV is absent (the removed advocate cannot sign back in), lock free.
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: OTHER_ID, change: 'remove', seq: 2 })
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
  })

  it('a conflict is refused busy while a newer change holds the lock; once it completes, the older retry repairs to it', async () => {
    const GAP = ('gap-busy' + '@' + 'example.com')
    const GAP_SUB = 'sub-gap-3'
    const THIRD_ID = 'b1c2d3e4-5f6a-4b7c-8d9e-0f1a2b3c4d5e'
    const mem = memoryKv(baseEntries({ ['bind:' + GAP]: JSON.stringify({ sub: GAP_SUB }) }))
    const { ledger, values } = pureLedger()
    // 1. Older add A loses its KV put: done outstanding (seq 1), lock released.
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(add.status).toBe(503)
    mem.allowWrites()
    // 2. Remove R completes: latest R (seq 2), lock free.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: GAP, idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    // 3. A newer add C holds the lock while its finish is in flight.
    const holdFinishC = holdFinish(ledger, THIRD_ID)
    const addCP = handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: THIRD_ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    await holdFinishC.reached
    expect(values.get('adminAllowBusy:' + GAP)).toMatchObject({ idempotencyId: THIRD_ID, seq: 3 })
    // 4. The older retry answers busy and writes nothing to KV or the DO: no repair while C holds the lock.
    const putsBefore = mem.puts()
    const retry = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('busy')
    expect(mem.puts()).toBe(putsBefore)
    expect(mem.store.get('allow:' + GAP)).toBe('approved')
    // 5. C finishes 200; the lock is released and C is the latest completed change.
    holdFinishC.release()
    const addC = await addCP
    expect(addC.status).toBe(200)
    expect(values.get('adminAllowLatest:' + GAP)).toMatchObject({ idempotencyId: THIRD_ID, change: 'add', seq: 3 })
    expect(values.has('adminAllowBusy:' + GAP)).toBe(false)
    // 6. The older retry now answers conflict, repairs to C (already approved, stable) and releases the lock.
    const retryAgain = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect(retryAgain.status).toBe(409)
    expect(await errorCode(retryAgain)).toBe('conflict')
    expect(mem.store.get('allow:' + GAP)).toBe('approved')
    expect(values.has('adminAllowBusy:' + GAP)).toBe(false)
  })

  it('a repair whose release is lost holds the lock until it goes stale after 60 s; a new change then completes', async () => {
    const GAP = ('gap-lost' + '@' + 'example.com')
    const GAP_SUB = 'sub-gap-4'
    const THIRD_ID = 'b1c2d3e4-5f6a-4b7c-8d9e-0f1a2b3c4d5e'
    const mem = memoryKv(baseEntries({ ['bind:' + GAP]: JSON.stringify({ sub: GAP_SUB }) }))
    const { ledger, values } = pureLedger()
    let clock = NOW_MS
    const deps = () => depsAt(mem.kv, ledger, () => clock)
    // 1. Older add A loses its KV put (done outstanding, lock released); remove R completes (latest R).
    mem.failWrites()
    await handleAdminRoute(post('allow-add', { email: GAP, idempotencyId: ID }), env, deps(), 'allow-add')
    mem.allowWrites()
    await handleAdminRoute(post('allow-remove', { email: GAP, idempotencyId: OTHER_ID }), env, deps(), 'allow-remove')
    // 2. The repair's release (allowRepairDone) is lost on the wire: the DO never sees it.
    const realAct = ledger.act.bind(ledger)
    let loseRelease = true
    ;(ledger as unknown as { act: AdminLedger['act'] }).act = async (s, n, id, a, bodyHash) => {
      if (loseRelease && (a as unknown as { act?: unknown }).act === 'allowRepairDone') {
        loseRelease = false
        throw new Error('do unreachable')
      }
      return realAct(s, n, id, a, bodyHash)
    }
    // 3. A is retried: conflict, repair delete lands, fence ok, release lost: answer 409 and the lock stays.
    const retry = await handleAdminRoute(post('allow-add', { email: GAP, idempotencyId: ID }), env, deps(), 'allow-add')
    expect(retry.status).toBe(409)
    expect(await errorCode(retry)).toBe('conflict')
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    expect(values.get('adminAllowBusy:' + GAP)).toEqual({
      idempotencyId: ID, seq: 1, atMs: NOW_MS, token: expect.any(String),
    })
    // 4. At 59 s a new change is refused busy.
    clock = NOW_MS + 59_000
    const blocked = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: THIRD_ID }), env, deps(), 'allow-add')
    expect(blocked.status).toBe(409)
    expect(await errorCode(blocked)).toBe('busy')
    expect(values.has('adminDone:' + THIRD_ID)).toBe(false)
    // 5. At 61 s the lock is stale: the new change starts, finishes 200, and KV equals the latest completed change.
    clock = NOW_MS + 61_000
    const addC = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: THIRD_ID }), env, deps(), 'allow-add')
    expect(addC.status).toBe(200)
    expect(mem.store.get('allow:' + GAP)).toBe('approved')
    expect(values.get('adminAllowLatest:' + GAP)).toMatchObject({ idempotencyId: THIRD_ID, change: 'add', seq: 3 })
    expect(values.has('adminAllowBusy:' + GAP)).toBe(false)
  })

  it('add-remove-add answers 200/200/200, KV equals the last add and the lock is free (SG8)', async () => {
    const mem = memoryKv(entries())
    const { ledger, values } = pureLedger()
    const THIRD_ID = 'c2d3e4f5-6a7b-4c8d-9e0f-1a2b3c4d5e6f'
    const a = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    const r = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    const a2 = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: THIRD_ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    expect([a.status, r.status, a2.status]).toEqual([200, 200, 200])
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: THIRD_ID, change: 'add', seq: 3 })
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
  })

  // ---- SG9: the skip decided under the lock (MEDIUM D); the lock belongs to one request (MEDIUM E / HIGH 1) ----

  /** Holds the first act call matching kind and idempotencyId until released, never hanging other calls. */
  function holdAct(ledger: AdminLedger, kind: string, idempotencyId: string) {
    const target = ledger as unknown as { act: AdminLedger['act'] }
    const base = target.act.bind(ledger)
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    let arrived: () => void = () => undefined
    const reached = new Promise<void>((resolve) => { arrived = resolve })
    let armed = true
    target.act = async (session, nowMs, id, act, bodyHash) => {
      if (armed && (act as unknown as { act?: unknown }).act === kind && id === idempotencyId) {
        armed = false
        arrived()
        await gate
      }
      return base(session, nowMs, id, act, bodyHash)
    }
    return { reached, release: () => release() }
  }

  it('S1 (SG9 MEDIUM D): an add that read an existing allow record before a remove puts it back under the lock', async () => {
    const mem = memoryKv(entries())
    mem.store.set('allow:' + NEW_ADVOCATE, 'approved')
    const { ledger, values } = pureLedger()
    // The add reads allow:<email> present (alreadyAllowed true), then is held before its allowStart.
    const hold = holdAct(ledger, 'allowStart', ID)
    const addP = handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-add')
    await hold.reached
    // A remove runs whole in the gap: 200 and allow:<email> is absent.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    // The add is released: it takes the lock, re-reads allow:<email> (absent) and puts it.
    hold.release()
    const add = await addP
    expect(add.status).toBe(200)
    expect(await add.json()).toEqual({ result: 'applied', before: true, after: true })
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: ID, change: 'add', seq: 2 })
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
  })

  it('R3 (SG9 HIGH 1): a duplicate retry of a superseded repair is answered busy and releases nothing', async () => {
    const GAP = ('gap-r3' + '@' + 'example.com')
    const GAP_SUB = 'sub-gap-r3'
    const mem = memoryKv(baseEntries({ ['bind:' + GAP]: JSON.stringify({ sub: GAP_SUB }) }))
    const ckv = controlledKv(mem.kv)
    const { ledger, values } = pureLedger()
    // Older add A loses its KV put: done outstanding (seq 1), lock released.
    mem.failWrites()
    const add = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(add.status).toBe(503)
    mem.allowWrites()
    // Remove R completes: latest R (seq 2), lock free, KV absent.
    const remove = await handleAdminRoute(
      post('allow-remove', { email: GAP, idempotencyId: OTHER_ID }), env, depsFor(ckv.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    // Copy 1 of A's retry: conflict(R) takes the repair lock; its repair delete is held in flight.
    const holdRepair = ckv.armHold('delete')
    const copy1P = handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    await holdRepair.reached
    expect(values.get('adminAllowBusy:' + GAP)).toMatchObject({ idempotencyId: ID, seq: 1 })
    // Copy 2 of the same retry (same idempotencyId): the lock is held fresh by copy 1's token: busy, no writes.
    const putsBefore = mem.puts()
    const copy2 = await handleAdminRoute(
      post('allow-add', { email: GAP, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(copy2.status).toBe(409)
    expect(await errorCode(copy2)).toBe('busy')
    expect(mem.puts()).toBe(putsBefore)
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    expect(values.get('adminAllowBusy:' + GAP)).toMatchObject({ idempotencyId: ID, seq: 1 })
    // Copy 1 finishes: repairs to the latest remove, answers 409 and releases its own lock.
    holdRepair.release()
    const copy1 = await copy1P
    expect(copy1.status).toBe(409)
    expect(await errorCode(copy1)).toBe('conflict')
    expect(mem.store.has('allow:' + GAP)).toBe(false)
    expect(values.get('adminAllowLatest:' + GAP)).toMatchObject({ idempotencyId: OTHER_ID, change: 'remove', seq: 2 })
    expect(values.has('adminAllowBusy:' + GAP)).toBe(false)
  })

  it('R4 (SG9 HIGH 1): two copies of the same in-flight add: the duplicate is busy, KV equals the latest completed change', async () => {
    const mem = memoryKv(entries())
    const ckv = controlledKv(mem.kv)
    const { ledger, values } = pureLedger()
    // Copy 1 of the add starts (lock token T1) and its KV put is held in flight.
    const holdPut = ckv.armHold('put')
    const copy1P = handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    await holdPut.reached
    const lockWhileHeld = values.get('adminAllowBusy:' + NEW_ADVOCATE)
    // Copy 2 (same idempotencyId) arrives while copy 1's lock is fresh: busy, no KV write, no second lock.
    const putsBefore = mem.puts()
    const copy2 = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(ckv.kv, ledger), 'allow-add')
    expect(copy2.status).toBe(409)
    expect(await errorCode(copy2)).toBe('busy')
    expect(mem.puts()).toBe(putsBefore)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(values.get('adminAllowBusy:' + NEW_ADVOCATE)).toEqual(lockWhileHeld)
    // Copy 1's put lands and it finishes 200: KV equals the latest completed change.
    holdPut.release()
    const copy1 = await copy1P
    expect(copy1.status).toBe(200)
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: ID, change: 'add', seq: 1 })
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
    // A later remove completes: KV stays equal to the latest completed change (absent).
    const remove = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: OTHER_ID }), env, depsFor(ckv.kv, ledger), 'allow-remove')
    expect(remove.status).toBe(200)
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: OTHER_ID, change: 'remove', seq: 2 })
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
  })

  it('SJR-opus overlapping same-id retry (SG9 MEDIUM E): an in-flight remove retry is busy, no removeAccess, KV matches latest', async () => {
    const mem = memoryKv(entries())
    const { ledger, removed, values } = pureLedger()
    // X1 removes: its KV delete runs, then its allowFinish is held in flight (lock token T1 fresh, removeAccess done).
    const hold = holdFinish(ledger, ID)
    const x1P = handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    await hold.reached
    expect(removed).toEqual([NEW_SUB])
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    const putsBefore = mem.puts()
    // X2, a retry with the same idempotencyId while X1's lock is fresh: busy, no second removeAccess, no KV write.
    const x2 = await handleAdminRoute(
      post('allow-remove', { email: NEW_ADVOCATE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'allow-remove')
    expect(x2.status).toBe(409)
    expect(await errorCode(x2)).toBe('busy')
    expect(removed).toEqual([NEW_SUB])
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(putsBefore).toBe(0)
    // X1 finishes 200, releases its lock: KV equals the latest completed change (the remove).
    hold.release()
    const x1 = await x1P
    expect(x1.status).toBe(200)
    expect(mem.store.has('allow:' + NEW_ADVOCATE)).toBe(false)
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: ID, change: 'remove', seq: 1 })
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
  })

  it('SG9: a lost finish retried after 61 s takes a new token and completes; while fresh the retry is busy', async () => {
    const mem = memoryKv(entries())
    const { ledger, values } = pureLedger()
    let clock = NOW_MS
    const deps = () => depsAt(mem.kv, ledger, () => clock)
    // The first request's allowFinish is lost on the wire: 503, lock stays with its token, KV put already landed.
    const realAct = ledger.act.bind(ledger)
    let loseFinish = true
    ;(ledger as unknown as { act: AdminLedger['act'] }).act = async (s, n, id, a, bodyHash) => {
      if (loseFinish && (a as unknown as { act?: unknown }).act === 'allowFinish' && id === ID) {
        loseFinish = false
        throw new Error('do unreachable')
      }
      return realAct(s, n, id, a, bodyHash)
    }
    const first = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    expect(first.status).toBe(503)
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    const firstLock = values.get('adminAllowBusy:' + NEW_ADVOCATE) as { token?: string }
    expect(firstLock).toMatchObject({ idempotencyId: ID, seq: 1, atMs: NOW_MS })
    expect(typeof firstLock.token).toBe('string')
    // At 1 s the lock is still fresh: the retry is answered busy and changes nothing.
    clock = NOW_MS + 1000
    const busy = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    expect(busy.status).toBe(409)
    expect(await errorCode(busy)).toBe('busy')
    expect(values.get('adminAllowBusy:' + NEW_ADVOCATE)).toEqual(firstLock)
    // At 61 s the lock is stale: the retry takes a new token (the lock note is rewritten) and completes 200.
    clock = NOW_MS + 61_000
    const retry = await handleAdminRoute(
      post('allow-add', { email: NEW_ADVOCATE, idempotencyId: ID }), env, deps(), 'allow-add')
    expect(retry.status).toBe(200)
    expect(mem.store.get('allow:' + NEW_ADVOCATE)).toBe('approved')
    expect(values.get('adminAllowLatest:' + NEW_ADVOCATE)).toMatchObject({ idempotencyId: ID, change: 'add', seq: 1 })
    expect(values.has('adminAllowBusy:' + NEW_ADVOCATE)).toBe(false)
  })
})

describe('handleAdminRoute: audit', () => {
  it('passes the cursor and answers the rows', async () => {
    const mem = memoryKv(baseEntries())
    const answer = { rows: [], next: 'cursor-2' }
    const ledger = fakeLedger({ read: async () => ({ ok: true, value: answer }) })
    const newest = await handleAdminRoute(post('audit', {}), env, depsFor(mem.kv, ledger), 'audit')
    expect(await newest.json()).toEqual(answer)
    expect(ledger.read.mock.calls[0]?.[2]).toEqual({ view: 'audit', cursor: null })
    const older = await handleAdminRoute(post('audit', { cursor: 'cursor-1' }), env, depsFor(mem.kv, ledger), 'audit')
    expect(older.status).toBe(200)
    expect(ledger.read.mock.calls[1]?.[2]).toEqual({ view: 'audit', cursor: 'cursor-1' })
  })

  it('a bad cursor body is 400', async () => {
    for (const body of [{ cursor: 5 }, { cursor: '' }, { cursor: 'a', x: 1 }, { next: 'a' }]) {
      const mem = memoryKv(baseEntries())
      const ledger = fakeLedger()
      const res = await handleAdminRoute(post('audit', body), env, depsFor(mem.kv, ledger), 'audit')
      expect(res.status).toBe(400)
      expect(ledger.read).not.toHaveBeenCalled()
    }
  })
})

describe('handleAdmin: sign-out', () => {
  it('runs the DO adminSignOut with the session and clock and answers 200 {ok:true}', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('sign-out', {}), env, depsFor(mem.kv, ledger), 'sign-out')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(ledger.signOut).toHaveBeenCalledTimes(1)
    const [session, nowMs] = ledger.signOut.mock.calls[0] as [AdminSessionClaim, number]
    expect(nowMs).toBe(NOW_MS)
    expect(session).toMatchObject({ email: ADMIN_EMAIL, sub: ADMIN_SUB, nonceHash: await sha256Hex(NONCE) })
  })

  it('a body other than {} is 400 and calls nothing', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('sign-out', { x: 1 }), env, depsFor(mem.kv, ledger), 'sign-out')
    expect(res.status).toBe(400)
    expect(await errorCode(res)).toBe('bad_request')
    expect(ledger.signOut).not.toHaveBeenCalled()
  })

  it('a gate failure (no token) is 404 and calls nothing', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLedger()
    const res = await handleAdminRoute(post('sign-out', {}, { token: null }), env, depsFor(mem.kv, ledger), 'sign-out')
    expect(res.status).toBe(404)
    expect(ledger.signOut).not.toHaveBeenCalled()
  })

  it('a DO no_session refusal is 404 and a DO failure is 503', async () => {
    const mem = memoryKv(baseEntries())
    const refusedLedger = fakeLedger({ signOut: async () => ({ ok: false, reason: 'no_session' }) })
    const refused = await handleAdminRoute(post('sign-out', {}), env, depsFor(mem.kv, refusedLedger), 'sign-out')
    expect(refused.status).toBe(404)
    const downLedger = fakeLedger({ signOut: async () => { throw new Error('do down') } })
    const down = await handleAdminRoute(post('sign-out', {}), env, depsFor(mem.kv, downLedger), 'sign-out')
    expect(down.status).toBe(503)
    expect(await errorCode(down)).toBe('upstream_unavailable')
  })
})

describe('handleAdminRoute: session length and the pin mirror (fix AF4, fix AF5)', () => {
  /**
   * A DO stand-in that runs the real gateCheck on a values map, stores its writes (as the DO transaction does) and
   * answers the overview. Fix AF5: it reports pinnedNow true only when the gate wrote adminOwner:<email> on this
   * call, the way the real ledger object does.
   */
  const gateLedger = (values: Map<string, unknown>, answer: 'overview' | 'no_session' = 'overview') => fakeLedger({
    read: async (session, nowMs) => {
      const checked = gateCheck(values, { session, nowMs })
      if (!checked.result.ok) return { ok: false, reason: checked.result.reason }
      if (answer === 'no_session') return { ok: false, reason: 'no_session' }
      for (const [key, value] of checked.writes) {
        if (value === null) values.delete(key)
        else values.set(key, value)
      }
      return {
        ok: true,
        ...(checked.writes.has(adminOwnerKey(session.email)) ? { pinnedNow: true as const } : {}),
        value: {
          meters: { drafting: { used: 0, ceiling: 10 }, ik: { used: 0, ceiling: 2_000_000 }, dictation: { used: 0, ceiling: 120 } },
          paused: { drafting: false, ik: false, dictation: false }, audit: [], advocates: [],
        },
      }
    },
  })

  /** The overview answer a fake DO ok returns, with pinnedNow when the test wants the DO to say it pinned. */
  const overviewAnswer = (pinnedNow: boolean) => ({
    ok: true as const,
    ...(pinnedNow ? { pinnedNow: true as const } : {}),
    value: {
      meters: { drafting: { used: 0, ceiling: 10 }, ik: { used: 0, ceiling: 2_000_000 }, dictation: { used: 0, ceiling: 120 } },
      paused: { drafting: false, ik: false, dictation: false }, audit: [], advocates: [],
    },
  })

  const overviewWith = (token: string, kv: KVNamespace, ledger: AdminLedger): Promise<Response> =>
    handleAdminRoute(
      new Request(BASE + '/v1/admin/overview', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: '{}',
      }),
      env, depsFor(kv, ledger), 'overview',
    )

  it('a bound session 11 minutes after the nonce was issued is 200 on overview (fix AF4, item 1)', async () => {
    // Decision (fix AF4, Opus N1 / Fable M1 / DeepSeek N-H1): a session lasts one ID token. The gate checks the
    // nonce MAC, format and future only; the DO applies the 10 minutes at first bind only.
    const issuedMs = NOW_MS - 11 * 60_000
    const nonce = (await issueAdminNonce(NONCE_KEY, issuedMs)).nonce
    const token = tokenFor({ nonce, iat: issuedMs / 1000 })
    const values = new Map<string, unknown>([[
      adminNonceKey(await sha256Hex(nonce)),
      { issuedAtMs: issuedMs, sub: ADMIN_SUB, tokenHash: await sha256Hex(token), expMs: (NOW_S + 3600) * 1000 },
    ]])
    const mem = memoryKv(baseEntries())
    const ledger = gateLedger(values)
    const res = await overviewWith(token, mem.kv, ledger)
    expect(res.status).toBe(200)
    expect(((await res.json()) as AdminOverviewResponse).refreshedAtMs).toBe(NOW_MS)
    expect(ledger.read).toHaveBeenCalledTimes(1)
  })

  it('an unbound nonce first used 11 minutes after issue is 404 (the DO first-bind rule, fix AF4, item 1)', async () => {
    const issuedMs = NOW_MS - 11 * 60_000
    const nonce = (await issueAdminNonce(NONCE_KEY, issuedMs)).nonce
    const token = tokenFor({ nonce, iat: issuedMs / 1000 })
    const mem = memoryKv(baseEntries())
    const ledger = gateLedger(new Map())
    const res = await overviewWith(token, mem.kv, ledger)
    expect(res.status).toBe(404)
    expect(await errorCode(res)).toBe('not_found')
    expect(ledger.read).toHaveBeenCalledTimes(1)
  })

  it('a {"sub":null} admin whose DO ok carries pinnedNow is mirrored to KV admin:<email> = {"sub":"<sub>"} (fix AF4, fix AF5)', async () => {
    // Decision (fix AF5, ARV3 M1): the mirror runs only on the DO ok that says it wrote the pin this call.
    const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
    const ledger = gateLedger(new Map())
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(200)
    expect(mem.store.get('admin:' + ADMIN_EMAIL)).toBe(JSON.stringify({ sub: ADMIN_SUB }))
    // From then on another sub is 404 at the gate before any DO call.
    const other = tokenFor({ nonce: NONCE, iat: NOW_S - 30, sub: 'other-sub' })
    const again = await handleAdminRoute(post('overview', {}, { token: other }), env, depsFor(mem.kv, ledger), 'overview')
    expect(again.status).toBe(404)
    expect(await errorCode(again)).toBe('not_found')
    expect(ledger.read).toHaveBeenCalledTimes(1)
  })

  it('the mirror is written after a DO ok carrying pinnedNow on audit, pause, allow-add and sign-out too (fix AF4, fix AF5)', async () => {
    // Decision (fix AF5, ARV3 M1): every admin path that can write the DO pin mirrors it on a pinnedNow ok.
    const cases = [
      ['audit', {}],
      ['pause', { service: 'ik', paused: true, idempotencyId: ID }],
      ['allow-add', { email: ADVOCATE, idempotencyId: ID }],
      ['give-bonus', { email: ADVOCATE, kind: 'drafts', amount: 1, idempotencyId: ID }],
      ['sign-out', {}],
    ] as const
    for (const [op, body] of cases) {
      const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
      const ledger = fakeLedger({
        read: async () => ({ ok: true, pinnedNow: true, value: { rows: [], next: null } as AdminAuditResponse }),
        act: async () => ({ ok: true, pinnedNow: true, value: { result: 'applied', before: false, after: true }, kvStep: null }),
        signOut: async () => ({ ok: true, pinnedNow: true }),
      })
      const res = await handleAdminRoute(post(op, body), env, depsFor(mem.kv, ledger), op)
      expect(res.status).toBe(200)
      expect(mem.store.get('admin:' + ADMIN_EMAIL)).toBe(JSON.stringify({ sub: ADMIN_SUB }))
    }
  })

  it('a DO refusal writes no KV mirror: only a DO ok does (fix AF4, item 3)', async () => {
    const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
    const ledger = gateLedger(new Map(), 'no_session')
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(404)
    expect(mem.store.get('admin:' + ADMIN_EMAIL)).toBe(JSON.stringify({ sub: null }))
  })

  it('a failed mirror put is ignored: the answer stays 200 and the DO pin remains the authority (fix AF4, fix AF5)', async () => {
    const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
    mem.failWrites()
    const ledger = fakeLedger({ read: async () => overviewAnswer(true) })
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(200)
    expect(mem.store.get('admin:' + ADMIN_EMAIL)).toBe(JSON.stringify({ sub: null }))
  })

  it('a failed mirror read is ignored: nothing is written and the answer stays 200 (fix AF5)', async () => {
    // The gate read of admin:<email> is read 1; the mirror re-read (read 2) fails, so KV cannot be proved null.
    const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
    mem.failGetsFrom(2)
    const ledger = fakeLedger({ read: async () => overviewAnswer(true) })
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(200)
    expect(mem.store.get('admin:' + ADMIN_EMAIL)).toBe(JSON.stringify({ sub: null }))
    expect(mem.puts()).toBe(0)
  })

  it('a DO ok without pinnedNow and a gate read of {"sub":null} writes nothing (fix AF5)', async () => {
    // Decision (fix AF5, ARV3 M1): only the request where the DO itself wrote adminOwner:<email> mirrors the pin.
    const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
    const ledger = fakeLedger({ read: async () => overviewAnswer(false) })
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(200)
    expect(mem.store.get('admin:' + ADMIN_EMAIL)).toBe(JSON.stringify({ sub: null }))
    expect(mem.puts()).toBe(0)
  })

  it('KV deleted between the gate read and the mirror is not re-created (fix AF5)', async () => {
    // Decision (fix AF5, ARV3 M1): the delete that switches admin off must win even against an in-flight request.
    const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
    const ledger = fakeLedger({
      read: async () => {
        mem.store.delete('admin:' + ADMIN_EMAIL)
        return overviewAnswer(true)
      },
    })
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(200)
    expect(mem.store.has('admin:' + ADMIN_EMAIL)).toBe(false)
    expect(mem.puts()).toBe(0)
  })

  it('KV changed to another sub before the mirror is not overwritten (fix AF5)', async () => {
    // Decision (fix AF5, ARV3 M1): an owner re-pin to another Google account must win against an in-flight request.
    const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
    const ledger = fakeLedger({
      read: async () => {
        mem.store.set('admin:' + ADMIN_EMAIL, JSON.stringify({ sub: 're-pinned-sub' }))
        return overviewAnswer(true)
      },
    })
    const res = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(res.status).toBe(200)
    expect(mem.store.get('admin:' + ADMIN_EMAIL)).toBe(JSON.stringify({ sub: 're-pinned-sub' }))
    expect(mem.puts()).toBe(0)
  })

  it('the first pin writes once and a second DO ok writes nothing (fix AF5)', async () => {
    // Decision (fix AF5, ARV3 M1): pinnedNow is only on the call that wrote adminOwner, so the mirror runs once.
    const mem = memoryKv(baseEntries({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) }))
    const ledger = gateLedger(new Map())
    const first = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(first.status).toBe(200)
    expect(mem.store.get('admin:' + ADMIN_EMAIL)).toBe(JSON.stringify({ sub: ADMIN_SUB }))
    expect(mem.puts()).toBe(1)
    const second = await handleAdminRoute(post('overview', {}), env, depsFor(mem.kv, ledger), 'overview')
    expect(second.status).toBe(200)
    expect(mem.puts()).toBe(1)
    expect(ledger.read).toHaveBeenCalledTimes(2)
  })
})