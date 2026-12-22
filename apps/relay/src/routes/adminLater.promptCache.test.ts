// The prompt output-limits cache of routes/adminLater.ts (promptOutputTokensOf, for the largest-call bound in
// largestCall.ts): one worker isolate reuses the limits for PROMPT_OUTPUT_CACHE_MS (5 minutes), so repeated admin
// spend reads within the window list and read no prompt record. A failed list or a null get is not cached; a damaged
// record's JSON is a lasting state and stays complete, so that list is cached.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSpendResponse } from '@arzi/core/period'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger, AdminLaterRead } from '../signaturesAdminLater'
import {
  PROMPT_OUTPUT_CACHE_MS, handleAdminLater, resetPromptOutputTokensCacheForTests,
} from './adminLater'

const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const MONTH = '2030-01'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const ADVOCATE = 'advocate@example.com'

const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW_MS / 1000), expMs: NOW_MS + 3_600_000, issuedAtMs: NOW_MS, pinSub: false,
}

const SPEND: AdminSpendResponse = {
  month: MONTH, fromMs: null, byAdvocate: [], byPaper: [],
  unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [], periods: [],
}

const BASE_LIMITS = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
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

/** A prompt KV whose list and get are spies, so a test can count reads, make the list fail, or make a key's get
 *  return null (a record that vanished between list and get, or KV not yet consistent). */
function countingPromptKv(
  entries: Record<string, string>, listError?: () => boolean, nullGets?: () => ReadonlySet<string>,
) {
  const store = new Map<string, string>(Object.entries(entries))
  const list = vi.fn(async (options?: { prefix?: string; cursor?: string }) => {
    if (listError?.() === true) throw new Error('kv list failed')
    const prefix = options?.prefix ?? ''
    return {
      keys: [...store.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })),
      list_complete: true, cacheStatus: null,
    }
  })
  const get = vi.fn(async (key: string) => {
    if (nullGets?.().has(key) === true) return null
    return store.get(key) ?? null
  })
  const kv = { list, get, put: vi.fn(), delete: vi.fn() } as unknown as KVNamespace
  return { kv, list, get }
}

const respond = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

function depsWith() {
  const kv = memoryKv({
    ['allow:' + ADVOCATE]: 'approved',
    ['bind:' + ADVOCATE]: JSON.stringify({ sub: 'sub-1' }),
  })
  const laterLedger = {
    read: vi.fn(async () => ({ ok: true, value: SPEND })),
    act: vi.fn(), noteOutcome: vi.fn(), getMeAdmin: vi.fn(),
  } as unknown as AdminLaterLedger
  const deps = {
    respond, kv, laterLedger,
    auth: { nowMs: () => NOW_MS },
  } as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null }
  return { deps, laterLedger }
}

const req = () => new Request('https://relay.example/v1/admin/spend', { method: 'POST', body: '{}' })

function envWithPrompts(prompts: KVNamespace): never {
  const pricesJson = JSON.stringify({
    models: { 'model-a': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
    ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 },
  })
  const configJson = JSON.stringify({
    drafting: 'model-a', light: 'model-a', anthropicVersion: 'v-1', timeoutMs: 120000,
    messagesUrl: 'https://relay.invalid/v1/messages', maxInputTokens: { 'model-a': 200_000 },
    outputMode: 'json_schema',
  })
  return {
    LIMITS_JSON: JSON.stringify(BASE_LIMITS), PRICES_JSON: pricesJson, MODEL_CONFIG_JSON: configJson,
    ARZI_PROMPTS: prompts,
  } as never
}

const PROMPTS = {
  'prompt:extract': JSON.stringify({ version: 'v-1', text: 'invented', tier: 'light', toolDescription: 't', maxOutputTokens: 4000 }),
}

function largestCallOfRead(laterLedger: AdminLaterLedger, call: number): number | null {
  const [, , read] = (laterLedger.read as ReturnType<typeof vi.fn>).mock.calls[call] as
    [AdminSessionClaim, number, AdminLaterRead]
  return read.view === 'spend' ? (read.largestCallMicroUsd ?? null) : null
}

describe('the prompt output-limits cache of the spend read', () => {
  beforeEach(() => {
    // Decision: the cache is module-level and keyed by time alone, so every test starts from an empty cache
    // and a fixed clock.
    resetPromptOutputTokensCacheForTests()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW_MS)
  })

  afterEach(() => {
    vi.useRealTimers()
    resetPromptOutputTokensCacheForTests()
  })

  it('two spend reads within the window list and read the prompt records once', async () => {
    const prompts = countingPromptKv(PROMPTS)
    const { deps, laterLedger } = depsWith()
    const first = await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    expect(first.status).toBe(200)
    expect(prompts.list).toHaveBeenCalledTimes(1)
    expect(prompts.get).toHaveBeenCalledTimes(1)
    // Ceiling 200_000 x 2 + output 4_000 x 10 = 400_000 + 40_000 micro-USD.
    expect(largestCallOfRead(laterLedger, 0)).toBe(440_000)

    vi.setSystemTime(NOW_MS + PROMPT_OUTPUT_CACHE_MS - 1)
    const second = await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    expect(second.status).toBe(200)
    expect(prompts.list).toHaveBeenCalledTimes(1)
    expect(prompts.get).toHaveBeenCalledTimes(1)
    // The cached limits give the same largest call.
    expect(largestCallOfRead(laterLedger, 1)).toBe(440_000)
  })

  it('after the window the prompts are listed and read again', async () => {
    const prompts = countingPromptKv(PROMPTS)
    const { deps, laterLedger } = depsWith()
    await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    expect(prompts.list).toHaveBeenCalledTimes(1)
    expect(largestCallOfRead(laterLedger, 0)).toBe(440_000)

    vi.setSystemTime(NOW_MS + PROMPT_OUTPUT_CACHE_MS)
    await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    expect(prompts.list).toHaveBeenCalledTimes(2)
    expect(prompts.get).toHaveBeenCalledTimes(2)
    expect(largestCallOfRead(laterLedger, 1)).toBe(440_000)
  })

  it('a failed list is not cached: the next read lists the prompts again', async () => {
    let fail = true
    const prompts = countingPromptKv(PROMPTS, () => fail)
    const { deps, laterLedger } = depsWith()
    const failed = await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    // No throw: the spend read still answers, with no output limit, so nothing can be bounded.
    expect(failed.status).toBe(200)
    expect(prompts.list).toHaveBeenCalledTimes(1)
    expect(prompts.get).not.toHaveBeenCalled()
    expect(largestCallOfRead(laterLedger, 0)).toBeNull()

    fail = false
    const next = await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    expect(next.status).toBe(200)
    expect(prompts.list).toHaveBeenCalledTimes(2)
    expect(prompts.get).toHaveBeenCalledTimes(1)
    expect(largestCallOfRead(laterLedger, 1)).toBe(440_000)
  })

  it('a listed key whose get returns null is not cached: the next read lists the prompts again', async () => {
    // Decision: a null get (the record vanished between list and get, or KV was not yet consistent) is treated like
    // a failed get, so the shorter list is not cached for the window and the admin's low-limit warning is not lost.
    let nullGet = true
    const prompts = countingPromptKv(PROMPTS, undefined, () => (nullGet ? new Set(['prompt:extract']) : new Set()))
    const { deps, laterLedger } = depsWith()
    const first = await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    expect(first.status).toBe(200)
    expect(prompts.list).toHaveBeenCalledTimes(1)
    expect(prompts.get).toHaveBeenCalledTimes(1)
    // The listed record gave no output limit, so nothing can be bounded.
    expect(largestCallOfRead(laterLedger, 0)).toBeNull()

    nullGet = false
    const next = await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    expect(next.status).toBe(200)
    expect(prompts.list).toHaveBeenCalledTimes(2)
    expect(prompts.get).toHaveBeenCalledTimes(2)
    expect(largestCallOfRead(laterLedger, 1)).toBe(440_000)
  })

  it('a damaged record gives no output limit and never throws', async () => {
    const prompts = countingPromptKv({ 'prompt:damaged': '{' })
    const { deps, laterLedger } = depsWith()
    const res = await handleAdminLater(req(), envWithPrompts(prompts.kv), deps, 'spend', session, {})
    expect(res.status).toBe(200)
    expect(largestCallOfRead(laterLedger, 0)).toBeNull()
  })

  it('a missing prompts binding reads nothing and gives no output limit', async () => {
    const { deps, laterLedger } = depsWith()
    const env = { LIMITS_JSON: JSON.stringify(BASE_LIMITS) } as never
    const res = await handleAdminLater(req(), env, deps, 'spend', session, {})
    expect(res.status).toBe(200)
    expect(largestCallOfRead(laterLedger, 0)).toBeNull()
  })
})
