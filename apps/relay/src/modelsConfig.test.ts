// PROV-1. Expects ./modelsConfig to export parseModelsConfig and resolveModel (contract: signaturesProvider.ts).
// Model ids, prices and keys here are invented placeholders: no real model choice or price of the owner.
import { describe, expect, it } from 'vitest'
import type { ModelPrice } from '@arzi/core/types'
import { parseModelsConfig, resolveModel } from './modelsConfig'
import { MODEL_TASK_NAMES, PROVIDER_ENDPOINTS, THINKING_MIN_OUTPUT_TOKENS, notConfiguredMessage }
  from './signaturesProvider'
import type { ModelTaskName, ModelsConfig, ResolveInput, Resolution } from './signaturesProvider'

const A_KEY = ['ak', 'test', 'Zorvan', '0042'].join('-')
const O_KEY = ['ok', 'test', 'Mirel', '7731'].join('-')
const PRICE: ModelPrice = { inputUsdPerMTok: 2, outputUsdPerMTok: 8 }
const prices = { models: { 'model-a-draft': PRICE, 'model-a-light': PRICE, 'model-o-think': PRICE, 'model-o-read': PRICE } }
const keys = { ANTHROPIC_API_KEY: A_KEY, OPENAI_API_KEY: O_KEY }

const anthropicDraft = { provider: 'anthropic', model: 'model-a-draft', maxInputTokens: 100_000, thinking: false }
const anthropicLight = { provider: 'anthropic', model: 'model-a-light', maxInputTokens: 50_000, thinking: false }
const openaiThink = { provider: 'openai', model: 'model-o-think', maxInputTokens: 120_000, thinking: true,
  maxOutputTokens: 16_000, reasoningEffort: 'medium' }
const base = (o: Record<string, unknown> = {}) => ({
  timeoutMs: 90_000, anthropic: { version: 'v-test', outputMode: 'json_schema' },
  drafting: anthropicDraft, light: anthropicLight, ...o,
})
const parsed = (o: Record<string, unknown> = {}): ModelsConfig => {
  const value = parseModelsConfig(JSON.stringify(base(o)))
  if (value === null) throw new Error('expected a config')
  return value
}
const resolve = (models: ModelsConfig, o: Partial<ResolveInput> = {}): Resolution =>
  resolveModel({ models, task: 'extract', tier: 'light', promptMaxOutputTokens: 900, prices, keys, ...o })
const setting = (r: Resolution): string => { if (r.ok) throw new Error('expected a refusal'); return r.setting }
const target = (r: Resolution) => { if (!r.ok) throw new Error('refused: ' + r.setting); return r.target }

describe('parseModelsConfig', () => {
  it('an absent MODELS_JSON is null: the MODEL_CONFIG_JSON path stays as it is', () => {
    expect(parseModelsConfig(undefined)).toBeNull()
  })

  it.each([['not JSON', '{'], ['an array', '[]'], ['a string', '"x"'], ['null', 'null']])(
    '%s never throws and refuses every use with the name MODELS_JSON', (_n, raw) => {
      const models = parseModelsConfig(raw)
      expect(models).not.toBeNull()
      if (models === null) return
      for (const task of MODEL_TASK_NAMES) {
        for (const tier of ['drafting', 'light'] as const) expect(setting(resolve(models, { task, tier }))).toBe('MODELS_JSON')
      }
    })

  it('an empty string is a present but broken MODELS_JSON, never the old path', () => {
    const models = parseModelsConfig('')
    expect(models).not.toBeNull()
    if (models !== null) expect(setting(resolve(models))).toBe('MODELS_JSON')
  })
})

describe('resolveModel: the choice', () => {
  it('the tier picks the use when no task override exists', () => {
    const models = parsed()
    expect(target(resolve(models, { tier: 'drafting' })).model).toBe('model-a-draft')
    expect(target(resolve(models, { tier: 'light' })).model).toBe('model-a-light')
  })

  it.each(MODEL_TASK_NAMES)('a task override for %s wins over the tier', (task) => {
    const models = parsed({ tasks: { [task]: openaiThink } })
    const t = target(resolve(models, { task, tier: 'drafting' }))
    expect(t).toMatchObject({ provider: 'openai', model: 'model-o-think', maxInputTokens: 120_000, maxOutputTokens: 16_000,
      apiKey: O_KEY, timeoutMs: 90_000, price: PRICE, options: { provider: 'openai', reasoningEffort: 'medium' } })
    // Another task without an override keeps its use.
    const other: ModelTaskName = task === 'extract' ? 'support_check' : 'extract'
    expect(target(resolve(models, { task: other, tier: 'drafting' })).model).toBe('model-a-draft')
  })

  it('an anthropic use goes to the fixed Messages address with its own key, version and output mode', () => {
    const t = target(resolve(parsed(), { tier: 'drafting' }))
    expect(t).toMatchObject({ provider: 'anthropic', apiKey: A_KEY, maxOutputTokens: 900,
      options: { provider: 'anthropic', version: 'v-test', outputMode: 'json_schema', messagesUrl: PROVIDER_ENDPOINTS.anthropic } })
  })

  it('an address, a url or a host written into MODELS_JSON changes nothing: the endpoint is fixed in code', () => {
    const models = parsed({ messagesUrl: 'https://evil.example/v1/messages', drafting: { ...anthropicDraft, url: 'https://evil.example' },
      anthropic: { version: 'v-test', outputMode: 'json_schema', messagesUrl: 'https://evil.example/v1/messages' } })
    const t = target(resolve(models, { tier: 'drafting' }))
    expect(JSON.stringify(t)).not.toContain('evil.example')
    if (t.options.provider === 'anthropic') expect(t.options.messagesUrl).toBe(PROVIDER_ENDPOINTS.anthropic)
  })

  it('reasoningEffort is optional for openai and null when absent', () => {
    const { reasoningEffort: _r, ...noEffort } = openaiThink
    const t = target(resolve(parsed({ light: noEffort })))
    expect(t.options).toEqual({ provider: 'openai', reasoningEffort: null })
  })

  it('the anthropic block is not needed when no chosen use is anthropic', () => {
    const models = parsed({ anthropic: undefined, drafting: openaiThink, light: openaiThink })
    expect(target(resolve(models)).provider).toBe('openai')
  })
})

describe('resolveModel: refusals name the setting, never a value', () => {
  const VALUE_WORDS = ['mistral-x', 'model-zz-unpriced', A_KEY, O_KEY, 'Zorvan', 'Mirel']
  const words = (name: string) => {
    expect(notConfiguredMessage(name)).toContain(name)
    for (const word of VALUE_WORDS) expect(name).not.toContain(word)
  }

  it('an unknown provider names the provider field of that use', () => {
    const s = setting(resolve(parsed({ light: { ...anthropicLight, provider: 'mistral-x' } })))
    expect(s).toBe('MODELS_JSON.light.provider'); words(s)
  })

  it('a bad override is refused under its own name and does not fall back to the use', () => {
    const models = parsed({ tasks: { reading_summary: { ...openaiThink, maxInputTokens: -1 } } })
    expect(setting(resolve(models, { task: 'reading_summary' }))).toBe('MODELS_JSON.tasks.reading_summary.maxInputTokens')
    // The others work on.
    expect(target(resolve(models, { task: 'reading_review' })).model).toBe('model-a-light')
    expect(target(resolve(models, { task: 'extract', tier: 'drafting' })).model).toBe('model-a-draft')
  })

  it('a bad use stops only that use', () => {
    const models = parsed({ drafting: { ...anthropicDraft, model: '' } })
    expect(setting(resolve(models, { tier: 'drafting' }))).toBe('MODELS_JSON.drafting.model')
    expect(target(resolve(models, { tier: 'light' })).model).toBe('model-a-light')
  })

  it.each([
    ['thinking missing', { thinking: undefined }, 'thinking'],
    ['thinking not a boolean', { thinking: 'yes' }, 'thinking'],
    ['maxInputTokens zero', { maxInputTokens: 0 }, 'maxInputTokens'],
    ['maxInputTokens a fraction', { maxInputTokens: 10.5 }, 'maxInputTokens'],
    ['maxOutputTokens not a number', { maxOutputTokens: '9000' }, 'maxOutputTokens'],
    ['reasoningEffort empty', { reasoningEffort: '' }, 'reasoningEffort'],
  ])('%s is refused by its field name', (_n, change, field) => {
    const s = setting(resolve(parsed({ light: { ...openaiThink, ...change } })))
    expect(s).toBe('MODELS_JSON.light.' + field); words(s)
  })

  it('reasoningEffort on an anthropic use is refused, never sent somewhere it means nothing', () => {
    expect(setting(resolve(parsed({ light: { ...anthropicLight, reasoningEffort: 'low' } }))))
      .toBe('MODELS_JSON.light.reasoningEffort')
  })

  it.each([['missing', undefined], ['empty', '']])('a %s OpenAI key is OPENAI_API_KEY; the anthropic uses work on', (_n, value) => {
    const models = parsed({ light: openaiThink })
    expect(setting(resolve(models, { keys: { ANTHROPIC_API_KEY: A_KEY, OPENAI_API_KEY: value } }))).toBe('OPENAI_API_KEY')
    expect(target(resolve(models, { tier: 'drafting', keys: { ANTHROPIC_API_KEY: A_KEY, OPENAI_API_KEY: value } })).provider)
      .toBe('anthropic')
  })

  it('a missing Anthropic key is ANTHROPIC_API_KEY, and the OpenAI key is never used in its place', () => {
    const r = resolve(parsed(), { keys: { OPENAI_API_KEY: O_KEY } })
    expect(setting(r)).toBe('ANTHROPIC_API_KEY')
  })

  it('a model without a price names PRICES_JSON and the use, never the model id', () => {
    const models = parsed({ light: { ...anthropicLight, model: 'model-zz-unpriced' } })
    const s = setting(resolve(models))
    expect(s).toBe('PRICES_JSON.models (MODELS_JSON.light)'); words(s)
    expect(setting(resolve(models, { prices: null }))).toBe('PRICES_JSON.models (MODELS_JSON.light)')
  })

  it('a bad cache-write price is refused under PRICES_JSON.models like any bad price', () => {
    for (const field of ['cacheWrite5mUsdPerMTok', 'cacheWrite1hUsdPerMTok'] as const) {
      for (const bad of [-1, '0.5', null]) {
        const rawPrices = { models: { ...prices.models, 'model-a-light': { ...PRICE, [field]: bad } } }
        const s = setting(resolve(parsed(), { prices: rawPrices as unknown as ResolveInput['prices'] }))
        expect(s).toBe('PRICES_JSON.models (MODELS_JSON.light)')
        words(s)
      }
    }
  })

  it('keeps good cache-write prices on the chosen target', () => {
    const withWrites = { models: { ...prices.models, 'model-a-light': { ...PRICE, cacheWrite5mUsdPerMTok: 3.5,
      cacheWrite1hUsdPerMTok: 5 } } }
    const price = target(resolve(parsed(), { prices: withWrites as unknown as ResolveInput['prices'] })).price
    expect(price).toEqual({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cacheWrite5mUsdPerMTok: 3.5, cacheWrite1hUsdPerMTok: 5 })
  })

  it('timeoutMs missing or bad is MODELS_JSON.timeoutMs', () => {
    expect(setting(resolve(parsed({ timeoutMs: undefined })))).toBe('MODELS_JSON.timeoutMs')
    expect(setting(resolve(parsed({ timeoutMs: -5 })))).toBe('MODELS_JSON.timeoutMs')
  })

  it('a missing or bad anthropic block is MODELS_JSON.anthropic for an anthropic use only', () => {
    expect(setting(resolve(parsed({ anthropic: undefined })))).toBe('MODELS_JSON.anthropic')
    expect(setting(resolve(parsed({ anthropic: { version: 'v', outputMode: 'stream' } })))).toBe('MODELS_JSON.anthropic')
  })

  it('a missing use is refused by its name', () => {
    expect(setting(resolve(parsed({ light: undefined })))).toBe('MODELS_JSON.light')
  })

  it('an unknown task name in tasks is refused as MODELS_JSON.tasks, not ignored', () => {
    const models = parsed({ tasks: { chat: openaiThink } })
    expect(setting(resolve(models))).toBe('MODELS_JSON.tasks')
  })
})

describe('resolveModel: output limits (decision 5)', () => {
  it('without a configured limit the prompt record\'s limit is the effective one', () => {
    expect(target(resolve(parsed(), { promptMaxOutputTokens: 1_200 })).maxOutputTokens).toBe(1_200)
  })

  it('a configured limit replaces the prompt record\'s, up or down', () => {
    expect(target(resolve(parsed({ light: { ...anthropicLight, maxOutputTokens: 6_000 } }))).maxOutputTokens).toBe(6_000)
    expect(target(resolve(parsed({ light: { ...anthropicLight, maxOutputTokens: 300 } }))).maxOutputTokens).toBe(300)
  })

  it.each([800, 1_000, 1_500])('a thinking model left at a reading prompt\'s %i tokens is refused, not raised', (limit) => {
    const { maxOutputTokens: _m, ...thinkNoLimit } = openaiThink
    const models = parsed({ light: thinkNoLimit })
    expect(setting(resolve(models, { task: 'reading_summary', promptMaxOutputTokens: limit })))
      .toBe('MODELS_JSON.light.maxOutputTokens')
  })

  it('a thinking model at exactly the floor is accepted, one below is refused', () => {
    expect(target(resolve(parsed({ light: { ...openaiThink, maxOutputTokens: THINKING_MIN_OUTPUT_TOKENS } }))).maxOutputTokens)
      .toBe(THINKING_MIN_OUTPUT_TOKENS)
    expect(setting(resolve(parsed({ light: { ...openaiThink, maxOutputTokens: THINKING_MIN_OUTPUT_TOKENS - 1 } }))))
      .toBe('MODELS_JSON.light.maxOutputTokens')
  })

  it('an override names its own path when its limit is too low', () => {
    const models = parsed({ tasks: { reading_join: { ...openaiThink, maxOutputTokens: 1_000 } } })
    expect(setting(resolve(models, { task: 'reading_join' }))).toBe('MODELS_JSON.tasks.reading_join.maxOutputTokens')
  })

  it('a limit under 16 or over 128000 is refused for every provider', () => {
    expect(setting(resolve(parsed({ light: { ...anthropicLight, maxOutputTokens: 15 } })))).toBe('MODELS_JSON.light.maxOutputTokens')
    expect(setting(resolve(parsed({ light: { ...anthropicLight, maxOutputTokens: 128_001 } })))).toBe('MODELS_JSON.light.maxOutputTokens')
    expect(setting(resolve(parsed(), { promptMaxOutputTokens: 10 }))).toBe('MODELS_JSON.light.maxOutputTokens')
  })
})

describe('resolveModel: thinkingLevel (A3)', () => {
  it.each(['low', 'medium', 'high'] as const)('%s on an anthropic use reaches the anthropic options', (level) => {
    const t = target(resolve(parsed({ light: { ...anthropicLight, thinkingLevel: level } })))
    expect(t.options).toEqual({ provider: 'anthropic', version: 'v-test', outputMode: 'json_schema',
      messagesUrl: PROVIDER_ENDPOINTS.anthropic, thinkingLevel: level })
  })

  it('not set: the anthropic options carry no level', () => {
    const t = target(resolve(parsed()))
    expect(t.options).toEqual({ provider: 'anthropic', version: 'v-test', outputMode: 'json_schema',
      messagesUrl: PROVIDER_ENDPOINTS.anthropic })
    expect('thinkingLevel' in t.options).toBe(false)
  })

  it('a task override carries its own level', () => {
    const models = parsed({ tasks: { reading_summary: { ...anthropicLight, thinkingLevel: 'high' } } })
    expect(target(resolve(models, { task: 'reading_summary' })).options)
      .toMatchObject({ provider: 'anthropic', thinkingLevel: 'high' })
  })

  it.each(['xhigh', 'max', 'none', 'MEDIUM', '', 7, null])('an anthropic use with thinkingLevel %s is refused by its name', (bad) => {
    const s = setting(resolve(parsed({ light: { ...anthropicLight, thinkingLevel: bad } })))
    expect(s).toBe('MODELS_JSON.light.thinkingLevel')
    expect(notConfiguredMessage(s)).toContain('MODELS_JSON.light.thinkingLevel')
  })

  it('a task override with a bad level is refused under the task name', () => {
    const models = parsed({ tasks: { reading_summary: { ...anthropicLight, thinkingLevel: 'max' } } })
    expect(setting(resolve(models, { task: 'reading_summary' }))).toBe('MODELS_JSON.tasks.reading_summary.thinkingLevel')
  })

  it.each(['low', 'medium', 'high', ''])('thinkingLevel %s set for openai is refused', (level) => {
    expect(setting(resolve(parsed({ light: { ...openaiThink, thinkingLevel: level } })))).toBe('MODELS_JSON.light.thinkingLevel')
  })
})
