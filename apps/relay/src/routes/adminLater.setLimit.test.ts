// Admin page shared limits, piece S6: POST /v1/admin/set-limit through v1's gate (routes/admin.ts → routes/adminLater.ts)
// with the DO client replaced by a fake. The route's own work is what is tested here: the gate (every failure 404),
// the body checks (exact keys, value null or a non-negative safe integer, aboveOwnerAmount only true and only for ik),
// the act handed to the ledger and its body hash, and the three refusal texts (plain English, no numbers).
import { describe, expect, it, vi, beforeAll } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { AdminLaterPath } from '@arzi/core/apiAdminLater'
import type { AdminSetLimitResponse } from '@arzi/core/apiAdminLimits'
import type { Env } from '../env'
import type { AllowList } from '../signatures'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterAct, AdminLaterLedger } from '../signaturesAdminLater'
import { issueAdminNonce } from '../admin/adminNonce'
import { adminOperation, handleAdminRoute } from './admin'
import { REFUSAL } from './admin'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const CLIENT_ID = 'admin-client-1.apps.example'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const ADMIN_SUB = 'admin-sub-1'
const ADVOCATE = 'advocate@example.com'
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
  ['bind:' + ADVOCATE]: JSON.stringify({ sub: 'sub-1' }),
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

const APPLIED: AdminSetLimitResponse = {
  result: 'applied', before: { value: 20_000_000, stored: false }, after: { value: 5_000_000, stored: true },
}

function fakeLaterLedger(o: { act?: AdminLaterLedger['act'] } = {}): LaterFake {
  const okAct = (async () => ({ ok: true, value: APPLIED, kvStep: null })) as unknown as AdminLaterLedger['act']
  return {
    read: vi.fn(),
    act: vi.fn(o.act ?? okAct),
    noteOutcome: vi.fn(async () => undefined),
    getMeAdmin: vi.fn(),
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

const setLimit = (body: unknown) => post('set-limit', body)

describe('set-limit: the gate first', () => {
  it('admin off (either secret missing): 404 not_found and the ledger is not touched', async () => {
    for (const off of [{ ...env, ADMIN_GOOGLE_CLIENT_ID: undefined }, { ...env, ADMIN_NONCE_SECRET: undefined }]) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(
        setLimit({ limit: 'drafting', value: 5_000_000, idempotencyId: ID }), off,
        depsFor(memoryKv(baseEntries()).kv, ledger), 'set-limit',
      )
      expect(res.status).toBe(404)
      expect((await errorOf(res)).code).toBe('not_found')
      expect(ledger.act).not.toHaveBeenCalled()
    }
  })

  it('no token, unlisted origin or no later ledger: 404 and no ledger call', async () => {
    const mem = memoryKv(baseEntries())
    const cases: [Request, AdminLaterLedger | null][] = [
      [post('set-limit', { limit: 'drafting', value: 1, idempotencyId: ID }, { token: null }), fakeLaterLedger()],
      [post('set-limit', { limit: 'drafting', value: 1, idempotencyId: ID }, { origin: 'https://evil.example' }), fakeLaterLedger()],
      [setLimit({ limit: 'drafting', value: 1, idempotencyId: ID }), null],
    ]
    for (const [req, ledger] of cases) {
      const res = await handleAdminRoute(req, env, depsFor(mem.kv, ledger), 'set-limit')
      expect(res.status).toBe(404)
      expect((await errorOf(res)).code).toBe('not_found')
      if (ledger !== null) expect((ledger as LaterFake).act).not.toHaveBeenCalled()
    }
  })

  it('adminOperation recognises set-limit and nothing near it', () => {
    expect(adminOperation('/v1/admin/set-limit')).toBe('set-limit')
    expect(adminOperation('/v1/admin/set-limit/')).toBeNull()
    expect(adminOperation('/v1/admin/set-limits')).toBeNull()
  })
})

describe('set-limit: body checks', () => {
  it('each bad body is 400 bad_request and touches no ledger', async () => {
    const mem = memoryKv(baseEntries())
    const bad: unknown[] = [
      { limit: 'drafting', value: 5_000_000 },                                         // no idempotencyId
      { limit: 'drafting', value: 5_000_000, idempotencyId: 'nope' },                  // not a UUID
      { limit: 'drafting', value: 5_000_000, idempotencyId: ID, extra: 1 },            // extra key
      { limit: 'other', value: 5_000_000, idempotencyId: ID },                         // unknown limit
      { limit: 'drafting', value: -1, idempotencyId: ID },                             // negative
      { limit: 'drafting', value: 1.5, idempotencyId: ID },                            // not an integer
      { limit: 'drafting', value: '5', idempotencyId: ID },                            // string
      { limit: 'drafting', value: true, idempotencyId: ID },                           // boolean
      { limit: 'drafting', value: Number.MAX_SAFE_INTEGER + 1, idempotencyId: ID },    // not safe
      { limit: 'drafting', value: 5, idempotencyId: ID, aboveOwnerAmount: false },     // not true
      { limit: 'drafting', value: 5, idempotencyId: ID, aboveOwnerAmount: true },      // only ik
      { limit: 'dictation', value: 600, idempotencyId: ID, aboveOwnerAmount: true },   // only ik
      { limit: 'ik', value: 5, idempotencyId: ID, aboveOwnerAmount: 'true' },          // not true
      { value: 5, idempotencyId: ID },                                                 // no limit
      { limit: 'ik', idempotencyId: ID },                                              // no value
    ]
    for (const body of bad) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(setLimit(body), env, depsFor(mem.kv, ledger), 'set-limit')
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect((await errorOf(res)).code).toBe('bad_request')
      expect(ledger.act, JSON.stringify(body)).not.toHaveBeenCalled()
    }
  })

  it('a dictation value of 0 is a well-formed body; the ledger refuses it', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger({ act: async () => ({ ok: false, reason: 'bad_request' }) })
    const res = await handleAdminRoute(
      setLimit({ limit: 'dictation', value: 0, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-limit',
    )
    expect(res.status).toBe(400)
    expect(ledger.act).toHaveBeenCalledTimes(1)
  })
})

describe('set-limit: the act handed to the ledger', () => {
  it('drafting: exact act with limitsAt and the v1 body hash', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger()
    const body = { limit: 'drafting', value: 5_000_000, idempotencyId: ID }
    const res = await handleAdminRoute(setLimit(body), env, depsFor(mem.kv, ledger), 'set-limit')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(APPLIED)
    expect(ledger.act).toHaveBeenCalledTimes(1)
    const [session, nowMs, idempotencyId, act, hash] = ledger.act.mock.calls[0] as
      [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(session.sub).toBe(ADMIN_SUB)
    expect(session.email).toBe(ADMIN_EMAIL)
    expect(nowMs).toBe(NOW_MS)
    expect(idempotencyId).toBe(ID)
    expect(act).toEqual({
      act: 'setSharedLimit', limit: 'drafting', value: 5_000_000, aboveOwnerAmount: false,
      month: '2030-01', day: '2030-01-15', limits: parsedLimits, dictationLimits,
    })
    expect(hash).toBe(await sha256Hex('set-limit\n{"limit":"drafting","value":5000000}'))
  })

  it('null value (back to the default), dictation seconds, and ik above the owner amount', async () => {
    const mem = memoryKv(baseEntries())
    const cases: [{ limit: string; value: number | null; idempotencyId: string } | Record<string, unknown>,
      { limit: string; value: number | null; aboveOwnerAmount: boolean; canonical: string }][] = [
      [{ limit: 'ik', value: null, idempotencyId: ID },
        { limit: 'ik', value: null, aboveOwnerAmount: false, canonical: '{"limit":"ik","value":null}' }],
      [{ limit: 'dictation', value: 900, idempotencyId: ID },
        { limit: 'dictation', value: 900, aboveOwnerAmount: false, canonical: '{"limit":"dictation","value":900}' }],
      [{ limit: 'ik', value: 60_000_000, idempotencyId: ID, aboveOwnerAmount: true },
        {
          limit: 'ik', value: 60_000_000, aboveOwnerAmount: true,
          canonical: '{"aboveOwnerAmount":true,"limit":"ik","value":60000000}',
        }],
    ]
    for (const [body, expected] of cases) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(setLimit({ idempotencyId: ID, ...body }), env, depsFor(mem.kv, ledger), 'set-limit')
      expect(res.status, JSON.stringify(body)).toBe(200)
      const [, , , act, hash] = ledger.act.mock.calls[0] as [AdminSessionClaim, number, string, AdminLaterAct, string]
      expect(act).toEqual({
        act: 'setSharedLimit', limit: expected.limit, value: expected.value, aboveOwnerAmount: expected.aboveOwnerAmount,
        month: '2030-01', day: '2030-01-15', limits: parsedLimits, dictationLimits,
      })
      expect(hash).toBe(await sha256Hex('set-limit\n' + expected.canonical))
    }
  })

  it('a repeat answer (result repeat) is passed through unchanged', async () => {
    const mem = memoryKv(baseEntries())
    const repeat: AdminSetLimitResponse = { result: 'repeat', before: { value: 20_000_000, stored: false }, after: { value: 5_000_000, stored: true } }
    const ledger = fakeLaterLedger({
      act: async () => ({ ok: true, value: repeat as unknown as never, kvStep: null }),
    })
    const res = await handleAdminRoute(setLimit({ limit: 'drafting', value: 5_000_000, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-limit')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(repeat)
  })

  it('a rejected ledger is 503 upstream_unavailable and nothing is answered', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger({ act: async () => { throw new Error('do down') } })
    const res = await handleAdminRoute(setLimit({ limit: 'drafting', value: 5_000_000, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-limit')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({
      error: { code: 'upstream_unavailable', message: 'A service the relay needs could not be reached.' },
    })
    expect(ledger.act).toHaveBeenCalledTimes(1)
  })
})

describe('set-limit: the three refusal texts', () => {
  it('below used and above max are 409 bonus_cap_reached; confirm_needed is 400 bad_request; each has its own text', async () => {
    const mem = memoryKv(baseEntries())
    const expected = {
      limit_below_used: [409, 'bonus_cap_reached'],
      limit_above_max: [409, 'bonus_cap_reached'],
      confirm_needed: [400, 'bad_request'],
    } as const
    const messages = new Set<string>()
    for (const reason of Object.keys(expected) as (keyof typeof expected)[]) {
      const ledger = fakeLaterLedger({ act: async () => ({ ok: false, reason }) })
      const res = await handleAdminRoute(
        setLimit({ limit: 'drafting', value: 5_000_000, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-limit',
      )
      expect(res.status, reason).toBe(expected[reason][0])
      const error = await errorOf(res)
      expect(error.code, reason).toBe(expected[reason][1])
      // Plain English without numbers: the site shows its own text with the numbers.
      expect(error.message, reason).not.toMatch(/\d/)
      expect(error.message, reason).not.toMatch(/LIMITS_JSON|Claude|Anthropic|OpenAI|Gemini|DeepSeek/i)
      expect(error.message.length, reason).toBeGreaterThan(10)
      expect(REFUSAL[reason][1]).toBe(error.message)
      messages.add(error.message)
    }
    expect(messages.size).toBe(3)
  })

  it('the other v1 refusals still map as before', async () => {
    const mem = memoryKv(baseEntries())
    const cases = [
      ['rate_limited', 429, 'rate_limited'], ['no_session', 404, 'not_found'], ['bad_request', 400, 'bad_request'],
    ] as const
    for (const [reason, status, code] of cases) {
      const ledger = fakeLaterLedger({ act: async () => ({ ok: false, reason }) })
      const res = await handleAdminRoute(
        setLimit({ limit: 'drafting', value: 5_000_000, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-limit',
      )
      expect(res.status, reason).toBe(status)
      expect((await errorOf(res)).code, reason).toBe(code)
    }
  })

  it('every AdminLaterPath is now in LATER_PATHS, set-limit included', () => {
    const paths: AdminLaterPath[] = ['refusals', 'errors', 'set-override', 'announce', 'set-limit']
    for (const path of paths) expect(adminOperation('/v1/admin/' + path)).toBe(path)
  })
})
