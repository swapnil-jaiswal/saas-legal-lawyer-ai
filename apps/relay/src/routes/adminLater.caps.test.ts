// PLAN3 piece B5: the ADMIN_CAPS_PATHS dispatch in routes/adminLater.ts. Each path answers 400 bad_request on a
// damaged body and on an email not on the allow list; a well-shaped renew-period reaches the ledger's act.
import { describe, expect, it, vi } from 'vitest'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger, AdminLaterAct } from '../signaturesAdminLater'
import { handleAdminLater, parseCapsBody } from './adminLater'

const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const ADVOCATE = 'advocate@example.com'
const ADVOCATE_SUB = 'sub-1'
const STRANGER = 'stranger' + '@' + 'example.com'
const ID = '0f0e0d0c-0b0a-4908-8706-050403020100'

const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW_MS / 1000), expMs: NOW_MS + 3_600_000, issuedAtMs: NOW_MS, pinSub: false,
}

const LIMITS = JSON.stringify({
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
})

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
  return fake as unknown as KVNamespace
}

const respond = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

function depsWith(options: { act?: AdminLaterLedger['act']; read?: AdminLaterLedger['read'] } = {}) {
  const kv = memoryKv({
    ['allow:' + ADVOCATE]: 'approved',
    ['bind:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }),
  })
  const laterLedger = {
    read: vi.fn(options.read ?? (async () => ({ ok: true, value: { rows: [] } }))),
    act: vi.fn(options.act ?? (async () => ({ ok: true, value: { result: 'applied', before: null, after: null }, kvStep: null }))),
    noteOutcome: vi.fn(), getMeAdmin: vi.fn(),
  } as unknown as AdminLaterLedger
  const deps = {
    respond, kv, laterLedger,
    auth: { nowMs: () => NOW_MS, sha256Hex: async () => 'hash-1' },
  } as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null }
  return { deps, laterLedger }
}

const env = { LIMITS_JSON: LIMITS } as never
const req = (path: string) => new Request('https://relay.example/v1/admin/' + path, { method: 'POST', body: '{}' })

const VALID: [string, Record<string, unknown>][] = [
  ['renew-period', { idempotencyId: ID, email: ADVOCATE, seenN: 1 }],
  ['set-advocate-plan', { idempotencyId: ID, email: ADVOCATE, change: { drafts: 12 } }],
  ['period-history', { email: ADVOCATE }],
  ['more-requests', {}],
  ['close-request', { idempotencyId: ID, email: ADVOCATE }],
  ['reset-counter', { idempotencyId: ID, email: ADVOCATE, counter: 'hour_dollars' }],
]

const DAMAGED: [string, unknown][] = [
  ['renew-period', { idempotencyId: 'a:b', email: ADVOCATE }],
  ['renew-period', { idempotencyId: 'r1', email: ADVOCATE }],
  ['set-advocate-plan', { idempotencyId: 'a:b', email: ADVOCATE, change: { drafts: 12 } }],
  ['close-request', { idempotencyId: 'r1', email: ADVOCATE }],
  ['reset-counter', { idempotencyId: 'a:b', email: ADVOCATE, counter: 'hour_dollars' }],
  ['renew-period', { idempotencyId: ID, email: ADVOCATE, plan: { drafts: -1 } }],
  ['renew-period', { idempotencyId: ID, email: ADVOCATE, extra: 1 }],
  ['renew-period', { idempotencyId: ID, email: ADVOCATE }],
  ['renew-period', { idempotencyId: ID, email: ADVOCATE, seenN: -1 }],
  ['renew-period', { idempotencyId: ID, email: ADVOCATE, seenN: 1.5 }],
  ['set-advocate-plan', { idempotencyId: ID, email: ADVOCATE, change: { nope: 1 } }],
  ['set-advocate-plan', { idempotencyId: ID, email: ADVOCATE, change: 'x' }],
  ['period-history', { email: 'not an email' }],
  ['period-history', []],
  ['more-requests', { email: ADVOCATE }],
  ['close-request', { email: ADVOCATE }],
  ['close-request', { idempotencyId: '', email: ADVOCATE }],
  ['reset-counter', { idempotencyId: ID, email: ADVOCATE, counter: 'period_dollars' }],
  ['reset-counter', { idempotencyId: ID, email: ADVOCATE, counter: 'hour_dollars', extra: 1 }],
]

describe('parseCapsBody', () => {
  it('accepts each valid shape and lowercases the email', () => {
    for (const [path, body] of VALID) {
      const parsed = parseCapsBody(path as never, { ...body, ...(path === 'more-requests' ? {} : { email: ADVOCATE.toUpperCase() }) })
      expect(parsed, path).not.toBeNull()
      if (parsed !== null && 'email' in parsed) expect(parsed.email).toBe(ADVOCATE)
    }
  })

  it('refuses a damaged body for each path', () => {
    for (const [path, body] of DAMAGED) {
      expect(parseCapsBody(path as never, body), JSON.stringify(body)).toBeNull()
    }
  })
})

describe('handleAdminLater: ADMIN_CAPS_PATHS', () => {
  it('each path answers 400 bad_request on a damaged body and touches no ledger', async () => {
    for (const [path, body] of DAMAGED) {
      const { deps, laterLedger } = depsWith()
      const res = await handleAdminLater(req(path), env, deps, path as never, session, body)
      expect(res.status, path + ' ' + JSON.stringify(body)).toBe(400)
      expect(await res.json()).toMatchObject({ error: { code: 'bad_request' } })
      expect(laterLedger.act, path).not.toHaveBeenCalled()
      expect(laterLedger.read, path).not.toHaveBeenCalled()
    }
  })

  it('an email not on the allow list answers 400 and touches no ledger', async () => {
    const { deps, laterLedger } = depsWith()
    const res = await handleAdminLater(req('period-history'), env, deps, 'period-history', session, { email: STRANGER })
    expect(res.status).toBe(400)
    expect(laterLedger.read).not.toHaveBeenCalled()
  })

  it('a removed advocate close-request is applied, admin-authorised and logged through the ledger act', async () => {
    const kv = memoryKv({ ['bind:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }) })
    const laterLedger = {
      read: vi.fn(),
      act: vi.fn(async () => ({ ok: true, value: { result: 'applied', before: 'open', after: 'done' }, kvStep: null })),
      noteOutcome: vi.fn(), getMeAdmin: vi.fn(),
    } as unknown as AdminLaterLedger
    const deps = { respond, kv, laterLedger, auth: { nowMs: () => NOW_MS, sha256Hex: async () => 'hash-1' } } as unknown as
      AdminRouteDeps & { laterLedger: AdminLaterLedger | null }
    const body = { idempotencyId: ID, email: ADVOCATE }
    const res = await handleAdminLater(req('close-request'), env, deps, 'close-request', session, body)
    expect(res.status).toBe(200)
    expect(laterLedger.act).toHaveBeenCalledTimes(1)
    expect(laterLedger.act).toHaveBeenCalledWith(session, NOW_MS, ID, {
      act: 'closeRequest', email: ADVOCATE, account: ADVOCATE_SUB,
    }, expect.any(String))
    // Another caps act of a removed advocate is still refused before the ledger.
    const reset = await handleAdminLater(req('reset-counter'), env, deps, 'reset-counter', session,
      { idempotencyId: ID, email: ADVOCATE, counter: 'hour_dollars' })
    expect(reset.status).toBe(400)
    expect(laterLedger.act).toHaveBeenCalledTimes(1)
  })

  it('a well-shaped renew-period calls the ledger act and answers its value', async () => {
    const answer = { ok: true, value: { result: 'applied', before: null, after: { n: 1 } }, kvStep: null }
    const { deps, laterLedger } = depsWith({ act: (async () => answer) as unknown as AdminLaterLedger['act'] })
    const res = await handleAdminLater(req('renew-period'), env, deps, 'renew-period', session,
      { idempotencyId: ID, email: ADVOCATE, seenN: 0, plan: { drafts: 12 } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(answer.value)
    const call = (laterLedger.act as ReturnType<typeof vi.fn>).mock.calls[0] as
      [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(call[2]).toBe(ID)
    expect(call[3]).toMatchObject({
      act: 'renewPeriod', advocate: { email: ADVOCATE, account: ADVOCATE_SUB }, seenN: 0, plan: { drafts: 12 },
    })
  })
})
