/**
 * POST /v1/model. One order and nothing else: method, bytes and shape, sign-in without a need, configuration,
 * prompts, prices, ONE claim for the upper bound of this call, ONE upstream call, then exactly one settlement
 * (the actual cost, the reserved amount, or a release that is proven unbilled), and the answer.
 *
 * Everything written here is data: the prompt text lives in KV and the model configuration, prices and limits
 * come from the relay's environment. No request or upstream body is logged, stored or echoed, and every failure
 * is answered with one of the fixed texts below.
 */
import { ERROR_STATUS, MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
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
import { usageSnapshot } from '@arzi/core/quota'
import type { TokenUsage } from '@arzi/core/types'
import { docPromptName, isDocRequest } from '../docPrompts'
import type { AnthropicCall, AnthropicOutcome, ClaimResult, HandleModel, ModelRouteDeps, PromptName, PromptRecord }
  from '../signatures'
import { NO_DOC_PROMPT_MESSAGE } from '../signaturesNext'

/** Fixed texts only: no part of a request or of an upstream answer ever reaches a reply. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  methodNotAllowed: 'This route does not take that method.',
  payloadTooLarge: 'The request is too large.',
  notConfigured: 'The relay is not configured for model calls.',
  quotaExceeded: 'The monthly draft allowance is used up.',
  spendCeilingReached: 'The monthly model spend ceiling is reached.',
  upstreamUnavailable: 'A service the relay needs could not be reached.',
  upstreamError: 'The model could not answer this request.',
  upstreamTimeout: 'The model did not answer in time.',
  modelRefusedRelay: 'The model service did not accept the key, the account or the model name set for this app. The owner needs to check the model settings.',
  modelBusy: 'The model service is busy. Please try again in a few minutes.',
} as const satisfies Record<string, string>

/** The service refused the key (401), the account's payment (402), its rights (403) or the model name (404). */
const SETTINGS_STATUSES: ReadonlySet<number> = new Set([401, 402, 403, 404])
/** The service asked for less traffic (429) or is overloaded (529). */
const BUSY_STATUSES: ReadonlySet<number> = new Set([429, 529])

/** A matter id is an opaque UUID (the draft's id), never a title or a name. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_REQUEST_ID_CHARS = 128
/** What the service adds to a request by itself: the wrapping of messages and the text that explains the tool. */
const INPUT_OVERHEAD_TOKENS = 1_000

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length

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
function parseRequest(value: unknown): AnyModelRequest | null {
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
  switch (task) {
    case 'extract':
      return isText(value.maskedText) ? { task, matterId, requestId, maskedText: value.maskedText } : null
    case 'draft_section': {
      if (!isPromptMatter(value.matter)) return null
      if (!Array.isArray(value.context) || !isAuthorityList(value.authorities)) return null
      if (isVersionOneDoc(value.docType)) {
        if (!isSectionId(value.sectionId)) return null
        return { task, matterId, requestId, sectionId: value.sectionId, matter: value.matter,
          context: value.context as PromptSection[], authorities: value.authorities, ...language }
      }
      // After version 1 the section is the document type's own: the type, the section and every context key are
      // section keys, and a key of the wrong shape makes the whole request bad.
      if (!isDocKey(value.docType) || !isDocKey(value.sectionId) || !isDocSectionList(value.context)) return null
      return { task, matterId, requestId, docType: value.docType, sectionId: value.sectionId, matter: value.matter,
        context: value.context, authorities: value.authorities, ...language }
    }
    case 'revise_section': {
      if (!isPromptMatter(value.matter)) return null
      if (!Array.isArray(value.context) || !isAuthorityList(value.authorities)) return null
      if (!isText(value.instruction)) return null
      if (isVersionOneDoc(value.docType)) {
        if (!isSectionId(value.sectionId) || !isPromptSection(value.current)) return null
        return { task, matterId, requestId, sectionId: value.sectionId, matter: value.matter,
          context: value.context as PromptSection[], authorities: value.authorities, current: value.current,
          instruction: value.instruction, ...language }
      }
      if (!isDocKey(value.docType) || !isDocKey(value.sectionId) || !isDocSection(value.current)) return null
      if (!isDocSectionList(value.context)) return null
      return { task, matterId, requestId, docType: value.docType, sectionId: value.sectionId, matter: value.matter,
        context: value.context, authorities: value.authorities, current: value.current,
        instruction: value.instruction, ...language }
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
  switch (request.task) {
    case 'extract':
      return request.maskedText
    case 'draft_section':
      return JSON.stringify({ matter: request.matter, context: request.context, authorities: request.authorities })
    case 'revise_section':
      return JSON.stringify({ matter: request.matter, context: request.context, authorities: request.authorities,
        current: request.current, instruction: request.instruction })
    case 'support_check':
      return JSON.stringify({ proposition: request.proposition, passage: request.passage })
  }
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

export const handleModel: HandleModel = async (req, env, deps) => {
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)

  let text: string
  try {
    text = await req.text()
  } catch {
    return fail(deps, 'bad_request', MESSAGES.badRequest)
  }
  // Bytes, not characters: a body of accented or non-Latin text is larger than its character count.
  if (new TextEncoder().encode(text).length > MAX_MODEL_BODY_BYTES) {
    return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  }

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

  // Configuration, prompts and prices are read only after sign-in, and any of them missing means no call at all.
  const config = deps.config
  const prices = deps.prices
  const apiKey = env.ANTHROPIC_API_KEY
  if (config === null || prices === null || apiKey === undefined || apiKey === '') {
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
  let common: PromptRecord | null
  let task: PromptRecord | null
  let language: PromptRecord | null = null
  try {
    let name: PromptName
    if (isDocRequest(request)) name = docPromptName(request)
    else name = deps.promptNameFor(request)
    common = await deps.prompts.get('system.common')
    task = await deps.prompts.get(name)
    if (needsLanguage) language = await deps.prompts.get(LANGUAGE_PROMPT)
  } catch {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  if (common === null || task === null || (needsLanguage && language === null)) {
    return fail(deps, 'not_configured', missingPromptMessage)
  }

  const model = task.tier === 'drafting' ? config.drafting : config.light
  const price = prices.models[model]
  const maxInputTokens = config.maxInputTokens[model]
  if (price === undefined || maxInputTokens === undefined) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  if (!Number.isSafeInteger(maxInputTokens) || maxInputTokens <= 0) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  if (!Number.isSafeInteger(task.maxOutputTokens) || task.maxOutputTokens <= 0) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }

  const call: AnthropicCall = {
    model,
    // The records in order, joined by a blank line: common, task, and the language record when one was asked for.
    system: [common.text, task.text, ...(language === null ? [] : [language.text])].join('\n\n'),
    user: userText(request),
    tool: deps.toolFor(request.task, task.toolDescription),
    maxOutputTokens: task.maxOutputTokens,
  }
  // A token is at least one byte, so the bytes are a true upper bound on the input that will be billed. Without this
  // check a request larger than the configured ceiling would cost more than was reserved for it.
  if (utf8Bytes(call.system) + utf8Bytes(call.user) + utf8Bytes(JSON.stringify(call.tool)) + INPUT_OVERHEAD_TOKENS
    > maxInputTokens) {
    return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  }

  // The bound covers the enforced input ceiling, the enforced output limit and the price of the chosen model.
  let maxCostMicroUsd: number
  try {
    maxCostMicroUsd = deps.estimate({ maxInputTokens, maxOutputTokens: task.maxOutputTokens, price })
  } catch {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  // A call that costs nothing would never be counted, so a price of zero is a broken config and not a free call.
  if (!Number.isSafeInteger(maxCostMicroUsd) || maxCostMicroUsd <= 0) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }

  // One claim for every task: extraction, checks and revisions all run under their matter's single draft count.
  let claimed: ClaimResult
  try {
    claimed = await ledger.claim(signedIn.account, signedIn.month,
      { kind: 'draft', matterId: request.matterId, maxCostMicroUsd }, signedIn.limits)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!claimed.ok) {
    const message = claimed.reason === 'quota_exceeded' ? MESSAGES.quotaExceeded : MESSAGES.spendCeilingReached
    return fail(deps, claimed.reason, message)
  }
  const reservation = claimed.reservation

  const settle = (actualMicroUsd: number): Promise<void> =>
    awaitable(() => ledger.settle(reservation, actualMicroUsd))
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

  const anthropicDeps = { apiKey, version: config.anthropicVersion, timeoutMs: config.timeoutMs,
    messagesUrl: config.messagesUrl, outputMode: config.outputMode, fetchImpl: deps.fetchImpl }

  /**
   * The paid operation is ONE bounded promise: the one upstream call and then exactly one settlement for it, on every
   * path. It is registered with waitUntil BEFORE it is awaited, because Cloudflare can cancel a request's outstanding
   * work when the client disconnects, and a promise registered up front is not left unregistered while the call is in
   * flight. Nothing else waits on the client: the call has its own timeout and never takes the client's abort signal.
   */
  const paid: Promise<{ outcome: AnthropicOutcome; costMicroUsd: number }> = (async () => {
    let outcome: AnthropicOutcome
    try {
      outcome = await deps.callAnthropic(call, anthropicDeps)
    } catch {
      // The adapter swallows its own failures; one that escapes is a disconnect, so billing is unknown.
      outcome = { ok: false, kind: 'network', status: null, retryable: true, billing: 'unknown' }
    }
    if (outcome.ok) {
      const costMicroUsd = costOf(outcome.usage)
      await settle(costMicroUsd)
      return { outcome, costMicroUsd }
    }
    if (outcome.billing === 'usage') {
      await settle(costOf(outcome.usage))
    } else if (outcome.billing === 'none') {
      await release()
    } else {
      // Unknown billing settles the whole reservation: a call that may have run is never given back uncharged.
      await settle(reservation.microUsd)
    }
    return { outcome, costMicroUsd: 0 }
  })()
  deps.waitUntil(paid.catch(() => undefined))
  const { outcome, costMicroUsd } = await paid

  if (!outcome.ok) {
    // The kind and the status only, so a fault can be found: never the request, the reply, the key or the account.
    // eslint-disable-next-line no-console -- the one line the owner can read when the live model call fails
    console.error(JSON.stringify({ event: 'model_call_failed', task: request.task, model, kind: outcome.kind,
      status: outcome.status }))
    if (outcome.kind === 'timeout') return fail(deps, 'upstream_timeout', MESSAGES.upstreamTimeout)
    if (outcome.kind === 'http_error' && outcome.status !== null) {
      if (SETTINGS_STATUSES.has(outcome.status)) return fail(deps, 'not_configured', MESSAGES.modelRefusedRelay)
      if (BUSY_STATUSES.has(outcome.status)) return fail(deps, 'upstream_unavailable', MESSAGES.modelBusy)
    }
    return fail(deps, 'upstream_error', MESSAGES.upstreamError)
  }

  const usage: ModelUsage = { model, promptVersion: task.version, inputTokens: outcome.usage.inputTokens,
    outputTokens: outcome.usage.outputTokens, costMicroUsd }
  const body: ModelResponse = { task: request.task, requestId: request.requestId, output: outcome.toolInput,
    truncated: outcome.truncated, usage, drafts: usageSnapshot(claimed.record, signedIn.limits).drafts }
  return deps.respond(200, body)
}
