import { IK_PROVIDER_HOST, isProviderAddress, MODEL_PROVIDER_HOST } from './upstream/providerAddress'
import { API_PREFIX } from '@arzi/core/api'
import type { ErrorCode, HealthResponse, IkOperation, MeResponse } from '@arzi/core/api'
import { AUTH_CODE_PATH, AUTH_CONFIG_PATH, AUTH_DISCONNECT_PATH, AUTH_RENEW_PATH, AUTH_SIGN_OUT_PATH } from '@arzi/core/apiAuth'
import type { AuthOperation } from './signaturesAuth'
import type { AuthRouteDeps, GrantCipher } from './signaturesAuth'
import { costMicroUsd, estimateMaxCost, ikCost, parsePrices } from '@arzi/core/prices'
import { monthKey, parseLimits, usageSnapshot } from '@arzi/core/quota'
import type { Limits, Prices } from '@arzi/core/types'
import type {
  Authorize, AuthorizeResult, DictationRouteDeps, HandleRequest, IkRouteDeps, ModelRouteDeps, RouteDepsBase, RouterDeps, UsageLedger, UsageNeed,
} from './signatures'
import type { Env } from './env'
import { JSON_HEADERS, corsHeaders, errorResponse } from './http'
import { parseModelConfig } from './config'
import { parseModelsConfig } from './modelsConfig'
import { createPromptStore, promptNameFor } from './prompts'
import { callAnthropic } from './upstream/anthropic'
import { callProvider } from './upstream/providers'
import { createIkApi, parseIkConfig } from './upstream/indianKanoon'
import { toolFor } from './upstream/toolSchemas'
import { handleIk } from './routes/ik'
import { handleAuth } from './routes/auth'
import { handleModel } from './routes/model'
import { handleReading } from './routes/reading'
import type { ReadingRouteDeps } from './routes/reading'
import * as ledgerDo from './ledgerDo'
import { createGoogleOAuth } from './upstream/googleOAuth'
import { createGrantCipher } from './grantCipher'
import { createGrantStore } from './grantStore'
import { READING_PATH } from '@arzi/core/apiReading'
import { DICTATE_PATH } from '@arzi/core/apiDictation'
import type { DictationConfig, DictationLedger, DictationLimits, DictationStatus } from '@arzi/core/apiDictation'
import { parseDictationConfig, parseDictationLimits, promptFor } from './dictationUntilD1'
import { callSpeech } from './upstream/speech'
import { handleDictate, utcDayKey } from './routes/dictate'

/** Fixed texts only: no token, email or request body ever reaches an answer. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  unauthenticated: 'Sign in again.',
  notAllowed: 'This account is not approved.',
  originNotAllowed: 'This site may not call the relay.',
  notFound: 'No such route.',
  methodNotAllowed: 'This route does not take that method.',
  quotaExceeded: 'The monthly draft allowance is used up.',
  spendCeilingReached: 'The monthly model spend ceiling is reached.',
  upstream: 'A service the relay needs could not be reached.',
  internal: 'The relay could not answer this request.',
} as const satisfies Record<string, string>

/** A UUID of any version: the matter id is an opaque id, never a title or a name. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER

/** The need is checked before the ledger, so a malformed one costs no ledger call and no model call. */
const needIsValid = (need: UsageNeed): boolean => {
  if (!isCount(need.maxCostMicroUsd)) return false
  if (need.kind === 'draft') return UUID.test(need.matterId)
  return need.kind === 'summaryReview'
}

const bearerToken = (req: Request): string | null => {
  const header = req.headers.get('authorization')
  if (header === null) return null
  const [scheme, token] = header.split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || token === undefined || token === '') return null
  return token
}

const json = (body: unknown, cors: Record<string, string>): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { ...JSON_HEADERS, ...cors } })

const refuse = (code: ErrorCode, message: string, cors: Record<string, string>): AuthorizeResult => ({
  ok: false,
  response: errorResponse(code, message, cors),
})

/**
 * Sign-in, allow-list, need validation, then one ledger step. A refused draft or review counts nothing, and a
 * ledger that is missing or rejects means nothing is known to have changed, so no model call may follow.
 */
export const authorize: Authorize = async (req, env, deps, need) => {
  const cors = corsHeaders(req.headers.get('origin'), env.ALLOWED_ORIGINS)

  const verified = await deps.verify(bearerToken(req), {
    clientId: env.GOOGLE_CLIENT_ID,
    nowMs: () => deps.now().getTime(),
    fetchJwks: deps.fetchJwks,
  })
  if (!verified.ok) {
    // Google's keys being down says nothing about the session, so it must not look like a bad token.
    if (verified.reason === 'keys_unavailable') {
      return refuse('upstream_unavailable', MESSAGES.upstream, cors)
    }
    return refuse('unauthenticated', MESSAGES.unauthenticated, cors)
  }
  const { email, sub: account } = verified.identity

  let allowed: boolean
  try {
    allowed = await deps.allowList.isAllowed(email, account)
  } catch {
    // The approved-email store being unreachable says nothing about the session or the account, so it is not a
    // refusal: 503 upstream_unavailable, and the site must not sign the user out.
    return refuse('upstream_unavailable', MESSAGES.upstream, cors)
  }
  if (!allowed) {
    return refuse('not_allowed', MESSAGES.notAllowed, cors)
  }
  if (need !== undefined && !needIsValid(need)) {
    return refuse('bad_request', MESSAGES.badRequest, cors)
  }

  let limits: Limits
  try {
    limits = parseLimits(env.LIMITS_JSON)
  } catch {
    // A broken limits configuration is an owner error, not a user error, and it is never papered over.
    return refuse('internal', MESSAGES.internal, cors)
  }

  const month = monthKey(deps.now())
  const ledger = deps.ledger
  if (ledger === null) return refuse('upstream_unavailable', MESSAGES.upstream, cors)

  try {
    if (need === undefined) {
      const record = await ledger.getUsage(account, month)
      return { ok: true, email, account, month, record, limits, countsNew: false, reservation: null }
    }
    const claimed = await ledger.claim(account, month, need, limits)
    if (!claimed.ok) {
      const message = claimed.reason === 'quota_exceeded' ? MESSAGES.quotaExceeded : MESSAGES.spendCeilingReached
      return refuse(claimed.reason, message, cors)
    }
    return {
      ok: true,
      email,
      account,
      month,
      record: claimed.record,
      limits,
      countsNew: claimed.countsNew,
      reservation: claimed.reservation,
    }
  } catch {
    return refuse('upstream_unavailable', MESSAGES.upstream, cors)
  }
}

const preflight = (cors: Record<string, string>): Response =>
  new Response(null, {
    status: 204,
    headers: {
      ...JSON_HEADERS,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600',
      ...cors,
    },
  })

// ---------------------------------------------------------------------------------------------------------------
// Stage 2 and 3 wiring. The routes below take their configuration, prices and adapters from the environment on
// every request, so a value the owner has not set disables that route with 503 not_configured and never fails the
// whole Worker. Prices are read from PRICES_JSON only; a broken or absent value is null, not a guess.

type WaitUntil = (promise: Promise<unknown>) => void

/** Prices come from the environment; anything unreadable leaves the route unconfigured. */
const readPrices = (raw: string | undefined): Prices | null => {
  if (raw === undefined || raw === '') return null
  try {
    return parsePrices(raw)
  } catch {
    return null
  }
}

/**
 * index.ts hands the Worker's ExecutionContext in on the dependency object. Without one the settlement still
 * runs; it is only not held open past the answer, so the answer is never withheld either way.
 */
const waitUntilOf = (deps: RouterDeps): WaitUntil => {
  const candidate = (deps as RouterDeps & { waitUntil?: unknown }).waitUntil
  if (typeof candidate !== 'function') return () => undefined
  return (promise) => {
    try {
      ;(candidate as WaitUntil)(promise)
    } catch {
      // A refused wait must not take the answer with it.
    }
  }
}

/** Every route handler answers through respond, so one place adds the JSON and CORS headers of this request. */
const routeBase = (deps: RouterDeps, cors: Record<string, string>): RouteDepsBase => ({
  ...deps,
  authorize,
  respond: (status, body) => new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...cors } }),
  waitUntil: waitUntilOf(deps),
})

/** The four lookups: one adapter over the configured base, paths, token and terms; null when any is missing. */
const ikDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>): IkRouteDeps => {
  const parsed = parseIkConfig(env.IK_CONFIG_JSON)
  const config = parsed !== null && isProviderAddress(parsed.baseUrl, IK_PROVIDER_HOST) ? parsed : null
  const token = env.INDIAN_KANOON_API_TOKEN
  const ik = config !== null && token !== undefined && token !== ''
    ? createIkApi({ token, config, fetchImpl: fetch })
    : null
  return { ...routeBase(deps, cors), ik, config, prices: readPrices(env.PRICES_JSON), ikCost }
}

/** The model route: prompts from KV, config and prices from the environment, the one Anthropic adapter. */
const modelDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>): ModelRouteDeps => {
  const config = parseModelConfig(env.MODEL_CONFIG_JSON)
  return {
    ...routeBase(deps, cors),
    prompts: createPromptStore(env.ARZI_PROMPTS),
    callAnthropic,
    toolFor,
    promptNameFor,
    prices: readPrices(env.PRICES_JSON),
    // Another address than the provider's is no configuration: refused before anything is reserved or sent.
    config: config !== null && isProviderAddress(config.messagesUrl, MODEL_PROVIDER_HOST) ? config : null,
    estimate: estimateMaxCost,
    cost: costMicroUsd,
    // fetch is passed as a value, never called as a method of this object (decision 7).
    fetchImpl: fetch,
    // PROV: the provider and model of each use by configuration. null keeps the MODEL_CONFIG_JSON path above exactly
    // as it is; a value here means MODEL_CONFIG_JSON takes no part in the request (decision 2).
    models: parseModelsConfig(env.MODELS_JSON),
    callProvider,
  }
}

/**
 * Whether Indian Kanoon is set up at all: the owner's token is present, and BOTH lookup allowances are above zero,
 * the account's own and the owner's amount for every account together. The answer says nothing about the token
 * itself, a price or an amount: one boolean for three facts. These are the allowances the ik route checks (a cap or
 * a total of 0 refuses every lookup, a free one too), and a total left out of an older LIMITS_JSON reads as 0. The
 * web app reads this instead of spending a search on the question.
 */
export const ikIsConnected = (env: Env, limits: Limits): boolean => {
  const token = env.INDIAN_KANOON_API_TOKEN
  return token !== undefined && token !== '' &&
    limits.ikSpendCapMicroUsdPerAccount > 0 && (limits.ikSpendCapMicroUsdTotal ?? 0) > 0
}

/** The reading route: the model deps plus the document ledger, over the same one Durable Object. */
const readingDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>): ReadingRouteDeps => {
  const config = parseModelConfig(env.MODEL_CONFIG_JSON)
  return {
    ...routeBase(deps, cors),
    // Every call of one document carries the same docId, so the ledger counts it once whatever the parts.
    docLedger: env.USAGE_LEDGER === undefined ? null : ledgerDo.createDocLedger(env.USAGE_LEDGER),
    prompts: createPromptStore(env.ARZI_PROMPTS),
    callAnthropic,
    prices: readPrices(env.PRICES_JSON),
    config: config !== null && isProviderAddress(config.messagesUrl, MODEL_PROVIDER_HOST) ? config : null,
    estimate: estimateMaxCost,
    cost: costMicroUsd,
    fetchImpl: fetch,
    // The same PROV deps as the model route: null is the MODEL_CONFIG_JSON path, a value chooses each use.
    models: parseModelsConfig(env.MODELS_JSON),
    callProvider,
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Dictation wiring. The config and limits parsers and the word list are D1's core files.

// until D1 is joined: the parsers and promptFor come from the small stand-in file until D1's core files join.
const dictationConfigOf = (raw: string | undefined): DictationConfig | null => {
  try {
    return parseDictationConfig(raw)
  } catch {
    return null
  }
}

const dictationLimitsOf = (raw: string | undefined): DictationLimits | null => {
  try {
    return parseDictationLimits(raw)
  } catch {
    return null
  }
}

/**
 * until D2 is joined: the dictation ledger client lives beside createDoLedger in ledgerDo.ts when D2's patch
 * joins. Read its methods from the router's ledger client when present, or from a separate factory when exported.
 */
const asDictationLedger = (ledger: UsageLedger | null): DictationLedger | null => {
  if (ledger === null) return null
  const candidate = ledger as UsageLedger & Partial<DictationLedger>
  if (typeof candidate.claimDictation !== 'function' || typeof candidate.releaseDictation !== 'function'
    || typeof candidate.dictationLeft !== 'function') return null
  return candidate as DictationLedger
}

const dictationLedgerOf = (deps: RouterDeps, env: Env): DictationLedger | null => {
  const fromLedger = asDictationLedger(deps.ledger)
  if (fromLedger !== null) return fromLedger
  if (env.USAGE_LEDGER === undefined) return null
  const factory = (ledgerDo as unknown as {
    createDictationLedger?: (ns: DurableObjectNamespace) => DictationLedger
  }).createDictationLedger
  return typeof factory === 'function' ? factory(env.USAGE_LEDGER) : null
}

const dictationDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>): DictationRouteDeps => ({
  ...routeBase(deps, cors),
  ai: env.AI ?? null,
  config: dictationConfigOf(env.DICTATION_CONFIG_JSON),
  limits: dictationLimitsOf(env.LIMITS_JSON),
  dictationLedger: dictationLedgerOf(deps, env),
  callSpeech,
  promptFor,
})

type DictationBlock = { ok: true; status: DictationStatus } | { ok: false }

/** The /v1/me block: off and zero unless binding, config, limits and ledger are all present and enabled. */
const dictationStatusFor = async (deps: RouterDeps, env: Env, account: string, now: Date): Promise<DictationBlock> => {
  const config = dictationConfigOf(env.DICTATION_CONFIG_JSON)
  const limits = dictationLimitsOf(env.LIMITS_JSON)
  const ledger = dictationLedgerOf(deps, env)
  if (env.AI === undefined || config === null || !config.enabled || limits === null || ledger === null) {
    return { ok: true, status: { enabled: false, secondsLeftToday: 0 } }
  }
  try {
    const secondsLeftToday = await ledger.dictationLeft(account, utcDayKey(now), limits)
    return { ok: true, status: { enabled: true, secondsLeftToday } }
  } catch {
    return { ok: false }
  }
}

/** Exact paths only: an unknown /v1/ik/... is a 404, never a guess at an operation. */
const ikOperation = (pathname: string): IkOperation | null => {
  switch (pathname) {
    case API_PREFIX + '/ik/search':
      return 'search'
    case API_PREFIX + '/ik/meta':
      return 'meta'
    case API_PREFIX + '/ik/doc':
      return 'doc'
    case API_PREFIX + '/ik/fragment':
      return 'fragment'
    default:
      return null
  }
}

/**
 * One sign-in: the five exact paths of docs/ONE_SIGN_IN.md. An unknown /v1/auth/... is a 404.
 * The Google adapter is null without GOOGLE_CLIENT_SECRET. The cipher comes from GRANT_KEY and is null when the
 * key is missing or invalid. The grant store is null without the USAGE_LEDGER binding.
 */
const authOperation = (pathname: string): AuthOperation | null => {
  switch (pathname) {
    case AUTH_CONFIG_PATH:
      return 'config'
    case AUTH_CODE_PATH:
      return 'code'
    case AUTH_RENEW_PATH:
      return 'renew'
    case AUTH_SIGN_OUT_PATH:
      return 'signout'
    case AUTH_DISCONNECT_PATH:
      return 'disconnect'
    default:
      return null
  }
}

const authDeps = async (deps: RouterDeps, env: Env, cors: Record<string, string>): Promise<AuthRouteDeps> => {
  const secret = env.GOOGLE_CLIENT_SECRET
  const oauth = secret === undefined || secret === ''
    ? null
    : createGoogleOAuth({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: secret, fetchImpl: fetch })
  let cipher: GrantCipher | null
  try {
    cipher = await createGrantCipher(env.GRANT_KEY)
  } catch {
    // A key that cannot be read is no key: the site falls back to the older button.
    cipher = null
  }
  return {
    ...routeBase(deps, cors),
    oauth,
    cipher,
    grants: env.USAGE_LEDGER === undefined ? null : createGrantStore(env.USAGE_LEDGER),
  }
}

/** Routes are matched before methods, so an unknown path is 404 whatever the method. */
export const handleRequest: HandleRequest = async (req, env, deps) => {
  const origin = req.headers.get('origin')
  const cors = corsHeaders(origin, env.ALLOWED_ORIGINS)
  // A missing Origin is a plain tool or a server, not a page: it gets an answer with no CORS header.
  if (origin !== null && cors['Access-Control-Allow-Origin'] === undefined) {
    return errorResponse('origin_not_allowed', MESSAGES.originNotAllowed, cors)
  }
  if (req.method === 'OPTIONS') return preflight(cors)

  try {
    const { pathname } = new URL(req.url)
    if (pathname === API_PREFIX + '/health') {
      if (req.method !== 'GET') return errorResponse('method_not_allowed', MESSAGES.methodNotAllowed, cors)
      const body: HealthResponse = { ok: true, version: env.RELEASE_VERSION }
      return json(body, cors)
    }
    if (pathname === API_PREFIX + '/me') {
      if (req.method !== 'GET') return errorResponse('method_not_allowed', MESSAGES.methodNotAllowed, cors)
      const result = await authorize(req, env, deps)
      if (!result.ok) return result.response
      const dictation = await dictationStatusFor(deps, env, result.account, deps.now())
      if (!dictation.ok) return errorResponse('upstream_unavailable', MESSAGES.upstream, cors)
      const body: MeResponse = {
        email: result.email,
        month: result.month,
        usage: usageSnapshot(result.record, result.limits),
        limits: {
          pagesPerDocument: result.limits.pagesPerDocument,
          followUpsPerDocument: result.limits.followUpsPerDocument,
          followUpWarnRemaining: result.limits.followUpWarnRemaining,
        },
        // The one new field: true or false, no token, no price, no amount. It is protected like the rest of this
        // answer, which only an approved account that signed in reads.
        ikConnected: ikIsConnected(env, result.limits),
        // The dictation block: enabled false hides the site's button; seconds left is the account's UTC day.
        dictation: dictation.status,
      }
      return json(body, cors)
    }
    // Stage 2 and 3: matched before methods, so a wrong method is the route's 405, not a 404.
    if (pathname === API_PREFIX + '/model') return await handleModel(req, env, modelDeps(deps, env, cors))
    // Stream S1: reading documents, one unit of the month per document whatever the number of parts.
    if (pathname === READING_PATH) return await handleReading(req, env, readingDeps(deps, env, cors))
    if (pathname === DICTATE_PATH) return await handleDictate(req, env, dictationDeps(deps, env, cors))
    const op = ikOperation(pathname)
    if (op !== null) return await handleIk(req, env, ikDeps(deps, env, cors), op)
    // One sign-in: the five exact paths, matched before methods so a wrong method is the route's 405.
    const authOp = authOperation(pathname)
    if (authOp !== null) return await handleAuth(req, env, await authDeps(deps, env, cors), authOp)
    return errorResponse('not_found', MESSAGES.notFound, cors)
  } catch {
    // Anything unexpected (the allow-list store, a bad URL) is answered without showing its detail.
    return errorResponse('internal', MESSAGES.internal, cors)
  }
}
