// Piece M1 (relay half): the 'models' admin read path of routes/adminLater.ts (POST /v1/admin/models). The v1 gate
// runs before this file and is shared with every other admin read; these tests call handleAdminLater with a checked
// session, as routes/admin.ts does, and check the gate's 404 through handleAdminRoute with admin off.
import { describe, expect, it, vi } from 'vitest'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger, AdminLaterRead, ModelsRead } from '../signaturesAdminLater'
import { handleAdminLater, parseLaterBody } from './adminLater'
import { adminOperation, handleAdminRoute } from './admin'

const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const MONTH = '2030-01'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const PROMPT_TEXT = 'TEXT-SECRET-xyz'
const ANTHROPIC_KEY = 'key-invented-anthropic-1'
const OPENAI_KEY = 'key-invented-openai-2'
const ADDRESS = 'https://relay.invalid/v1/messages'

const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW_MS / 1000), expMs: NOW_MS + 3_600_000, issuedAtMs: NOW_MS, pinSub: false,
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
  const laterLedger = {
    read: vi.fn(read), act: vi.fn(), noteOutcome: vi.fn(), getMeAdmin: vi.fn(),
  } as unknown as AdminLaterLedger
  const deps = {
    respond, kv: memoryKv({}), laterLedger,
    auth: { nowMs: () => NOW_MS },
  } as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null }
  return { deps, laterLedger }
}

const req = () => new Request('https://relay.example/v1/admin/models', { method: 'POST', body: '{}' })

interface Answer {
  month: string
  source: string
  rows: Array<{ fn: string; task: string; model: string | null; level: string | null; calls: number | null; microUsd: number | null; answeredModel: string | null }>
  otherModels: Array<{ fn: string; model: string; calls: number; microUsd: number; answeredModel: string | null }>
}

const promptRecord = (text: string, tier: 'drafting' | 'light') =>
  JSON.stringify({ version: 'v-test-1', text, tier, maxOutputTokens: 4000, toolDescription: 'tool text' })

const pricesJson = JSON.stringify({
  models: {
    'model-a': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 },
    'model-b': { inputUsdPerMTok: 3, outputUsdPerMTok: 4 },
    'model-t': { inputUsdPerMTok: 5, outputUsdPerMTok: 6 },
  },
  ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 },
})

const modelsJson = JSON.stringify({
  timeoutMs: 120000,
  anthropic: { version: 'v-test-1', outputMode: 'json_schema' },
  drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 200000, thinking: true, thinkingLevel: 'high' },
  light: { provider: 'openai', model: 'model-b', maxInputTokens: 100000, thinking: false, reasoningEffort: 'low' },
  tasks: {
    reading_summary: { provider: 'anthropic', model: 'model-t', maxInputTokens: 200000, thinking: true, thinkingLevel: 'medium' },
  },
})

function envOf(rows: ModelsRead['rows'], extra: Record<string, unknown> = {}): never {
  const prompts = memoryKv({
    'prompt:extract': promptRecord(PROMPT_TEXT, 'light'),
    'prompt:section.grounds': promptRecord(PROMPT_TEXT, 'drafting'),
    'prompt:reading.summary': promptRecord(PROMPT_TEXT, 'light'),
    'prompt:system.common': promptRecord(PROMPT_TEXT, 'light'),
    'prompt:system.language.hi': promptRecord(PROMPT_TEXT, 'light'),
  })
  void rows
  return {
    PRICES_JSON: pricesJson, MODELS_JSON: modelsJson, ARZI_PROMPTS: prompts,
    ANTHROPIC_API_KEY: ANTHROPIC_KEY, OPENAI_API_KEY: OPENAI_KEY, ALLOWED_ORIGINS: ADDRESS,
    ...extra,
  } as never
}

describe('parseLaterBody models', () => {
  it('accepts exactly an empty body', () => {
    expect(parseLaterBody('models', {})).toEqual({ path: 'models' })
    expect(parseLaterBody('models', { month: MONTH })).toBeNull()
    expect(parseLaterBody('models', [])).toBeNull()
  })
})

describe('POST /v1/admin/models', () => {
  it('is the models admin operation', () => {
    expect(adminOperation('/v1/admin/models')).toBe('models')
  })

  it('not signed in as admin: the same 404 the other admin reads give', async () => {
    const res = await handleAdminRoute(
      new Request('https://relay.example/v1/admin/models', {
        method: 'POST',
        headers: { Origin: 'https://site.example', 'Content-Type': 'application/json' },
        body: '{}',
      }),
      { ALLOWED_ORIGINS: 'https://site.example' } as never,
      { respond, kv: memoryKv({}), auth: { nowMs: () => NOW_MS } } as never,
      'models',
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'No such route.' } })
  })

  it('admin, no counts yet: every live prompt row with its model and level, counts null', async () => {
    const { deps, laterLedger } = depsWith(async () => ({ ok: true, value: { rows: null } }))
    const res = await handleAdminLater(req(), envOf(null), deps, 'models', session, {})
    expect(res.status).toBe(200)
    const body = await res.json() as Answer
    expect(body).toEqual({
      month: MONTH, source: 'settings_file',
      rows: [
        { fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: null, microUsd: null, answeredModel: null },
        { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null, answeredModel: null },
        { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: null, microUsd: null, answeredModel: null },
      ],
      otherModels: [],
      switching: {
        draft: { prices: { inputPerMillionUsd: 1, outputPerMillionUsd: 2, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null }, level: 'high', hasPrevious: false, rev: 0 },
        facts: { prices: { inputPerMillionUsd: 3, outputPerMillionUsd: 4, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null }, level: 'low', hasPrevious: false, rev: 0 },
        change: { prices: null, level: null, hasPrevious: false, rev: 0 },
        support: { prices: null, level: null, hasPrevious: false, rev: 0 },
        read: { prices: { inputPerMillionUsd: 5, outputPerMillionUsd: 6, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null }, level: 'medium', hasPrevious: false, rev: 0 },
      },
    })
    const [sentSession, nowMs, read] = (laterLedger.read as ReturnType<typeof vi.fn>).mock.calls[0] as
      [AdminSessionClaim, number, AdminLaterRead]
    expect(sentSession.email).toBe(ADMIN_EMAIL)
    expect(nowMs).toBe(NOW_MS)
    expect(read).toEqual({ view: 'models', month: MONTH })
  })

  it('counts for the model set now go in rows; an older model or an fn without a record goes in otherModels', async () => {
    const rows: ModelsRead['rows'] = [
      { fn: 'extract', model: 'model-b', calls: 2, microUsd: 300, answeredModel: 'model-answered-a' },
      { fn: 'extract', model: 'model-old', calls: 1, microUsd: 50 },
      { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' },
      { fn: 'section.grounds', model: 'model-a', calls: 3, microUsd: 90 },
    ]
    const { deps } = depsWith(async () => ({ ok: true, value: { rows } }))
    const res = await handleAdminLater(req(), envOf(rows), deps, 'models', session, {})
    expect(res.status).toBe(200)
    const body = await res.json() as Answer
    expect(body.rows).toEqual([
      { fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300, answeredModel: 'model-answered-a' },
      { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null, answeredModel: null },
      { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: 3, microUsd: 90, answeredModel: null },
    ])
    expect(body.otherModels).toEqual([
      { fn: 'extract', model: 'model-old', calls: 1, microUsd: 50, answeredModel: null },
      { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' },
    ])
  })

  it('a damaged counter (rows null): calls null everywhere, otherModels empty, 200', async () => {
    const { deps } = depsWith(async () => ({ ok: true, value: { rows: null } }))
    const res = await handleAdminLater(req(), envOf(null), deps, 'models', session, {})
    expect(res.status).toBe(200)
    const body = await res.json() as Answer
    expect(body.rows.every((row: { calls: unknown; microUsd: unknown }) => row.calls === null && row.microUsd === null)).toBe(true)
    expect(body.otherModels).toEqual([])
  })

  it('a damaged MODELS_JSON: all rows model null, 200', async () => {
    const { deps } = depsWith(async () => ({ ok: true, value: { rows: null } }))
    const res = await handleAdminLater(req(), envOf(null, { MODELS_JSON: '{' }), deps, 'models', session, {})
    expect(res.status).toBe(200)
    const body = await res.json() as Answer
    expect(body.rows.length).toBe(3)
    expect(body.rows.every((row: { model: unknown; level: unknown }) => row.model === null && row.level === null)).toBe(true)
  })

  it('the old MODEL_CONFIG_JSON when MODELS_JSON is absent', async () => {
    const configJson = JSON.stringify({
      drafting: 'model-a', light: 'model-b', anthropicVersion: 'v-test-1', timeoutMs: 120000,
      messagesUrl: ADDRESS, maxInputTokens: { 'model-a': 200000, 'model-b': 100000 }, outputMode: 'json_schema',
    })
    const { deps } = depsWith(async () => ({ ok: true, value: { rows: null } }))
    const res = await handleAdminLater(req(), envOf(null, { MODELS_JSON: undefined, MODEL_CONFIG_JSON: configJson }), deps, 'models', session, {})
    expect(res.status).toBe(200)
    const body = await res.json() as Answer
    expect(body.rows).toEqual([
      { fn: 'extract', task: 'extract', model: 'model-b', level: null, calls: null, microUsd: null, answeredModel: null },
      { fn: 'reading.summary', task: 'reading_summary', model: 'model-b', level: null, calls: null, microUsd: null, answeredModel: null },
      { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: null, calls: null, microUsd: null, answeredModel: null },
    ])
  })

  it('prompt text, key, address and price text are nowhere in the answer', async () => {
    const rows: ModelsRead['rows'] = [
      { fn: 'extract', model: 'model-b', calls: 2, microUsd: 300, answeredModel: 'model-answered-a' },
    ]
    const { deps } = depsWith(async () => ({ ok: true, value: { rows } }))
    const res = await handleAdminLater(req(), envOf(rows), deps, 'models', session, {})
    const text = JSON.stringify(await res.json())
    for (const secret of [PROMPT_TEXT, ANTHROPIC_KEY, OPENAI_KEY, ADDRESS, 'inputUsdPerMTok', 'outputUsdPerMTok', 'advocate@example.com']) {
      expect(text).not.toContain(secret)
    }
  })

  it('a good stored record in the ledger answer: source panel and the covered row uses the record model', async () => {
    const record = JSON.stringify({
      v: 1, rev: 1,
      versions: { 'ver-a': { family: 'opus', model: 'model-r1', maxInputTokens: 90000, thinking: true,
        price: { inputUsdPerMTok: 7, outputUsdPerMTok: 11 }, testedAt: null } },
      groups: { facts: { version: 'ver-a', level: 'high' } }, previous: {},
    })
    const { deps } = depsWith(async () => ({ ok: true, value: { rows: null, modelsRecord: record } }))
    const res = await handleAdminLater(req(), envOf(null), deps, 'models', session, {})
    expect(res.status).toBe(200)
    const body = await res.json() as Answer
    expect(body.source).toBe('panel')
    expect(body.rows.find((row) => row.fn === 'extract')?.model).toBe('model-r1')
    expect(body.rows.find((row) => row.fn === 'extract')?.level).toBe('high')
    expect(body.rows.find((row) => row.fn === 'reading.summary')?.model).toBe('model-t')
  })

  it('a damaged stored record: source damaged, rows are the settings-file rows', async () => {
    const settings = depsWith(async () => ({ ok: true, value: { rows: null } }))
    const settingsBody = await (await handleAdminLater(req(), envOf(null), settings.deps, 'models', session, {})).json() as Answer
    const { deps } = depsWith(async () => ({ ok: true, value: { rows: null, modelsRecord: '{' } }))
    const res = await handleAdminLater(req(), envOf(null), deps, 'models', session, {})
    const body = await res.json() as Answer
    expect(body.source).toBe('damaged')
    expect(body.rows).toEqual(settingsBody.rows)
  })

  it('a failed record read: settings-file words and one neutral log line', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { deps } = depsWith(async () => ({ ok: true, value: { rows: null } }))
    const ns = { idFromName: () => 'id', get: () => ({ fetch: async () => { throw new Error('unreadable storage') } }) }
    const res = await handleAdminLater(req(), envOf(null, { USAGE_LEDGER: ns }), deps, 'models', session, {})
    expect(res.status).toBe(200)
    const body = await res.json() as Answer
    expect(body.source).toBe('settings_file')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0]).toEqual([JSON.stringify({ event: 'models_record_unreadable' })])
    spy.mockRestore()
  })

  it('a bad body is 400, a refused session is its refusal, a rejected ledger is 503, no ledger is 404', async () => {
    const { deps } = depsWith(async () => ({ ok: true, value: { rows: null } }))
    expect((await handleAdminLater(req(), envOf(null), deps, 'models', session, { extra: 1 })).status).toBe(400)

    const refusedDeps = depsWith(async () => ({ ok: false, reason: 'rate_limited' })).deps
    expect((await handleAdminLater(req(), envOf(null), refusedDeps, 'models', session, {})).status).toBe(429)

    const throwsDeps = depsWith(async () => { throw new Error('down') }).deps
    expect((await handleAdminLater(req(), envOf(null), throwsDeps, 'models', session, {})).status).toBe(503)

    const noLedger = { respond, kv: memoryKv({}), laterLedger: null, auth: { nowMs: () => NOW_MS } } as never
    expect((await handleAdminLater(req(), envOf(null), noLedger, 'models', session, {})).status).toBe(404)
  })
})
