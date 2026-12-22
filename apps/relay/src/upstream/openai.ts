import type { TokenUsage } from '@arzi/core/types'
import type { CallOpenAI, ProviderCall, ProviderOutcome } from '../signaturesProvider'
import { OPENAI_OWNER_CODES, PROVIDER_ENDPOINTS, UNBILLED_ERROR_STATUSES } from '../signaturesProvider'

/**
 * One bounded, non-streaming Responses call (PROV-2). The request body, the reply body and every error body stay in
 * this file: the outcome carries the parsed JSON, the token counts and the billing verdict, never upstream text.
 *
 * Wire facts: briefs/PROV-openai.md. Thinking is inside output_tokens and is billed as output. No OpenAI failure is
 * known to be free, so UNBILLED_ERROR_STATUSES.openai is empty: a failed call keeps its reservation.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A token count the reply may be billed on: a whole, non-negative number and nothing else. */
const readCount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null

/**
 * Tokens reported by the reply. Thinking is already counted inside output_tokens, so output_tokens_details is not
 * read. Cached input is the part of input the provider read from its cache, 0 when the reply says nothing about it.
 * A count that is negative, not a safe integer, or above the input it belongs to is not trusted: no usage at all.
 */
const readUsage = (value: unknown): TokenUsage | null => {
  if (!isRecord(value)) return null
  const input = readCount(value.input_tokens)
  const output = readCount(value.output_tokens)
  if (input === null || output === null) return null
  const details = value.input_tokens_details
  const reported = isRecord(details) ? details.cached_tokens : undefined
  const cached = reported === undefined ? 0 : readCount(reported)
  if (cached === null || cached > input) return null
  return { inputTokens: input, outputTokens: output, cachedInputTokens: cached }
}

const usageIsPositive = (usage: TokenUsage | null): usage is TokenUsage =>
  usage !== null && (usage.inputTokens > 0 || usage.outputTokens > 0)

type Failure = Extract<ProviderOutcome, { ok: false }>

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

/** A failure with no readable token count. Free is never inferred here: that is the decision UNBILLED_ERROR_STATUSES makes. */
const failureOfUnknownBilling = (kind: Failure['kind'], status: number | null, retryable: boolean): Failure => ({
  ok: false,
  kind,
  status,
  retryable,
  billing: 'unknown',
})

/** The request body for one bounded call. The tool description is not sent; a strict schema needs no prose. */
const buildBody = (call: ProviderCall, reasoningEffort: string | null): Record<string, unknown> => {
  const body: Record<string, unknown> = {
    model: call.model,
    instructions: call.system,
    input: [{ role: 'user', content: call.user }],
    max_output_tokens: call.maxOutputTokens,
    // store:false keeps the reply from being kept on the provider's side; abuse logs of up to 30 days may remain.
    store: false,
    text: { format: { type: 'json_schema', name: call.tool.name, schema: call.tool.inputSchema, strict: true } },
  }
  // reasoning.effort is accepted by only some models, so it is sent only when the configuration names it.
  if (typeof reasoningEffort === 'string') body.reasoning = { effort: reasoningEffort }
  return body
}

const parseJson = (text: string): { parsed: true; value: unknown } | { parsed: false } => {
  try {
    return { parsed: true, value: JSON.parse(text) as unknown }
  } catch {
    return { parsed: false }
  }
}

/** The items of a reply's output. A missing or unreadable output is no items, which no success can be built from. */
const outputItems = (reply: Record<string, unknown>): unknown[] => (Array.isArray(reply.output) ? reply.output : [])

/**
 * The output_text parts of the message items, joined in order. reasoning items are skipped. The SDK's own
 * `output_text` field is never read: only the parts are the model's answer.
 */
const readOutputText = (items: unknown[]): string => {
  let text = ''
  for (const item of items) {
    if (!isRecord(item) || item.type !== 'message' || !Array.isArray(item.content)) continue
    for (const part of item.content) {
      if (isRecord(part) && part.type === 'output_text' && typeof part.text === 'string') text += part.text
    }
  }
  return text
}

/** True when the reply carries a refusal part: the model declined instead of answering. */
const carriesRefusal = (items: unknown[]): boolean =>
  items.some((item) =>
    isRecord(item) && item.type === 'message' && Array.isArray(item.content)
    && item.content.some((part) => isRecord(part) && part.type === 'refusal'))

const incompleteReason = (reply: Record<string, unknown>): unknown =>
  isRecord(reply.incomplete_details) ? reply.incomplete_details.reason : undefined

/** A cut-off answer that cannot be read: billed on its usage when known, with the cutoff reason kept beside it. */
const failureCutoff = (usage: TokenUsage | null): Failure =>
  ({ ...failureWithUsage('bad_response', 200, false, usage), cutoff: true as const })

/**
 * Reads a 200 reply. Only status 'completed', and 'incomplete' cut off by max_output_tokens, can carry an answer:
 * the first untruncated, the second truncated. A cut-off answer whose JSON is incomplete is billed, never accepted.
 * A refusal — a refusal part, or incomplete for content_filter — is billed on its usage and unknown without it;
 * no OpenAI failure is known to be free, so 'none' is never returned here. Any other status is a bad reply.
 */
const mapReply = (reply: unknown): ProviderOutcome => {
  if (!isRecord(reply)) return failureOfUnknownBilling('bad_response', 200, false)
  const usage = readUsage(reply.usage)
  const items = outputItems(reply)
  const status = reply.status
  const reason = incompleteReason(reply)
  if (carriesRefusal(items) || (status === 'incomplete' && reason === 'content_filter')) {
    return failureWithUsage('refusal', 200, false, usage)
  }
  const parsed = parseJson(readOutputText(items))
  if (status === 'incomplete' && reason === 'max_output_tokens') {
    // A cut-off answer keeps its cutoff mark whatever it left behind, so earlier parts are kept by the reading route.
    if (!parsed.parsed) return failureCutoff(usage)
    if (usage === null) return failureOfUnknownBilling('bad_response', 200, false)
    return { ok: true, toolInput: parsed.value, truncated: true, usage }
  }
  if (status !== 'completed') return failureWithUsage('bad_response', 200, false, usage)
  if (!parsed.parsed) return failureWithUsage('bad_response', 200, false, usage)
  // A completed answer whose usage cannot be read cannot be settled, so it is not handed on as a success.
  if (usage === null) return failureOfUnknownBilling('bad_response', 200, false)
  return { ok: true, toolInput: parsed.value, truncated: false, usage }
}

const errorCode = (reply: unknown): string | null => {
  if (!isRecord(reply) || !isRecord(reply.error)) return null
  return typeof reply.error.code === 'string' ? reply.error.code : null
}

/**
 * Answer for a non-2xx status. The provider has not documented that a failed request is free, so a status proves
 * nothing on its own: readable token counts settle the call, the status set of this adapter decides 'none' (empty
 * today), and every other error keeps the reservation. A 429 naming a used-up credit or a spending limit needs the
 * owner and is not retried; a 429 for speed is. Only 429 and 503 are retryable.
 */
const mapHttpError = (status: number, reply: unknown): Failure => {
  const usage = isRecord(reply) ? readUsage(reply.usage) : null
  const ownerAction = status === 429 && OPENAI_OWNER_CODES.has(errorCode(reply) ?? '')
  const retryable = !ownerAction && (status === 429 || status === 503)
  const outcome: Failure = usageIsPositive(usage)
    ? { ok: false, kind: 'http_error', status, retryable, billing: 'usage', usage }
    : UNBILLED_ERROR_STATUSES.openai.has(status)
      ? { ok: false, kind: 'http_error', status, retryable, billing: 'none' }
      : failureOfUnknownBilling('http_error', status, retryable)
  return ownerAction ? { ...outcome, ownerAction: true } : outcome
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

/** One bounded, non-streaming Responses call. Never retries, streams, falls back, logs or throws. */
export const callOpenAI: CallOpenAI = async (call, deps) => {
  // A platform fetch refuses to run as a method of another object ("Illegal invocation"), so it is taken out of
  // deps and called plainly (decision 7).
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
      const response = await fetchImpl(PROVIDER_ENDPOINTS.openai, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          // The Bearer header is the only place the key travels.
          authorization: `Bearer ${deps.apiKey}`,
        },
        body: JSON.stringify(buildBody(call, deps.reasoningEffort)),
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
  if (result === TIMED_OUT) return failureOfUnknownBilling('timeout', null, true)
  if (result.kind === 'threw') {
    // A timeout, a disconnect and a thrown fetch are all answers with no proof of what was billed.
    return failureOfUnknownBilling(result.name === 'AbortError' ? 'timeout' : 'network', null, true)
  }
  const parsed = parseJson(result.text)
  if (!result.ok) return mapHttpError(result.status, parsed.parsed ? parsed.value : null)
  if (!parsed.parsed) return failureOfUnknownBilling('bad_response', result.status, false)
  return mapReply(parsed.value)
}
