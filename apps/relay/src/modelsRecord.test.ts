// M2a: modelsRecord.ts, the stored model settings laid over the settings file. Invented names only.
import { describe, expect, it } from 'vitest'
import { parsePrices } from '@arzi/core/prices'
import { parseModelsConfig, resolveModel } from './modelsConfig'
import { parseModelsRecord, withModelsRecord } from './modelsRecord'
import type { RecordGroupName } from './modelsRecord'
import { MODEL_TASK_NAMES, PROVIDER_ENDPOINTS } from './signaturesProvider'
import type { ModelTaskName, ModelsConfig } from './signaturesProvider'
import type { ModelConfig } from './signatures'
import type { Prices } from '@arzi/core/types'

const ANTHROPIC_KEY = 'key-invented-anthropic-1'
const OPENAI_KEY = 'key-invented-openai-2'
const KEYS = { ANTHROPIC_API_KEY: ANTHROPIC_KEY, OPENAI_API_KEY: OPENAI_KEY }

const pricesJson = JSON.stringify({
  models: {
    'model-a-1': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 },
    'model-b-2': { inputUsdPerMTok: 3, outputUsdPerMTok: 4 },
    'model-c-3': { inputUsdPerMTok: 5, outputUsdPerMTok: 6 },
  },
  ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 },
})

const settingsJson = JSON.stringify({
  timeoutMs: 120000,
  anthropic: { version: 'v-test-1', outputMode: 'json_schema' },
  drafting: { provider: 'anthropic', model: 'model-a-1', maxInputTokens: 200000, thinking: true, thinkingLevel: 'high' },
  light: { provider: 'anthropic', model: 'model-c-3', maxInputTokens: 100000, thinking: false },
  tasks: {
    revise_section: { provider: 'anthropic', model: 'model-a-1', maxInputTokens: 200000, thinking: true,
      thinkingLevel: 'medium', maxOutputTokens: 8000 },
    reading_review: { provider: 'anthropic', model: 'model-c-3', maxInputTokens: 100000, thinking: false,
      maxOutputTokens: 4500 },
  },
})

const pricesOf = (): Prices => parsePrices(pricesJson) as Prices
const settingsOf = (): ModelsConfig => parseModelsConfig(settingsJson) as ModelsConfig

const priceA = { inputUsdPerMTok: 1, outputUsdPerMTok: 2 }
const priceB = { inputUsdPerMTok: 3, outputUsdPerMTok: 4 }
const priceC = { inputUsdPerMTok: 5, outputUsdPerMTok: 6 }

const versionA = { family: 'opus', model: 'model-a-1', maxInputTokens: 200000, thinking: true, price: priceA, testedAt: null }
const versionC = { family: 'fable', model: 'model-c-3', maxInputTokens: 100000, thinking: false, price: priceC, testedAt: '2030-01-02' }
const versionB = { family: 'haiku', model: 'model-b-2', maxInputTokens: 120000, thinking: true,
  price: { inputUsdPerMTok: 7, outputUsdPerMTok: 8 }, testedAt: '2030-01-02' }

const recordOf = (o: Record<string, unknown> = {}) => JSON.stringify({
  v: 1,
  rev: 1,
  versions: { 'ver-b': versionB },
  groups: { facts: { version: 'ver-b', level: 'low' } },
  previous: {},
  ...o,
})

// The prompt record's tiers as live: drafted sections and the four reading tasks are drafting; the rest are light.
const DRAFTING_TASKS: readonly ModelTaskName[] = ['draft_section', 'reading_summary', 'reading_review',
  'reading_followup', 'reading_join']
const tierOf = (task: ModelTaskName) => (DRAFTING_TASKS.includes(task) ? 'drafting' : 'light')

const resolveAll = (models: ModelsConfig | null, prices: Prices | null) =>
  MODEL_TASK_NAMES.map((task: ModelTaskName) => resolveModel({
    models: models as ModelsConfig, task, tier: tierOf(task),
    promptMaxOutputTokens: 4000, prices, keys: KEYS,
  }))

describe('withModelsRecord: no record (null)', () => {
  it('no record: the same two objects, unchanged', () => {
    const models = settingsOf()
    const prices = pricesOf()
    const before = resolveAll(models, prices)
    const out = withModelsRecord(models, prices, null)
    expect(out).toEqual({ models, prices, source: 'settings_file', damaged: false, covers: [] })
    expect(out.models).toBe(models)
    expect(out.prices).toBe(prices)
    expect(resolveAll(out.models, out.prices)).toEqual(before)
    expect(JSON.stringify(resolveAll(out.models, out.prices))).toBe(JSON.stringify(before))
  })
})

describe('withModelsRecord: a good record', () => {
  it('group facts -> model-b-2 at level low; extract uses it, every other task as today', () => {
    const models = settingsOf()
    const prices = pricesOf()
    const before = resolveAll(models, prices)
    const out = withModelsRecord(models, prices, recordOf())
    expect(out.damaged).toBe(false)
    expect(out.source).toBe('panel')
    expect(out.prices).not.toBe(prices)
    expect(out.models).not.toBe(models)
    // the values given are untouched
    expect(prices.models['model-b-2']).toEqual(priceB)
    expect(models.tasks).not.toHaveProperty('extract')
    const after = resolveAll(out.models, out.prices)
    expect(after[0]).toEqual({
      ok: true,
      target: {
        provider: 'anthropic',
        model: 'model-b-2',
        maxInputTokens: 120000,
        maxOutputTokens: 4000,
        price: { inputUsdPerMTok: 7, outputUsdPerMTok: 8 },
        apiKey: ANTHROPIC_KEY,
        timeoutMs: 120000,
        options: { provider: 'anthropic', version: 'v-test-1', outputMode: 'json_schema',
          messagesUrl: PROVIDER_ENDPOINTS.anthropic, thinkingLevel: 'low' },
      },
    })
    expect(after.slice(1)).toEqual(before.slice(1))
    expect(out.prices?.models['model-b-2']).toEqual({ inputUsdPerMTok: 7, outputUsdPerMTok: 8 })
  })

  it('group read covers all four reading tasks; draft, change and support map to their tasks', () => {
    const models = settingsOf()
    const prices = pricesOf()
    const raw = recordOf({
      versions: { 'ver-a': versionA, 'ver-b': versionB, 'ver-c': versionC },
      groups: {
        draft: { version: 'ver-a', level: 'high' },
        facts: { version: 'ver-b', level: 'low' },
        change: { version: 'ver-a', level: 'medium' },
        support: { version: 'ver-c', level: null },
        read: { version: 'ver-c', level: 'low' },
      },
    })
    const out = withModelsRecord(models, prices, raw)
    expect(out.damaged).toBe(false)
    expect(out.source).toBe('panel')
    const byTask = Object.fromEntries(MODEL_TASK_NAMES.map((task, i) => [task, resolveAll(out.models, out.prices)[i]]))
    for (const task of ['reading_summary', 'reading_review', 'reading_followup', 'reading_join']) {
      expect(byTask[task]).toMatchObject({ ok: true, target: { model: 'model-c-3',
        options: { thinkingLevel: 'low' } } })
    }
    expect(byTask.draft_section).toMatchObject({ ok: true, target: { model: 'model-a-1',
      options: { thinkingLevel: 'high' } } })
    expect(byTask.revise_section).toMatchObject({ ok: true, target: { model: 'model-a-1',
      maxOutputTokens: 8000, options: { thinkingLevel: 'medium' } } })
    expect(byTask.support_check).toMatchObject({ ok: true, target: { model: 'model-c-3' } })
    expect(byTask.extract).toMatchObject({ ok: true, target: { model: 'model-b-2' } })
    // the task's own existing maxOutputTokens is kept
    expect(byTask.reading_review).toMatchObject({ ok: true, target: { maxOutputTokens: 4500 } })
  })

  it('all five groups with today values: the same result as no record', () => {
    // without the per-task reading override, every reading task takes the drafting use as the record's read group does
    const settings = JSON.parse(settingsJson) as { tasks: Record<string, unknown> }
    delete settings.tasks.reading_review
    const models = parseModelsConfig(JSON.stringify(settings)) as ModelsConfig
    const prices = pricesOf()
    const before = resolveAll(models, prices)
    const raw = recordOf({
      versions: { 'ver-a': versionA, 'ver-c': versionC },
      groups: {
        draft: { version: 'ver-a', level: 'high' },
        facts: { version: 'ver-c', level: null },
        change: { version: 'ver-a', level: 'medium' },
        support: { version: 'ver-c', level: null },
        // the reading tasks take the drafting use today: model-a-1, thinking with level high
        read: { version: 'ver-a', level: 'high' },
      },
    })
    const out = withModelsRecord(models, prices, raw)
    expect(out.damaged).toBe(false)
    expect(out.covers.length).toBe(MODEL_TASK_NAMES.length)
    expect(out.prices).toEqual(prices)
    expect(resolveAll(out.models, out.prices)).toEqual(before)
    expect(JSON.stringify(resolveAll(out.models, out.prices))).toBe(JSON.stringify(before))
  })

  it('a version entry used by no group is allowed and ignored', () => {
    const models = settingsOf()
    const prices = pricesOf()
    const unused = { family: 'haiku', model: 'model-z-9', maxInputTokens: 50000, thinking: false,
      price: { inputUsdPerMTok: 99, outputUsdPerMTok: 98 }, testedAt: null }
    const out = withModelsRecord(models, prices, recordOf({ versions: { 'ver-b': versionB, 'ver-z': unused } }))
    expect(out.damaged).toBe(false)
    expect(out.source).toBe('panel')
    expect(out.prices?.models['model-z-9']).toBeUndefined()
    expect(resolveAll(out.models, out.prices)[0]).toMatchObject({ ok: true, target: { model: 'model-b-2' } })
  })
})

describe('withModelsRecord: damaged records', () => {
  const damagedCases: Array<[string, string]> = [
    ['broken JSON', '{not json'],
    ['wrong type', '"just a string"'],
    ['unknown group', recordOf({ groups: { extra: { version: 'ver-b', level: 'low' } } })],
    ['unknown field', recordOf({ comment: 'x' })],
    ['unknown field in a version entry', recordOf({ versions: { 'ver-b': { ...versionB, note: 'x' } } })],
    ['missing price', recordOf({ versions: { 'ver-b': { ...versionB, price: undefined } } })],
    ['price 0', recordOf({ versions: { 'ver-b': { ...versionB, price: { inputUsdPerMTok: 0, outputUsdPerMTok: 8 } } } })],
    ['negative price', recordOf({ versions: { 'ver-b': { ...versionB, price: { inputUsdPerMTok: 7, outputUsdPerMTok: -1 } } } })],
    ['price not a number', recordOf({ versions: { 'ver-b': { ...versionB, price: { inputUsdPerMTok: '7', outputUsdPerMTok: 8 } } } })],
    ['ceiling 0', recordOf({ versions: { 'ver-b': { ...versionB, maxInputTokens: 0 } } })],
  ]
  for (const [name, raw] of damagedCases) {
    it(`${name}: settings file for ALL groups, damaged true, never half a record`, () => {
      const models = settingsOf()
      const prices = pricesOf()
      const before = resolveAll(models, prices)
      const out = withModelsRecord(models, prices, raw)
      expect(out).toEqual({ models, prices, source: 'settings_file', damaged: true, covers: [] })
      expect(out.models).toBe(models)
      expect(out.prices).toBe(prices)
      expect(resolveAll(out.models, out.prices)).toEqual(before)
    })
  }

  it('level xhigh or max: damaged', () => {
    for (const level of ['xhigh', 'max']) {
      const out = withModelsRecord(settingsOf(), pricesOf(), recordOf({ groups: { facts: { version: 'ver-b', level } } }))
      expect(out).toMatchObject({ source: 'settings_file', damaged: true })
      expect(out.models).toEqual(settingsOf())
    }
  })

  it('group draft with the family Sonnet: damaged, drafted sections stay on Opus', () => {
    const sonnet = { ...versionB, family: 'sonnet' }
    const raw = recordOf({ versions: { 'ver-s': sonnet }, groups: { draft: { version: 'ver-s', level: 'low' } } })
    const models = settingsOf()
    const prices = pricesOf()
    const out = withModelsRecord(models, prices, raw)
    expect(out).toEqual({ models, prices, source: 'settings_file', damaged: true, covers: [] })
    expect(out.models).toBe(models)
  })

  it('provider other than Anthropic, or an address in the record: damaged', () => {
    const withProvider = recordOf({ versions: { 'ver-b': { ...versionB, provider: 'openai' } } })
    const withAddress = recordOf({ versions: { 'ver-b': { ...versionB, model: 'https://relay.invalid/v1/messages' } } })
    const withUrlField = recordOf({ messagesUrl: 'https://relay.invalid/v1/messages' })
    for (const raw of [withProvider, withAddress, withUrlField]) {
      const out = withModelsRecord(settingsOf(), pricesOf(), raw)
      expect(out).toMatchObject({ source: 'settings_file', damaged: true })
    }
  })

  it('the settings file already has another price for the name and a group outside the record uses it: damaged', () => {
    // support_check is outside the record and the settings file sends it to model-b-2 at price 3/4
    const settings = JSON.parse(settingsJson) as Record<string, unknown>
    settings.tasks = { support_check: { provider: 'anthropic', model: 'model-b-2', maxInputTokens: 100000, thinking: false } }
    const models = parseModelsConfig(JSON.stringify(settings)) as ModelsConfig
    const prices = pricesOf()
    const out = withModelsRecord(models, prices, recordOf())
    expect(out).toEqual({ models, prices, source: 'settings_file', damaged: true, covers: [] })
    expect(out.models).toBe(models)
  })

  it('another price in the settings file for a name no group outside the record uses is replaced in a copy', () => {
    const models = settingsOf()
    const prices = pricesOf()
    const out = withModelsRecord(models, prices, recordOf())
    expect(out.damaged).toBe(false)
    expect(out.prices?.models['model-b-2']).toEqual({ inputUsdPerMTok: 7, outputUsdPerMTok: 8 })
    expect(prices.models['model-b-2']).toEqual(priceB)
  })

  it('the settings file itself is unreadable: the same refusal as today, the record never repairs it', () => {
    const prices = pricesOf()
    for (const rawModels of ['{broken', JSON.stringify({ timeoutMs: 120000, tasks: 'nope' })]) {
      const models = parseModelsConfig(rawModels) as ModelsConfig
      const before = resolveModel({ models, task: 'extract', tier: 'light', promptMaxOutputTokens: 4000,
        prices, keys: KEYS })
      expect(before.ok).toBe(false)
      const out = withModelsRecord(models, prices, recordOf())
      expect(out).toEqual({ models, prices, source: 'settings_file', damaged: false, covers: [] })
      expect(out.models).toBe(models)
      expect(resolveModel({ models: out.models as ModelsConfig, task: 'extract', tier: 'light',
        promptMaxOutputTokens: 4000, prices: out.prices, keys: KEYS })).toEqual(before)
    }
  })

  it('MODELS_JSON absent: the record takes no part, damaged false, source settings file', () => {
    const prices = pricesOf()
    for (const raw of [recordOf(), '{broken']) {
      const out = withModelsRecord(null, prices, raw)
      expect(out).toEqual({ models: null, prices, source: 'settings_file', damaged: false, covers: [] })
      expect(out.prices).toBe(prices)
    }
  })
})

describe('withModelsRecord: tiers as live (the lead\'s two changes)', () => {
  const settingsWithLimits = (): ModelsConfig => {
    const settings = JSON.parse(settingsJson) as { drafting: Record<string, unknown>; light: Record<string, unknown>;
      tasks?: unknown }
    settings.drafting.maxOutputTokens = 16000
    settings.light.maxOutputTokens = 3000
    delete settings.tasks
    return parseModelsConfig(JSON.stringify(settings)) as ModelsConfig
  }

  it('revise_section (change) keeps the light limit; the reading tasks (read) keep the drafting one', () => {
    const models = settingsWithLimits()
    const prices = pricesOf()
    const lightVersion = { family: 'sonnet', model: 'model-c-3', maxInputTokens: 100000, thinking: false,
      price: priceC, testedAt: null }
    const raw = recordOf({
      versions: { 'ver-l': lightVersion, 'ver-c': versionC },
      groups: { change: { version: 'ver-l', level: null }, read: { version: 'ver-c', level: null } },
    })
    const out = withModelsRecord(models, prices, raw)
    expect(out.damaged).toBe(false)
    const byTask = Object.fromEntries(MODEL_TASK_NAMES.map((task, i) => [task, resolveAll(out.models, out.prices)[i]]))
    expect(byTask.revise_section).toMatchObject({ ok: true, target: { model: 'model-c-3', maxOutputTokens: 3000 } })
    for (const task of ['reading_summary', 'reading_followup', 'reading_join'] as const) {
      expect(byTask[task]).toMatchObject({ ok: true, target: { model: 'model-c-3', maxOutputTokens: 16000 } })
    }
  })

  it('two versions of one name with two prices in one record: damaged', () => {
    const models = settingsOf()
    const prices = pricesOf()
    const raw = recordOf({
      versions: { 'ver-1': versionC, 'ver-2': { ...versionC, price: { inputUsdPerMTok: 9, outputUsdPerMTok: 10 } } },
      groups: { facts: { version: 'ver-1', level: null }, support: { version: 'ver-2', level: null } },
    })
    const out = withModelsRecord(models, prices, raw)
    expect(out).toEqual({ models, prices, source: 'settings_file', damaged: true, covers: [] })
    expect(out.models).toBe(models)
  })

  it('the same name with the same price twice in one record: allowed', () => {
    const models = settingsOf()
    const prices = pricesOf()
    const raw = recordOf({
      versions: { 'ver-1': versionC, 'ver-2': { ...versionC, testedAt: null } },
      groups: { facts: { version: 'ver-1', level: null }, support: { version: 'ver-2', level: null } },
    })
    const out = withModelsRecord(models, prices, raw)
    expect(out.damaged).toBe(false)
    expect(out.source).toBe('panel')
    expect(out.covers).toEqual(['extract', 'support_check'])
  })
})

describe('withModelsRecord: covers', () => {
  const byGroup: Record<RecordGroupName, readonly ModelTaskName[]> = {
    draft: ['draft_section'],
    facts: ['extract'],
    change: ['revise_section'],
    support: ['support_check'],
    read: ['reading_summary', 'reading_review', 'reading_followup', 'reading_join'],
  }
  for (const task of MODEL_TASK_NAMES) {
    const group = (Object.keys(byGroup) as RecordGroupName[]).find((g) => byGroup[g].includes(task)) as RecordGroupName
    const tasks = byGroup[group]
    it(`a record with the group of ${task} covers its group's tasks and no task of another group`, () => {
      const raw = recordOf({
        versions: { 'ver-a': versionA, 'ver-c': versionC },
        groups: { [group]: { version: group === 'draft' ? 'ver-a' : 'ver-c', level: null } },
      })
      const out = withModelsRecord(settingsOf(), pricesOf(), raw)
      expect(out.damaged).toBe(false)
      expect([...out.covers].sort()).toEqual([...tasks].sort())
      expect(out.covers).toContain(task)
      for (const other of MODEL_TASK_NAMES) {
        if (tasks.includes(other)) continue
        expect(out.covers).not.toContain(other)
      }
    })
  }
})

describe('withModelsRecord: MODELS_JSON absent, MODEL_CONFIG_JSON present (the live case)', () => {
  const legacyConfig = (o: Partial<ModelConfig> = {}): ModelConfig => ({
    drafting: 'model-a-1',
    light: 'model-c-3',
    anthropicVersion: 'v-legacy-1',
    timeoutMs: 90000,
    messagesUrl: PROVIDER_ENDPOINTS.anthropic,
    maxInputTokens: { 'model-a-1': 200000, 'model-c-3': 100000 },
    outputMode: 'forced_tool',
    ...o,
  })

  it('a good record: models built from legacy, the record groups covered, the rest as the legacy uses say', () => {
    const prices = pricesOf()
    const legacy = legacyConfig()
    const out = withModelsRecord(null, prices, recordOf(), legacy)
    expect(out.damaged).toBe(false)
    expect(out.source).toBe('panel')
    expect(out.covers).toEqual(['extract'])
    const models = out.models as ModelsConfig
    expect(models.whole).toBeNull()
    expect(models.timeoutMs).toBe(90000)
    expect(models.anthropic).toEqual({ version: 'v-legacy-1', outputMode: 'forced_tool' })
    expect(models.uses).toEqual({
      drafting: { provider: 'anthropic', model: 'model-a-1', maxInputTokens: 200000, thinking: false },
      light: { provider: 'anthropic', model: 'model-c-3', maxInputTokens: 100000, thinking: false },
    })
    const extract = resolveModel({ models, task: 'extract', tier: 'light', promptMaxOutputTokens: 4000,
      prices: out.prices, keys: KEYS })
    expect(extract).toMatchObject({ ok: true, target: { provider: 'anthropic', model: 'model-b-2',
      maxInputTokens: 120000, maxOutputTokens: 4000, price: { inputUsdPerMTok: 7, outputUsdPerMTok: 8 },
      timeoutMs: 90000, options: { provider: 'anthropic', version: 'v-legacy-1', outputMode: 'forced_tool',
        messagesUrl: PROVIDER_ENDPOINTS.anthropic, thinkingLevel: 'low' } } })
    // a task outside the record resolves as the legacy uses say; the legacy path reads the prompt limit itself
    const draft = resolveModel({ models, task: 'draft_section', tier: 'drafting', promptMaxOutputTokens: 4000,
      prices: out.prices, keys: KEYS })
    expect(draft).toMatchObject({ ok: true, target: { provider: 'anthropic', model: 'model-a-1',
      maxInputTokens: 200000, maxOutputTokens: 4000, price: priceA, timeoutMs: 90000,
      options: { provider: 'anthropic', version: 'v-legacy-1', outputMode: 'forced_tool',
        messagesUrl: PROVIDER_ENDPOINTS.anthropic } } })
    expect((draft as { ok: true; target: { options: Record<string, unknown> } }).target.options)
      .not.toHaveProperty('thinkingLevel')
    expect(models.tasks).not.toHaveProperty('draft_section')
    // the prices given are untouched; the copy carries the record's price for its name
    expect(out.prices?.models['model-b-2']).toEqual({ inputUsdPerMTok: 7, outputUsdPerMTok: 8 })
    expect(prices.models['model-b-2']).toEqual(priceB)
  })

  it('legacy.messagesUrl is not the fixed provider address: the record covers nothing, damaged false', () => {
    const prices = pricesOf()
    const out = withModelsRecord(null, prices, recordOf(), legacyConfig({ messagesUrl: 'https://relay.invalid/v1/messages' }))
    expect(out).toEqual({ models: null, prices, source: 'settings_file', damaged: false, covers: [] })
    expect(out.prices).toBe(prices)
  })

  it('no record or a damaged one: models stays null', () => {
    const prices = pricesOf()
    expect(withModelsRecord(null, prices, null, legacyConfig()))
      .toEqual({ models: null, prices, source: 'settings_file', damaged: false, covers: [] })
    expect(withModelsRecord(null, prices, '{broken', legacyConfig()))
      .toEqual({ models: null, prices, source: 'settings_file', damaged: true, covers: [] })
    expect(withModelsRecord(null, prices, recordOf({ groups: { draft: { version: 'ver-b', level: 'low' } } }), legacyConfig()))
      .toEqual({ models: null, prices, source: 'settings_file', damaged: true, covers: [] })
  })

  it('the record names a legacy model at another price while a task outside the record uses it in legacy: damaged', () => {
    const prices = pricesOf()
    const other = { ...versionC, price: { inputUsdPerMTok: 9, outputUsdPerMTok: 10 } }
    const raw = recordOf({ versions: { 'ver-o': other }, groups: { facts: { version: 'ver-o', level: null } } })
    const out = withModelsRecord(null, prices, raw, legacyConfig())
    expect(out).toEqual({ models: null, prices, source: 'settings_file', damaged: true, covers: [] })
  })
})

describe('parseModelsRecord', () => {
  it('reads a good record with every field', () => {
    expect(parseModelsRecord(recordOf())).toEqual({
      v: 1,
      rev: 1,
      versions: { 'ver-b': versionB },
      groups: { facts: { version: 'ver-b', level: 'low' } },
      previous: {},
    })
  })

  it('returns null for absent, broken or wrongly typed input', () => {
    expect(parseModelsRecord(null)).toBeNull()
    expect(parseModelsRecord('{not json')).toBeNull()
    expect(parseModelsRecord('[]')).toBeNull()
    expect(parseModelsRecord(recordOf({ v: 2 }))).toBeNull()
    expect(parseModelsRecord(recordOf({ rev: -1 }))).toBeNull()
    expect(parseModelsRecord(recordOf({ previous: { facts: { version: 'ver-b', level: 'max', entry: versionB } } }))).toBeNull()
    expect(parseModelsRecord(recordOf({ groups: { facts: { version: 'missing', level: 'low' } } }))).toBeNull()
    expect(parseModelsRecord(recordOf({ versions: { 'ver-b': { ...versionB, family: 'other' } } }))).toBeNull()
    expect(parseModelsRecord(recordOf({ versions: { 'ver-b': { ...versionB, testedAt: 5 } } }))).toBeNull()
  })
})
