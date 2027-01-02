// PROV contract: the model and its provider are chosen by configuration. Types and fixed data only.
//
// Decisions (briefs/PROV.md):
// 1. One interface for a provider. The neutral call (model, system, user, output schema, output limit) goes in, the
//    present neutral outcome (ok, usage, truncated, refusal, kind, status, billing) comes out. Anthropic is the first
//    adapter and its request does not change by one byte; OpenAI's Responses API is the second.
// 2. MODELS_JSON names, for each use, { provider, model, maxInputTokens, thinking, maxOutputTokens? }. An anthropic
//    use may also set thinkingLevel (low, medium or high), sent as output_config.effort; any other word, or a level
//    on an openai use, is refused by its own name. When MODELS_JSON
//    is absent, MODEL_CONFIG_JSON works exactly as today (same order, same messages, deps.callAnthropic). The provider's
//    address is fixed in code (PROVIDER_ENDPOINTS), never read from MODELS_JSON, so a key only goes to its own service.
// 3. Keys are secrets only: ANTHROPIC_API_KEY, OPENAI_API_KEY. On the MODELS_JSON path a missing key, a model without
//    a price, an unknown provider or a bad value is 503 not_configured BEFORE any claim or call, with
//    notConfiguredMessage(setting): the NAME of the setting, never a value (no model id, no provider value, no key).
//    A bad value of one use leaves every other use that is set up correctly working.
// 4. Masking, the reservation, the spend ceiling, the limits and one settlement per claim do not depend on the
//    provider. Thinking tokens are output tokens. The price is per model; cachedInputUsdPerMTok is optional and never
//    guessed: without it, cached input is charged at the full input price.
// 5. A thinking model spends its output limit on thinking first. The effective output limit of a call is the use's
//    maxOutputTokens when MODELS_JSON sets one, otherwise the prompt record's maxOutputTokens. A choice with
//    thinking: true and an effective limit under THINKING_MIN_OUTPUT_TOKENS is REFUSED (not raised behind the owner's
//    back): the reading prompts' limits of 800 to 1500 are too low, so such a use needs maxOutputTokens in MODELS_JSON.
//    The estimate always covers the whole effective limit.
// 6. Billing of a failed call is a property of each adapter (UNBILLED_ERROR_STATUSES). Anthropic: a documented error
//    body ({type:'error', error:{type:string}}) with status 400, 401, 402, 403, 404, 413, 429, 503 or 529 and no usage
//    is billing 'none', so the route releases the reservation and the draft's count comes back. A timeout, a lost
//    connection, 500, an unreadable body and any reply with usage stay as now. OpenAI: no status is known to be
//    unbilled yet, so its set is empty and a failed call keeps its reservation.
// 7. fetch is never called as a method of another object: an adapter takes it out of its deps and calls it plainly.
import type { ModelPrice } from '@arzi/core/types'
import type { AnthropicCall, AnthropicOutcome, ModelConfig } from './signatures'

export type ProviderId = 'anthropic' | 'openai'
export const PROVIDER_IDS: readonly ProviderId[] = ['anthropic', 'openai']

/** Fixed in code, one per provider. Nothing in any configuration can change where a key is sent. */
export const PROVIDER_ENDPOINTS: Readonly<Record<ProviderId, string>> = {
  anthropic: 'https://api.anthropic.com/v1/messages',
  openai: 'https://api.openai.com/v1/responses',
}

/** The secret that belongs to each provider. Its name may appear in a message; its value never. */
export const PROVIDER_KEY_NAMES: Readonly<Record<ProviderId, 'ANTHROPIC_API_KEY' | 'OPENAI_API_KEY'>> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
}

/** Every model task of /v1/model and /v1/reading. Each may have its own override in MODELS_JSON.tasks. */
export type ModelTaskName = 'extract' | 'draft_section' | 'revise_section' | 'support_check'
  | 'reading_summary' | 'reading_review' | 'reading_followup' | 'reading_join'
export const MODEL_TASK_NAMES: readonly ModelTaskName[] = ['extract', 'draft_section', 'revise_section',
  'support_check', 'reading_summary', 'reading_review', 'reading_followup', 'reading_join']

/** The two uses a prompt record's tier names. */
export type ModelUse = 'drafting' | 'light'

/** The thinking levels MODELS_JSON may ask of an anthropic use. Anything else is refused under its own name. */
export type ThinkingLevel = 'low' | 'medium' | 'high'
export const THINKING_LEVELS: readonly ThinkingLevel[] = ['low', 'medium', 'high']

/** Output limits. A thinking model needs room to think before it answers; OpenAI refuses fewer than 16. */
export const THINKING_MIN_OUTPUT_TOKENS = 4_000
export const MIN_OUTPUT_TOKENS = 16
/** Above this a limit is a slip of the pen, not a choice: refused, never cut down. */
export const MAX_OUTPUT_TOKENS = 128_000

/**
 * One use, as MODELS_JSON writes it. Every field but maxOutputTokens and reasoningEffort is required.
 * thinking says whether the model spends output tokens on thinking (every OpenAI reasoning model does): it is
 * required because it decides whether a limit is high enough, so it is never guessed from the model's name.
 * reasoningEffort is passed to OpenAI as reasoning.effort only when set; it is refused for anthropic.
 * thinkingLevel is passed to anthropic as output_config.effort only when set; it is refused for openai.
 */
export interface ModelChoice {
  provider: ProviderId
  model: string
  maxInputTokens: number
  thinking: boolean
  maxOutputTokens?: number
  reasoningEffort?: string
  thinkingLevel?: ThinkingLevel
}

/** A use that could not be read: the name of the first bad setting, e.g. 'MODELS_JSON.tasks.extract.provider'. */
export interface BadChoice { bad: string }

/**
 * MODELS_JSON as the relay holds it. A file that is not JSON or not an object gives `whole: 'MODELS_JSON'` and every
 * use is refused with that name. Otherwise each use is read on its own, so one bad override does not stop the others.
 * Fields the contract does not name (an address, a url, a comment) are ignored and never used; an unknown TASK name
 * is refused, because a typo there would silently leave a task on another model.
 *
 *   { "timeoutMs": 120000,
 *     "anthropic": { "version": "...", "outputMode": "json_schema" },     (required only when a use names anthropic)
 *     "drafting": { "provider": "openai", "model": "...", "maxInputTokens": 200000, "thinking": true,
 *                   "maxOutputTokens": 16000, "reasoningEffort": "medium" },
 *     "light":    { ... },
 *     "tasks":    { "reading_summary": { ... } } }                         (optional, any of MODEL_TASK_NAMES)
 */
export interface ModelsConfig {
  whole: string | null
  timeoutMs: number | BadChoice
  anthropic: { version: string; outputMode: ModelConfig['outputMode'] } | BadChoice | null
  uses: Record<ModelUse, ModelChoice | BadChoice>
  /** BadChoice { bad: 'MODELS_JSON.tasks' } when tasks is present but not an object or names an unknown task. */
  tasks: Partial<Record<ModelTaskName, ModelChoice | BadChoice>> | BadChoice
}
/** modelsConfig.ts: undefined (absent) → null, which means the MODEL_CONFIG_JSON path. Never throws. */
export type ParseModelsConfig = (raw: string | undefined) => ModelsConfig | null

/** What a provider needs besides the call. */
export type ProviderOptions =
  | { provider: 'anthropic'; version: string; outputMode: ModelConfig['outputMode']; messagesUrl: string;
      thinkingLevel?: ThinkingLevel }
  | { provider: 'openai'; reasoningEffort: string | null }

/** Everything one call needs, resolved before the claim. The key is here and goes nowhere but its own endpoint. */
export interface ModelTarget {
  provider: ProviderId
  model: string
  maxInputTokens: number
  /** The effective output limit: sent as the provider's limit AND used for the estimate. */
  maxOutputTokens: number
  price: ModelPrice
  apiKey: string
  timeoutMs: number
  options: ProviderOptions
}

export type Resolution = { ok: true; target: ModelTarget } | { ok: false; setting: string }

export interface ResolveInput {
  models: ModelsConfig
  task: ModelTaskName
  /** The prompt record's tier: the use when MODELS_JSON.tasks has no override for this task. */
  tier: ModelUse
  /** The prompt record's maxOutputTokens: the limit when the choice sets none. */
  promptMaxOutputTokens: number
  prices: { models: Record<string, ModelPrice> } | null
  keys: { ANTHROPIC_API_KEY?: string; OPENAI_API_KEY?: string }
}
/**
 * modelsConfig.ts: resolveModel. Pure. The choice is tasks[task] when present (even a bad one: a bad override is
 * refused, it does not fall back), else uses[tier]. Checks in this order, first failure wins:
 *   whole file → 'MODELS_JSON'; a bad tasks block → 'MODELS_JSON.tasks' (for every task: a typo in a task name is never
 *   ignored); a missing use → 'MODELS_JSON.drafting' | 'MODELS_JSON.light'; the choice's own bad field → its name; timeoutMs → 'MODELS_JSON.timeoutMs';
 *   anthropic block missing or bad for an anthropic choice → 'MODELS_JSON.anthropic';
 *   key empty or missing → 'ANTHROPIC_API_KEY' | 'OPENAI_API_KEY';
 *   no price for choice.model → 'PRICES_JSON.models (<path of the choice>)', e.g. 'PRICES_JSON.models (drafting)';
 *   effective limit < MIN_OUTPUT_TOKENS, > MAX_OUTPUT_TOKENS, or thinking and < THINKING_MIN_OUTPUT_TOKENS
 *     → '<path of the choice>.maxOutputTokens', e.g. 'MODELS_JSON.tasks.reading_summary.maxOutputTokens'.
 * The path of the choice is 'MODELS_JSON.drafting', 'MODELS_JSON.light' or 'MODELS_JSON.tasks.<task>'.
 */
export type ResolveModel = (input: ResolveInput) => Resolution

/** The words of a 503 on the MODELS_JSON path: the setting's name only. */
export const notConfiguredMessage = (setting: string): string =>
  `The relay is not configured for model calls. Missing or invalid setting: ${setting}.`

/** The neutral call: the same shape the Anthropic adapter takes today. tool.inputSchema is the output schema. */
export type ProviderCall = AnthropicCall

/**
 * The neutral outcome: the present one. An adapter may add ownerAction: true to a failure that needs the owner and
 * not a retry (OpenAI's 429 with a used-up credit or spending limit code); the route answers it like a refused key.
 */
export type ProviderOutcome = AnthropicOutcome & { ownerAction?: true }

/** upstream/providers.ts: callProvider. Dispatches on target.provider; the endpoint comes from options (anthropic,
 *  so MODEL_CONFIG_JSON's checked address keeps working) or PROVIDER_ENDPOINTS (openai). Never throws. A provider the
 *  code does not know, or options of the other provider, send nothing and answer
 *  { ok: false, kind: 'bad_response', status: null, retryable: false, billing: 'none' } (nothing ran). */
export type CallProvider = (target: ModelTarget, call: ProviderCall, fetchImpl: typeof fetch) => Promise<ProviderOutcome>

export interface OpenAIDeps {
  apiKey: string
  timeoutMs: number
  fetchImpl: typeof fetch
  reasoningEffort: string | null
}
/** upstream/openai.ts: callOpenAI. One bounded non-streaming Responses call. Never retries, streams, logs or throws. */
export type CallOpenAI = (call: ProviderCall, deps: OpenAIDeps) => Promise<ProviderOutcome>

/** Statuses whose documented error body without usage proves the call was not charged. One set per adapter. */
export const UNBILLED_ERROR_STATUSES: Readonly<Record<ProviderId, ReadonlySet<number>>> = {
  anthropic: new Set([400, 401, 402, 403, 404, 413, 429, 503, 529]),
  openai: new Set<number>(),
}

/** OpenAI error codes that need the owner (money), not a retry. */
export const OPENAI_OWNER_CODES: ReadonlySet<string> = new Set(['credit_balance_exhausted',
  'organization_spend_limit_exceeded', 'project_spend_limit_exceeded', 'api_key_spend_limit_exceeded'])

/** Route deps added by PROV. Optional, so a route without them keeps the MODEL_CONFIG_JSON path unchanged. */
export interface ProviderRouteDeps {
  /** null or absent: MODELS_JSON is not set, today's path. */
  models?: ModelsConfig | null
  callProvider?: CallProvider
}
