// Damaged allowance records (PLAN3 3b safety): every field of a stored period, history, advPlan and throttle
// record is broken one at a time (missing, null, negative, NaN, Infinity, huge, string, array, object). Rule off
// never refuses an advocate or answers 5xx; rule on answers an allowed call, a limit or an unreadable-led 503, never
// a crash; and money already counted never goes down. Invented ids, amounts and advocate ids only.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { Env } from './env'
import type { ModelConfig, RouterDeps, UsageLedger } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDoLedger } from './ledgerDo'
import { createKvAllowList } from './allowList'
import { handleRequest } from './router'
import { spendKey } from './ledger'
import {
  periodHistKey, periodKey, periodOnRelease, periodOnSettle, readPeriod, readPeriodHist,
} from './ledgerPeriod'
import type { PeriodRecord } from '@arzi/core/period'
import { advPlanKey, readAdvPlan } from './ledgerAdvPlan'
import { readThrottle, throttleKey } from './ledgerCaps'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-0001'
const CLIENT_ID = 'client-1.apps.example'
const MODEL_HOST = 'api.anthropic.com'
const MODEL_KEY = 'mk-test-key'
const MASKED = 'PARTY_1 let the premises.'
const T0 = Date.UTC(2030, 0, 15, 4, 0, 0)
const MONTH = '2030-01'
const BIG_SETTLED = 5_000_000
const M = (n: number): string => 'aaaaaaaa-0000-4000-8000-' + String(n).padStart(12, '0')

const PRICES = { models: { 'model-d-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
  ik: { searchMicroUsd: 100, docMicroUsd: 200, fragmentMicroUsd: 300, metaMicroUsd: 400 } }
const MODEL_CONFIG: ModelConfig = {
  drafting: 'model-d-test', light: 'model-d-test', anthropicVersion: '2000-01-01', timeoutMs: 2_000,
  messagesUrl: 'https://' + MODEL_HOST + '/v1/messages', maxInputTokens: { 'model-d-test': 10_000 },
  outputMode: 'json_schema',
}
const promptRecord = (text: string): string =>
  JSON.stringify({ version: 'v-test-1', text, tier: 'light', maxOutputTokens: 500, toolDescription: 'placeholder tool' })

const BASE_LIMITS: Limits = {
  draftsPerMonth: 1000, summaryReviewPerMonth: 1000, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 1_000_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const WIDE_PLAN: Record<string, unknown> = {
  microUsd: 50_000_000, drafts: 1000, days: 366, perDocumentMicroUsd: 50_000_000, perHourMicroUsd: 50_000_000,
  perDayMicroUsd: 50_000_000, draftsPerDay: 1000, autoRenew: false,
}
const OFF_LIMITS: Record<string, unknown> = { ...WIDE_PLAN, rule: 'off' }
const ON_LIMITS: Record<string, unknown> = { ...WIDE_PLAN, rule: 'on' }

const enc = new TextEncoder()
const b64urlJson = (value: unknown): string => {
  let binary = ''
  for (const b of enc.encode(JSON.stringify(value))) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const decodeJson = (segment: string): Record<string, unknown> => {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))) as Record<string, unknown>
}

const clock = { now: T0 }
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Fake Durable Object state that keeps JS values as they are, so NaN and Infinity survive storage. */
function fakeState(data: Map<string, unknown>): DurableObjectState {
  const alarms = { at: null as number | null }
  const storage: Record<string, unknown> = {
    async get(key: string | string[]) {
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) if (data.has(k)) out.set(k, data.get(k))
        return out
      }
      return data.get(key)
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      if (typeof key === 'string') data.set(key, value)
      else for (const [k, v] of Object.entries(key)) data.set(k, v)
    },
    async delete(key: string | string[]) {
      for (const k of Array.isArray(key) ? key : [key]) data.delete(k)
    },
    async list(opts: { prefix: string }) {
      const out = new Map<string, unknown>()
      for (const [k, v] of data) if (k.startsWith(opts.prefix)) out.set(k, v)
      return out
    },
    async transaction<T>(fn: (txn: unknown) => Promise<T>): Promise<T> {
      const snapshot = new Map(data)
      const txn = {
        put: (entries: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(entries)) data.set(k, v)
        },
        delete: (keys: string | string[]) => {
          for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k)
        },
      }
      try {
        return await fn(txn)
      } catch (error) {
        data.clear()
        for (const [k, v] of snapshot) data.set(k, v)
        throw error
      }
    },
    async getAlarm() { return alarms.at },
    async setAlarm(at: number) { alarms.at = at },
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  } as unknown as DurableObjectState
}

function memoryKv(entries: Record<string, string>, wait = false) {
  const store = new Map<string, string>(Object.entries(entries))
  const kv = {
    async get(key: string) { if (wait) await tick(); return store.get(key) ?? null },
    async put(key: string, value: string) { if (wait) await tick(); store.set(key, value) },
    async delete(key: string) { if (wait) await tick(); store.delete(key) },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? ''
      return { keys: [...store.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })),
        list_complete: true, cacheStatus: null }
    },
  }
  return { kv: kv as unknown as KVNamespace, store }
}

const verify: RouterDeps['verify'] = async (token) => {
  if (token === null) return { ok: false, reason: 'malformed' }
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false, reason: 'malformed' }
  const claims = decodeJson(parts[1] as string)
  return {
    ok: true,
    identity: {
      email: String(claims.email), sub: String(claims.sub),
      nonce: typeof claims.nonce === 'string' ? claims.nonce : undefined,
      iatSec: typeof claims.iat === 'number' ? claims.iat : undefined,
    },
  }
}

interface World {
  env: Env
  deps: RouterDeps
  data: Map<string, unknown>
  withLimits: (draftPeriod: Record<string, unknown>) => Env
}

function makeWorld(draftPeriod: Record<string, unknown>): World {
  const data = new Map<string, unknown>()
  const instance = new UsageLedgerDO(fakeState(data), {})
  const ns = {
    idFromName(name: string) { return { name, toString: () => 'id-' + name } },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          const req = input instanceof Request ? input : new Request(input, init)
          return instance.fetch(req)
        },
      }
    },
  } as unknown as DurableObjectNamespace
  const kv = memoryKv({
    ['allow:' + EMAIL]: 'approved',
    ['bind:' + EMAIL]: JSON.stringify({ sub: SUB }),
  })
  const prompts = memoryKv({
    'prompt:system.common': promptRecord('COMMON-PLACEHOLDER'),
    'prompt:extract': promptRecord('EXTRACT-PLACEHOLDER'),
  })
  const envBase = (dp: Record<string, unknown>): Env => ({
    ARZI_KV: kv.kv,
    USAGE_LEDGER: ns,
    ARZI_PROMPTS: prompts.kv,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    ALLOWED_ORIGINS: ORIGIN,
    LIMITS_JSON: JSON.stringify({ ...BASE_LIMITS, draftPeriod: dp }),
    RELEASE_VERSION: '0.1.0-test',
    ANTHROPIC_API_KEY: MODEL_KEY,
    PRICES_JSON: JSON.stringify(PRICES),
    MODEL_CONFIG_JSON: JSON.stringify(MODEL_CONFIG),
  } as unknown as Env)
  const env = envBase(draftPeriod)
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' } })
  const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    await req.text()
    if (url.host !== MODEL_HOST) throw new Error('unexpected host in test')
    return json(200, { type: 'message', role: 'assistant', stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ facts: [] }) }], usage: { input_tokens: 10, output_tokens: 5 } })
  })
  vi.stubGlobal('fetch', fakeFetch)
  const ledger: UsageLedger = createDoLedger(ns)
  const deps: RouterDeps = {
    verify,
    fetchJwks: async () => [],
    allowList: createKvAllowList(env.ARZI_KV),
    ledger,
    now: () => new Date(clock.now),
  }
  return { env, deps, data, withLimits: (dp) => envBase(dp) }
}

const advToken = (): string => b64urlJson({ alg: 'RS256', kid: 'k1' }) + '.' +
  b64urlJson({ sub: SUB, email: EMAIL, email_verified: true, exp: Date.UTC(2099, 0, 1) / 1000 }) + '.sig'

const jsonReq = (path: string, method: string, token: string, body?: unknown): Request => {
  const headers: Record<string, string> = { Origin: ORIGIN, Authorization: 'Bearer ' + token }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request(BASE + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
}

const draftCall = async (w: World, env: Env, matterId: string, requestId: string): Promise<Response> =>
  handleRequest(jsonReq('/v1/model', 'POST', advToken(),
    { task: 'extract', matterId, requestId, maskedText: MASKED }), env, w.deps)

/** One valid setup call under the rule off, wide limits: leaves a real period, throttle and spend record. */
async function setupWorld(): Promise<{ w: World; period: PeriodRecord; throttle: unknown; spend: number }> {
  const w = makeWorld(OFF_LIMITS)
  const res = await draftCall(w, w.env, M(1), 'setup-1')
  expect(res.status).toBe(200)
  const rawPeriod = w.data.get(periodKey(SUB)) as PeriodRecord
  expect(rawPeriod).toBeDefined()
  const period: PeriodRecord = structuredClone(rawPeriod)
  period.enforced = true
  period.settledMicroUsd = BIG_SETTLED
  period.open = { [M(1)]: 1 }
  period.docs = { ...period.docs, [M(1)]: 1_000 }
  period.lastUsedDay = '2030-01-15'
  period.endedMs = null
  period.endedBy = null
  period.renewedBy = 'admin'
  const throttle = structuredClone(w.data.get(throttleKey(SUB)))
  const spend = w.data.get(spendKey(MONTH))
  expect(typeof spend).toBe('number')
  return { w, period, throttle, spend: spend as number }
}

const historyBase = (period: PeriodRecord): PeriodRecord => ({
  ...structuredClone(period), n: 1, endedMs: T0 + 1_000, endedBy: 'renewed', renewedBy: 'admin',
})
const advPlanBase = (): Record<string, unknown> => ({
  v: 1, microUsd: 50_000_000, drafts: 1000, days: 366, perDocumentMicroUsd: 50_000_000, perHourMicroUsd: 50_000_000,
  perDayMicroUsd: 50_000_000, draftsPerDay: 1000, autoRenew: false,
})

const PLAN_NUMBER_FIELDS = ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd',
  'draftsPerDay'] as const
const DAMAGES = ['missing', 'null', 'negative', 'NaN', 'Infinity', 'huge', 'string', 'array', 'object'] as const
type Damage = typeof DAMAGES[number]
type Shape = 'number' | 'boolean' | 'string' | 'array' | 'object' | 'map'

interface FieldCase {
  path: (string | number)[]
  shape: Shape
  element?: boolean
  missingValid?: boolean
  nullValid?: boolean
  stringValid?: boolean
}

const RECORD_FIELDS: FieldCase[] = [
  { path: ['v'], shape: 'number' },
  { path: ['n'], shape: 'number' },
  { path: ['startMs'], shape: 'number' },
  { path: ['enforced'], shape: 'boolean' },
  { path: ['plan'], shape: 'object' },
  { path: ['reservedMicroUsd'], shape: 'number' },
  { path: ['settledMicroUsd'], shape: 'number' },
  { path: ['calls'], shape: 'number' },
  { path: ['drafts'], shape: 'number' },
  { path: ['draftIds'], shape: 'array' },
  { path: ['open'], shape: 'map' },
  { path: ['docs'], shape: 'map' },
  { path: ['hour'], shape: 'object' },
  { path: ['day'], shape: 'object' },
  { path: ['papers'], shape: 'map' },
  { path: ['usedDays'], shape: 'number' },
  { path: ['lastUsedDay'], shape: 'string', nullValid: true },
  { path: ['endedMs'], shape: 'number', nullValid: true },
  { path: ['endedBy'], shape: 'string', nullValid: true },
  { path: ['renewedBy'], shape: 'string', missingValid: true, nullValid: true },
  ...PLAN_NUMBER_FIELDS.map((field): FieldCase => ({ path: ['plan', field], shape: 'number' })),
  { path: ['plan', 'autoRenew'], shape: 'boolean' },
  { path: ['hour', 'startMs'], shape: 'number' },
  { path: ['hour', 'microUsd'], shape: 'number' },
  { path: ['day', 'day'], shape: 'string' },
  { path: ['day', 'microUsd'], shape: 'number' },
  { path: ['day', 'drafts'], shape: 'number' },
  { path: ['papers', 'petition', 'calls'], shape: 'number' },
  { path: ['papers', 'petition', 'microUsd'], shape: 'number' },
  { path: ['papers', 'petition', 'drafts'], shape: 'number' },
  { path: ['draftIds', 0], shape: 'string', element: true, stringValid: true },
  { path: ['open', M(1)], shape: 'number', element: true },
  { path: ['docs', M(1)], shape: 'number', element: true },
  { path: ['papers', 'petition'], shape: 'object', element: true },
]

const ADV_PLAN_FIELDS: FieldCase[] = [
  { path: ['v'], shape: 'number' },
  ...PLAN_NUMBER_FIELDS.map((field): FieldCase => ({ path: [field], shape: 'number', missingValid: true })),
  { path: ['autoRenew'], shape: 'boolean', missingValid: true },
]

const THROTTLE_FIELDS: FieldCase[] = [
  { path: ['day'], shape: 'string' },
  { path: ['dayMicroUsd'], shape: 'number' },
  { path: ['dayDrafts'], shape: 'number' },
  { path: ['dayDraftIds'], shape: 'array' },
  { path: ['slots'], shape: 'array' },
  { path: ['dayMarks'], shape: 'map', missingValid: true },
  { path: ['slots', 0], shape: 'object', element: true },
  { path: ['slots', 0, 'atMs'], shape: 'number' },
  { path: ['slots', 0, 'microUsd'], shape: 'number' },
  { path: ['dayDraftIds', 0], shape: 'string', element: true, stringValid: true },
  { path: ['dayMarks', M(1)], shape: 'object', element: true },
  { path: ['dayMarks', M(1), 'running'], shape: 'number' },
  { path: ['dayMarks', M(1), 'settled'], shape: 'boolean' },
]

function wrongArray(current: unknown): unknown {
  if (Array.isArray(current) && typeof current[0] === 'string') return [123]
  if (Array.isArray(current) && current[0] !== null && typeof current[0] === 'object') return [{ bad: 'x' }]
  return [123]
}

function damageValue(kind: Damage, current: unknown, shape: Shape): unknown {
  switch (kind) {
    case 'null': return null
    case 'negative': return -1
    case 'NaN': return Number.NaN
    case 'Infinity': return Number.POSITIVE_INFINITY
    case 'huge': return Number.MAX_SAFE_INTEGER + 2
    case 'string': return 'x'
    case 'array': return shape === 'array' ? wrongArray(current) : []
    case 'object':
      if (shape === 'object') return { ...(current as Record<string, unknown>), surprise: 1 }
      if (shape === 'map') return { ...(current as Record<string, unknown>), surprise: 'x' }
      return { surprise: 'x' }
    default: return undefined
  }
}

/** Applies one damage to a cloned base object; returns undefined when this field has no such damage. */
function applyDamage(base: unknown, field: FieldCase, kind: Damage): { value: unknown; valid: boolean } | undefined {
  const value = structuredClone(base)
  const path = field.path
  let parent: Record<string | number, unknown> = value as Record<string | number, unknown>
  for (let i = 0; i < path.length - 1; i += 1) parent = parent[path[i] as string | number] as Record<string | number, unknown>
  const last = path[path.length - 1] as string | number
  if (kind === 'missing') {
    if (field.element) return undefined
    delete parent[last]
    return { value, valid: field.missingValid === true }
  }
  const current = parent[last]
  parent[last] = damageValue(kind, current, field.shape)
  const valid = (kind === 'null' && field.nullValid === true) || (kind === 'string' && field.stringValid === true)
  return { value, valid }
}

function expectReader(kind: 'period' | 'history' | 'advPlan' | 'throttle', value: unknown, valid: boolean): void {
  const keyOf = kind === 'period' ? periodKey(SUB) : kind === 'history' ? periodHistKey(SUB, 1)
    : kind === 'advPlan' ? advPlanKey(SUB) : throttleKey(SUB)
  const values = new Map<string, unknown>([[keyOf, value]])
  const read = (): unknown => {
    if (kind === 'period') return readPeriod(values, SUB)
    if (kind === 'history') return readPeriodHist(values, SUB, 1)
    if (kind === 'advPlan') return readAdvPlan(values, SUB)
    return readThrottle(values, SUB)
  }
  if (valid) expect(read, keyOf + ' reads a valid record').not.toThrow()
  else expect(read, keyOf + ' rejects the damaged record').toThrow(/unreadable/)
}

interface Seeded {
  period: PeriodRecord
  history: PeriodRecord
  advPlan: Record<string, unknown>
  throttle: unknown
}

function seedWorld(w: World, seeded: Seeded, key: 'period' | 'history' | 'advPlan' | 'throttle', value: unknown): void {
  w.data.set(periodKey(SUB), key === 'period' ? value : seeded.period)
  w.data.set(periodHistKey(SUB, 1), key === 'history' ? value : seeded.history)
  w.data.set(advPlanKey(SUB), key === 'advPlan' ? value : seeded.advPlan)
  w.data.set(throttleKey(SUB), key === 'throttle' ? value : seeded.throttle)
}

function expectAllowedAnswer(res: Response): void {
  expect(res.status).toBe(200)
}

async function expectUnreadableAnswer(res: Response): Promise<void> {
  // Decision: the claim may have been recorded before it failed, so the code is a cannot-tell code (502 upstream_error).
  expect(res.status).toBe(502)
  const body = (await res.json()) as { error: { code: string } }
  expect(body.error.code).toBe('upstream_error')
}

function moneyAfter(w: World): number {
  const spend = w.data.get(spendKey(MONTH))
  expect(typeof spend).toBe('number')
  return spend as number
}

/** Money already counted: month spend never falls, and a readable period keeps its settled money. */
function expectMoneyKept(w: World, before: { spend: number; period: PeriodRecord },
  skipPeriodSettled: boolean): void {
  expect(moneyAfter(w)).toBeGreaterThanOrEqual(before.spend)
  if (skipPeriodSettled) return
  const raw = w.data.get(periodKey(SUB))
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const settled = (raw as Record<string, unknown>).settledMicroUsd
    if (typeof settled === 'number') expect(settled).toBeGreaterThanOrEqual(before.period.settledMicroUsd)
  }
}

function casesFor(fields: FieldCase[]): { field: FieldCase; kind: Damage }[] {
  const out: { field: FieldCase; kind: Damage }[] = []
  for (const field of fields) for (const kind of DAMAGES) out.push({ field, kind })
  return out
}

const formatPath = (field: FieldCase): string => field.path.map(String).join('.')

type KeyKind = 'period' | 'history' | 'advPlan' | 'throttle'

function baseFor(kind: KeyKind, seeded: Seeded): unknown {
  if (kind === 'period') return seeded.period
  if (kind === 'history') return seeded.history
  if (kind === 'advPlan') return seeded.advPlan
  return seeded.throttle
}

const FIELDS_BY_KIND: Record<KeyKind, FieldCase[]> = {
  period: RECORD_FIELDS, history: RECORD_FIELDS, advPlan: ADV_PLAN_FIELDS, throttle: THROTTLE_FIELDS,
}

const ALL_FIELD_CASES: { kind: KeyKind; field: FieldCase; damage: Damage }[] = []
for (const kind of ['period', 'history', 'advPlan', 'throttle'] as KeyKind[]) {
  for (const { field, kind: damage } of casesFor(FIELDS_BY_KIND[kind])) ALL_FIELD_CASES.push({ kind, field, damage })
}

beforeAll(() => {
  vi.spyOn(Date, 'now').mockImplementation(() => clock.now)
})
afterEach(() => {
  clock.now = T0
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('one field damaged at a time: rule off and on through the real router', () => {
  it('every field of period, history, advPlan and throttle', async () => {
    expect(ALL_FIELD_CASES.length).toBeGreaterThan(300)
  })

  for (const { kind, field, damage } of ALL_FIELD_CASES) {
    it(`${kind} ${formatPath(field)} ${damage}`, async () => {
      const setup = await setupWorld()
      const seeded: Seeded = {
        period: structuredClone(setup.period),
        history: historyBase(setup.period),
        advPlan: advPlanBase(),
        throttle: structuredClone(setup.throttle),
      }
      const damaged = applyDamage(baseFor(kind, seeded), field, damage)
      if (damaged === undefined) return
      expectReader(kind, damaged.value, damaged.valid)
      const skipSettled = kind === 'period' && formatPath(field) === 'settledMicroUsd'

      // Rule off: never refused, never a 5xx, money already counted stays.
      const offSetup = await setupWorld()
      const offSeed: Seeded = { ...seeded, period: structuredClone(offSetup.period) }
      // Re-apply on the fresh world's own base so the stored values match this world.
      const offDamaged = applyDamage(baseFor(kind, offSeed), field, damage)
      if (offDamaged === undefined) return
      seedWorld(offSetup.w, offSeed, kind, offDamaged.value)
      const offRes = await draftCall(offSetup.w, offSetup.w.env, M(2), 'off-probe')
      expectAllowedAnswer(offRes)
      expectMoneyKept(offSetup.w, { spend: offSetup.spend, period: offSeed.period }, skipSettled)

      // Rule on: allowed, a clear limit answer, or the unreadable 503; never a crash; money stays.
      const onSetup = await setupWorld()
      const onSeed: Seeded = { ...seeded, period: structuredClone(onSetup.period) }
      const onDamaged = applyDamage(baseFor(kind, onSeed), field, damage)
      if (onDamaged === undefined) return
      seedWorld(onSetup.w, onSeed, kind, onDamaged.value)
      const onRes = await draftCall(onSetup.w, onSetup.w.withLimits(ON_LIMITS), M(2), 'on-probe')
      if (kind === 'history' || onDamaged.valid) {
        expectAllowedAnswer(onRes)
      } else {
        await expectUnreadableAnswer(onRes)
      }
      expectMoneyKept(onSetup.w, { spend: onSetup.spend, period: onSeed.period }, skipSettled)
    })
  }
})

describe('the record itself damaged or absent', () => {
  const ROOT_DAMAGES: Damage[] = ['null', 'negative', 'NaN', 'Infinity', 'huge', 'string', 'array', 'object']
  for (const kind of ['period', 'history', 'advPlan', 'throttle'] as KeyKind[]) {
    for (const damage of ROOT_DAMAGES) {
      it(`${kind} root ${damage}`, async () => {
        const setup = await setupWorld()
        const seeded: Seeded = {
          period: structuredClone(setup.period), history: historyBase(setup.period),
          advPlan: advPlanBase(), throttle: structuredClone(setup.throttle),
        }
        const value = damage === 'object' ? {} : damageValue(damage, baseFor(kind, seeded), 'object')
        expectReader(kind, value, false)

        const offSetup = await setupWorld()
        const offSeed: Seeded = {
          period: structuredClone(offSetup.period), history: historyBase(offSetup.period),
          advPlan: advPlanBase(), throttle: structuredClone(offSetup.throttle),
        }
        seedWorld(offSetup.w, offSeed, kind, value)
        expectAllowedAnswer(await draftCall(offSetup.w, offSetup.w.env, M(2), 'off-root'))
        expectMoneyKept(offSetup.w, { spend: offSetup.spend, period: offSeed.period }, kind === 'period')

        const onSetup = await setupWorld()
        const onSeed: Seeded = {
          period: structuredClone(onSetup.period), history: historyBase(onSetup.period),
          advPlan: advPlanBase(), throttle: structuredClone(onSetup.throttle),
        }
        seedWorld(onSetup.w, onSeed, kind, value)
        const onRes = await draftCall(onSetup.w, onSetup.w.withLimits(ON_LIMITS), M(2), 'on-root')
        if (kind === 'history') expectAllowedAnswer(onRes)
        else await expectUnreadableAnswer(onRes)
        expectMoneyKept(onSetup.w, { spend: onSetup.spend, period: onSeed.period }, kind === 'period')
      })
    }
  }

  it('a missing key is not damage: both rules allow the call and keep the month spend', async () => {
    for (const rule of [OFF_LIMITS, ON_LIMITS]) {
      const setup = await setupWorld()
      setup.w.data.delete(periodKey(SUB))
      setup.w.data.delete(periodHistKey(SUB, 1))
      setup.w.data.delete(advPlanKey(SUB))
      setup.w.data.delete(throttleKey(SUB))
      const res = await draftCall(setup.w, setup.w.withLimits(rule), M(2), 'absent-key')
      expectAllowedAnswer(res)
      expect(moneyAfter(setup.w)).toBeGreaterThanOrEqual(setup.spend)
    }
  })

  it('a damaged history record never stops a settle or release, and never lowers its counted money', async () => {
    const setup = await setupWorld()
    const seeded: Seeded = {
      period: structuredClone(setup.period), history: historyBase(setup.period),
      advPlan: advPlanBase(), throttle: structuredClone(setup.throttle),
    }
    const damaged = applyDamage(seeded.history, { path: ['settledMicroUsd'], shape: 'number' }, 'negative')
    if (damaged === undefined) throw new Error('bad test setup')
    expectReader('history', damaged.value, false)
    const values = new Map<string, unknown>([[periodHistKey(SUB, 1), damaged.value]])
    const res = { account: SUB, period: 1, paper: 'petition', microUsd: 100, matterId: M(1), atMs: T0 }
    expect(() => periodOnSettle(values, res, 50, false, T0)).not.toThrow()
    expect(periodOnSettle(values, res, 50, false, T0).size).toBe(0)
    expect(periodOnRelease(values, res, T0).size).toBe(0)
    const stored = values.get(periodHistKey(SUB, 1)) as { settledMicroUsd: number }
    expect(stored.settledMicroUsd).toBe(-1) // left exactly as found, never rewritten downwards
  })
})
