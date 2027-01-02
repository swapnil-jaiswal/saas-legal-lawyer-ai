/**
 * POST /v1/model. One order and nothing else: method, bytes and shape, sign-in without a need, configuration,
 * prompts, prices, ONE claim for the upper bound of this call, ONE upstream call, then exactly one settlement
 * (the actual cost, the reserved amount, or a release that is proven unbilled), and the answer.
 * A release that is proven unbilled: a documented provider error with no usage in it (decision 6) is such a proof for
 * Anthropic, and each adapter decides which of its failures are unbilled.
 *
 * The one model call has two ways to be chosen. Without MODELS_JSON the MODEL_CONFIG_JSON path below runs exactly as it
 * always has. With MODELS_JSON the choice of this request's task is resolved by configuration, MODEL_CONFIG_JSON takes
 * no part in the request, and the one upstream call goes through the provider adapter. The claim, the settlement, the
 * waitUntil and the answer are ONE block of code shared by both.
 *
 * Everything written here is data: the prompt text lives in KV and the model configuration, prices and limits
 * come from the relay's environment. No request or upstream body is logged, stored or echoed, and every failure
 * is answered with one of the fixed texts below.
 */
import { ERROR_STATUS, MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { readTextLimited } from '../http'
import type { ErrorBody, ErrorCode, ModelResponse, ModelUsage, PromptAuthority } from '@arzi/core/api'
import type { AnyModelRequest, DocDraftRequest } from '@arzi/core/apiNext'
import { V1_DOC_TYPES } from '@arzi/core/apiNext'
import { DOC_KEY_PATTERN } from '@arzi/core/doctype'
import type { DocTypeId, SectionKey } from '@arzi/core/doctype'
// The document types the app ships, as data: the route refuses a key no definition knows before it reads a prompt or
// spends a draft. Nothing here is browser code: every file under doctypes/ imports only types.
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import { buildRegistry } from '@arzi/core/doctypeRegistry'
import type { ModelSectionId, PromptMatter, PromptSection } from '@arzi/core/matter'
import { paperKeyOf } from '@arzi/core/period'
import { usageSnapshot } from '@arzi/core/quota'
import { reserveInputTokens, utf8Bytes } from '@arzi/core/reserve'
import { messageFor } from '@arzi/core/messages'
import type { LimitReachedBody } from '@arzi/core/limits'
import type { ModelPrice, Prices, TokenUsage } from '@arzi/core/types'
import { docPromptName, isDocRequest } from '../docPrompts'
import { markNotTallied } from '../admin/tally'
import type { AnthropicCall, ClaimResult, HandleModel, ModelConfig, ModelRouteDeps, PromptName,
  PromptRecord } from '../signatures'
import { resolveModel } from '../modelsConfig'
import { notConfiguredMessage } from '../signaturesProvider'
import type { ModelsConfig, ProviderId, ProviderOutcome } from '../signaturesProvider'
import { NO_DOC_PROMPT_MESSAGE } from '../signaturesNext'

/** Fixed texts only: no part of a request or of an upstream answer ever reaches a reply. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  methodNotAllowed: 'This route does not take that method.',
  payloadTooLarge: 'The request is too large.',
  notConfigured: 'The relay is not configured for model calls.',
  quotaExceeded: 'The monthly draft allowance is used up.',
  spendCeilingReached: 'The monthly model spend ceiling is reached.',
  servicePaused: 'This service is paused for now by the person who runs the app. Try again later.',
  upstreamUnavailable: 'A service the relay needs could not be reached.',
  upstreamError: 'The model could not answer this request.',
  upstreamTimeout: 'The model did not answer in time.',
  modelRefusedRelay: 'The model service did not accept the key, the account or the model name set for this app. The owner needs to check the model settings.',
  modelBusy: 'The model service is busy. Please try again in a few minutes.',
} as const satisfies Record<string, string>

/** The service refused the key (401), the account's payment (402), its rights (403) or the model name (404). */
export const SETTINGS_STATUSES: ReadonlySet<number> = new Set([401, 402, 403, 404])
/** The service asked for less traffic (429) or is overloaded (529). */
export const BUSY_STATUSES: ReadonlySet<number> = new Set([429, 529])

/** A matter id is an opaque UUID (the draft's id), never a title or a name. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_REQUEST_ID_CHARS = 128
/** What the service adds to a request by itself: the wrapping of messages and the text that explains the tool. */
const INPUT_OVERHEAD_TOKENS = 1_000

/** The sections the model drafts; the two code-built sections never reach this route. */
const SECTION_IDS = ['synopsis', 'facts', 'grounds', 'prayer', 'affidavit', 'verification', 'stay_application',
  'stay_affidavit'] as const satisfies readonly ModelSectionId[]

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0

const isSectionId = (value: unknown): value is ModelSectionId =>
  (SECTION_IDS as readonly unknown[]).includes(value)

/** The matter as the browser built it: confirmed facts and entries, still masked by then. */
const isPromptMatter = (value: unknown): value is PromptMatter =>
  isObject(value)
  && Array.isArray(value.parties) && Array.isArray(value.facts) && Array.isArray(value.chronology)
  && Array.isArray(value.annexures) && Array.isArray(value.interview) && Array.isArray(value.answers)
  && typeof value.reliefSought === 'string'
  && (value.impugnedOrder === null || isObject(value.impugnedOrder))
  && isObject(value.stay) && typeof value.stay.sought === 'boolean'
  && typeof value.stay.interimRelief === 'string'
  // The app's own side words are optional (an older open tab sends none); when present they must be exactly shaped.
  && (value.paperSides === undefined || isPaperSides(value.paperSides))

/** One side word: a short plain string of letters and marks, spaces, dot, hyphen or apostrophe, never padded or bracketed. */
const PLAIN_SIDE_WORD = /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u
const MAX_SIDE_WORD_CHARS = 64
const isPlainSideWord = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_SIDE_WORD_CHARS && PLAIN_SIDE_WORD.test(value) && value === value.trim()

/** The old shape: a side's word for one person and for several, still accepted from an app version live now. */
const isOldPaperSideWords = (value: unknown): boolean =>
  isObject(value) && Object.keys(value).length === 2 && Object.keys(value).every((key) => key === 'one' || key === 'many')
  && isPlainSideWord(value.one) && isPlainSideWord(value.many)

/** The new shape: the paper's two sides, each one plain side word. */
const isPlainPaperSides = (value: unknown): boolean =>
  isObject(value) && Object.keys(value).length === 2
  && Object.keys(value).every((key) => key === 'petitioner' || key === 'respondent')
  && isPlainSideWord(value.petitioner) && isPlainSideWord(value.respondent)

/** The old shape of both sides, accepted from a request sent by the app version that is live now. */
const isOldPaperSides = (value: unknown): boolean =>
  isObject(value) && Object.keys(value).length === 2
  && Object.keys(value).every((key) => key === 'petitioner' || key === 'respondent')
  && isOldPaperSideWords(value.petitioner) && isOldPaperSideWords(value.respondent)

/** The paper's two sides: the plain new shape, or the old { one, many } shape from the live app version. */
const isPaperSides = (value: unknown): boolean => isPlainPaperSides(value) || isOldPaperSides(value)

const isPromptSection = (value: unknown): value is PromptSection =>
  isObject(value) && isSectionId(value.sectionId) && Array.isArray(value.paragraphs)

const isAuthorityList = (value: unknown): value is PromptAuthority[] =>
  Array.isArray(value) && value.every((entry) => isObject(entry) && typeof entry.id === 'string')

/** A section key of a document type after version 1: the definition's own key, checked by shape only. */
const isDocKey = (value: unknown): value is SectionKey =>
  typeof value === 'string' && DOC_KEY_PATTERN.test(value)

type DocSection = DocDraftRequest['context'][number]

/** One context or current entry of such a document: its key is a section key, never a version 1 section id. */
const isDocSection = (value: unknown): value is DocSection =>
  isObject(value) && isDocKey(value.sectionId) && Array.isArray(value.paragraphs)

const isDocSectionList = (value: unknown): value is DocSection[] =>
  Array.isArray(value) && value.every(isDocSection)

/** No document type, or one of the two version 1 types: the request keeps every version 1 rule, unchanged. */
const isVersionOneDoc = (docType: unknown): boolean =>
  docType === undefined || (typeof docType === 'string' && V1_DOC_TYPES.includes(docType))

/**
 * The one language a request may ask its text in: the exact string 'hi'. Only a draft and a revision carry the field,
 * because only they ask for text. Any other value, and the field on any other task, is a bad request.
 */
const LANGUAGE_PROMPT = 'system.language.hi' as const
const asksForHindi = (value: unknown, task: unknown): boolean =>
  value === 'hi' && (task === 'draft_section' || task === 'revise_section')

/**
 * The section keys every shipped document type knows, its parent's keys included, built once from the same data the app
 * reads. A type the registry refused is not here, so nothing can be drafted under a definition that is not in force.
 */
const KNOWN_SECTIONS = new Map<DocTypeId, ReadonlySet<SectionKey>>()
for (const definition of buildRegistry(ALL_DEFINITIONS).definitions) {
  const keys = new Set<SectionKey>(definition.sections.map((section) => section.key))
  if (definition.parent !== null) for (const key of KNOWN_SECTIONS.get(definition.parent) ?? []) keys.add(key)
  KNOWN_SECTIONS.set(definition.id, keys)
}

/**
 * True when every type and section key a request of a document type names is one the shipped definitions know. A key of
 * the right shape that no definition knows is a bad request, not a missing prompt: it is refused before any prompt is
 * read, any draft is claimed or anything is sent upstream. Version 1 keeps its own rules, which check nothing more than
 * the shape of its section id — and a revision of version 1 is accepted even when `current` names another section.
 */
const isKnownDocRequest = (request: AnyModelRequest): boolean => {
  if (!isDocRequest(request)) return true
  const keys = KNOWN_SECTIONS.get(request.docType)
  if (keys === undefined) return false
  // A revision rewrites the section it names, so a current section that is another one is refused. Version 1 does not
  // compare them, and is left as it is.
  if (request.task === 'revise_section' && request.current.sectionId !== request.sectionId) return false
  const named = [request.sectionId, ...request.context.map((section) => section.sectionId)]
  return named.every((key) => keys.has(key))
}

/**
 * The shape check. A field that is missing, of the wrong type or out of range makes the whole request a bad
 * request, so nothing downstream has to trust the body. The task picks the fields that must be there, and a draft or
 * revision of a document type after version 1 picks the section key rule: DOC_KEY_PATTERN instead of a version 1 id.
 */
export function parseRequest(value: unknown): AnyModelRequest | null {
  if (!isObject(value)) return null
  const { requestId, task } = value
  if (typeof value.matterId !== 'string' || !UUID.test(value.matterId)) return null
  // One draft is one id, in whatever case it is written.
  const matterId = value.matterId.toLowerCase()
  if (!isText(requestId) || requestId.length > MAX_REQUEST_ID_CHARS) return null
  // The language a request asks its text in. 'hi' belongs to a draft and a revision only; anything else, and the field
  // beside any other task, is a bad request here, so no prompt is read and nothing is claimed for it.
  if (value.language !== undefined && !asksForHindi(value.language, task)) return null
  const language = value.language === 'hi' ? { language: 'hi' as const } : {}
  // Today's date in India belongs to a draft, a revision and an extraction; an older client sends none. Anything else
  // beside those tasks, and a value that is not a real day, is a bad request.
  if (value.today !== undefined && !isIsoDay(value.today)) return null
  if (value.today !== undefined && task !== 'extract' && task !== 'draft_section' && task !== 'revise_section') return null
  const today = value.today === undefined ? {} : { today: value.today }
  switch (task) {
    case 'extract':
      return isText(value.maskedText) ? { task, matterId, requestId, maskedText: value.maskedText, ...today } : null
    case 'draft_section': {
      if (!isPromptMatter(value.matter)) return null
      if (!Array.isArray(value.context) || !isAuthorityList(value.authorities)) return null
      if (isVersionOneDoc(value.docType)) {
        if (!isSectionId(value.sectionId)) return null
        return { task, matterId, requestId, sectionId: value.sectionId, matter: value.matter,
          context: value.context as PromptSection[], authorities: value.authorities, ...language, ...today }
      }
      // After version 1 the section is the document type's own: the type, the section and every context key are
      // section keys, and a key of the wrong shape makes the whole request bad.
      if (!isDocKey(value.docType) || !isDocKey(value.sectionId) || !isDocSectionList(value.context)) return null
      return { task, matterId, requestId, docType: value.docType, sectionId: value.sectionId, matter: value.matter,
        context: value.context, authorities: value.authorities, ...language, ...today }
    }
    case 'revise_section': {
      if (!isPromptMatter(value.matter)) return null
      if (!Array.isArray(value.context) || !isAuthorityList(value.authorities)) return null
      if (!isText(value.instruction)) return null
      // Piece C2: a change-only revision is version 2. Only 2 exists; a missing field is version 1, so an old tab
      // keeps its old rule and its old prompt. Any other value is a bad request.
      if (value.reviseVersion !== undefined && value.reviseVersion !== 2) return null
      const reviseVersion = value.reviseVersion === 2 ? { reviseVersion: 2 as const } : {}
      if (isVersionOneDoc(value.docType)) {
        if (!isSectionId(value.sectionId) || !isPromptSection(value.current)) return null
        return { task, matterId, requestId, sectionId: value.sectionId, matter: value.matter,
          context: value.context as PromptSection[], authorities: value.authorities, current: value.current,
          instruction: value.instruction, ...reviseVersion, ...language, ...today }
      }
      if (!isDocKey(value.docType) || !isDocKey(value.sectionId) || !isDocSection(value.current)) return null
      if (!isDocSectionList(value.context)) return null
      return { task, matterId, requestId, docType: value.docType, sectionId: value.sectionId, matter: value.matter,
        context: value.context, authorities: value.authorities, current: value.current,
        instruction: value.instruction, ...reviseVersion, ...language, ...today }
    }
    case 'support_check':
      return isText(value.proposition) && isText(value.passage)
        ? { task, matterId, requestId, proposition: value.proposition, passage: value.passage }
        : null
    default:
      return null
  }
}

/**
 * The user message is the data of the request and nothing more: the instructions are the prompt records in KV.
 * It carries the already masked text exactly as the browser sent it, with no field dropped and no field added.
 */
function userText(request: AnyModelRequest): string {
  // Today's date in India goes as its own field whenever the client sent it; an older client's body is unchanged.
  const date = (request as { today?: string }).today
  switch (request.task) {
    case 'extract':
      return date === undefined ? request.maskedText : JSON.stringify({ today: date, maskedText: request.maskedText })
    case 'draft_section':
      return JSON.stringify({ matter: request.matter, context: request.context, authorities: request.authorities,
        ...(date === undefined ? {} : { today: date }) })
    case 'revise_section':
      return JSON.stringify({ matter: request.matter, context: request.context, authorities: request.authorities,
        current: request.current, instruction: request.instruction, ...(date === undefined ? {} : { today: date }) })
    case 'support_check':
      return JSON.stringify({ proposition: request.proposition, passage: request.passage })
  }
}

/** Today's calendar day in India (YYYY-MM-DD), the one field a drafting, revising or extracting request may carry. */
const isIsoDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const utc = new Date(Date.UTC(year!, month! - 1, day!))
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month! - 1 && utc.getUTCDate() === day
}

/** One fixed reply for one failure code: never the input, never the upstream text. */
const fail = (deps: ModelRouteDeps, code: ErrorCode, message: string): Response => {
  const body: ErrorBody = { error: { code, message } }
  return deps.respond(ERROR_STATUS[code], body)
}

/**
 * A ledger write after the call: it is awaited so the answer is only given once the money is reconciled. A rejected
 * write is swallowed: the outcome stays one of reserved, settled or released, and text that exists is never withheld.
 */
const awaitable = (work: () => Promise<void>): Promise<void> => {
  let started: Promise<void>
  try {
    started = work()
  } catch {
    return Promise.resolve()
  }
  return started.catch(() => undefined)
}

/** Today's configuration of the one model call: MODEL_CONFIG_JSON, its prices and the Anthropic key, all present. */
interface LegacyCallSettings { config: ModelConfig; prices: Prices; apiKey: string }

/**
 * Today's configuration, read once after sign-in and before the prompts, exactly where that check has always stood: a
 * config, a price table or a key that is missing or empty leaves the route unconfigured, with the same fixed text.
 */
const legacySettings = (config: ModelConfig | null, prices: Prices | null, apiKey: string | undefined):
  LegacyCallSettings | null =>
  config === null || prices === null || apiKey === undefined || apiKey === ''
    ? null
    : { config, prices, apiKey }

/** The one path a request takes: MODELS_JSON's per-use choice, or the MODEL_CONFIG_JSON path kept as it is. */
type CallChoice = { kind: 'models'; models: ModelsConfig } | { kind: 'legacy'; settings: LegacyCallSettings }

export const handleModel: HandleModel = async (req, env, deps) => {
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)

  const read = await readTextLimited(req, MAX_MODEL_BODY_BYTES)
  if (read.kind === 'too_large') return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  if (read.kind === 'unreadable') return fail(deps, 'bad_request', MESSAGES.badRequest)
  const text = read.text

  let raw: unknown
  try {
    raw = JSON.parse(text) as unknown
  } catch {
    return fail(deps, 'bad_request', MESSAGES.badRequest)
  }
  const request = parseRequest(raw)
  if (request === null) return fail(deps, 'bad_request', MESSAGES.badRequest)
  // A well-formed key of a type or a section no definition knows stops here: no prompt read, no claim, no upstream call.
  if (!isKnownDocRequest(request)) return fail(deps, 'bad_request', MESSAGES.badRequest)

  // Sign-in and the usage read first, without a need: this route claims later, once it knows the upper bound.
  let signedIn: Awaited<ReturnType<ModelRouteDeps['authorize']>>
  try {
    signedIn = await deps.authorize(req, env, deps)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!signedIn.ok) return signedIn.response

  const ledger = deps.ledger
  if (ledger === null) return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)

  // Which path this request is on: MODELS_JSON's per-use configuration, or today's MODEL_CONFIG_JSON. The old path's
  // configuration is read here, before the prompts, exactly where it has always been read; on the MODELS_JSON path
  // neither MODEL_CONFIG_JSON nor deps.config takes any part in the request (decision 2).
  const models = deps.models ?? null
  const legacy = models === null ? legacySettings(deps.config, deps.prices, env.ANTHROPIC_API_KEY) : null
  const chosen: CallChoice | null = models !== null
    ? { kind: 'models', models }
    : legacy !== null ? { kind: 'legacy', settings: legacy } : null
  if (chosen === null) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }

  // A document type after version 1 asks for its own prompt name; every other request keeps the version 1 name.
  // A prompt that is missing for such a type is answered with the plain NO_DOC_PROMPT_MESSAGE, which names neither
  // the type nor the section.
  const docRequest = isDocRequest(request)
  const missingPromptMessage = docRequest ? NO_DOC_PROMPT_MESSAGE : MESSAGES.notConfigured
  // A request that asks for its text in Hindi needs the language record as well: three records, and a missing one is
  // answered the plain way, before anything is claimed or sent.
  const needsLanguage = (request.task === 'draft_section' || request.task === 'revise_section')
    && request.language === 'hi'
  let fn: PromptName
  let common: PromptRecord | null
  let task: PromptRecord | null
  let language: PromptRecord | null = null
  try {
    fn = isDocRequest(request) ? docPromptName(request) : deps.promptNameFor(request)
    common = await deps.prompts.get('system.common')
    task = await deps.prompts.get(fn)
    if (needsLanguage) language = await deps.prompts.get(LANGUAGE_PROMPT)
  } catch {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  if (common === null || task === null || (needsLanguage && language === null)) {
    return fail(deps, 'not_configured', missingPromptMessage)
  }

  // What the one call is, and how it goes out. Both paths fill these; the claim, the settlement, the waitUntil and the
  // answer below are ONE block shared by both, so the money is handled the same way whatever chose the model.
  let model: string
  let price: ModelPrice
  let maxInputTokens: number
  let maxOutputTokens: number
  /** Set only when MODELS_JSON chose this call: the failure log then carries the provider beside the model. */
  let provider: ProviderId | undefined
  let send: (sentCall: AnthropicCall) => Promise<ProviderOutcome>

  if (chosen.kind === 'models') {
    // The one choice of THIS task, checked whole before anything is claimed or sent (decision 3). A refusal names the
    // first setting that is missing or invalid, never a value, and answers 503 before any claim or call.
    const resolved = resolveModel({
      models: chosen.models,
      task: request.task,
      tier: task.tier,
      promptMaxOutputTokens: task.maxOutputTokens,
      prices: deps.prices,
      keys: { ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY, OPENAI_API_KEY: env.OPENAI_API_KEY },
    })
    if (!resolved.ok) return fail(deps, 'not_configured', notConfiguredMessage(resolved.setting))
    const callProvider = deps.callProvider
    if (callProvider === undefined) return fail(deps, 'not_configured', notConfiguredMessage('MODELS_JSON'))
    const target = resolved.target
    // The target decides everything the call is bounded by: its model, its enforced input ceiling, its effective output
    // limit (the use's own, or the prompt's) and its price, which the estimate and the actual cost both use.
    model = target.model
    price = target.price
    maxInputTokens = target.maxInputTokens
    maxOutputTokens = target.maxOutputTokens
    provider = target.provider
    send = (sentCall) => callProvider(target, sentCall, deps.fetchImpl)
  } else {
    // Today's path, unchanged: MODEL_CONFIG_JSON names the model, PRICES_JSON its price, the config its input ceiling,
    // the prompt record its output limit, and deps.callAnthropic makes the one call.
    const { config, prices, apiKey } = chosen.settings
    model = task.tier === 'drafting' ? config.drafting : config.light
    const chosenPrice = prices.models[model]
    const ceiling = config.maxInputTokens[model]
    if (chosenPrice === undefined || ceiling === undefined) {
      return fail(deps, 'not_configured', MESSAGES.notConfigured)
    }
    if (!Number.isSafeInteger(ceiling) || ceiling <= 0) {
      return fail(deps, 'not_configured', MESSAGES.notConfigured)
    }
    if (!Number.isSafeInteger(task.maxOutputTokens) || task.maxOutputTokens <= 0) {
      return fail(deps, 'not_configured', MESSAGES.notConfigured)
    }
    price = chosenPrice
    maxInputTokens = ceiling
    maxOutputTokens = task.maxOutputTokens
    const anthropicDeps = { apiKey, version: config.anthropicVersion, timeoutMs: config.timeoutMs,
      messagesUrl: config.messagesUrl, outputMode: config.outputMode, fetchImpl: deps.fetchImpl }
    send = (sentCall) => deps.callAnthropic(sentCall, anthropicDeps)
  }

  const call: AnthropicCall = {
    model,
    // The records in order, joined by a blank line: common, task, and the language record when one was asked for.
    system: [common.text, task.text, ...(language === null ? [] : [language.text])].join('\n\n'),
    user: userText(request),
    tool: request.task === 'revise_section' && request.reviseVersion === 2
      ? deps.toolFor(request.task, task.toolDescription, 2)
      : deps.toolFor(request.task, task.toolDescription),
    maxOutputTokens,
  }
  // A token is at least one byte, so the bytes are a true upper bound on the input that will be billed. Without this
  // check a request larger than the configured ceiling would cost more than was reserved for it.
  const systemBytes = utf8Bytes(call.system)
  const userBytes = utf8Bytes(call.user)
  const toolBytes = utf8Bytes(JSON.stringify(call.tool))
  if (systemBytes + userBytes + toolBytes + INPUT_OVERHEAD_TOKENS > maxInputTokens) {
    return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  }
  // T1 (PLAN3, not behind the rule switch: it only ever lowers a reserve): on BOTH configuration paths reserve on this
  // request's measured bytes (the system text with any language record, the user text and the serialized tool) rather
  // than the whole configured ceiling. The byte check above keeps the ceiling as the hard bound: the reserve is never
  // above the ceiling and never below the bytes the call can bill.
  maxInputTokens = reserveInputTokens({ systemBytes, userBytes, toolBytes, ceiling: maxInputTokens })

  // The bound covers the enforced input ceiling, the enforced output limit and the price of the chosen model.
  let maxCostMicroUsd: number
  try {
    maxCostMicroUsd = deps.estimate({ maxInputTokens, maxOutputTokens, price })
  } catch {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  // A call that costs nothing would never be counted, so a price of zero is a broken config and not a free call.
  if (!Number.isSafeInteger(maxCostMicroUsd) || maxCostMicroUsd <= 0) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }

  // One claim for every task: extraction, checks and revisions all run under their matter's single draft count.
  // What the call is for (PLAN3 K12, piece A6): a registry doc type's id, or 'petition' for a version 1 draft
  // (whose parsed request carries no docType). The ledger counts it under paper and never refuses on it.
  const paper = paperKeyOf({ kind: 'draft', docType: docRequest ? request.docType : undefined })
  let claimed: ClaimResult
  try {
    claimed = await ledger.claim(signedIn.account, signedIn.month,
      { kind: 'draft', matterId: request.matterId, maxCostMicroUsd, paper }, signedIn.limits)
  } catch {
    // The claim may have been recorded before it failed, so the app cannot tell whether a draft was counted.
    // The ledger is the service that just failed, so this answer must not add a tally request to it.
    return markNotTallied(fail(deps, 'upstream_error', MESSAGES.upstreamError))
  }
  if (!claimed.ok) {
    if (claimed.reason === 'limit_reached') {
      const body = { error: { code: 'limit_reached', message: messageFor('limit_reached') }, limit: claimed.stop.limit,
        untilMs: claimed.stop.untilMs } satisfies LimitReachedBody
      return deps.respond(429, body)
    }
    // The owner paused drafting on the admin page: 503 service_paused with its own fixed words, and no model call.
    if (claimed.reason === 'service_paused') return fail(deps, 'service_paused', MESSAGES.servicePaused)
    const message = claimed.reason === 'quota_exceeded' ? MESSAGES.quotaExceeded : MESSAGES.spendCeilingReached
    return fail(deps, claimed.reason, message)
  }
  const reservation = claimed.reservation

  // A call that failed carries the one word that gives its draft's place back; a call that answered carries nothing.
  let settledFailed = false
  let answeredModel: string | undefined
  const settle = (actualMicroUsd: number, failed?: 'failed'): Promise<void> => {
    if (failed !== undefined) settledFailed = true
    // M3: a settle above the reservation is the one signal the owner gets that a cap was passed by a provider
    // billing above its limits. Fixed word, kind of call, reserved and actual amounts only: no email, account,
    // matter or text. No answer changes.
    if (actualMicroUsd > reservation.microUsd) {
      const over = { event: 'over_reserve', task: request.task, reservedMicroUsd: reservation.microUsd, actualMicroUsd }
      // eslint-disable-next-line no-console -- the one line the owner can read on a settle above the reserve
      console.error(JSON.stringify(over))
    }
    const counting = { fn, model, ...(answeredModel === undefined ? {} : { answeredModel }) }
    return awaitable(() => failed === undefined
      ? ledger.settle(reservation, actualMicroUsd, undefined, counting)
      : ledger.settle(reservation, actualMicroUsd, failed, counting))
  }
  const release = (): Promise<void> => awaitable(() => ledger.release(reservation))

  // If the actual cost cannot be worked out, the reservation is settled in full: never less than was billed.
  const costOf = (usage: TokenUsage): number => {
    // An answered call always has input, so a count of zero is a missing count.
    if (usage.inputTokens === 0) return reservation.microUsd
    try {
      const counted = deps.cost(usage, price)
      if (Number.isSafeInteger(counted) && counted >= 0) return counted
    } catch {
      // falls through to the reserved amount
    }
    return reservation.microUsd
  }

  /**
   * The paid operation is ONE bounded promise: the one upstream call and then exactly one settlement for it, on every
   * path. It is registered with waitUntil BEFORE it is awaited, because Cloudflare can cancel a request's outstanding
   * work when the client disconnects, and a promise registered up front is not left unregistered while the call is in
   * flight. Nothing else waits on the client: the call has its own timeout and never takes the client's abort signal.
   */
  const paid: Promise<{ outcome: ProviderOutcome; costMicroUsd: number }> = (async () => {
    let outcome: ProviderOutcome
    try {
      outcome = await send(call)
    } catch {
      // The adapter swallows its own failures; one that escapes is a disconnect, so billing is unknown.
      outcome = { ok: false, kind: 'network', status: null, retryable: true, billing: 'unknown' }
    }
    answeredModel = outcome.answeredModel
    if (outcome.ok) {
      const costMicroUsd = costOf(outcome.usage)
      // A cut-off answer is a failed call for the draft's count: the money it was billed stays, the place goes back.
      if (outcome.truncated) await settle(costMicroUsd, 'failed')
      else await settle(costMicroUsd)
      return { outcome, costMicroUsd }
    }
    if (outcome.billing === 'usage') {
      const costMicroUsd = costOf(outcome.usage)
      await settle(costMicroUsd, 'failed')
      return { outcome, costMicroUsd }
    } else if (outcome.billing === 'none') {
      await release()
    } else {
      // Unknown billing settles the whole reservation: a call that may have run is never given back uncharged. The
      // answered cut-off reports that settled amount as its cost, so the body never shows a paid call as free.
      await settle(reservation.microUsd, 'failed')
      return { outcome, costMicroUsd: reservation.microUsd }
    }
    return { outcome, costMicroUsd: 0 }
  })()
  deps.waitUntil(paid.catch(() => undefined))
  const { outcome, costMicroUsd } = await paid

  // A cut-off answer whose JSON could not be read still reaches the browser as cut off: it carries no parseable
  // output of its own and is marked truncated, so the drafting steps tell the advocate it was cut off.
  const cutoff = !outcome.ok && outcome.cutoff === true
  // L7: one fixed line for a cut-off call, so the owner can see an output limit set too low. Task, model and (on the
  // MODELS_JSON path) provider only: never the request, the prompt or any reply text.
  if ((outcome.ok && outcome.truncated) || cutoff) {
    const logged = provider === undefined
      ? { event: 'model_call_cut_off', task: request.task, model }
      : { event: 'model_call_cut_off', task: request.task, model, provider }
    // eslint-disable-next-line no-console -- the one line the owner can read when a model answer is cut off
    console.error(JSON.stringify(logged))
  }
  if (!outcome.ok && !cutoff) {
    // The kind and the status only, so a fault can be found: never the request, the reply, the key or the account. On
    // the MODELS_JSON path the provider is added after the model, so a fault can be told apart between the services;
    // on the old path the line stays exactly as it has always been.
    const logged = provider === undefined
      ? { event: 'model_call_failed', task: request.task, model, kind: outcome.kind, status: outcome.status }
      : { event: 'model_call_failed', task: request.task, model, provider, kind: outcome.kind, status: outcome.status }
    // eslint-disable-next-line no-console -- the one line the owner can read when the live model call fails
    console.error(JSON.stringify(logged))
    // A failure an adapter marks as needing the owner (money, not a retry) is answered like a refused key only
    // when the provider proved nothing was billed; a failure that may have counted cannot say nothing was set up.
    if (outcome.ownerAction === true) {
      return outcome.billing === 'none'
        ? fail(deps, 'not_configured', MESSAGES.modelRefusedRelay)
        : fail(deps, 'upstream_error', MESSAGES.upstreamError)
    }
    if (outcome.kind === 'timeout') return fail(deps, 'upstream_timeout', MESSAGES.upstreamTimeout)
    if (outcome.kind === 'http_error' && outcome.status !== null) {
      if (SETTINGS_STATUSES.has(outcome.status)) {
        return outcome.billing === 'none'
          ? fail(deps, 'not_configured', MESSAGES.modelRefusedRelay)
          : fail(deps, 'upstream_error', MESSAGES.upstreamError)
      }
      if (BUSY_STATUSES.has(outcome.status)) {
        // upstream_unavailable promises nothing was billed; a busy answer that may have billed cannot say so.
        return outcome.billing === 'none'
          ? fail(deps, 'upstream_unavailable', MESSAGES.modelBusy)
          : fail(deps, 'upstream_busy', MESSAGES.modelBusy)
      }
    }
    return fail(deps, 'upstream_error', MESSAGES.upstreamError)
  }

  const usage: ModelUsage = outcome.ok
    ? { model, promptVersion: task.version, inputTokens: outcome.usage.inputTokens,
      outputTokens: outcome.usage.outputTokens, costMicroUsd }
    : { model, promptVersion: task.version,
      inputTokens: outcome.billing === 'usage' ? outcome.usage.inputTokens : 0,
      outputTokens: outcome.billing === 'usage' ? outcome.usage.outputTokens : 0, costMicroUsd }
  // The monitor is what the month holds after the settling, not what it held at the claim: after a failed settle
  // gave the draft's place back, the usage is read again so the count shows it. A successful call keeps the claim's
  // record, because its draft counts only once the answer settles, which the screen re-reads from /v1/me.
  let monthRecord = claimed.record
  if (settledFailed) {
    try {
      monthRecord = await ledger.getUsage(signedIn.account, signedIn.month)
    } catch {
      // A ledger that cannot be read leaves the claim's record in place; the answer is never withheld for it.
    }
  }
  const body: ModelResponse = { task: request.task, requestId: request.requestId,
    output: outcome.ok ? outcome.toolInput : null, truncated: outcome.ok ? outcome.truncated : true,
    usage, drafts: usageSnapshot(monthRecord, signedIn.limits).drafts }
  return deps.respond(200, body)
}
