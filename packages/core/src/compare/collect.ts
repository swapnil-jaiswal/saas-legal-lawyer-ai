// K3b part 1: reading one line of a batch answer (pure, never throws on a broken line). Only 'good' counts.

export type ResultKind =
  | 'good'
  | 'format_broken'
  | 'cut_off'
  | 'refused'
  | 'expired'
  | 'canceled'
  | 'errored'
  | 'other_model'
  | 'unknown_item'

export const RESULT_KINDS: readonly ResultKind[] = [
  'good',
  'format_broken',
  'cut_off',
  'refused',
  'expired',
  'canceled',
  'errored',
  'other_model',
  'unknown_item',
]

/** A check given by the caller: an answer is good only when it passes. */
export type AnswerCheck = (text: string) => boolean

/** The item a line is expected to answer: its fixed id and the model asked. */
export interface AskedItem {
  id: string
  model: string
}

/** What one batch line gave. `text` is kept only for a good answer; every other kind has null. */
export interface CollectedResult {
  kind: ResultKind
  id: string
  modelAsked: string
  modelAnswered: string | null
  inputTokens: number
  outputTokens: number
  text: string | null
  counts: boolean
}

export const STILL_RUNNING = 'still running'

export type BatchState =
  | { batchId: string; status: typeof STILL_RUNNING; ended: false }
  | { batchId: string; status: 'ended'; ended: true }

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function tokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

/**
 * One line of a batch answer, in the shape { custom_id, result: { type, message?, error? } }, becomes one kind.
 * A raw line of text or an already parsed value is accepted; a broken line is format_broken, never a throw.
 * A succeeded answer is good only when it comes from the model asked, finished normally, holds text and passes `check`.
 */
export function readResult(line: unknown, item: AskedItem, check?: AnswerCheck): CollectedResult {
  const base: CollectedResult = {
    kind: 'format_broken',
    id: typeof item?.id === 'string' ? item.id : '',
    modelAsked: typeof item?.model === 'string' ? item.model : '',
    modelAnswered: null,
    inputTokens: 0,
    outputTokens: 0,
    text: null,
    counts: false,
  }
  let parsed: unknown = line
  if (typeof line === 'string') {
    try {
      parsed = JSON.parse(line)
    } catch {
      return base
    }
  }
  const top = asRecord(parsed)
  if (top === null) return base
  const customId = top.custom_id
  if (typeof customId !== 'string' || customId === '') return base
  if (customId !== base.id) return { ...base, kind: 'unknown_item' }
  const result = asRecord(top.result)
  if (result === null) return base
  const type = result.type
  if (type === 'expired' || type === 'canceled' || type === 'errored') return { ...base, kind: type }
  if (type !== 'succeeded') return base

  const message = asRecord(result.message)
  if (message === null) return base
  const answered = message.model
  if (typeof answered !== 'string' || answered === '') return base

  const usage = asRecord(message.usage)
  const counted = {
    ...base,
    modelAnswered: answered,
    inputTokens: usage === null ? 0 : tokenCount(usage.input_tokens) ?? 0,
    outputTokens: usage === null ? 0 : tokenCount(usage.output_tokens) ?? 0,
  }
  const broken = (): CollectedResult => ({ ...counted, kind: 'format_broken', text: null, counts: false })
  if (answered !== base.modelAsked) return { ...counted, kind: 'other_model' }

  const stop = message.stop_reason
  if (stop === 'max_tokens') return { ...counted, kind: 'cut_off' }
  if (stop === 'refusal') return { ...counted, kind: 'refused' }
  if (stop !== 'end_turn' && stop !== 'stop_sequence') return broken()
  if (usage === null || tokenCount(usage.input_tokens) === null || tokenCount(usage.output_tokens) === null) return broken()

  const content = message.content
  if (!Array.isArray(content)) return broken()
  const parts: string[] = []
  for (const block of content) {
    const record = asRecord(block)
    if (record !== null && record.type === 'text' && typeof record.text === 'string') parts.push(record.text)
  }
  const text = parts.join('')
  if (text.trim() === '') return broken()
  let passes = true
  if (check !== undefined) {
    try {
      passes = check(text) === true
    } catch {
      passes = false
    }
  }
  if (!passes) return broken()
  return { ...counted, kind: 'good', text, counts: true }
}

/**
 * A batch that has not ended is "still running": nothing waits here, a later command reads the ended batch and calls
 * readResult on its lines.
 */
export function readBatchStatus(batch: unknown): BatchState {
  const record = asRecord(batch)
  const batchId = record !== null && typeof record.id === 'string' ? record.id : ''
  if (record !== null && record.processing_status === 'ended') return { batchId, status: 'ended', ended: true }
  return { batchId, status: STILL_RUNNING, ended: false }
}
