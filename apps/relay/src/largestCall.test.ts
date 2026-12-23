// PLAN3 3b: the largestCallMicroUsdOf bound (largestCall.ts), built from configured prices, input ceiling, output
// limit and the measured-request bound. Invented prices, ceilings and model ids only.
import { describe, expect, it } from 'vitest'
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { estimateMaxCost, parsePrices } from '@arzi/core/prices'
import { reserveInputTokens } from '@arzi/core/reserve'
import { MAX_OUTPUT_TOKENS } from './signaturesProvider'
import type { ModelsConfig } from './signaturesProvider'
import { parseModelConfig } from './config'
import { largestCallMicroUsdOf } from './largestCall'
import type { PromptOutputLimit } from './largestCall'
import { parseModelsConfig } from './modelsConfig'

const PRICES_JSON = JSON.stringify({
  models: {
    'model-a': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
    'model-b': { inputUsdPerMTok: 1, outputUsdPerMTok: 5 },
  },
  ik: { searchMicroUsd: 1, docMicroUsd: 2, fragmentMicroUsd: 3, metaMicroUsd: 4 },
})
const prices = parsePrices(PRICES_JSON)

const configWith = (ceilings: Record<string, number>) =>
  parseModelConfig(JSON.stringify({
    drafting: 'model-a', light: 'model-b', anthropicVersion: 'v-1', timeoutMs: 120000,
    messagesUrl: 'https://relay.invalid/v1/messages', maxInputTokens: ceilings, outputMode: 'json_schema',
  }))
const config = configWith({ 'model-a': 200_000, 'model-b': 100_000 })!

/** The same sum the reserve uses, written out independently: the test's own copy of the definition. */
const boundOf = (model: string, ceiling: number, output: number): number =>
  estimateMaxCost({
    maxInputTokens: reserveInputTokens({ systemBytes: MAX_MODEL_BODY_BYTES, userBytes: 0, toolBytes: 0, ceiling }),
    maxOutputTokens: output,
    price: prices.models[model]!,
  })

/** Prompt records whose tier could not be read: counted for every use and task, so a test using them keeps the
 *  highest figure of the old bound wherever the tier is not what the test is about. */
const unknownTier = (...limits: number[]): PromptOutputLimit[] =>
  limits.map((maxOutputTokens) => ({ name: 'extract', tier: null, maxOutputTokens }))

describe('largestCallMicroUsdOf: legacy MODEL_CONFIG_JSON path', () => {
  it('takes the largest reserve of the two configured models with the prompt output limit', () => {
    const a = boundOf('model-a', 200_000, 4_000)
    const b = boundOf('model-b', 100_000, 4_000)
    expect(largestCallMicroUsdOf({ prices, config, models: null, promptLimits: unknownTier(4_000, 800) }))
      .toBe(Math.max(a, b))
    expect(largestCallMicroUsdOf({ prices, config, models: null, promptLimits: unknownTier(4_000, 800) })).toBe(a)
  })

  it('caps the measured request at the input ceiling, and lets the measured-request bound cap a larger ceiling', () => {
    // Ceiling 200_000 below the 400_000-byte body cap: the bound reserves the ceiling itself.
    expect(reserveInputTokens({ systemBytes: MAX_MODEL_BODY_BYTES, userBytes: 0, toolBytes: 0, ceiling: 200_000 }))
      .toBe(200_000)
    // Ceiling 1_000_000 above it: the bound reserves body cap + envelope (400_000 + 1_000), not the ceiling.
    const big = configWith({ 'model-a': 1_000_000, 'model-b': 100_000 })!
    expect(reserveInputTokens({ systemBytes: MAX_MODEL_BODY_BYTES, userBytes: 0, toolBytes: 0, ceiling: 1_000_000 }))
      .toBe(401_000)
    expect(largestCallMicroUsdOf({ prices, config: big, models: null, promptLimits: unknownTier(4_000) }))
      .toBe(boundOf('model-a', 1_000_000, 4_000))
  })

  it('absent or damaged settings: null (the answer leaves the field out)', () => {
    expect(largestCallMicroUsdOf({ prices: null, config, models: null, promptLimits: unknownTier(4_000) })).toBeNull()
    expect(largestCallMicroUsdOf({ prices, config: null, models: null, promptLimits: unknownTier(4_000) })).toBeNull()
    // No readable prompt output limit: the output limit is unknown, so nothing is claimed.
    expect(largestCallMicroUsdOf({ prices, config, models: null, promptLimits: unknownTier() })).toBeNull()
    expect(largestCallMicroUsdOf({ prices, config, models: null, promptLimits: unknownTier(0, -1) })).toBeNull()
    // A config with no ceilings for its models: nothing usable.
    const unknown = configWith({ 'model-x': 200_000 })
    expect(largestCallMicroUsdOf({ prices, config: unknown, models: null, promptLimits: unknownTier(4_000) })).toBeNull()
  })
})

describe('largestCallMicroUsdOf: MODELS_JSON path', () => {
  const modelsWith = (raw: Record<string, unknown>) => parseModelsConfig(JSON.stringify({
    timeoutMs: 120000,
    anthropic: { version: 'v-1', outputMode: 'json_schema' },
    ...raw,
  }))

  it('takes the largest reserve across the uses and task overrides, with each output limit', () => {
    const models = modelsWith({
      drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 300_000, thinking: false, maxOutputTokens: 16_000 },
      light: { provider: 'anthropic', model: 'model-b', maxInputTokens: 100_000, thinking: false },
      tasks: {
        reading_summary: {
          provider: 'anthropic', model: 'model-a', maxInputTokens: 250_000, thinking: false, maxOutputTokens: 4_000,
        },
      },
    })
    const drafting = boundOf('model-a', 300_000, 16_000)
    // A use with no maxOutputTokens of its own uses the prompt record's limit (the largest readable one).
    const light = boundOf('model-b', 100_000, 4_000)
    const task = boundOf('model-a', 250_000, 4_000)
    expect(largestCallMicroUsdOf({ prices, config: null, models, promptLimits: unknownTier(4_000, 800) }))
      .toBe(Math.max(drafting, light, task))
    expect(Math.max(drafting, light, task)).toBe(drafting)
    // Without a readable prompt limit, a use that sets its own limit still bounds the answer.
    expect(largestCallMicroUsdOf({
      prices, config: null,
      models: modelsWith({
        drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 300_000, thinking: false, maxOutputTokens: 16_000 },
        light: { provider: 'anthropic', model: 'model-b', maxInputTokens: 100_000, thinking: false },
      }),
      promptLimits: unknownTier(),
    })).toBe(drafting)
  })

  it('takes MODELS_JSON over MODEL_CONFIG_JSON, as the routes do', () => {
    const models = modelsWith({
      drafting: { provider: 'anthropic', model: 'model-b', maxInputTokens: 100_000, thinking: false, maxOutputTokens: 2_000 },
      light: { provider: 'anthropic', model: 'model-b', maxInputTokens: 100_000, thinking: false, maxOutputTokens: 2_000 },
    })
    expect(largestCallMicroUsdOf({ prices, config, models, promptLimits: unknownTier(4_000) }))
      .toBe(boundOf('model-b', 100_000, 2_000))
  })

  it('absent or damaged settings: null', () => {
    // MODELS_JSON present but unreadable: the whole file is refused.
    expect(largestCallMicroUsdOf({
      prices, config, models: parseModelsConfig('{'), promptLimits: unknownTier(4_000),
    })).toBeNull()
    // A damaged tasks block refuses every task.
    expect(largestCallMicroUsdOf({
      prices, config, models: parseModelsConfig(JSON.stringify({
        timeoutMs: 120000, drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 100_000, thinking: false },
        light: { provider: 'anthropic', model: 'model-b', maxInputTokens: 100_000, thinking: false }, tasks: 'nope',
      })),
      promptLimits: unknownTier(4_000),
    })).toBeNull()
    // A use with no price for its model is skipped; with no usable use the answer is null.
    const models = modelsWith({
      drafting: { provider: 'anthropic', model: 'model-x', maxInputTokens: 100_000, thinking: false, maxOutputTokens: 2_000 },
      light: { provider: 'anthropic', model: 'model-y', maxInputTokens: 100_000, thinking: false, maxOutputTokens: 2_000 },
    })
    expect(largestCallMicroUsdOf({ prices, config: null, models, promptLimits: unknownTier(4_000) })).toBeNull()
    expect(largestCallMicroUsdOf({ prices: null, config: null, models, promptLimits: unknownTier() })).toBeNull()
  })

  it('uses each use\'s own output limit where MODELS_JSON gives one, else the largest prompt limit', () => {
    const models = modelsWith({
      drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 200_000, thinking: false, maxOutputTokens: 2_000 },
      light: { provider: 'anthropic', model: 'model-b', maxInputTokens: 300_000, thinking: false },
    })
    const drafting = boundOf('model-a', 200_000, 2_000)
    const light = boundOf('model-b', 300_000, 30_000)
    // model-a keeps its own 2_000 limit even though a prompt record allows 30_000; model-b, with none of its own,
    // takes the largest usable prompt record limit (30_000, not the smaller 500).
    expect(largestCallMicroUsdOf({ prices, config: null, models, promptLimits: unknownTier(30_000, 500) }))
      .toBe(Math.max(drafting, light))
    expect(Math.max(drafting, light)).toBe(light)
    expect(drafting).not.toBe(boundOf('model-a', 200_000, 30_000))
  })
})

describe('largestCallMicroUsdOf: damaged output limits', () => {
  it('prices an old-path prompt limit above the output ceiling in full, as the legacy routes reserve it', () => {
    // The legacy MODEL_CONFIG_JSON routes never enforce MAX_OUTPUT_TOKENS, so a prompt record's 200_000 limit is
    // sent and reserved as 200_000. Clamping it to the ceiling would state a figure that is too low.
    const full = Math.max(
      boundOf('model-a', 200_000, 200_000),
      boundOf('model-b', 100_000, 200_000),
    )
    expect(largestCallMicroUsdOf({
      prices, config, models: null,
      promptLimits: unknownTier(200_000, 4_000, 0, -5, Number.NaN, Infinity, 1.5),
    })).toBe(full)
    expect(largestCallMicroUsdOf({
      prices, config, models: null, promptLimits: unknownTier(200_000),
    })).toBe(boundOf('model-a', 200_000, 200_000))
    // Damaged prompt records alone carry no usable limit: nothing can be bounded.
    expect(largestCallMicroUsdOf({
      prices, config, models: null,
      promptLimits: unknownTier(Number.NaN, Infinity, 0, -1, 2.5),
    })).toBeNull()
  })

  it('clamps a MODELS_JSON prompt limit above the ceiling, where modelsConfig refuses it', () => {
    const models = {
      whole: null, timeoutMs: 120_000, anthropic: { version: 'v-1', outputMode: 'json_schema' },
      uses: {
        drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 200_000, thinking: false },
        light: { provider: 'anthropic', model: 'model-b', maxInputTokens: 100_000, thinking: false },
      },
      tasks: {},
    } as unknown as ModelsConfig
    // Both uses fall back to the prompt record limit, clamped to the ceiling the MODELS_JSON route enforces.
    expect(largestCallMicroUsdOf({ prices, config: null, models, promptLimits: unknownTier(200_000) }))
      .toBe(Math.max(
        boundOf('model-a', 200_000, MAX_OUTPUT_TOKENS),
        boundOf('model-b', 100_000, MAX_OUTPUT_TOKENS),
      ))
  })

  it('clamps a MODELS_JSON use limit above the ceiling and falls back when its own limit is damaged', () => {
    const models = {
      whole: null, timeoutMs: 120_000, anthropic: { version: 'v-1', outputMode: 'json_schema' },
      uses: {
        drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 200_000, thinking: false, maxOutputTokens: 1_000_000 },
        light: { provider: 'anthropic', model: 'model-b', maxInputTokens: 100_000, thinking: false, maxOutputTokens: 0 },
      },
      tasks: {},
    } as unknown as ModelsConfig
    // drafting clamps to the ceiling; light's zero is damaged, so the largest usable prompt limit (3_000) applies.
    expect(largestCallMicroUsdOf({ prices, config: null, models, promptLimits: unknownTier(3_000) }))
      .toBe(Math.max(boundOf('model-a', 200_000, MAX_OUTPUT_TOKENS), boundOf('model-b', 100_000, 3_000)))
  })
})

describe('largestCallMicroUsdOf: safe arithmetic at and above the measured-request bound', () => {
  it('prices a ceiling above the measured-request bound with the 401_000-token body bound', () => {
    for (const ceiling of [401_000, 401_001, 500_000, Number.MAX_SAFE_INTEGER]) {
      const wide = configWith({ 'model-a': ceiling, 'model-b': 100_000 })!
      expect(largestCallMicroUsdOf({ prices, config: wide, models: null, promptLimits: unknownTier(4_000) }))
        .toBe(Math.max(boundOf('model-a', 401_000, 4_000), boundOf('model-b', 100_000, 4_000)))
    }
  })

  it('returns null rather than a wrong figure when the ceiling or the price leaves the exact range', () => {
    for (const ceiling of [2 ** 60, Number.NaN, Infinity, -1, 0, 1.5]) {
      const bad = { ...config, maxInputTokens: { 'model-a': ceiling, 'model-b': 100_000 } } as unknown as typeof config
      // The damaged model-a ceiling is skipped; the valid model-b still bounds the answer.
      expect(largestCallMicroUsdOf({ prices, config: bad, models: null, promptLimits: unknownTier(4_000) }))
        .toBe(boundOf('model-b', 100_000, 4_000))
    }
    const allBad = { ...config, maxInputTokens: { 'model-a': 2 ** 60, 'model-b': 0 } } as unknown as typeof config
    expect(largestCallMicroUsdOf({ prices, config: allBad, models: null, promptLimits: unknownTier(4_000) })).toBeNull()
    // A price that makes the product past the largest exact whole number of micro-USD is unknown, not rounded.
    const hugePrice = {
      ...prices,
      models: {
        'model-a': { inputUsdPerMTok: 1e15, outputUsdPerMTok: 10 },
        'model-b': { inputUsdPerMTok: 1e15, outputUsdPerMTok: 10 },
      },
    }
    expect(largestCallMicroUsdOf({ prices: hugePrice, config, models: null, promptLimits: unknownTier(4_000) })).toBeNull()
  })
})

// The bound is built from the output limits a real call uses: the tasks of /v1/model are extract, draft_section,
// revise_section and support_check, and the tasks of /v1/reading are the four reading.* calls. A text-only prompt
// record (system.common, system.language.hi) never sets a call's output limit, and a use or task with no limit of
// its own takes only the prompt records it can actually read.
describe('largestCallMicroUsdOf: output limits no call uses', () => {
  it('never counts a text-only prompt record (system.common, system.language.hi) as an output limit', () => {
    const prompts: PromptOutputLimit[] = [
      { name: 'section.grounds', tier: 'drafting', maxOutputTokens: 4_000 },
      { name: 'extract', tier: 'light', maxOutputTokens: 4_000 },
      { name: 'system.common', tier: 'drafting', maxOutputTokens: 200_000 },
      { name: 'system.language.hi', tier: 'light', maxOutputTokens: 200_000 },
    ]
    const drafting = boundOf('model-a', 200_000, 4_000)
    const light = boundOf('model-b', 100_000, 4_000)
    expect(largestCallMicroUsdOf({ prices, config, models: null, promptLimits: prompts }))
      .toBe(Math.max(drafting, light))
    expect(Math.max(drafting, light)).toBe(drafting)
    // Priced with the text-only 200_000 limit the figure would be much higher: 2_400_000 on model-a alone.
    expect(drafting).not.toBe(boundOf('model-a', 200_000, 200_000))
  })

  it('prices each legacy model with only the prompt records whose tier names it', () => {
    const legacy = configWith({ 'model-a': 100_000, 'model-b': 300_000 })!
    const drafting = boundOf('model-a', 100_000, 16_000)
    const light = boundOf('model-b', 300_000, 800)
    const prompts: PromptOutputLimit[] = [
      { name: 'section.grounds', tier: 'drafting', maxOutputTokens: 16_000 },
      { name: 'extract', tier: 'light', maxOutputTokens: 800 },
    ]
    expect(largestCallMicroUsdOf({ prices, config: legacy, models: null, promptLimits: prompts }))
      .toBe(Math.max(drafting, light))
    expect(Math.max(drafting, light)).toBe(drafting)
    // The light model priced with the drafting record's 16_000 limit would be 380_000 and win the bound.
    expect(drafting).not.toBe(boundOf('model-a', 100_000, 800))
    expect(largestCallMicroUsdOf({ prices, config: legacy, models: null, promptLimits: prompts }))
      .not.toBe(boundOf('model-b', 300_000, 16_000))
  })

  it('a use with no limit of its own takes only the prompt records its tier can reach', () => {
    const models = parseModelsConfig(JSON.stringify({
      timeoutMs: 120000, anthropic: { version: 'v-1', outputMode: 'json_schema' },
      drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 200_000, thinking: false, maxOutputTokens: 2_000 },
      light: { provider: 'anthropic', model: 'model-b', maxInputTokens: 300_000, thinking: false },
    }))
    const prompts: PromptOutputLimit[] = [
      { name: 'section.grounds', tier: 'drafting', maxOutputTokens: 30_000 },
      { name: 'extract', tier: 'light', maxOutputTokens: 800 },
      { name: 'system.common', tier: 'light', maxOutputTokens: 30_000 },
    ]
    const drafting = boundOf('model-a', 200_000, 2_000)
    const light = boundOf('model-b', 300_000, 800)
    expect(largestCallMicroUsdOf({ prices, config: null, models, promptLimits: prompts }))
      .toBe(Math.max(drafting, light))
    expect(Math.max(drafting, light)).toBe(drafting)
    // The light use priced with the drafting record's 30_000 limit would be 450_000 and win the bound.
    expect(drafting).not.toBe(boundOf('model-b', 300_000, 30_000))
  })

  it('a task override with no limit of its own takes only the prompt records its task reads', () => {
    const models = parseModelsConfig(JSON.stringify({
      timeoutMs: 120000, anthropic: { version: 'v-1', outputMode: 'json_schema' },
      drafting: { provider: 'anthropic', model: 'model-a', maxInputTokens: 100_000, thinking: false, maxOutputTokens: 2_000 },
      light: { provider: 'anthropic', model: 'model-a', maxInputTokens: 100_000, thinking: false, maxOutputTokens: 2_000 },
      tasks: { reading_summary: { provider: 'anthropic', model: 'model-b', maxInputTokens: 300_000, thinking: false } },
    }))
    const prompts: PromptOutputLimit[] = [
      { name: 'section.grounds', tier: 'drafting', maxOutputTokens: 30_000 },
      { name: 'reading.summary', tier: 'light', maxOutputTokens: 800 },
    ]
    const use = boundOf('model-a', 100_000, 2_000)
    const task = boundOf('model-b', 300_000, 800)
    expect(largestCallMicroUsdOf({ prices, config: null, models, promptLimits: prompts }))
      .toBe(Math.max(use, task))
    expect(Math.max(use, task)).toBe(task)
    // A section record's 30_000 limit is not a reading_summary limit: priced with it the task would be 450_000.
    expect(task).not.toBe(boundOf('model-b', 300_000, 30_000))
  })
})
