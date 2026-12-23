// Reference papers switch and the allow list, piece S-9: POST /v1/admin/set-reference-papers through v1's gate
// (routes/admin.ts → routes/adminLater.ts) with the ledger replaced by a fake. Switching on is refused for an address
// that is not on the allow list, as set-note refuses it (400 bad_request, nothing reaches the ledger). Switching off
// always goes through, so an old switch can be cleared.
import { describe, expect, it, vi, beforeAll } from 'vitest'
import type { AdminActResponse } from '@arzi/core/apiAdmin'
import type { PapersSwitch } from '@arzi/core/apiAdminLater'
import type { Env } from './env'
import type { AllowList } from './signatures'
import type { AdminRouteDeps, AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterAct, AdminLaterLedger } from './signaturesAdminLater'
import { issueAdminNonce } from './admin/adminNonce'
import { handleAdminRoute, MESSAGES } from './routes/admin'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const CLIENT_ID = 'admin-client-1.apps.example'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const ADMIN_SUB = 'admin-sub-1'
const ADVOCATE = 'advocate@example.com'
const ADVOCATE_SUB = 'sub-1'
const STRANGER = 'stranger' + '@' + 'example.com'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW_S = NOW_MS / 1000
const ISSUED_MS = NOW_MS - 60_000
const NONCE_KEY = 'fake-secret-1'
const ID = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'

const limitsJson = JSON.stringify({
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000, dictationSecondsPerDayPerAccount: 120, dictationSecondsPerDayTotal: 1200,
})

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

// The advocate is on the allow list and bound to an account. The stranger has a bound account but is not on the
// allow list (its allow: entry was removed), so only the allow-list check can refuse it.
const baseEntries = (over: Record<string, string> = {}): Record<string, string> => ({
  ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }),
  ['allow:' + ADVOCATE]: 'approved',
  ['bind:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }),
  ['bind:' + STRANGER]: JSON.stringify({ sub: 'sub-2' }),
  ...over,
})

const respond = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

const APPLIED = (on: boolean): AdminActResponse<PapersSwitch> =>
  ({ result: 'applied', before: { on: !on }, after: { on } })

function fakeLaterLedger(): AdminLaterLedger & { act: ReturnType<typeof vi.fn> } {
  const okAct = vi.fn(async (_session: AdminSessionClaim, _nowMs: number, _id: string, act: AdminLaterAct) => ({
    ok: true as const, value: APPLIED(act.act === 'setPapers' ? act.on : false), kvStep: null,
  }))
  return {
    read: vi.fn(),
    act: okAct,
    noteOutcome: vi.fn(async () => undefined),
    getMeAdmin: vi.fn(),
  } as unknown as AdminLaterLedger & { act: ReturnType<typeof vi.fn> }
}

function depsFor(kv: KVNamespace, laterLedger: AdminLaterLedger | null): AdminRouteDeps & {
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
    laterLedger,
  }
  return base as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null }
}

function post(path: string, body: unknown): Request {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json', Origin: ORIGIN, Authorization: 'Bearer ' + ADMIN_TOKEN,
  }
  return new Request(BASE + '/v1/admin/' + path, { method: 'POST', headers, body: JSON.stringify(body) })
}

async function errorOf(res: Response): Promise<{ code: string; message: string }> {
  return ((await res.json()) as { error: { code: string; message: string } }).error
}

const setPapers = (email: string, on: boolean) => post('set-reference-papers', { email, on, idempotencyId: ID })

describe('set-reference-papers: switching on needs an address on the allow list', () => {
  it('refused on for an address that is not on the allow list: 400 bad_request, nothing reaches the ledger', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger()
    const res = await handleAdminRoute(setPapers(STRANGER, true), env, depsFor(mem.kv, ledger), 'set-reference-papers')
    expect(res.status).toBe(400)
    expect(await errorOf(res)).toEqual({ code: 'bad_request', message: MESSAGES.badRequest })
    expect(ledger.act).not.toHaveBeenCalled()
  })

  it('allowed off for an address that is not on the allow list, so an old switch can be cleared', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger()
    const res = await handleAdminRoute(setPapers(STRANGER, false), env, depsFor(mem.kv, ledger), 'set-reference-papers')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(APPLIED(false))
    expect(ledger.act).toHaveBeenCalledTimes(1)
    expect(ledger.act.mock.calls[0]?.[3]).toEqual({ act: 'setPapers', email: STRANGER, account: 'sub-2', on: false })
  })

  it('allowed on for an address on the allow list', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger()
    const res = await handleAdminRoute(setPapers(ADVOCATE, true), env, depsFor(mem.kv, ledger), 'set-reference-papers')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(APPLIED(true))
    expect(ledger.act).toHaveBeenCalledTimes(1)
    expect(ledger.act.mock.calls[0]?.[3]).toEqual({ act: 'setPapers', email: ADVOCATE, account: ADVOCATE_SUB, on: true })
  })

  it('an address in other letter case is the listed address, and one with spaces is refused as a bad request', async () => {
    const mem = memoryKv(baseEntries())
    const listedCase = fakeLaterLedger()
    const accepted = await handleAdminRoute(
      setPapers('ADVOCATE@Example.com', true), env, depsFor(mem.kv, listedCase), 'set-reference-papers',
    )
    expect(accepted.status).toBe(200)
    expect(listedCase.act).toHaveBeenCalledTimes(1)

    const strangerCase = fakeLaterLedger()
    const refusedCase = await handleAdminRoute(
      setPapers('Stranger' + '@' + 'Example.com', true), env, depsFor(mem.kv, strangerCase), 'set-reference-papers',
    )
    expect(refusedCase.status).toBe(400)
    expect((await errorOf(refusedCase)).code).toBe('bad_request')
    expect(strangerCase.act).not.toHaveBeenCalled()

    const spaced = fakeLaterLedger()
    const refusedSpaces = await handleAdminRoute(
      setPapers(' ' + ADVOCATE + ' ', true), env, depsFor(mem.kv, spaced), 'set-reference-papers',
    )
    expect(refusedSpaces.status).toBe(400)
    expect((await errorOf(refusedSpaces)).code).toBe('bad_request')
    expect(spaced.act).not.toHaveBeenCalled()
  })
})
