// S-3 RELAY ROUTES: the admin path's body and the field of /v1/me. Every it.fails case waits for its piece, which takes each `.fails` away
// (docs/REFERENCE_PAPERS.md, part S).
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { RouterDeps, UsageLedger } from './signatures'
import type { AdminRouteDeps, AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterLedger, AdminLaterResults } from './signaturesAdminLater'
import { adminOperation } from './routes/admin'
import { handleAdminLater, parseLaterBody } from './routes/adminLater'
import { handleRequest } from './router'

const later = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('./ledgerAdminLater', () => ({ createAdminLaterLedger: () => later.current }))
afterEach(() => { later.current = null })

const PATH = 'set-reference-papers' as const
const ID = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const EMAIL = 'advocate@example.com'
const NEW = 'unbound' + '@' + 'example.com'
const NOW = new Date('2030-01-15T12:00:00Z')
const env: Env = {
  ARZI_KV: {} as KVNamespace, USAGE_LEDGER: {} as DurableObjectNamespace, GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: 'https://app.example', RELEASE_VERSION: '0.1.0-test',
  LIMITS_JSON: JSON.stringify({ draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
    followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000, ikSpendCapMicroUsdTotal: 10_000_000 }),
}
const adminOn: Env = { ...env, ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example', ADMIN_NONCE_SECRET: 'fake-secret-1' }

// ---- the admin path, after the gate that every later path shares
const session: AdminSessionClaim = { email: 'admin' + '@' + 'example.com', sub: 'sub-admin', nonceHash: 'n', tokenHash: 't',
  iatSec: NOW.getTime() / 1000, expMs: NOW.getTime() + 3_600_000, issuedAtMs: NOW.getTime(), pinSub: false }
const kv = { get: async (key: string) => (key === `bind:${EMAIL}` ? JSON.stringify({ sub: 'sub-1' }) : key.startsWith('allow:') ? 'approved' : null) }
const change = async (body: Record<string, unknown>, act: AdminLaterLedger['act']) => {
  const deps = { kv, laterLedger: { act }, auth: { nowMs: () => NOW.getTime(), sha256Hex: async () => 'hash' },
    respond: (status: number, value: unknown) => new Response(JSON.stringify(value), { status }) }
  const res = await handleAdminLater(new Request('https://relay.example/x'), adminOn,
    deps as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger }, PATH, session, body)
  return { status: res.status, body: await res.json() as unknown }
}

describe('POST /v1/admin/set-reference-papers', () => {
  it.fails('is a known path with an exact body', () => {
    expect(adminOperation(`/v1/admin/${PATH}`)).toBe(PATH)
    expect(parseLaterBody(PATH, { email: 'ADVOCATE@example.com', on: true, idempotencyId: ID }))
      .toEqual({ path: PATH, email: EMAIL, on: true, idempotencyId: ID })
    for (const bad of [{ email: EMAIL, on: 'true', idempotencyId: ID }, { email: EMAIL, on: true }, { on: true, idempotencyId: ID },
      { email: EMAIL, on: true, idempotencyId: 'x' }, { email: EMAIL, on: true, idempotencyId: ID, extra: 1 }]) {
      expect(parseLaterBody(PATH, bad)).toBeNull()
    }
  })

  it.fails('hands the account to the ledger and gives its answer back', async () => {
    const value = { result: 'applied' as const, before: { on: false }, after: { on: true } }
    const act = vi.fn<AdminLaterLedger['act']>(async () => ({ ok: true, value, kvStep: null }))
    expect(await change({ email: EMAIL, on: true, idempotencyId: ID }, act)).toEqual({ status: 200, body: value })
    expect(act.mock.calls[0]?.[3]).toEqual({ act: 'setPapers', email: EMAIL, account: 'sub-1', on: true })
  })

  it('an advocate who never signed in is a bad request and nothing reaches the ledger', async () => {
    const act = vi.fn<AdminLaterLedger['act']>()
    expect(await change({ email: NEW, on: true, idempotencyId: ID }, act)).toMatchObject({ status: 400 })
    expect(act).not.toHaveBeenCalled()
  })
})

// ---- /v1/me
const record: UsageRecord = { month: '2030-01', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 }
const deps: RouterDeps = {
  verify: async () => ({ ok: true, identity: { email: EMAIL, sub: 'sub-1' } }), fetchJwks: async () => [],
  allowList: { isAllowed: async () => true }, ledger: { getUsage: async () => record } as unknown as UsageLedger, now: () => NOW,
}
type Me = AdminLaterResults['getMeAdmin']
const base: Me = { bonus: { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }, announcement: null }
const me = async (use: Env, answer: () => Promise<Me>) => {
  later.current = { getMeAdmin: answer, noteOutcome: async () => undefined }
  const res = await handleRequest(new Request('https://relay.example/v1/me', { headers: { Origin: 'https://app.example', Authorization: 'Bearer t' } }), use, deps)
  expect(res.status).toBe(200)
  return await res.json() as Record<string, unknown>
}

describe('/v1/me', () => {
  it.fails('says true while the switch is on', async () => {
    expect((await me(adminOn, async () => ({ ...base, referencePapers: true }))).referencePapers).toBe(true)
  })

  it('has no such field while it is off, damaged, unreadable or the admin is off', async () => {
    expect(await me(adminOn, async () => base)).not.toHaveProperty('referencePapers')
    expect(await me(adminOn, async () => ({ ...base, referencePapers: 'yes' }) as unknown as Me)).not.toHaveProperty('referencePapers')
    expect(await me(adminOn, async () => { throw new Error('down') })).not.toHaveProperty('referencePapers')
    expect(await me(env, async () => ({ ...base, referencePapers: true }))).not.toHaveProperty('referencePapers')
  })
})
