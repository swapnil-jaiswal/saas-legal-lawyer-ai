// M3b: POST /v1/admin/models-list. Every fetch is a fake; invented model names only.
import { describe, expect, it, vi } from 'vitest'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger, AdminLaterRead } from '../signaturesAdminLater'
import {
  applyModelsListStep, MODELS_LIST_KEY, MODELS_LIST_REFRESH_MS, MODELS_LIST_MANUAL_GAP_MS,
} from '../ledgerModelsList'
import { handleAdminModelsList, handleAdminModelsListWithSession } from './adminModelsList'

const T0 = Date.UTC(2030, 0, 15, 12, 0, 0)
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const ANTHROPIC_KEY = 'key-invented-anthropic-1'
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(T0 / 1000), expMs: T0 + 3_600_000, issuedAtMs: T0, pinSub: false,
}

function memoryKv(entries: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(entries))
  return {
    async get(key: string) { return store.get(key) ?? null },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? ''
      return {
        keys: [...store.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })),
        list_complete: true, cacheStatus: null,
      }
    },
  } as unknown as KVNamespace
}

const promptRecord = (tier: 'drafting' | 'light') =>
  JSON.stringify({ version: 'v-test-1', text: 'prompt text invented', tier, maxOutputTokens: 4000, toolDescription: 'tool' })

const modelsJson = JSON.stringify({
  timeoutMs: 120000,
  anthropic: { version: 'v-test-1', outputMode: 'json_schema' },
  drafting: { provider: 'anthropic', model: 'model-in-use-a', maxInputTokens: 200000, thinking: true, thinkingLevel: 'high' },
  light: { provider: 'anthropic', model: 'model-in-use-a', maxInputTokens: 100000, thinking: false },
})

function envOf(extra: Record<string, unknown> = {}) {
  return {
    MODELS_JSON: modelsJson,
    PRICES_JSON: undefined,
    ARZI_PROMPTS: memoryKv({ 'prompt:extract': promptRecord('light') }),
    ANTHROPIC_API_KEY: ANTHROPIC_KEY,
    OPENAI_API_KEY: 'key-invented-openai-2',
    ...extra,
  } as never
}

const respond = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

function fakeLedger(initial?: unknown) {
  const store = new Map<string, unknown>()
  if (initial !== undefined) store.set(MODELS_LIST_KEY, initial)
  const read = vi.fn(async (_s: AdminSessionClaim, nowMs: number, r: AdminLaterRead) => {
    if (r.view !== 'modelsList') return { ok: false, reason: 'bad_request' }
    const { result, writes } = applyModelsListStep(store, r.step, nowMs)
    for (const [k, v] of writes) store.set(k, v)
    return { ok: true, value: result }
  })
  const laterLedger = { read, act: vi.fn(), noteOutcome: vi.fn(), getMeAdmin: vi.fn() } as unknown as AdminLaterLedger
  return { store, laterLedger, read }
}

function depsOf(laterLedger: AdminLaterLedger, fetchImpl: typeof fetch, nowMs = T0) {
  return {
    respond, kv: memoryKv({}), laterLedger, fetchImpl,
    auth: { nowMs: () => nowMs, verify: vi.fn(), fetchJwks: vi.fn(), kv: memoryKv({}) },
  } as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null; fetchImpl: typeof fetch }
}

const listBody = (ids: string[]) => JSON.stringify({
  data: ids.map((id) => ({
    id, display_name: id, line: 'same-line', lifecycle: 'active', created_at: '2029-06-01T00:00:00Z',
    capabilities: { structured_outputs: { supported: true } },
  })),
  has_more: false,
})

const jsonResponse = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } })

describe('POST /v1/admin/models-list', () => {
  it('not an admin: the usual not available, no ledger read and no call', async () => {
    const { laterLedger } = fakeLedger()
    const fetchImpl = vi.fn()
    const req = new Request('https://relay.example/v1/admin/models-list', {
      method: 'POST', headers: { Origin: 'https://site.example', 'Content-Type': 'application/json' }, body: '{"check":true}',
    })
    const res = await handleAdminModelsList(req, envOf({ ADMIN_GOOGLE_CLIENT_ID: 'id', ADMIN_NONCE_SECRET: 'secret', ALLOWED_ORIGINS: 'https://site.example' }),
      depsOf(laterLedger, fetchImpl as unknown as typeof fetch))
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'No such route.' } })
    expect(laterLedger.read).not.toHaveBeenCalled()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('first check calls once and stores the result; words never carry the key', async () => {
    const { laterLedger, store } = fakeLedger()
    const fetchImpl = vi.fn(async () => jsonResponse(listBody(['model-in-use-a'])))
    const res = await handleAdminModelsListWithSession(new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }),
      envOf(), depsOf(laterLedger, fetchImpl as unknown as typeof fetch), session, { check: false })
    expect(res.status).toBe(200)
    const text = JSON.stringify(await res.json())
    expect(text).not.toContain(ANTHROPIC_KEY)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const stored = store.get(MODELS_LIST_KEY) as { lastGoodAtMs: number; failed: boolean }
    expect(stored.lastGoodAtMs).toBe(T0)
    expect(stored.failed).toBe(false)
  })

  it('second automatic check within 24 hours makes no call', async () => {
    const { laterLedger } = fakeLedger({ v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [] })
    const fetchImpl = vi.fn()
    const res = await handleAdminModelsListWithSession(new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }),
      envOf(), depsOf(laterLedger, fetchImpl as unknown as typeof fetch, T0 + MODELS_LIST_REFRESH_MS - 1000), session, { check: false })
    expect(res.status).toBe(200)
    const body = await res.json() as { lastGoodAtMs: number; failed: boolean }
    expect(body.lastGoodAtMs).toBe(T0)
    expect(body.failed).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('a failed automatic check is not repeated within 24 hours; Check now still works', async () => {
    const { laterLedger } = fakeLedger()
    const fetchImpl = vi.fn(async () => new Response('no', { status: 500 }))
    const ask = (nowMs: number, check: boolean) => handleAdminModelsListWithSession(
      new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }), envOf(),
      depsOf(laterLedger, fetchImpl as unknown as typeof fetch, nowMs), session, { check })
    for (const at of [T0, T0 + 1000, T0 + MODELS_LIST_REFRESH_MS - 1]) {
      const body = await (await ask(at, false)).json() as { failed: boolean }
      expect(body.failed).toBe(true)
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    await ask(T0 + MODELS_LIST_REFRESH_MS, false)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    await ask(T0 + MODELS_LIST_REFRESH_MS + MODELS_LIST_MANUAL_GAP_MS, true)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('the versions in use are those of the saved settings record, as the routes use them', async () => {
    const record = JSON.stringify({ v: 1, rev: 1,
      versions: { 'ver-a': { family: 'opus', model: 'model-saved-b', maxInputTokens: 90000, thinking: false,
        price: { inputUsdPerMTok: 7, outputUsdPerMTok: 11 }, testedAt: null } },
      groups: { facts: { version: 'ver-a', level: 'low' } }, previous: {} })
    const pricesJson = JSON.stringify({ models: { 'model-in-use-a': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
      ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } })
    const ns = { idFromName: () => 'id', get: () => ({ fetch: async () => new Response(JSON.stringify({ result: record }), { status: 200 }) }) }
    const { laterLedger } = fakeLedger({ v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [] })
    const res = await handleAdminModelsListWithSession(new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }),
      envOf({ USAGE_LEDGER: ns, PRICES_JSON: pricesJson }), depsOf(laterLedger, vi.fn() as unknown as typeof fetch, T0 + 1000), session, { check: false })
    const text = JSON.stringify(await res.json())
    expect(text).toContain('model-saved-b')
    expect(text).not.toContain('model-in-use-a')
  })

  it('an empty or failed list keeps the old result with its time', async () => {
    const stored = { v: 1, lastGoodAtMs: T0 - MODELS_LIST_REFRESH_MS - 1, lastTryAtMs: T0 - MODELS_LIST_REFRESH_MS - 1, failed: false, entries: [] }
    const { laterLedger } = fakeLedger(stored)
    const fetchImpl = vi.fn(async () => jsonResponse(JSON.stringify({ data: [], has_more: false })))
    const res = await handleAdminModelsListWithSession(new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }),
      envOf(), depsOf(laterLedger, fetchImpl as unknown as typeof fetch, T0), session, { check: true })
    expect(res.status).toBe(200)
    const body = await res.json() as { lastGoodAtMs: number; failed: boolean }
    expect(body.lastGoodAtMs).toBe(stored.lastGoodAtMs)
    expect(body.failed).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('Check now twice at once makes one call; then at most once a minute', async () => {
    const { laterLedger } = fakeLedger()
    let release: (r: Response) => void = () => {}
    const held = new Promise<Response>((resolve) => { release = resolve })
    const fetchImpl = vi.fn(() => held)
    const deps = depsOf(laterLedger, fetchImpl as unknown as typeof fetch)
    const req = () => new Request('https://relay.example/v1/admin/models-list', { method: 'POST' })
    const first = handleAdminModelsListWithSession(req(), envOf(), deps, session, { check: true })
    const second = handleAdminModelsListWithSession(req(), envOf(), deps, session, { check: true })
    await vi.waitFor(() => { expect(fetchImpl).toHaveBeenCalledTimes(1) })
    release(jsonResponse(listBody(['model-in-use-a'])))
    const [a, b] = await Promise.all([first, second])
    expect(a.status).toBe(200)
    expect(b.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    const third = await handleAdminModelsListWithSession(req(), envOf(), deps, session, { check: true })
    expect(third.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const later = depsOf(laterLedger, fetchImpl as unknown as typeof fetch, T0 + MODELS_LIST_MANUAL_GAP_MS)
    await handleAdminModelsListWithSession(req(), envOf(), later, session, { check: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('the API key absent: failed, no call', async () => {
    const { laterLedger, store } = fakeLedger()
    const fetchImpl = vi.fn()
    const res = await handleAdminModelsListWithSession(new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }),
      envOf({ ANTHROPIC_API_KEY: undefined }), depsOf(laterLedger, fetchImpl as unknown as typeof fetch), session, { check: true })
    expect(res.status).toBe(200)
    expect((await res.json() as { failed: boolean }).failed).toBe(true)
    expect(fetchImpl).not.toHaveBeenCalled()
    expect((store.get(MODELS_LIST_KEY) as { failed: boolean }).failed).toBe(true)
  })

  it('a stored result that cannot be read is treated as none, never a 500', async () => {
    const { laterLedger } = fakeLedger('not a record at all')
    const fetchImpl = vi.fn(async () => jsonResponse(listBody(['model-in-use-a'])))
    const res = await handleAdminModelsListWithSession(new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }),
      envOf(), depsOf(laterLedger, fetchImpl as unknown as typeof fetch), session, { check: false })
    expect(res.status).toBe(200)
    const body = await res.json() as { lastGoodAtMs: number; failed: boolean }
    expect(body.lastGoodAtMs).toBe(T0)
    expect(body.failed).toBe(false)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('a slow answer (10 s) is a failed check', async () => {
    vi.useFakeTimers()
    try {
      const { laterLedger } = fakeLedger()
      const fetchImpl = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      }))
      const pending = handleAdminModelsListWithSession(new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }),
        envOf(), depsOf(laterLedger, fetchImpl as unknown as typeof fetch), session, { check: true })
      await vi.advanceTimersByTimeAsync(10_000)
      const res = await pending
      expect(res.status).toBe(200)
      const body = await res.json() as { failed: boolean; lastGoodAtMs: number | null }
      expect(body.failed).toBe(true)
      expect(body.lastGoodAtMs).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a bad body is 400 and no ledger read happens', async () => {
    const { laterLedger } = fakeLedger()
    const fetchImpl = vi.fn()
    const res = await handleAdminModelsListWithSession(new Request('https://relay.example/v1/admin/models-list', { method: 'POST' }),
      envOf(), depsOf(laterLedger, fetchImpl as unknown as typeof fetch), session, { check: 'yes' })
    expect(res.status).toBe(400)
    expect(laterLedger.read).not.toHaveBeenCalled()
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
