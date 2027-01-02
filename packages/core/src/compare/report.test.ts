import { describe, expect, it } from 'vitest'
import type { CollectedResult } from './collect'
import { buildReport, renderReport } from './report'

// Invented data only.
const PRICE_A = { inputMicroUsdPerMillion: 3_700_000, outputMicroUsdPerMillion: 9_100_000 }
const PRICE_B = { inputMicroUsdPerMillion: 1_900_000, outputMicroUsdPerMillion: 7_300_000 }
const PRICES = { 'model-asked-1': PRICE_A, 'model-b-2': PRICE_B, 'model-other-9': PRICE_B }
const FACTOR = { num: 1, den: 2 }
const KEY = 'demo-key-0001'
const PROMPT_MARK = 'MARKPROMPT777'
const ANSWER_MARK = 'MARKANSWER888'

const result = (extra: Partial<CollectedResult> = {}): CollectedResult => ({
  kind: 'good',
  id: 'item-1',
  modelAsked: 'model-asked-1',
  modelAnswered: 'model-asked-1',
  inputTokens: 100,
  outputTokens: 20,
  text: `an answer holding ${ANSWER_MARK}`,
  counts: true,
  ...extra,
})

const item = (extra: Record<string, unknown> = {}) => ({
  id: 'item-1',
  caseId: 'case-1',
  section: 'section-1',
  language: 'lang-1',
  side: 'left' as const,
  level: 'level-1',
  model: 'model-asked-1',
  timeMs: 1200,
  prompt: `a prompt holding ${PROMPT_MARK}`,
  result: result(),
  ...extra,
})

describe('K3b report', () => {
  it('gives one row per item with case, section, language, models, level, tokens, cost and time', () => {
    const report = buildReport({ items: [item()], prices: PRICES, batchFactor: FACTOR })
    expect(report.rows).toHaveLength(1)
    // (100 * 3_700_000 + 20 * 9_100_000) * 1/2 / 1_000_000 = 276 exactly, rounded up to whole micro-dollars.
    expect(report.rows[0]).toMatchObject({
      case: 'case-1',
      section: 'section-1',
      language: 'lang-1',
      side: 'left',
      level: 'level-1',
      modelAsked: 'model-asked-1',
      modelAnswered: 'model-asked-1',
      inputTokens: 100,
      outputTokens: 20,
      costMicroUsd: 276,
      timeMs: 1200,
      kind: 'good',
      counts: true,
    })
  })

  it('rounds every cost up to whole micro-dollars like the plan', () => {
    const report = buildReport({
      items: [item({ result: result({ inputTokens: 1, outputTokens: 1 }) })],
      prices: PRICES,
      batchFactor: FACTOR,
    })
    // (3_700_000 + 9_100_000) / 2_000_000 = 6.4 -> 7.
    expect(report.rows[0]?.costMicroUsd).toBe(7)
    const noFactor = buildReport({ items: [item({ result: result({ inputTokens: 1, outputTokens: 1 }) })], prices: PRICES })
    expect(noFactor.rows[0]?.costMicroUsd).toBe(13)
  })

  it('totals per section, language and side and counts only good answers', () => {
    const items = [
      item({ id: 'i1' }),
      item({ id: 'i2', result: result({ kind: 'cut_off', outputTokens: 50, counts: false }) }),
      item({ id: 'i3', side: 'right', model: 'model-b-2', language: 'lang-2', result: result({ inputTokens: 200, outputTokens: 10, modelAnswered: 'model-b-2', modelAsked: 'model-b-2' }) }),
      item({ id: 'i4', section: 'section-2', result: result({ kind: 'expired', inputTokens: 0, outputTokens: 0, counts: false }) }),
    ]
    const report = buildReport({ items, prices: PRICES, batchFactor: FACTOR })
    expect(report.rows).toHaveLength(4)
    const left = report.totals.find(t => t.section === 'section-1' && t.language === 'lang-1' && t.side === 'left')
    expect(left).toMatchObject({ items: 2, good: 1, inputTokens: 200, outputTokens: 70, timeMs: 2400 })
    // good row 276 + cut_off row: (100 * 3_700_000 + 50 * 9_100_000) / 2_000_000 = (370 + 455) / 2 = 412.5 -> 413.
    expect(left?.costMicroUsd).toBe(276 + 413)
    expect(left?.byKind).toMatchObject({ good: 1, cut_off: 1 })
    const right = report.totals.find(t => t.side === 'right')
    expect(right).toMatchObject({ section: 'section-1', language: 'lang-2', items: 1, good: 1 })
    // (200 * 1_900_000 + 10 * 7_300_000) / 2_000_000 = (380 + 73) / 2 = 226.5 -> 227.
    expect(right?.costMicroUsd).toBe(227)
    const expired = report.totals.find(t => t.section === 'section-2')
    expect(expired).toMatchObject({ items: 1, good: 0, costMicroUsd: 0 })
    expect(report.totalCostMicroUsd).toBe(276 + 413 + 227)
    expect(report.goodCount).toBe(2)
  })

  // Table row 5: the answer names another model than asked -> the item doesn't count; shown in the report.
  it('shows an answer from another model in the report and does not count it', () => {
    const report = buildReport({
      items: [item({ result: result({ kind: 'other_model', modelAnswered: 'model-other-9', counts: false }) })],
      prices: PRICES,
      batchFactor: FACTOR,
    })
    expect(report.rows[0]).toMatchObject({ kind: 'other_model', modelAsked: 'model-asked-1', modelAnswered: 'model-other-9', counts: false })
    // Cost follows the model that answered when its price is known: (100 * 1_900_000 + 20 * 7_300_000) / 2_000_000 = (190 + 146) / 2 = 168.
    expect(report.rows[0]?.costMicroUsd).toBe(168)
    expect(report.totals[0]).toMatchObject({ items: 1, good: 0 })
  })

  // Table row 6: report - no prompt text, no key.
  it('holds no prompt text, no answer text and no key, in the rows, the totals or the rendered text', () => {
    const items = [
      item({ id: 'i1' }),
      item({ id: 'i2', result: result({ kind: 'good', modelAnswered: `model with ${KEY} inside`, modelAsked: `model with ${KEY} inside`, counts: true }) }),
      item({ id: 'i3', prompt: `unsent prompt ${PROMPT_MARK} and ${KEY}`, result: result({ kind: 'errored', text: null, counts: false }) }),
    ]
    const report = buildReport({ items, prices: PRICES, batchFactor: FACTOR, key: KEY })
    const dumped = JSON.stringify(report)
    for (const text of [dumped, renderReport(report)]) {
      expect(text).not.toContain(PROMPT_MARK)
      expect(text).not.toContain(ANSWER_MARK)
      expect(text).not.toContain(KEY)
    }
    expect(renderReport(report)).toContain('section-1')
    expect(report.rows.map(row => row.kind)).toEqual(['good', 'good', 'errored'])
  })
})
