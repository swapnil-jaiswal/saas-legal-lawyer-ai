import type { TokenUsage } from '@arzi/core/types'
import type { AnthropicCall, AnthropicDeps, AnthropicOutcome, CallAnthropic } from '../signatures'

import { UNBILLED_ERROR_STATUSES } from '../signaturesProvider'

/**
 * One bounded, non-streaming Messages call. The request body, the reply body and every error body stay in this
 * file: the outcome carries the parsed tool input, the token counts and the billing verdict, never upstream text.
 *
 * Billing of a failed call (PROV decision 6, signaturesProvider.ts): the provider states that a failed request is
 * not charged, so a documented error body with no usage field at a status in UNBILLED_ERROR_STATUSES.anthropic is
 * billing 'none' and the route gives the reservation back. A reply that reports usage is billed as that usage; a
 * timeout, a lost connection, any other status and any other body shape prove nothing and stay 'unknown'.
 */

/**
 * Refusal categories that are billed even when the model produced no output.
 */
const BILLED_PRE_OUTPUT_REFUSALS: ReadonlySet<string> = new Set(['bio', 'frontier_llm', 'reasoning_extraction'])


const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

/** A cache count: absent or null is zero (none reported); a negative, fractional or non-numeric count is not trusted. */
const readCacheCount = (value: unknown): number | null => {
  if (value === undefined || value === null) return 0
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null
  return value
}

/**
 * Tokens reported by the reply. Negative or non-numeric counts are not trusted. The provider's input_tokens is only
 * the part that was not cached: the whole input is input_tokens + cache_creation_input_tokens + cache_read_input_tokens.
 * A write split in cache_creation into 5m and 1h parts stays split, and the split must add up to the creation count;
 * an unsplit write counts as the 1h kind (its lifetime is unknown, so the dearer, safe kind). Any reply that does not
 * add up is not trusted.
 */
const readUsage = (value: unknown): TokenUsage | null => {
  if (!isRecord(value)) return null
  const input = value.input_tokens
  const output = value.output_tokens
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < 0) return null
  if (typeof output !== 'number' || !Number.isSafeInteger(output) || output < 0) return null
  const read = readCacheCount(value.cache_read_input_tokens)
  const creation = readCacheCount(value.cache_creation_input_tokens)
  if (read === null || creation === null) return null
  let write5 = 0
  let write1 = creation
  const parts = value.cache_creation
  if (parts !== undefined && parts !== null) {
    if (!isRecord(parts)) return null
    const raw5 = parts.ephemeral_5m_input_tokens
    const raw1 = parts.ephemeral_1h_input_tokens
    const part5 = readCacheCount(raw5)
    const part1 = readCacheCount(raw1)
    if (part5 === null || part1 === null) return null
    const split = (raw5 !== undefined && raw5 !== null) || (raw1 !== undefined && raw1 !== null)
    if (split) {
      if (part5 + part1 !== creation) return null
      write5 = part5
      write1 = part1
    }
  }
  const totalInput = input + read + creation
  if (!Number.isSafeInteger(totalInput)) return null
  const usage: TokenUsage = { inputTokens: totalInput, outputTokens: output }
  if (read > 0) usage.cachedInputTokens = read
  if (write5 > 0) usage.cacheWrite5mInputTokens = write5
  if (write1 > 0) usage.cacheWrite1hInputTokens = write1
  return usage
}

const usageIsPositive = (usage: TokenUsage | null): usage is TokenUsage =>
  usage !== null && (usage.inputTokens > 0 || usage.outputTokens > 0)

type Failure = Extract<AnthropicOutcome, { ok: false }>

/** A failure that settles on known token counts when they are known, and on the reserved amount otherwise. */
const failureWithUsage = (
  kind: Failure['kind'],
  status: number | null,
  retryable: boolean,
  usage: TokenUsage | null,
): Failure =>
  usage === null
    ? { ok: false, kind, status, retryable, billing: 'unknown' }
    : { ok: false, kind, status, retryable, billing: 'usage', usage }

const failureUnbilled = (kind: Failure['kind'], status: number | null, retryable: boolean): Failure => ({
  ok: false,
  kind,
  status,
  retryable,
  billing: 'none',
})

const failureUnknown = (kind: Failure['kind'], status: number | null, retryable: boolean): Failure => ({
  ok: false,
  kind,
  status,
  retryable,
  billing: 'unknown',
})

/**
 * Forced tool_choice is only accepted by the older model families: the 5 series and later reject it. A call that
 * asks for it anyway is sent with the schema format instead, which every model accepts.
 */
const supportsForcedTool = (model: string): boolean => {
  const parts = model.toLowerCase().split(/[-_.:]/)
  const major = parts.map((part, index) => (part !== '' && /^\d+$/.test(part) ? index : -1)).find((index) => index >= 0)
  if (major === undefined) return true
  return Number(parts[major]) < 5
}

/** The output format this call can really use. */
const outputModeFor = (call: AnthropicCall, deps: AnthropicDeps): AnthropicDeps['outputMode'] =>
  deps.outputMode === 'forced_tool' && !supportsForcedTool(call.model) ? 'json_schema' : deps.outputMode

/** The request body for one bounded call. Output format is json_schema unless the configured model needs a tool. */
export const buildBody = (call: AnthropicCall, outputMode: AnthropicDeps['outputMode'],
  thinkingLevel?: AnthropicDeps['thinkingLevel']): Record<string, unknown> => {
  const body: Record<string, unknown> = {
    model: call.model,
    max_tokens: call.maxOutputTokens,
    system: call.system,
    messages: [{ role: 'user', content: call.user }],
  }
  if (outputMode === 'forced_tool') {
    body.tools = [{ name: call.tool.name, description: call.tool.description, input_schema: call.tool.inputSchema }]
    body.tool_choice = { type: 'tool', name: call.tool.name }
    if (thinkingLevel !== undefined) body.output_config = { effort: thinkingLevel }
  } else {
    const format = { type: 'json_schema', schema: call.tool.inputSchema }
    body.output_config = thinkingLevel === undefined ? { format } : { format, effort: thinkingLevel }
  }
  return body
}

const parseJson = (text: string): { parsed: true; value: unknown } | { parsed: false } => {
  try {
    return { parsed: true, value: JSON.parse(text) as unknown }
  } catch {
    return { parsed: false }
  }
}

/** Reads the category named in a complete refusal, or undefined when the reply does not carry a readable one. */
const readRefusalCategory = (reply: Record<string, unknown>): string | null | undefined => {
  const details = reply.stop_details
  // A refusal body that is missing, of the wrong type or of another type is not the documented shape, so it proves
  // nothing about billing and is left to the ambiguous branch below.
  if (!isRecord(details) || details.type !== 'refusal') return undefined
  const category = details.category
  if (category === null) return null
  return typeof category === 'string' ? category : undefined
}

/**
 * True when the reply is the error body the provider documents: an object with type 'error' whose error is an
 * object carrying a string type. Any other shape (plain text, an array, a missing or non-string type) is not the
 * documented statement, so it proves nothing about what was charged.
 */
const isDocumentedErrorBody = (reply: Record<string, unknown>): boolean =>
  reply.type === 'error' && isRecord(reply.error) && typeof reply.error.type === 'string'

/**
 * Answer for a non-2xx status. The provider states that failed requests are not charged, so a documented error
 * body with no usage field at a status in UNBILLED_ERROR_STATUSES.anthropic is free (decision 6): the reservation
 * goes back. A reply that carries usage of any value keeps today's path (positive usage settles on it, zeros stay
 * ambiguous). Every other status (500, 502, 504, ...) and every other body shape proves nothing and settles the
 * reserved amount in full. Retryability is a separate fact: only 429 and 529.
 */
const mapHttpError = (status: number, reply: unknown): Failure => {
  const retryable = status === 429 || status === 529
  if (!isRecord(reply)) return failureUnknown('http_error', status, retryable)
  const usage = readUsage(reply.usage)
  if (usageIsPositive(usage)) return failureWithUsage('http_error', status, retryable, usage)
  // A usage field of any value — even zeros — is a reply that reports usage, so it is never released here.
  if (!('usage' in reply) && isDocumentedErrorBody(reply) && UNBILLED_ERROR_STATUSES.anthropic.has(status)) {
    return failureUnbilled('http_error', status, retryable)
  }
  return failureUnknown('http_error', status, retryable)
}

/** True when the model had already written something when it refused. */
const outputBegun = (blocks: unknown[]): boolean =>
  blocks.some((block) => {
    if (!isRecord(block)) return false
    if (isNonEmptyString(block.text)) return true
    if (block.type === 'tool_use') return true
    if (block.type === 'thinking' && isNonEmptyString(block.thinking)) return true
    // Encrypted thinking is output the caller cannot read, so it was written and is billed.
    if (block.type === 'redacted_thinking' && isNonEmptyString(block.data)) return true
    return false
  })

/**
 * True when every block is one this adapter reads, with the payload that block carries. A null, a string, a block of
 * an unknown type or a block missing its own field is not the documented shape, so a refusal that carries one proves
 * nothing about billing.
 */
const recognisedBlocks = (blocks: unknown[]): boolean =>
  blocks.every((block) => {
    if (!isRecord(block)) return false
    switch (block.type) {
      case 'text': return typeof block.text === 'string'
      case 'thinking': return typeof block.thinking === 'string'
      case 'redacted_thinking': return typeof block.data === 'string'
      case 'tool_use': return true
      default: return false
    }
  })

/**
 * Answer for a Messages refusal. A refusal is HTTP 200. Output already begun, and the listed pre-output
 * categories, are billed. Only a reply that carries the whole documented shape — a content array (it may be empty)
 * of recognised blocks, stop_reason 'refusal', a readable refusal in stop_details and no output produced — proves the
 * call was free. A missing, null or non-array content, a block of an unreadable shape, or any other stop_reason,
 * makes the reply incomplete, so its billing is unknown and the reserved amount is settled in full (decision E6).
 */
const mapRefusal = (reply: Record<string, unknown>): Failure => {
  const category = readRefusalCategory(reply)
  if (!Array.isArray(reply.content)) return failureUnknown('refusal', 200, false)
  if (!recognisedBlocks(reply.content)) return failureUnknown('refusal', 200, false)
  const billed = outputBegun(reply.content)
    || (typeof category === 'string' && BILLED_PRE_OUTPUT_REFUSALS.has(category))
  if (billed) return failureWithUsage('refusal', 200, false, readUsage(reply.usage))
  if (category === undefined || reply.stop_reason !== 'refusal') return failureUnknown('refusal', 200, false)
  return failureUnbilled('refusal', 200, false)
}

/** The tool input carried by a successful reply, or null when the reply does not carry one. */
const readToolInput = (reply: Record<string, unknown>, blocks: unknown[], outputMode: AnthropicDeps['outputMode']):
  { found: true; value: unknown } | { found: false } => {
  if (outputMode === 'forced_tool') {
    for (const block of blocks) {
      if (isRecord(block) && block.type === 'tool_use' && isRecord(block.input)) {
        return { found: true, value: block.input }
      }
    }
    return { found: false }
  }
  for (const block of blocks) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue
    const parsed = parseJson(block.text)
    if (parsed.parsed) return { found: true, value: parsed.value }
    return { found: false }
  }
  return { found: false }
}

/** A cut-off answer that cannot be read: billed on its usage when known, with the cutoff reason kept beside it. */
const failureCutoff = (usage: TokenUsage | null): Failure =>
  ({ ...failureWithUsage('bad_response', 200, false, usage), cutoff: true })

/** The stop reasons a json_schema reply may end with and still be read as an answer. */
const ANSWER_STOP_REASONS: ReadonlySet<string> = new Set(['end_turn', 'stop_sequence', 'tool_use'])

/** The reply's own model text, at most 100 characters, or undefined when it carries none. */
const readAnsweredModel = (reply: Record<string, unknown>): string | undefined =>
  isNonEmptyString(reply.model) ? reply.model.slice(0, 100) : undefined

/** Reads a successful reply. A stopped or unreadable answer is a failure that still bills what it produced. */
const mapReply = (reply: unknown, outputMode: AnthropicDeps['outputMode']): AnthropicOutcome => {
  if (!isRecord(reply)) return failureUnknown('bad_response', 200, false)
  const answeredModel = readAnsweredModel(reply)
  // answeredModel goes on an ok or a billed outcome only; a failure of unknown or no billing never carries it.
  const attach = (outcome: AnthropicOutcome): AnthropicOutcome => {
    if (answeredModel === undefined) return outcome
    if (outcome.ok || outcome.billing === 'usage') return { ...outcome, answeredModel }
    return outcome
  }
  const blocks = Array.isArray(reply.content) ? reply.content : []
  const stopReason = typeof reply.stop_reason === 'string' ? reply.stop_reason : null
  if (stopReason === 'refusal' || (isRecord(reply.stop_details) && reply.stop_details.type === 'refusal')) {
    return attach(mapRefusal(reply))
  }
  const usage = readUsage(reply.usage)
  const cutoff = stopReason === 'max_tokens'
  if (cutoff && outputMode === 'forced_tool') {
    // A tool call cut off by the output limit never carries a complete answer, so it is invalid but billed.
    return attach(failureCutoff(usage))
  }
  // In both modes an answer that ended for any reason but a normal end may still parse and is not a usable
  // answer (schema enforcement failed, the context ran out, a pause, an unknown or missing reason): it is a
  // bad response that bills its usage, and no text from it is ever returned. A forced_tool max_tokens cut was
  // already answered as a cutoff above; max_tokens in json_schema mode is handled below as today.
  if (!cutoff && (stopReason === null || !ANSWER_STOP_REASONS.has(stopReason))) {
    return attach(failureWithUsage('bad_response', 200, false, usage))
  }
  const toolInput = readToolInput(reply, blocks, outputMode)
  if (!toolInput.found) {
    // A cut-off answer keeps its cutoff reason whatever it left behind; any other unreadable answer is ambiguous.
    return attach(cutoff ? failureCutoff(usage) : failureWithUsage('bad_response', 200, false, usage))
  }
  if (usage === null) return attach(cutoff ? failureCutoff(usage) : failureUnknown('bad_response', 200, false))
  return attach({ ok: true, toolInput: toolInput.value, usage, truncated: stopReason === 'max_tokens' })
}

const TIMED_OUT = Symbol('timeout')

type Attempt = { kind: 'answered'; status: number; ok: boolean; text: string } | { kind: 'threw'; name: string }

/** Reads the reply body whether the caller supplied a Response or a plain object with only one reader. */
const readBody = async (response: Response): Promise<string | null> => {
  if (typeof response.text === 'function') return await response.text()
  const fallback = response as unknown as { json?: () => Promise<unknown> }
  if (typeof fallback.json === 'function') return JSON.stringify(await fallback.json())
  return null
}

/** One bounded, non-streaming Messages call. Never retries, streams, falls back or logs. */
export const callAnthropic: CallAnthropic = async (call, deps) => {
  const outputMode = outputModeFor(call, deps)
  // Cloudflare's own fetch refuses to run as a method of another object ("Illegal invocation"), so it is taken out
  // of deps and called plainly. Node allows both, which is why only the live relay ever showed the difference.
  const { fetchImpl } = deps
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve(TIMED_OUT)
    }, deps.timeoutMs)
  })
  // The attempt never rejects, so a reply that arrives after the timeout has passed is simply dropped.
  const attempt: Promise<Attempt> = (async () => {
    try {
      const response = await fetchImpl(deps.messagesUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': deps.apiKey,
          'anthropic-version': deps.version,
        },
        body: JSON.stringify(buildBody(call, outputMode, deps.thinkingLevel)),
        // A redirect would carry the key to another address; it comes back as an answer that is no success.
        redirect: 'manual',
        signal: controller.signal,
      })
      const text = await readBody(response)
      const status = typeof response.status === 'number' ? response.status : 200
      const ok = typeof response.ok === 'boolean' ? response.ok : status >= 200 && status < 300
      if (text === null) return { kind: 'threw', name: 'TypeError' }
      return { kind: 'answered', status, ok, text }
    } catch (error) {
      return { kind: 'threw', name: error instanceof Error ? error.name : '' }
    }
  })()

  let result: Attempt | typeof TIMED_OUT
  try {
    result = await Promise.race([attempt, timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
  if (result === TIMED_OUT) return failureUnknown('timeout', null, true)
  if (result.kind === 'threw') {
    // A timeout, a disconnect and a thrown fetch are all answers with no proof of what was billed.
    return failureUnknown(result.name === 'AbortError' ? 'timeout' : 'network', null, true)
  }
  const parsed = parseJson(result.text)
  if (!result.ok) return mapHttpError(result.status, parsed.parsed ? parsed.value : null)
  if (!parsed.parsed) return failureUnknown('bad_response', result.status, false)
  return mapReply(parsed.value, outputMode)
}
