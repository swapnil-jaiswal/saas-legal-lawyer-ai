// M4b: POST /v1/admin/models/test, /switch, /back. A pretend service (fetch fake) and the real ledger act code.
import { describe, expect, it, vi } from 'vitest'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterLedger, AdminLaterRead, AdminLaterAct } from '../signaturesAdminLater'
import { createHash } from 'node:crypto'
import { adminLaterKeys, applyAdminLaterOp } from '../ledgerAdminLater'
import { adminNonceKey } from '../ledgerAdminGate'
import type { AdminLaterOp } from '../signaturesAdminLater'
import { parseModelTestPassesText } from '../modelSwitchRules'
import {
  handleAdminModelsSwitch, handleAdminModelsSwitchWithSession, modelsSwitchOn, modelsSwitchPath,
} from './adminModelsSwitch'

const T0 = Date.UTC(2030, 0, 15, 12, 0, 0)
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const KEY = 'key-invented-anthropic-1'
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(T0 / 1000), expMs: T0 + 3_600_000, issuedAtMs: T0, pinSub: false,
}
const PRICES = { inputPerMillionUsd: 1, outputPerMillionUsd: 2, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null }

function memoryKv(entries: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(entries))
  return {
    async get(key: string) { return store.get(key) ?? null },
    async put(key: string, value: string) { store.set(key, value) },
    async delete(key: string) { store.delete(key) },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? ''
      return { keys: [...store.keys()].filter((n) => n.startsWith(prefix)).map((name) => ({ name })), list_complete: true, cacheStatus: null }
    },
  } as unknown as KVNamespace
}

const promptRecord = (tier: 'drafting' | 'light') =>
  JSON.stringify({ version: 'v-test-1', text: 'invented prompt text', tier, maxOutputTokens: 2000, toolDescription: 'invented tool' })

const modelsJson = JSON.stringify({
  timeoutMs: 60000,
  anthropic: { version: 'v-test-1', outputMode: 'json_schema' },
  drafting: { provider: 'anthropic', model: 'model-old-a', maxInputTokens: 100000, thinking: true, thinkingLevel: 'high' },
  light: { provider: 'anthropic', model: 'model-old-a', maxInputTokens: 100000, thinking: false },
})
const pricesJson = JSON.stringify({
  models: { 'model-old-a': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 },
})

function envOf(extra: Record<string, unknown> = {}) {
  const prompts = memoryKv({
    'prompt:system.common': promptRecord('light'),
    'prompt:extract': promptRecord('light'),
    'prompt:revise': promptRecord('light'),
    'prompt:support_check': promptRecord('light'),
    'prompt:reading.summary': promptRecord('light'),
    'prompt:reading.review': promptRecord('light'),
    'prompt:reading.followup': promptRecord('light'),
    'prompt:reading.join': promptRecord('light'),
  })
  return {
    MODELS_SWITCH_ON: 'true', MODELS_JSON: modelsJson, PRICES_JSON: pricesJson, ARZI_PROMPTS: prompts,
    ANTHROPIC_API_KEY: KEY, OPENAI_API_KEY: 'key-invented-openai-2', ALLOWED_ORIGINS: 'https://site.example',
    ADMIN_GOOGLE_CLIENT_ID: 'id', ADMIN_NONCE_SECRET: 'secret',
    ...extra,
  } as never
}

const listEntry = (id: string, lifecycle = 'active') => ({
  id, displayName: id, line: 'opus', lifecycle, createdAt: '2029-06-01T00:00:00Z',
  deprecatedAt: null, retiresAt: null, structuredOutputs: true,
})

/** The real ledger step (gate, done lookup, rate check, act) over a plain store. */
function fakeLedger(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries({
    [adminNonceKey('hash-1')]: { issuedAtMs: T0, sub: 'sub-admin', tokenHash: 'token-1', expMs: T0 + 3_600_000 }, ...initial }))
  const step = (op: AdminLaterOp) => {
    const first = new Map<string, unknown>()
    for (const key of adminLaterKeys(op)) if (store.has(key)) first.set(key, store.get(key))
    const values = new Map(first)
    for (const key of adminLaterKeys(op, first)) if (store.has(key)) values.set(key, store.get(key))
    const applied = applyAdminLaterOp(values, op)
    for (const [key, value] of applied.writes) if (value === null) store.delete(key); else store.set(key, value)
    return applied.result
  }
  const read = vi.fn(async (s: AdminSessionClaim, nowMs: number, r: AdminLaterRead) =>
    step({ op: 'adminLaterRead', session: s, nowMs, read: r }))
  const act = vi.fn(async (s: AdminSessionClaim, nowMs: number, idempotencyId: string, a: AdminLaterAct, bodyHash: string) =>
    step({ op: 'adminLaterAct', session: s, nowMs, idempotencyId, bodyHash, act: a }))
  const laterLedger = { read, act, noteOutcome: vi.fn(), getMeAdmin: vi.fn() } as unknown as AdminLaterLedger
  return { store, laterLedger, read, act }
}
const spent = (store: Map<string, unknown>): number =>
  (store.get('admin:modelsTestSpend') as Record<string, number> | undefined)?.['2030-01-15'] ?? 0

const respond = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

function depsOf(laterLedger: AdminLaterLedger, fetchImpl: typeof fetch, clock: { now: number } = { now: T0 }) {
  const kv = memoryKv()
  return {
    respond, kv, laterLedger, fetchImpl,
    auth: { nowMs: () => clock.now, sha256Hex: async (t: string) => createHash('sha256').update(t).digest('hex'), verify: vi.fn(), fetchJwks: vi.fn() },
  } as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null; fetchImpl: typeof fetch }
}

const okReply = (text: string) => new Response(JSON.stringify({
  content: [{ type: 'text', text }], stop_reason: 'end_turn', model: 'model-new',
  usage: { input_tokens: 100, output_tokens: 50 },
}), { status: 200, headers: { 'content-type': 'application/json' } })

const call = async (path: 'test' | 'switch' | 'back', body: unknown, deps: ReturnType<typeof depsOf>, env = envOf()) =>
  handleAdminModelsSwitchWithSession(
    new Request(`https://relay.example/v1/admin/models/${path}`, { method: 'POST' }),
    env, deps, session, body, path,
  )

const oldEntry = { family: 'opus', model: 'model-old-a', maxInputTokens: 100000, thinking: false,
  price: { inputUsdPerMTok: 1, outputUsdPerMTok: 2 }, testedAt: null }
const record = JSON.stringify({
  v: 1, rev: 2,
  versions: { 'model-old-a': oldEntry },
  groups: { facts: { version: 'model-old-a', level: null } },
  previous: { facts: { version: 'model-old-a', level: 'high', entry: oldEntry } },
})

describe('models switch paths', () => {
  it('recognises the three paths', () => {
    expect(modelsSwitchPath('/v1/admin/models/test')).toBe('test')
    expect(modelsSwitchPath('/v1/admin/models/switch')).toBe('switch')
    expect(modelsSwitchPath('/v1/admin/models/back')).toBe('back')
    expect(modelsSwitchPath('/v1/admin/models/other')).toBeNull()
  })

  it('not an admin: the usual not found, no ledger call and no call', async () => {
    const { laterLedger } = fakeLedger()
    const fetchImpl = vi.fn()
    const res = await handleAdminModelsSwitch(
      new Request('https://relay.example/v1/admin/models/test', {
        method: 'POST', headers: { Origin: 'https://site.example', 'Content-Type': 'application/json' }, body: '{}',
      }), envOf(), depsOf(laterLedger, fetchImpl as unknown as typeof fetch), 'test',
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'No such route.' } })
    expect(laterLedger.read).not.toHaveBeenCalled()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('test good: one call, real usage cost, pass stored; second press with the same body makes no new call', async () => {
    const { laterLedger, store } = fakeLedger({ 'admin:modelsList': { v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [listEntry('model-new')] }, 'admin:modelsRecord': record })
    const fetchImpl = vi.fn(async () => okReply(JSON.stringify({ facts: [], chronology: [], questions: [] })))
    const deps = depsOf(laterLedger, fetchImpl as unknown as typeof fetch)
    const body = { group: 'facts', model: 'model-new', level: null, prices: PRICES }
    const res = await call('test', body, deps)
    expect(res.status).toBe(200)
    const ans = await res.json() as { passed: boolean; reason: null; costUsd: number; testedAtMs: number }
    expect(ans.passed).toBe(true)
    expect(ans.reason).toBeNull()
    expect(ans.costUsd).toBeGreaterThan(0)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const passes = parseModelTestPassesText(store.get('admin:modelsTests'))
    expect(passes).toHaveLength(1)
    expect(passes[0]?.group).toBe('facts')
    expect(JSON.stringify(ans)).not.toContain('invented prompt text')
    const again = await call('test', body, deps)
    expect(await again.json()).toEqual(ans)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('refuses not_offered and test_limit before any call', async () => {
    const { laterLedger } = fakeLedger({ 'admin:modelsList': { v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [listEntry('model-new')] } })
    const fetchImpl = vi.fn()
    const deps = depsOf(laterLedger, fetchImpl as unknown as typeof fetch)
    const res = await call('test', { group: 'facts', model: 'model-unknown', level: null, prices: PRICES }, deps)
    expect(await res.json()).toEqual({ refused: 'not_offered' })
    const dear = { inputPerMillionUsd: 100000, outputPerMillionUsd: 100000, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null }
    const res2 = await call('test', { group: 'facts', model: 'model-new', level: null, prices: dear, priceSeen: true }, deps)
    expect(await res2.json()).toEqual({ refused: 'test_limit' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('a live prompt record that cannot be read is refused not_usable before any call', async () => {
    const { laterLedger } = fakeLedger({ 'admin:modelsList': { v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [listEntry('model-new')] } })
    const prompts = memoryKv({ 'prompt:system.common': promptRecord('light') })
    // extract record present but not readable text: KV get throws is simulated by a bad JSON record
    ;(prompts as unknown as { get: (k: string) => Promise<string | null> }).get = async (k: string) =>
      k === 'prompt:extract' ? null : k === 'prompt:system.common' ? promptRecord('light') : null
    const fetchImpl = vi.fn()
    const res = await call('test', { group: 'facts', model: 'model-new', level: null, prices: PRICES },
      depsOf(laterLedger, fetchImpl as unknown as typeof fetch), envOf({ ARZI_PROMPTS: prompts }))
    expect(await res.json()).toEqual({ refused: 'not_usable' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('400 on the first of four calls: the other calls are not made, cost counts, no pass', async () => {
    const { laterLedger, store, act } = fakeLedger({ 'admin:modelsList': { v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [listEntry('model-new')] }, 'admin:modelsRecord': record })
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error' } }), { status: 400 }))
    const res = await call('test', { group: 'read', model: 'model-new', level: 'low',
      prices: { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.2, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null } },
      depsOf(laterLedger, fetchImpl as unknown as typeof fetch))
    const ans = await res.json() as { passed: boolean; reason: string }
    expect(ans.passed).toBe(false)
    expect(ans.reason).toBe('request')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(parseModelTestPassesText(store.get('admin:modelsTests'))).toHaveLength(0)
    expect(act).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(),
      expect.objectContaining({ act: 'recordModelTest' }))
  })

  it('429: could not be tested (no_answer), no second try', async () => {
    const { laterLedger } = fakeLedger({ 'admin:modelsList': { v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [listEntry('model-new')] } })
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error' } }), { status: 429 }))
    const res = await call('test', { group: 'facts', model: 'model-new', level: 'low', prices: PRICES }, depsOf(laterLedger, fetchImpl as unknown as typeof fetch))
    const ans = await res.json() as { passed: boolean; reason: string }
    expect(ans.passed).toBe(false)
    expect(ans.reason).toBe('no_answer')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('switch then back through the real ledger acts', async () => {
    const { laterLedger } = fakeLedger({
      'admin:modelsList': { v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [listEntry('model-new')] },
      'admin:modelsRecord': record,
    })
    const fetchImpl = vi.fn(async () => okReply(JSON.stringify({ facts: [], chronology: [], questions: [] })))
    const deps = depsOf(laterLedger, fetchImpl as unknown as typeof fetch)
    const testBody = { group: 'facts', model: 'model-new', level: null, prices: PRICES }
    expect((await (await call('test', testBody, deps)).json() as { passed: boolean }).passed).toBe(true)
    const sw = await call('switch', { ...testBody, priceSeen: true, reason: 'a ten letter reason', rev: 2 }, deps)
    expect(await sw.json()).toEqual({ applied: true, rev: 3 })
    const bk = await call('back', { group: 'facts', rev: 3 }, deps)
    expect(await bk.json()).toEqual({ applied: true, rev: 4 })
  })

  it('a live prompt of another group the record holds cannot be read: refused not_usable, nothing written', async () => {
    const rec2 = JSON.stringify({
      v: 1, rev: 2, versions: { 'model-old-a': oldEntry },
      groups: { facts: { version: 'model-old-a', level: null }, change: { version: 'model-old-a', level: null } },
      previous: {},
    })
    const mark = createHash('sha256').update(promptRecord('light')).digest('hex')
    const storedPass = { group: 'facts', model: 'model-new', level: null, prices: PRICES, promptMarks: [mark],
      atMs: T0 - 1000, costMicroUsd: 5 }
    const { laterLedger, store } = fakeLedger({
      'admin:modelsList': { v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [listEntry('model-new')] },
      'admin:modelsRecord': rec2, 'admin:modelsTests': JSON.stringify([storedPass]),
    })
    const badPrompts = memoryKv({
      'prompt:system.common': promptRecord('light'), 'prompt:extract': promptRecord('light'),
      'prompt:revise': '{not json', 'prompt:support_check': promptRecord('light'),
      'prompt:reading.summary': promptRecord('light'), 'prompt:reading.review': promptRecord('light'),
      'prompt:reading.followup': promptRecord('light'), 'prompt:reading.join': promptRecord('light'),
    })
    const fetchImpl = vi.fn()
    const before = JSON.stringify([...store].sort())
    const res = await call('switch', { group: 'facts', model: 'model-new', level: null, prices: PRICES,
      priceSeen: true, reason: 'cheaper checked by me', rev: 2 },
    depsOf(laterLedger, fetchImpl as unknown as typeof fetch), envOf({ ARZI_PROMPTS: badPrompts }))
    expect(await res.json()).toEqual({ refused: 'not_usable' })
    expect(JSON.stringify([...store].sort())).toBe(before)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  const LISTED = { 'admin:modelsList': { v: 1, lastGoodAtMs: T0, lastTryAtMs: T0, failed: false, entries: [listEntry('model-new')] } }
  const GOOD = JSON.stringify({ facts: [], chronology: [], questions: [] })
  const FACTS = { group: 'facts', model: 'model-new', level: null, prices: PRICES }
  const usual = (input: number, output: number) => ({ inputPerMillionUsd: input, outputPerMillionUsd: output, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null })
  const bigEnv = (group: string[]) => envOf({ ARZI_PROMPTS: memoryKv(Object.fromEntries([['prompt:system.common', promptRecord('light')],
    ...group.map((name) => [`prompt:${name}`, JSON.stringify({ ...JSON.parse(promptRecord('drafting')), text: 'x'.repeat(8000), maxOutputTokens: 24000 })])])) })
  const bodyOf = (fetchImpl: ReturnType<typeof vi.fn>, n = 0) => JSON.parse((fetchImpl.mock.calls[n] as [string, { body: string }])[1].body) as { max_tokens: number }

  it('ordinary prices and real prompt sizes: the test runs within its $0.50, with the output cap cut where needed', async () => {
    for (const [names, group, calls] of [[['extract'], 'facts', 1], [['reading.summary', 'reading.review', 'reading.followup', 'reading.join'], 'read', 4]] as const) {
      const { laterLedger, store } = fakeLedger(LISTED)
      const fetchImpl = vi.fn(async () => okReply(GOOD))
      await call('test', { ...FACTS, group, prices: usual(5, 25) }, depsOf(laterLedger, fetchImpl as unknown as typeof fetch), bigEnv([...names]))
      expect(fetchImpl.mock.calls.length).toBeGreaterThan(0)
      expect(fetchImpl.mock.calls.length).toBeLessThanOrEqual(calls)
      const cap = bodyOf(fetchImpl).max_tokens
      expect(cap).toBeGreaterThanOrEqual(2000)
      expect(cap * 25 * calls).toBeLessThanOrEqual(500_000)
      expect(spent(store)).toBeLessThanOrEqual(500_000)
    }
  })
  it('the draft group: one call for its prompt kind, however many section records are live', async () => {
    const { laterLedger } = fakeLedger(LISTED)
    const fetchImpl = vi.fn(async () => okReply(JSON.stringify({ paragraphs: [] })))
    await call('test', { ...FACTS, group: 'draft' }, depsOf(laterLedger, fetchImpl as unknown as typeof fetch),
      bigEnv(['section.facts', 'section.grounds', 'section.synopsis', 'doc.invented', 'section.prayer']))
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
  it('a kind without a live record: not_usable, no call', async () => {
    const { laterLedger } = fakeLedger(LISTED)
    const fetchImpl = vi.fn()
    const res = await call('test', { ...FACTS, group: 'read' }, depsOf(laterLedger, fetchImpl as unknown as typeof fetch), bigEnv(['reading.summary', 'reading.review']))
    expect(await res.json()).toEqual({ refused: 'not_usable' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
  it('the money is in the ledger before the first call and is settled to the real cost', async () => {
    const { laterLedger, store } = fakeLedger(LISTED)
    let during = 0
    const fetchImpl = vi.fn(async () => { during = spent(store); return okReply(GOOD) })
    await call('test', FACTS, depsOf(laterLedger, fetchImpl as unknown as typeof fetch))
    expect(during).toBeGreaterThanOrEqual(4000)
    expect(spent(store)).toBe(200)
    expect([...store.keys()].filter((key) => !key.startsWith('admin') && !key.startsWith('audit'))).toEqual([])
  })
  it('the day is full: refused in the ledger, no call', async () => {
    const { laterLedger, store } = fakeLedger({ ...LISTED, 'admin:modelsTestSpend': { '2030-01-15': 1_999_000 } })
    const fetchImpl = vi.fn()
    const res = await call('test', FACTS, depsOf(laterLedger, fetchImpl as unknown as typeof fetch))
    expect(await res.json()).toEqual({ refused: 'test_limit' })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(spent(store)).toBe(1_999_000)
  })
  it('no answer: the cost is unknown, so the reserved money stays counted', async () => {
    const { laterLedger, store } = fakeLedger(LISTED)
    const fetchImpl = vi.fn(async () => { throw new Error('network') })
    const res = await call('test', FACTS, depsOf(laterLedger, fetchImpl as unknown as typeof fetch))
    expect(await res.json()).toMatchObject({ passed: false, reason: 'no_answer' })
    expect(spent(store)).toBeGreaterThanOrEqual(4000)
  })
  it('pressed twice at once: one set of calls', async () => {
    const { laterLedger } = fakeLedger(LISTED)
    const fetchImpl = vi.fn(async () => okReply(GOOD))
    const deps = depsOf(laterLedger, fetchImpl as unknown as typeof fetch)
    const [first, second] = await Promise.all([call('test', FACTS, deps), call('test', FACTS, deps)])
    expect([first.status, second.status]).toEqual([200, 200])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
  it('a failed test can be run again a minute later, and a pass can be renewed later', async () => {
    const { laterLedger, store } = fakeLedger(LISTED)
    const clock = { now: T0 }
    let good = false
    const fetchImpl = vi.fn(async () => good ? okReply(GOOD) : new Response('{}', { status: 529 }))
    const deps = depsOf(laterLedger, fetchImpl as unknown as typeof fetch, clock)
    expect(await (await call('test', FACTS, deps)).json()).toMatchObject({ passed: false })
    good = true; clock.now = T0 + 60_000
    expect(await (await call('test', FACTS, deps)).json()).toMatchObject({ passed: true, testedAtMs: T0 + 60_000 })
    clock.now = T0 + 3_000_000
    expect(await (await call('test', FACTS, deps)).json()).toMatchObject({ passed: true, testedAtMs: T0 + 3_000_000 })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(parseModelTestPassesText(store.get('admin:modelsTests'))).toHaveLength(2)
  })
  it('a live prompt changed since the test: the next press tests again', async () => {
    const { laterLedger } = fakeLedger(LISTED)
    const fetchImpl = vi.fn(async () => okReply(GOOD))
    const deps = depsOf(laterLedger, fetchImpl as unknown as typeof fetch)
    await call('test', FACTS, deps)
    await call('test', FACTS, deps, bigEnv(['extract']))
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
  it('a pass that could not be stored is never reported as passed', async () => {
    const { laterLedger, act } = fakeLedger(LISTED)
    const real = act.getMockImplementation()!
    act.mockImplementation(async (s, n, id, a, h) => a.act === 'recordModelTest' ? { ok: false, reason: 'rate_limited' } as never : real(s, n, id, a, h))
    const res = await call('test', FACTS, depsOf(laterLedger, vi.fn(async () => okReply(GOOD)) as unknown as typeof fetch))
    expect(res.status).toBe(503)
  })
  it('401, 403 and 404 of the service say "request", not "format"', async () => {
    for (const status of [401, 403, 404]) {
      const { laterLedger } = fakeLedger(LISTED)
      const res = await call('test', FACTS, depsOf(laterLedger, vi.fn(async () => new Response('{}', { status })) as unknown as typeof fetch))
      expect(await res.json()).toMatchObject({ passed: false, reason: 'request' })
    }
  })
  it('MODELS_SWITCH_ON: only the two written words switch it on', () => {
    for (const [value, on] of [['true', true], ['1', true], [undefined, false], ['false', false], ['', false], ['on', false]] as const)
      expect(modelsSwitchOn({ MODELS_SWITCH_ON: value } as never)).toBe(on)
  })

  const recordWith = (groups: Record<string, unknown>, previous: Record<string, unknown>) => JSON.stringify({
    v: 1, rev: 2, versions: { 'model-old-a': oldEntry }, groups, previous,
  })

  it('Go back: another group\'s live prompt cannot be read, own group\'s readable -> applied (fx295 row 1)', async () => {
    const { laterLedger, store } = fakeLedger({ 'admin:modelsRecord': recordWith(
      { change: { version: 'model-old-a', level: 'high' }, support: { version: 'model-old-a', level: null } },
      { change: { version: 'model-old-a', level: null, entry: oldEntry } },
    ) })
    const prompts = memoryKv({
      'prompt:system.common': promptRecord('light'), 'prompt:extract': promptRecord('light'),
      'prompt:revise': promptRecord('light'), 'prompt:support_check': '{not json',
    })
    const res = await call('back', { group: 'change', rev: 2 }, depsOf(laterLedger, vi.fn() as unknown as typeof fetch),
      envOf({ ARZI_PROMPTS: prompts }))
    expect(await res.json()).toEqual({ applied: true, rev: 3 })
    const saved = JSON.parse(store.get('admin:modelsRecord') as string) as {
      groups: Record<string, unknown> }
    expect(saved.groups.change).toEqual({ version: 'model-old-a', level: null })
    expect(saved.groups.support).toEqual({ version: 'model-old-a', level: null })
  })

  it('Go back: both groups on High with live prompts at 2,000 -> applied for each (fx295 row 2)', async () => {
    const { laterLedger, store } = fakeLedger({ 'admin:modelsRecord': recordWith(
      { facts: { version: 'model-old-a', level: 'high' }, change: { version: 'model-old-a', level: 'high' } },
      { facts: { version: 'model-old-a', level: null, entry: oldEntry },
        change: { version: 'model-old-a', level: null, entry: oldEntry } },
    ) })
    const deps = depsOf(laterLedger, vi.fn() as unknown as typeof fetch)
    expect(await (await call('back', { group: 'facts', rev: 2 }, deps)).json()).toEqual({ applied: true, rev: 3 })
    expect(await (await call('back', { group: 'change', rev: 3 }, deps)).json()).toEqual({ applied: true, rev: 4 })
    const saved = JSON.parse(store.get('admin:modelsRecord') as string) as {
      groups: Record<string, { version: string; level: string | null }> }
    expect(saved.groups.facts).toEqual({ version: 'model-old-a', level: null })
    expect(saved.groups.change).toEqual({ version: 'model-old-a', level: null })
  })

  it('Go back: the own group\'s live prompt cannot be read -> applied (fx295 row 4)', async () => {
    const { laterLedger, store } = fakeLedger({ 'admin:modelsRecord': recordWith(
      { facts: { version: 'model-old-a', level: null } },
      { facts: { version: 'model-old-a', level: 'high', entry: oldEntry } },
    ) })
    const prompts = memoryKv({
      'prompt:system.common': promptRecord('light'), 'prompt:extract': '{not json',
      'prompt:revise': promptRecord('light'), 'prompt:support_check': promptRecord('light'),
    })
    const res = await call('back', { group: 'facts', rev: 2 }, depsOf(laterLedger, vi.fn() as unknown as typeof fetch),
      envOf({ ARZI_PROMPTS: prompts }))
    expect(await res.json()).toEqual({ applied: true, rev: 3 })
    const saved = JSON.parse(store.get('admin:modelsRecord') as string) as {
      groups: Record<string, unknown> }
    expect(saved.groups.facts).toEqual({ version: 'model-old-a', level: 'high' })
  })
})
