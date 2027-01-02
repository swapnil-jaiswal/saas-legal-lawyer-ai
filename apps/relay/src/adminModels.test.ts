// Piece M1 (relay half): adminModels.ts, the pure answer of the models admin read. Invented names only.
import { describe, expect, it } from 'vitest'
import { parsePrices } from '@arzi/core/prices'
import { parseModelConfig } from './config'
import { parseModelsConfig } from './modelsConfig'
import { PROVIDER_ENDPOINTS } from './signaturesProvider'
import { adminModelsOf, promptTaskOf } from './adminModels'
import type { AdminModelsInput, AdminModelsPrompt } from './adminModels'

const MONTH = '2030-01'
const PROMPT_TEXT = 'TEXT-SECRET-xyz'
const ANTHROPIC_KEY = 'key-invented-anthropic-1'
const OPENAI_KEY = 'key-invented-openai-2'
const ADDRESS = 'https://relay.invalid/v1/messages'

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

const configJson = JSON.stringify({
  drafting: 'model-a', light: 'model-b', anthropicVersion: 'v-test-1', timeoutMs: 120000,
  messagesUrl: ADDRESS, maxInputTokens: { 'model-a': 200000, 'model-b': 100000 }, outputMode: 'json_schema',
})

const promptRecord = (tier: 'drafting' | 'light') =>
  JSON.stringify({ version: 'v-test-1', text: PROMPT_TEXT, tier, maxOutputTokens: 4000, toolDescription: 'tool text' })

const prompts: AdminModelsPrompt[] = [
  { name: 'extract', raw: promptRecord('light') },
  { name: 'section.grounds', raw: promptRecord('drafting') },
  { name: 'reading.summary', raw: promptRecord('light') },
  { name: 'system.common', raw: promptRecord('light') },
  { name: 'system.language.hi', raw: promptRecord('light') },
  { name: 'not.a.real.prompt', raw: promptRecord('light') },
]

const base = (o: Partial<AdminModelsInput> = {}): AdminModelsInput => ({
  month: MONTH,
  prompts,
  models: parseModelsConfig(modelsJson),
  config: null,
  prices: parsePrices(pricesJson),
  keys: { ANTHROPIC_API_KEY: ANTHROPIC_KEY, OPENAI_API_KEY: OPENAI_KEY },
  rows: null,
  ...o,
})

describe('promptTaskOf', () => {
  it('maps each prompt name that is sent as its own request, and nothing else', () => {
    expect(promptTaskOf('extract')).toBe('extract')
    expect(promptTaskOf('support_check')).toBe('support_check')
    expect(promptTaskOf('revise')).toBe('revise_section')
    expect(promptTaskOf('revise.changes')).toBe('revise_section')
    expect(promptTaskOf('section.grounds')).toBe('draft_section')
    expect(promptTaskOf('doc.written_statement.relief')).toBe('draft_section')
    expect(promptTaskOf('reading.summary')).toBe('reading_summary')
    expect(promptTaskOf('reading.review')).toBe('reading_review')
    expect(promptTaskOf('reading.followup')).toBe('reading_followup')
    expect(promptTaskOf('reading.join')).toBe('reading_join')
    expect(promptTaskOf('system.common')).toBeNull()
    expect(promptTaskOf('system.language.hi')).toBeNull()
    expect(promptTaskOf('not.a.real.prompt')).toBeNull()
  })
})

describe('adminModelsOf', () => {
  it('no counts yet: every live prompt row with its model and level, counts null, steady order', () => {
    expect(adminModelsOf(base())).toEqual({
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
  })

  it('rows come in the same order whatever the prompt list order', () => {
    const reversed = [...prompts].reverse()
    expect(adminModelsOf(base({ prompts: reversed }))).toEqual(adminModelsOf(base()))
  })

  it('counts for the model set now go in rows; an older model or an fn without a record goes in otherModels', () => {
    const answer = adminModelsOf(base({
      rows: [
        { fn: 'extract', model: 'model-b', calls: 2, microUsd: 300, answeredModel: 'model-answered-a' },
        { fn: 'extract', model: 'model-old', calls: 1, microUsd: 50 },
        { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' },
        { fn: 'other', model: 'other', calls: 9, microUsd: 10 },
      ],
    }))
    expect(answer.rows).toEqual([
      { fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300, answeredModel: 'model-answered-a' },
      { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null, answeredModel: null },
      { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: null, microUsd: null, answeredModel: null },
    ])
    expect(answer.otherModels).toEqual([
      { fn: 'extract', model: 'model-old', calls: 1, microUsd: 50, answeredModel: null },
      { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' },
      { fn: 'other', model: 'other', calls: 9, microUsd: 10, answeredModel: null },
    ])
  })

  it('a damaged prompt record: that row has model null, the others are right', () => {
    const damaged: AdminModelsPrompt[] = prompts.map((p) => (p.name === 'extract' ? { name: p.name, raw: '{' } : p))
    const answer = adminModelsOf(base({ prompts: damaged }))
    expect(answer.rows).toEqual([
      { fn: 'extract', task: 'extract', model: null, level: null, calls: null, microUsd: null, answeredModel: null },
      { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null, answeredModel: null },
      { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: null, microUsd: null, answeredModel: null },
    ])
  })

  it('MODELS_JSON damaged: all rows model null', () => {
    const answer = adminModelsOf(base({ models: parseModelsConfig('{') }))
    expect(answer.rows.length).toBe(3)
    expect(answer.rows.every((row) => row.model === null && row.level === null)).toBe(true)
  })

  it('a bad task override nulls only that task rows', () => {
    const bad = JSON.parse(modelsJson) as { tasks: Record<string, unknown> }
    bad.tasks.reading_summary = { provider: 'openai', model: '' }
    const answer = adminModelsOf(base({ models: parseModelsConfig(JSON.stringify(bad)) }))
    const byFn = Object.fromEntries(answer.rows.map((row) => [row.fn, row.model]))
    expect(byFn).toEqual({ extract: 'model-b', 'reading.summary': null, 'section.grounds': 'model-a' })
  })

  it('the old MODEL_CONFIG_JSON is used when MODELS_JSON is absent', () => {
    const answer = adminModelsOf(base({ models: null, config: parseModelConfig(configJson) }))
    expect(answer.rows).toEqual([
      { fn: 'extract', task: 'extract', model: 'model-b', level: null, calls: null, microUsd: null, answeredModel: null },
      { fn: 'reading.summary', task: 'reading_summary', model: 'model-b', level: null, calls: null, microUsd: null, answeredModel: null },
      { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: null, calls: null, microUsd: null, answeredModel: null },
    ])
  })

  it('no setting file at all: every row model null, answer still 200 shape', () => {
    const answer = adminModelsOf(base({ models: null, config: null }))
    expect(answer.rows.every((row) => row.model === null && row.level === null)).toBe(true)
  })

  it('prompt text, key, address, price and account text nowhere in the answer', () => {
    const text = JSON.stringify(adminModelsOf(base({
      rows: [{ fn: 'extract', model: 'model-b', calls: 2, microUsd: 300, answeredModel: 'model-answered-a' }],
    })))
    for (const secret of [PROMPT_TEXT, ANTHROPIC_KEY, OPENAI_KEY, ADDRESS, 'inputUsdPerMTok', 'outputUsdPerMTok', 'advocate@example.com']) {
      expect(text).not.toContain(secret)
    }
  })

  it('a good stored record: source panel and the covered rows take the record model and level', () => {
    const record = JSON.stringify({
      v: 1, rev: 1,
      versions: { 'ver-a': { family: 'opus', model: 'model-r1', maxInputTokens: 90000, thinking: true,
        price: { inputUsdPerMTok: 7, outputUsdPerMTok: 11 }, testedAt: null } },
      groups: { facts: { version: 'ver-a', level: 'high' } }, previous: {},
    })
    const answer = adminModelsOf(base({ modelsRecord: record }))
    expect(answer.source).toBe('panel')
    expect(answer.rows).toEqual([
      { fn: 'extract', task: 'extract', model: 'model-r1', level: 'high', calls: null, microUsd: null, answeredModel: null },
      { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null, answeredModel: null },
      { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: null, microUsd: null, answeredModel: null },
    ])
  })

  it('MODELS_JSON absent: a record of one group changes only that group; panel source', () => {
    const liveConfig = JSON.stringify({
      drafting: 'model-a', light: 'model-b', anthropicVersion: 'v-test-1', timeoutMs: 120000,
      messagesUrl: PROVIDER_ENDPOINTS.anthropic, maxInputTokens: { 'model-a': 200000, 'model-b': 100000 },
      outputMode: 'json_schema',
    })
    const record = JSON.stringify({
      v: 1, rev: 1,
      versions: { 'ver-a': { family: 'opus', model: 'model-r1', maxInputTokens: 90000, thinking: true,
        price: { inputUsdPerMTok: 7, outputUsdPerMTok: 11 }, testedAt: null } },
      groups: { facts: { version: 'ver-a', level: 'high' } }, previous: {},
    })
    const answer = adminModelsOf(base({ models: null, config: parseModelConfig(liveConfig), modelsRecord: record }))
    expect(answer.source).toBe('panel')
    expect(answer.rows).toEqual([
      { fn: 'extract', task: 'extract', model: 'model-r1', level: 'high', calls: null, microUsd: null, answeredModel: null },
      { fn: 'reading.summary', task: 'reading_summary', model: 'model-b', level: null, calls: null, microUsd: null, answeredModel: null },
      { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: null, calls: null, microUsd: null, answeredModel: null },
    ])
  })

  it('a damaged stored record: source damaged, rows are the settings-file rows', () => {
    const settings = adminModelsOf(base())
    const damaged = adminModelsOf(base({ modelsRecord: '{' }))
    expect(damaged.source).toBe('damaged')
    expect(damaged.rows).toEqual(settings.rows)
  })

  it('no stored record: source settings_file', () => {
    expect(adminModelsOf(base({ modelsRecord: null })).source).toBe('settings_file')
  })
})
