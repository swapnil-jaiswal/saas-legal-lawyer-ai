// PLAN3 3a, piece A7: the 'spend' read path of routes/adminLater.ts. The v1 gate (routes/admin.ts) runs before this
// file and is not part of this piece, so these tests call handleAdminLater with a checked session, as routes/admin.ts
// does.
import { describe, expect, it, vi } from 'vitest'
import type { AdminSpendResponse } from '@arzi/core/period'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger, AdminLaterRead } from '../signaturesAdminLater'
import { handleAdminLater, parseLaterBody } from './adminLater'

const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const MONTH = '2030-01'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const ADVOCATE = 'advocate@example.com'
const ADVOCATE_SUB = 'sub-1'
const UNBOUND = 'unbound' + '@' + 'example.com'

const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW_MS / 1000), expMs: NOW_MS + 3_600_000, issuedAtMs: NOW_MS, pinSub: false,
}

const SPEND: AdminSpendResponse = {
  month: MONTH, fromMs: null,
  byAdvocate: [
    { email: ADVOCATE, calls: 2, microUsd: 600, ikMicroUsd: 0 },
    { email: UNBOUND, calls: 0, microUsd: 0, ikMicroUsd: 0 },
  ],
  byPaper: [], unreadable: { emails: [], split: false }, notSplitMicroUsd: 600, days: [],
  periods: [
    { email: ADVOCATE, period: null, outsideMicroUsd: 600, averagePerDraftMicroUsd: null,
      draftsPer25: { tooEarly: true, drafts: 0 }, daysSince: 14, papers: [] },
    { email: UNBOUND, period: null, outsideMicroUsd: 0, averagePerDraftMicroUsd: null,
      draftsPer25: { tooEarly: true, drafts: 0 }, daysSince: 14, papers: [] },
  ],
}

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

function depsWith(read: AdminLaterLedger['read']) {
  const kv = memoryKv({
    ['allow:' + ADVOCATE]: 'approved',
    ['bind:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }),
    ['allow:' + UNBOUND]: 'approved',
  })
  const laterLedger = {
    read: vi.fn(read), act: vi.fn(), noteOutcome: vi.fn(), getMeAdmin: vi.fn(),
  } as unknown as AdminLaterLedger
  const deps = {
    respond, kv, laterLedger,
    auth: { nowMs: () => NOW_MS },
  } as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null }
  return { deps, laterLedger }
}

const req = () => new Request('https://relay.example/v1/admin/spend', { method: 'POST', body: '{}' })

describe('parseLaterBody spend', () => {
  it('accepts exactly an empty body', () => {
    expect(parseLaterBody('spend', {})).toEqual({ path: 'spend' })
    expect(parseLaterBody('spend', { email: ADVOCATE })).toBeNull()
    expect(parseLaterBody('spend', [])).toBeNull()
  })
})

describe('POST /v1/admin/spend', () => {
  it('reads the month for every listed advocate and answers the ledger value as is', async () => {
    const { deps, laterLedger } = depsWith(async () => ({ ok: true, value: SPEND }))
    const res = await handleAdminLater(req(), {} as never, deps, 'spend', session, {})
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(SPEND)
    expect(laterLedger.read).toHaveBeenCalledTimes(1)
    const [sentSession, nowMs, read] = (laterLedger.read as ReturnType<typeof vi.fn>).mock.calls[0] as
      [AdminSessionClaim, number, AdminLaterRead]
    expect(sentSession.email).toBe(ADMIN_EMAIL)
    expect(nowMs).toBe(NOW_MS)
    expect(read).toEqual({
      view: 'spend', month: MONTH,
      advocates: [
        { email: ADVOCATE, account: ADVOCATE_SUB, allowed: true, bound: true },
        { email: UNBOUND, account: null, allowed: true, bound: false },
      ],
    })
  })

  it('a bad body is 400 bad_request and touches no ledger; a failed ledger is 503', async () => {
    const { deps, laterLedger } = depsWith(async () => ({ ok: true, value: SPEND }))
    const bad = await handleAdminLater(req(), {} as never, deps, 'spend', session, { extra: 1 })
    expect(bad.status).toBe(400)
    expect(laterLedger.read).not.toHaveBeenCalled()

    const down = depsWith(async () => { throw new Error('do down') })
    const res = await handleAdminLater(req(), {} as never, down.deps, 'spend', session, {})
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: { code: 'upstream_unavailable' } })
    expect(down.laterLedger.read).toHaveBeenCalledTimes(1)
  })

  it('a ledger refusal maps as v1 (no_session 404)', async () => {
    const { deps } = depsWith(async () => ({ ok: false, reason: 'no_session' }))
    const res = await handleAdminLater(req(), {} as never, deps, 'spend', session, {})
    expect(res.status).toBe(404)
  })
})
