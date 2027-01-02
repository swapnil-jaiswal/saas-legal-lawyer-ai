import { describe, expect, it } from 'vitest'
import { STILL_RUNNING, readBatchStatus, readResult } from './collect'

// Invented data only.
const ITEM = { id: 'item-1', model: 'model-asked-1' }
const ANSWER = 'an invented short answer'
const accept = (text: string) => text.length > 0

const line = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    custom_id: ITEM.id,
    result: {
      type: 'succeeded',
      message: {
        model: ITEM.model,
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: ANSWER }],
        usage: { input_tokens: 100, output_tokens: 20 },
      },
      ...extra,
    },
  })

describe('K3b collect', () => {
  it('reads a good answer with its tokens, and counts it only that way', () => {
    const good = readResult(line(), ITEM, accept)
    expect(good).toMatchObject({
      kind: 'good',
      id: ITEM.id,
      modelAsked: ITEM.model,
      modelAnswered: ITEM.model,
      inputTokens: 100,
      outputTokens: 20,
      text: ANSWER,
      counts: true,
    })
  })

  // Table row 4: format broken, cut off, refused, expired in the batch -> own kind, never a good answer.
  it('gives format broken, cut off, refused, expired, canceled and errored their own kind, never good', () => {
    const cases: [string, ReturnType<typeof readResult>, string][] = [
      ['format broken (no text block)', readResult(line({ message: { model: ITEM.model, stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: 'x' }], usage: { input_tokens: 100, output_tokens: 20 } } }), ITEM, accept), 'format_broken'],
      ['format broken (check says no)', readResult(line(), ITEM, (text: string) => text.includes('never')), 'format_broken'],
      ['format broken (no usage)', readResult(line({ message: { model: ITEM.model, stop_reason: 'end_turn', content: [{ type: 'text', text: ANSWER }] } }), ITEM, accept), 'format_broken'],
      ['cut off', readResult(line({ message: { model: ITEM.model, stop_reason: 'max_tokens', content: [{ type: 'text', text: ANSWER }], usage: { input_tokens: 100, output_tokens: 50 } } }), ITEM, accept), 'cut_off'],
      ['refused', readResult(line({ message: { model: ITEM.model, stop_reason: 'refusal', content: [], usage: { input_tokens: 100, output_tokens: 0 } } }), ITEM, accept), 'refused'],
      ['expired', readResult(JSON.stringify({ custom_id: ITEM.id, result: { type: 'expired' } }), ITEM, accept), 'expired'],
      ['canceled', readResult(JSON.stringify({ custom_id: ITEM.id, result: { type: 'canceled' } }), ITEM, accept), 'canceled'],
      ['errored', readResult(JSON.stringify({ custom_id: ITEM.id, result: { type: 'errored', error: { type: 'server_error' } } }), ITEM, accept), 'errored'],
    ]
    for (const [, result, kind] of cases) {
      expect(result.kind).toBe(kind)
      expect(result.counts).toBe(false)
      expect(result.text).toBeNull()
    }
    // Tokens of a cut off or refused answer were still paid for and are kept.
    expect(cases[3]?.[1].outputTokens).toBe(50)
  })

  // Table row 5: the answer names another model than asked -> the item doesn't count; shown in the report.
  it('marks an answer from another model as other_model and keeps the answered model name', () => {
    const other = readResult(
      line({ message: { model: 'model-other-9', stop_reason: 'end_turn', content: [{ type: 'text', text: ANSWER }], usage: { input_tokens: 100, output_tokens: 20 } } }),
      ITEM,
      accept,
    )
    expect(other).toMatchObject({ kind: 'other_model', modelAsked: ITEM.model, modelAnswered: 'model-other-9', counts: false, inputTokens: 100, outputTokens: 20 })
    expect(other.text).toBeNull()
  })

  it('marks a line for another item as unknown_item', () => {
    const unknown = readResult(JSON.stringify({ custom_id: 'item-other', result: { type: 'expired' } }), ITEM, accept)
    expect(unknown).toMatchObject({ kind: 'unknown_item', counts: false })
    const raw = JSON.parse(line()) as { custom_id: string }
    raw.custom_id = 'item-other'
    expect(readResult(JSON.stringify(raw), ITEM, accept).kind).toBe('unknown_item')
  })

  it('never throws on a broken line', () => {
    const broken: unknown[] = [
      'not json at all',
      '{"custom_id": "item-1", "result": {"type": ',
      '',
      null,
      undefined,
      42,
      '[]',
      'null',
      '{}',
      JSON.stringify({ custom_id: ITEM.id }),
      JSON.stringify({ custom_id: ITEM.id, result: null }),
      JSON.stringify({ custom_id: ITEM.id, result: { type: 'succeeded', message: null } }),
      JSON.stringify({ custom_id: ITEM.id, result: { type: 'succeeded', message: { model: 7 } } }),
      JSON.stringify({ custom_id: ITEM.id, result: { type: 'something_new' } }),
      JSON.stringify({ custom_id: 5, result: { type: 'expired' } }),
    ]
    for (const raw of broken) {
      const result = readResult(raw, ITEM, accept)
      expect(result.kind).toBe('format_broken')
      expect(result.counts).toBe(false)
    }
    // A parsed object is accepted as well as a line of text.
    expect(readResult(JSON.parse(line()), ITEM, accept).kind).toBe('good')
    // Without a check, a text answer still needs some text.
    expect(readResult(line(), ITEM).kind).toBe('good')
  })

  // Table row 7: a batch that is not finished -> "still running"; collected by a later command, no waiting loop.
  it('says still running for a batch that is not finished and returns at once', () => {
    expect(STILL_RUNNING).toBe('still running')
    for (const batch of [{ id: 'batch-1', processing_status: 'in_progress' }, { id: 'batch-1', processing_status: 'canceling' }, null, {}]) {
      const state = readBatchStatus(batch)
      expect(state).toMatchObject({ status: 'still running', ended: false })
    }
    expect(readBatchStatus({ id: 'batch-1', processing_status: 'ended', request_counts: { processing: 0, succeeded: 2 } })).toMatchObject({ batchId: 'batch-1', status: 'ended', ended: true })
  })
})
