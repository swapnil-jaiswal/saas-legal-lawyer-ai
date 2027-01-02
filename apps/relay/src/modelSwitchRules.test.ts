// Piece M4a: the model switch rules (modelSwitchRules.ts), pure: every row of the brief's table through
// checkModelSwitch and checkModelBack, plus the damaged passes text never throwing. Made-up names only.
import { describe, expect, it } from 'vitest'
import type { ModelSwitchPrices } from '@arzi/core/limits'
import type { ModelEntry } from './upstream/modelsList'
import type { ModelsRecord, RecordVersion } from './modelsRecord'
import {
  MODEL_REASON_MIN_LETTERS, MODEL_TEST_MAX_AGE_MS, MODEL_TEST_MAX_PASSES, checkModelBack, checkModelSwitch,
  modelTestPassesText, parseModelTestPassesText, reasonLetters,
} from './modelSwitchRules'
import type { ModelTestPass, ModelSwitchInput } from './modelSwitchRules'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const prices: ModelSwitchPrices = {
  inputPerMillionUsd: 1, outputPerMillionUsd: 2, cacheReadPerMillionUsd: null, cacheWritePerMillionUsd: null,
}
const reason = 'cheaper, checked by me'
const version = (model: string, family: RecordVersion['family'] = 'sonnet'): RecordVersion =>
  ({ family, model, maxInputTokens: 100_000, thinking: false, price: { inputUsdPerMTok: 1, outputUsdPerMTok: 2 },
    testedAt: null })
const baseRecord = (over: Partial<ModelsRecord> = {}): ModelsRecord => ({
  v: 1, rev: 2,
  versions: { 'model-a': version('model-a'), 'model-b': version('model-b'), 'model-draft': version('model-draft', 'opus') },
  groups: { facts: { version: 'model-a', level: 'high' }, draft: { version: 'model-draft', level: null } },
  previous: {},
  ...over,
})
const pass = (over: Partial<ModelTestPass> = {}): ModelTestPass =>
  ({ group: 'facts', model: 'model-b', level: 'medium', prices, promptMarks: ['mark-1'], atMs: NOW - 1000,
    costMicroUsd: 5, ...over })
const input = (over: Partial<ModelSwitchInput> = {}): ModelSwitchInput => ({
  wish: { group: 'facts', model: 'model-b', level: 'medium', prices, reason },
  passes: [pass()], presentPrices: prices, promptMarks: ['mark-1'],
  family: 'sonnet', clearlyBetter: false, nowMs: NOW, ...over,
})
const entry = (id: string, lifecycle: string): ModelEntry =>
  ({ id, displayName: id, line: 'sonnet', lifecycle, createdAt: null, deprecatedAt: null, retiresAt: null,
    structuredOutputs: false })

describe('checkModelSwitch', () => {
  it('a pass for the same group, model, level, prices and promptMarks with a real reason is ok', () => {
    expect(checkModelSwitch(input())).toEqual({ ok: true })
  })
  it('no pass; pass for another level; other prices; another group: needs_test', () => {
    expect(checkModelSwitch(input({ passes: [] }))).toEqual({ ok: false, refused: 'needs_test' })
    expect(checkModelSwitch(input({ passes: [pass({ level: 'low' })] }))).toEqual({ ok: false, refused: 'needs_test' })
    expect(checkModelSwitch(input({ passes: [pass({ prices: { ...prices, inputPerMillionUsd: 1.5 } })] })))
      .toEqual({ ok: false, refused: 'needs_test' })
    expect(checkModelSwitch(input({ passes: [pass({ group: 'change' })] }))).toEqual({ ok: false, refused: 'needs_test' })
  })
  it('a live prompt changed after the pass: needs_test', () => {
    expect(checkModelSwitch(input({ promptMarks: ['mark-1', 'mark-2'] }))).toEqual({ ok: false, refused: 'needs_test' })
  })
  it('a pass older than 7 days: needs_test; exactly 7 days is still good', () => {
    expect(checkModelSwitch(input({ passes: [pass({ atMs: NOW - MODEL_TEST_MAX_AGE_MS - 1 })] })))
      .toEqual({ ok: false, refused: 'needs_test' })
    expect(checkModelSwitch(input({ passes: [pass({ atMs: NOW - MODEL_TEST_MAX_AGE_MS })] }))).toEqual({ ok: true })
  })
  it('empty, spaces only or under 10 letters: needs_reason (with a valid pass)', () => {
    for (const bad of ['', '     ', 'short', 'nine char', '1234567890']) {
      expect(checkModelSwitch(input({ wish: { group: 'facts', model: 'model-b', level: 'medium', prices, reason: bad } })))
        .toEqual({ ok: false, refused: 'needs_reason' })
    }
    expect(reasonLetters('  cheaper, ok  ')).toBe(9)
    expect(reasonLetters('cheaper, checked by me')).toBeGreaterThanOrEqual(MODEL_REASON_MIN_LETTERS)
  })
  it('group draft: a passed test and a long reason never replace the comparison verdict', () => {
    const wish = { group: 'draft' as const, model: 'model-draft', level: null, prices, reason }
    const good = pass({ group: 'draft', model: 'model-draft', level: null })
    for (const text of [reason, '  ']) {
      expect(checkModelSwitch(input({ wish: { ...wish, reason: text }, passes: [good], family: 'opus' })))
        .toEqual({ ok: false, refused: 'needs_verdict' })
    }
    expect(checkModelSwitch(input({ wish, passes: [good], family: 'opus', clearlyBetter: true }))).toEqual({ ok: true })
    expect(checkModelSwitch(input({ wish, passes: [], family: 'opus', clearlyBetter: true }))).toEqual({ ok: false, refused: 'needs_test' })
  })
  it('group draft, another line or an unknown one: drafting_locked', () => {
    const wish = { group: 'draft' as const, model: 'model-a', level: null, prices, reason }
    const good = pass({ group: 'draft', model: 'model-a', level: null })
    for (const family of ['sonnet', 'haiku', 'fable', null]) {
      expect(checkModelSwitch(input({ wish, passes: [good], family, clearlyBetter: true })))
        .toEqual({ ok: false, refused: 'drafting_locked' })
    }
  })
  it('another group: a comparison verdict stands in for the reason, never for the test', () => {
    const wish = { group: 'facts' as const, model: 'model-b', level: 'medium' as const, prices, reason: '' }
    expect(checkModelSwitch(input({ wish }))).toEqual({ ok: false, refused: 'needs_reason' })
    expect(checkModelSwitch(input({ wish, clearlyBetter: true }))).toEqual({ ok: true })
    expect(checkModelSwitch(input({ wish, clearlyBetter: true, passes: [] }))).toEqual({ ok: false, refused: 'needs_test' })
  })
  it('price 0, blank, negative or not a number: bad_price', () => {
    const bads = [
      { ...prices, inputPerMillionUsd: 0 }, { ...prices, outputPerMillionUsd: -1 },
      { ...prices, inputPerMillionUsd: Number.NaN },
      { ...prices, outputPerMillionUsd: undefined as unknown as number },
      { ...prices, cacheReadPerMillionUsd: 0 },
    ]
    for (const pricesBad of bads) {
      expect(checkModelSwitch(input({ wish: { group: 'facts', model: 'model-b', level: 'medium', prices: pricesBad, reason } })))
        .toEqual({ ok: false, refused: 'bad_price' })
    }
  })
  it('a price more than 3 times or less than a third of the present one without priceSeen: check_price', () => {
    const high = { ...prices, inputPerMillionUsd: 3.01 }
    const low = { ...prices, outputPerMillionUsd: 2 / 3.01 }
    expect(checkModelSwitch(input({ wish: { group: 'facts', model: 'model-b', level: 'medium', prices: high, reason } })))
      .toEqual({ ok: false, refused: 'check_price' })
    expect(checkModelSwitch(input({ wish: { group: 'facts', model: 'model-b', level: 'medium', prices: low, reason } })))
      .toEqual({ ok: false, refused: 'check_price' })
    // exactly three times is allowed; priceSeen: true allows more (each with its own matching pass)
    const triple = { ...prices, inputPerMillionUsd: 3 }
    expect(checkModelSwitch(input({ wish: { group: 'facts', model: 'model-b', level: 'medium', prices: triple, reason },
      passes: [pass({ prices: triple })] }))).toEqual({ ok: true })
    expect(checkModelSwitch(input({ wish: { group: 'facts', model: 'model-b', level: 'medium', prices: high, priceSeen: true, reason },
      passes: [pass({ prices: high })] }))).toEqual({ ok: true })
  })
  it('a live prompt record that cannot be read: not_usable', () => {
    expect(checkModelSwitch(input({ promptMarks: null }))).toEqual({ ok: false, refused: 'not_usable' })
  })
})

describe('checkModelBack', () => {
  const back = (stored: ModelsRecord | null, versions: ModelEntry[] | null = null, group: 'facts' | 'draft' = 'facts') =>
    checkModelBack({ group, stored, versions })
  it('with a previous choice: ok', () => {
    const stored = baseRecord({ previous: { facts: { version: 'model-b', level: 'medium', entry: version('model-b') } } })
    expect(back(stored)).toEqual({ ok: true })
  })
  it('back to the settings file (present choice, no previous): ok', () => {
    expect(back(baseRecord())).toEqual({ ok: true })
  })
  it('nothing before: nothing_before', () => {
    expect(back(baseRecord({ groups: {}, previous: {} }))).toEqual({ ok: false, refused: 'nothing_before' })
    expect(back(null)).toEqual({ ok: false, refused: 'nothing_before' })
  })
  it('previous version retired in the stored list: stopped', () => {
    const stored = baseRecord({ previous: { facts: { version: 'model-b', level: 'medium', entry: version('model-b') } } })
    expect(back(stored, [entry('model-b', 'retired')])).toEqual({ ok: false, refused: 'stopped' })
    expect(back(stored, [entry('model-b', 'active')])).toEqual({ ok: true })
  })
})

describe('test passes text', () => {
  it('a damaged text counts as no pass and never throws', () => {
    for (const raw of [undefined, null, 7, '', 'not json', '{}', '[1,null,{"group":"facts"}]', '{"a":1}']) {
      expect(() => parseModelTestPassesText(raw)).not.toThrow()
    }
    expect(parseModelTestPassesText('not json')).toEqual([])
    expect(parseModelTestPassesText('[1,null]')).toEqual([])
  })
  it('keeps at most the newest 20 passes', () => {
    const many = Array.from({ length: 25 }, (_, i) => pass({ atMs: NOW - i * 1000 }))
    expect(parseModelTestPassesText(modelTestPassesText(many))).toHaveLength(MODEL_TEST_MAX_PASSES)
  })
})
