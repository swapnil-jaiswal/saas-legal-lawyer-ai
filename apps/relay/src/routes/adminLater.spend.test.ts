// PLAN3 3a, piece A7: the 'spend' read path of routes/adminLater.ts. The v1 gate (routes/admin.ts) runs before this
// file and is not part of this piece, so these tests call handleAdminLater with a checked session, as routes/admin.ts
// does.
import { describe, expect, it, vi } from 'vitest'
import type { AdminSpendResponse } from '@arzi/core/period'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger, AdminLaterRead } from '../signaturesAdminLater'
import { PROVIDER_ENDPOINTS } from '../signaturesProvider'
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
const BASE_LIMITS = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const envOf = (extra: Record<string, unknown> = {}): never =>
  ({ LIMITS_JSON: JSON.stringify({ ...BASE_LIMITS, ...extra }) }) as never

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
    const res = await handleAdminLater(req(), envOf(), deps, 'spend', session, {})
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(SPEND)
    expect(laterLedger.read).toHaveBeenCalledTimes(1)
    const [sentSession, nowMs, read] = (laterLedger.read as ReturnType<typeof vi.fn>).mock.calls[0] as
      [AdminSessionClaim, number, AdminLaterRead]
    expect(sentSession.email).toBe(ADMIN_EMAIL)
    expect(nowMs).toBe(NOW_MS)
    // The decision behind largestCallMicroUsd: no configured settings in this env (no prices, no model config,
    // no prompts), so the route sends null and the ledger leaves the field out of its answer.
    expect(read).toEqual({
      view: 'spend', month: MONTH,
      advocates: [
        { email: ADVOCATE, account: ADVOCATE_SUB, allowed: true, bound: true },
        { email: UNBOUND, account: null, allowed: true, bound: false },
      ],
      largestCallMicroUsd: null,
    })
  })

  it('sends the largest call reserve computed from the configured prices, ceiling, output limit and body bound', async () => {
    const { deps, laterLedger } = depsWith(async () => ({ ok: true, value: SPEND }))
    const pricesJson = JSON.stringify({
      models: { 'model-a': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
      ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 },
    })
    const configJson = JSON.stringify({
      drafting: 'model-a', light: 'model-a', anthropicVersion: 'v-1', timeoutMs: 120000,
      messagesUrl: 'https://relay.invalid/v1/messages', maxInputTokens: { 'model-a': 200_000 },
      outputMode: 'json_schema',
    })
    const prompts = memoryKv({
      'prompt:extract': JSON.stringify({ version: 'v-1', text: 'invented', tier: 'light', toolDescription: 't', maxOutputTokens: 4000 }),
      'prompt:damaged': '{',
    })
    const env = { LIMITS_JSON: JSON.stringify(BASE_LIMITS), PRICES_JSON: pricesJson, MODEL_CONFIG_JSON: configJson, ARZI_PROMPTS: prompts } as never
    await handleAdminLater(req(), env, deps, 'spend', session, {})
    const [, , read] = (laterLedger.read as ReturnType<typeof vi.fn>).mock.calls[0] as
      [AdminSessionClaim, number, AdminLaterRead]
    // Ceiling 200_000 x 2 + output 4_000 x 10 = 400_000 + 40_000 micro-USD.
    expect(read).toMatchObject({ view: 'spend', largestCallMicroUsd: 440_000 })
  })

  it('a good stored record with a dearer price raises the largest call figure through the route', async () => {
    const { deps, laterLedger } = depsWith(async () => ({ ok: true, value: SPEND }))
    const pricesJson = JSON.stringify({
      models: { 'model-a': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
      ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 },
    })
    const configJson = JSON.stringify({
      drafting: 'model-a', light: 'model-a', anthropicVersion: 'v-1', timeoutMs: 120000,
      messagesUrl: PROVIDER_ENDPOINTS.anthropic, maxInputTokens: { 'model-a': 200_000 },
      outputMode: 'json_schema',
    })
    const record = JSON.stringify({
      v: 1, rev: 1,
      versions: { 'ver-a': { family: 'opus', model: 'model-r1', maxInputTokens: 90_000, thinking: false,
        price: { inputUsdPerMTok: 7, outputUsdPerMTok: 11 }, testedAt: null } },
      groups: { facts: { version: 'ver-a', level: 'low' } }, previous: {},
    })
    const ns = { idFromName: () => 'id', get: () => ({ fetch: async () =>
      new Response(JSON.stringify({ result: record }), { status: 200 }) }) }
    const prompts = memoryKv({
      'prompt:extract': JSON.stringify({ version: 'v-1', text: 'invented', tier: 'light', toolDescription: 't', maxOutputTokens: 4000 }),
    })
    const env = { LIMITS_JSON: JSON.stringify(BASE_LIMITS), PRICES_JSON: pricesJson, MODEL_CONFIG_JSON: configJson,
      ARZI_PROMPTS: prompts, USAGE_LEDGER: ns } as never
    await handleAdminLater(req(), env, deps, 'spend', session, {})
    const [, , read] = (laterLedger.read as ReturnType<typeof vi.fn>).mock.calls[0] as
      [AdminSessionClaim, number, AdminLaterRead]
    // The record's extract choice: 90_000 x 7 + 4_000 x 11 = 630_000 + 44_000 micro-USD, over the settings' 440_000.
    expect(read).toMatchObject({ view: 'spend', largestCallMicroUsd: 674_000 })
  })

  it('carries LIMITS_JSON draftPeriod: absent when not set, the parsed setting when set (rule on)', async () => {
    const { deps, laterLedger } = depsWith(async () => ({ ok: true, value: SPEND }))
    await handleAdminLater(req(), envOf({ draftPeriod: { rule: 'on' } }), deps, 'spend', session, {})
    const [, , read] = (laterLedger.read as ReturnType<typeof vi.fn>).mock.calls[0] as
      [AdminSessionClaim, number, AdminLaterRead]
    expect(read).toMatchObject({ view: 'spend', setting: { rule: 'on' } })
    // A broken LIMITS_JSON is 500 internal and touches no ledger (as the refusals read).
    const broken = depsWith(async () => ({ ok: true, value: SPEND }))
    const bad = await handleAdminLater(req(), { LIMITS_JSON: '{' } as never, broken.deps, 'spend', session, {})
    expect(bad.status).toBe(500)
    expect(broken.laterLedger.read).not.toHaveBeenCalled()
  })

  it('a bad body is 400 bad_request and touches no ledger; a failed ledger is 503', async () => {
    const { deps, laterLedger } = depsWith(async () => ({ ok: true, value: SPEND }))
    const bad = await handleAdminLater(req(), envOf(), deps, 'spend', session, { extra: 1 })
    expect(bad.status).toBe(400)
    expect(laterLedger.read).not.toHaveBeenCalled()

    const down = depsWith(async () => { throw new Error('do down') })
    const res = await handleAdminLater(req(), envOf(), down.deps, 'spend', session, {})
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: { code: 'upstream_unavailable' } })
    expect(down.laterLedger.read).toHaveBeenCalledTimes(1)
  })

  it('a ledger refusal maps as v1 (no_session 404)', async () => {
    const { deps } = depsWith(async () => ({ ok: false, reason: 'no_session' }))
    const res = await handleAdminLater(req(), envOf(), deps, 'spend', session, {})
    expect(res.status).toBe(404)
  })
})
