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
import type { Bonus, CreateAdminLedger, AdminLedger, AdminRouteDeps } from './signaturesAdmin'
import type { AdminLaterLedger } from './signaturesAdminLater'
import { JSON_HEADERS, corsHeaders, errorResponse, isJsonContentType } from './http'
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
import { handleReadingEstimate } from './routes/readingEstimate'
import { READING_ESTIMATE_PATH } from '@arzi/core/readingEstimateApi'
import * as ledgerDo from './ledgerDo'
import { createGoogleOAuth } from './upstream/googleOAuth'
import { createGrantCipher } from './grantCipher'
import { createGrantStore } from './grantStore'
import { READING_PATH } from '@arzi/core/apiReading'
import { DICTATE_PATH } from '@arzi/core/apiDictation'
import type { DictationStatus } from '@arzi/core/apiDictation'
import type { DictationLedgerWithSettle } from './ledgerDictation'
import { parseDictationConfig, parseDictationLimits } from '@arzi/core/dictationConfig'
import { promptFor } from '@arzi/core/dictationWords'
import { callSpeech } from './upstream/speech'
import { handleDictate, utcDayKey } from './routes/dictate'
import { allowanceOf, handleRequestMore } from './routes/requestMore'
import { REQUEST_MORE_PATH } from '@arzi/core/limits'
import { effectiveLimits } from './ledgerBonus'
import { applyOverride, withAdminSwitch } from './ledgerOverride'
import { applyStoredShared } from './ledgerShared'
import type { StoredSharedLimits } from '@arzi/core/apiAdminLimits'
import type { LimitOverride } from '@arzi/core/apiAdminLater'
import { handleAdminRoute, adminOperation } from './routes/admin'
import { handleAdminModelsList } from './routes/adminModelsList'
import { handleAdminModelsSwitch, modelsSwitchOn, modelsSwitchPath } from './routes/adminModelsSwitch'
import { adminConfigured } from './admin/adminAuth'
import { ADMIN_PREFIX } from '@arzi/core/apiAdmin'
import { createAdminLaterLedger } from './ledgerAdminLater'
import { noteOutcome } from './admin/tally'
import { announcementText } from '@arzi/core/announcement'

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
  // Admin page v1: the owner paused this service on the admin page; it says nothing about the account (503).
  paused: 'This service is paused for now by the person who runs the app. Try again later.',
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
export const authorize: Authorize = (req, env, deps, need) => authorizeFor(req, env, deps, need)

/** The sign-in check on its own: Google token verified, then the allow-list. The one path both the gate and the
 *  router's oversize attribution use, so an account is recognised the same way in both places. */
type IdentityCode = 'upstream_unavailable' | 'unauthenticated' | 'not_allowed'
type Identity = { ok: true; email: string; account: string } | { ok: false; code: IdentityCode }

const IDENTITY_MESSAGE: Record<IdentityCode, string> = {
  upstream_unavailable: MESSAGES.upstream,
  unauthenticated: MESSAGES.unauthenticated,
  not_allowed: MESSAGES.notAllowed,
}

const identify = async (req: Request, env: Env, deps: RouterDeps): Promise<Identity> => {
  const verified = await deps.verify(bearerToken(req), {
    clientId: env.GOOGLE_CLIENT_ID,
    nowMs: () => deps.now().getTime(),
    fetchJwks: deps.fetchJwks,
  })
  if (!verified.ok) {
    // Google's keys being down says nothing about the session, so it must not look like a bad token.
    return { ok: false, code: verified.reason === 'keys_unavailable' ? 'upstream_unavailable' : 'unauthenticated' }
  }
  const { email, sub: account } = verified.identity
  try {
    const allowed = await deps.allowList.isAllowed(email, account)
    if (!allowed) return { ok: false, code: 'not_allowed' }
  } catch {
    // The approved-email store being unreachable says nothing about the session or the account, so it is not a
    // refusal: 503 upstream_unavailable, and the site must not sign the user out.
    return { ok: false, code: 'upstream_unavailable' }
  }
  return { ok: true, email, account }
}

/**
 * The same gate. onAccount is told the account once the token has verified AND the allow-list has passed, so the
 * router's tally records an answer of a signed-in, allowed account only while the admin is on. A stranger whose
 * Google token verifies is never told to it (fix AF-2, Opus M2), and neither is a token that did not verify.
 */
const authorizeFor = async (req: Request, env: Env, deps: RouterDeps, need: UsageNeed | undefined,
  onAccount?: (account: string) => void): Promise<AuthorizeResult> => {
  const cors = corsHeaders(req.headers.get('origin'), env.ALLOWED_ORIGINS)

  const who = await identify(req, env, deps)
  if (!who.ok) return refuse(who.code, IDENTITY_MESSAGE[who.code], cors)
  const { email, account } = who
  // Fix AF-2 (Opus M2): the allow-list has passed, so this account is one of ours.
  onAccount?.(account)
  if (need !== undefined && !needIsValid(need)) {
    return refuse('bad_request', MESSAGES.badRequest, cors)
  }

  let limits: Limits
  try {
    // Admin off (AF-1): the same switch /v1/me uses (adminConfigured) marks the parsed limits, so every claim path
    // that reads the stored override (draft, document, Indian Kanoon) ignores it while the admin is off.
    limits = withAdminSwitch(parseLimits(env.LIMITS_JSON), adminConfigured(env))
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
      // A paused service is checked before every other reason by the ledger; it is 503 service_paused, not a quota.
      if (claimed.reason === 'service_paused') return refuse('service_paused', MESSAGES.paused, cors)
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

/** One request's state for the router's own hooks (admin LATER items 9 and 15): who answered, whether the admin is
 *  on, and the one later-ledger client of the request. Nothing in it is read while the admin is off. */
interface RequestState {
  account: string | null
  adminOn: boolean
  later: AdminLaterLedger | null
}

/** Every route handler answers through respond, so one place adds the JSON and CORS headers of this request. While
 *  the admin is on, the authorize handed to a route also tells the request's state which account it signed in. */
const routeBase = (deps: RouterDeps, cors: Record<string, string>, state: RequestState): RouteDepsBase => ({
  ...deps,
  authorize: state.adminOn
    ? (req, env, routeDeps, need) => authorizeFor(req, env, routeDeps, need, (account) => { state.account = account })
    : authorize,
  respond: (status, body) => new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...cors } }),
  waitUntil: waitUntilOf(deps),
})

/** The four lookups: one adapter over the configured base, paths, token and terms; null when any is missing. */
const ikDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>, state: RequestState): IkRouteDeps => {
  const parsed = parseIkConfig(env.IK_CONFIG_JSON)
  const config = parsed !== null && isProviderAddress(parsed.baseUrl, IK_PROVIDER_HOST) ? parsed : null
  const token = env.INDIAN_KANOON_API_TOKEN
  const ik = config !== null && token !== undefined && token !== ''
    ? createIkApi({ token, config, fetchImpl: fetch })
    : null
  return { ...routeBase(deps, cors, state), ik, config, prices: readPrices(env.PRICES_JSON), ikCost }
}

/** The model route: prompts from KV, config and prices from the environment, the one Anthropic adapter. */
const modelDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>, state: RequestState): ModelRouteDeps => {
  const config = parseModelConfig(env.MODEL_CONFIG_JSON)
  return {
    ...routeBase(deps, cors, state),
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
const readingDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>, state: RequestState): ReadingRouteDeps => {
  const config = parseModelConfig(env.MODEL_CONFIG_JSON)
  return {
    ...routeBase(deps, cors, state),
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
// Dictation wiring. The config and limits parsers and the word list come from @arzi/core.

const dictationLimitsOf = (raw: string | undefined) => {
  try {
    return parseDictationLimits(raw)
  } catch {
    return null
  }
}

const dictationConfigOf = (raw: string | undefined) => {
  try {
    return parseDictationConfig(raw)
  } catch {
    return null
  }
}

/**
 * The dictation ledger methods may live on the router's ledger client or on a separate factory. Settlement,
 * dispatch and release are mandatory: a ledger without them cannot keep a completed call charged.
 */
const asDictationLedger = (ledger: UsageLedger | null): DictationLedgerWithSettle | null => {
  if (ledger === null) return null
  const candidate = ledger as UsageLedger & Partial<DictationLedgerWithSettle>
  if (typeof candidate.claimDictation !== 'function' || typeof candidate.dispatchDictation !== 'function'
    || typeof candidate.releaseDictation !== 'function' || typeof candidate.settleDictation !== 'function'
    || typeof candidate.dictationLeft !== 'function') return null
  return candidate as DictationLedgerWithSettle
}

const dictationLedgerOf = (deps: RouterDeps, env: Env): DictationLedgerWithSettle | null => {
  const fromLedger = asDictationLedger(deps.ledger)
  if (fromLedger !== null) return fromLedger
  if (env.USAGE_LEDGER === undefined) return null
  const factory = (ledgerDo as unknown as {
    createDictationLedger?: (ns: DurableObjectNamespace) => DictationLedgerWithSettle
  }).createDictationLedger
  return typeof factory === 'function' ? factory(env.USAGE_LEDGER) : null
}

const dictationLimitsForRequest = (env: Env) => {
  const limits = dictationLimitsOf(env.LIMITS_JSON)
  // Admin off: the same switch /v1/me uses; the dictation claim and dictationLeft ignore a stored override.
  return limits === null ? null : withAdminSwitch(limits, adminConfigured(env))
}

const dictationDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>, state: RequestState): DictationRouteDeps => ({
  ...routeBase(deps, cors, state),
  ai: env.AI ?? null,
  config: dictationConfigOf(env.DICTATION_CONFIG_JSON),
  limits: dictationLimitsForRequest(env),
  dictationLedger: dictationLedgerOf(deps, env),
  callSpeech,
  promptFor,
})

/** The /v1/me block: off and zero unless binding, config, limits and ledger are all present and enabled. */
const dictationStatusFor = async (deps: RouterDeps, env: Env, account: string, now: Date): Promise<DictationStatus> => {
  const config = dictationConfigOf(env.DICTATION_CONFIG_JSON)
  const limits = dictationLimitsForRequest(env)
  const ledger = dictationLedgerOf(deps, env)
  if (env.AI === undefined || config === null || !config.enabled || limits === null || ledger === null) {
    return { enabled: false, secondsLeftToday: 0 }
  }
  try {
    const secondsLeftToday = await ledger.dictationLeft(account, utcDayKey(now), limits)
    return { enabled: true, secondsLeftToday }
  } catch {
    // The counter being unreadable must not take the whole answer with it: dictation is simply off.
    return { enabled: false, secondsLeftToday: 0 }
  }
}

/** Lower-case hex SHA-256 of the text, for the admin session's token and nonce hashes. */
const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The admin DO client (ledgerDo.ts, piece P4). Absent until that factory lands, or without the binding: null, and
 * every admin op after the gate answers 503 upstream_unavailable.
 */
const adminLedgerOf = (env: Env): AdminLedger | null => {
  if (env.USAGE_LEDGER === undefined) return null
  const factory = (ledgerDo as unknown as { createAdminLedger?: CreateAdminLedger }).createAdminLedger
  return typeof factory === 'function' ? factory(env.USAGE_LEDGER) : null
}

/** Admin page v1: the gate's own deps (the verifier, Google's keys, KV and the clock) plus the DO client. */
const adminDeps = (deps: RouterDeps, env: Env, cors: Record<string, string>, state: RequestState): AdminRouteDeps => ({
  ...routeBase(deps, cors, state),
  auth: {
    verify: deps.verify,
    fetchJwks: deps.fetchJwks,
    kv: env.ARZI_KV,
    nowMs: () => deps.now().getTime(),
    sha256Hex,
  },
  adminLedger: adminLedgerOf(env),
  // Admin page LATER (AL-3): the later ops' client, read by routes/admin.ts as deps.laterLedger; absent while admin is off.
  laterLedger: state.adminOn ? state.later : null,
  kv: env.ARZI_KV,
  // The nonce is issued statelessly by the route (admin/adminNonce.ts); the old randomNonce dep is gone.
} as AdminRouteDeps)

/** The admin LATER DO client (AL-3), created once per request only while the admin is on; null without the binding. */
const laterLedgerOf = (env: Env): AdminLaterLedger | null => {
  if (env.USAGE_LEDGER === undefined) return null
  try {
    return createAdminLaterLedger(env.USAGE_LEDGER)
  } catch {
    // A client that cannot be built records nothing and changes no answer.
    return null
  }
}

/** A bonus read as bonusOf reads it: an all-zero one is no bonus at all, so the base limits stand. */
const bonusOrNull = (bonus: Bonus): Bonus | null => {
  const zero = bonus.drafts === 0 && bonus.summaryReview === 0 && bonus.ikMicroUsd === 0 && bonus.dictationSeconds === 0
  return zero ? null : bonus
}

/**
 * The account's bonus for /v1/me: null when the ledger has no getBonus, it reads as all zeros (no bonus at all,
 * so the base limits stand), or it rejects (the limits are shown without a bonus). Never takes the answer down.
 */
const bonusOf = async (deps: RouterDeps, account: string, month: string, day: string): Promise<Bonus | null> => {
  const ledger = deps.ledger
  if (ledger === null || ledger.getBonus === undefined) return null
  try {
    const bonus = await ledger.getBonus(account, month, day)
    return bonusOrNull(bonus)
  } catch {
    return null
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

/** The POST routes whose body is JSON: every route that reads a body except the admin gate (its own 404 rule). */
const jsonPostPath = (pathname: string): boolean =>
  pathname === REQUEST_MORE_PATH || pathname === API_PREFIX + '/model' || pathname === READING_PATH
  || pathname === READING_ESTIMATE_PATH || pathname === DICTATE_PATH || ikOperation(pathname) !== null
  || pathname === AUTH_CODE_PATH || pathname === AUTH_RENEW_PATH || pathname === AUTH_SIGN_OUT_PATH
  || pathname === AUTH_DISCONNECT_PATH

const authDeps = async (deps: RouterDeps, env: Env, cors: Record<string, string>, state: RequestState): Promise<AuthRouteDeps> => {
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
    ...routeBase(deps, cors, state),
    oauth,
    cipher,
    grants: env.USAGE_LEDGER === undefined ? null : createGrantStore(env.USAGE_LEDGER),
  }
}

/** The routes whose oversize request is refused before the route itself signs in: POST /v1/model and /v1/reading. */
const oversizeRefusalPath = (req: Request): boolean => {
  try {
    const { pathname } = new URL(req.url)
    return pathname === API_PREFIX + '/model' || pathname === READING_PATH
  } catch {
    return false
  }
}

/**
 * Routes are matched before methods, so an unknown path is 404 whatever the method. Admin page LATER items (9) and
 * (15): while the admin is on, every answer is also noted in the ledger's tally (error counts by code, refusal history
 * per account), one DO call through waitUntil for an error answer, never blocking or failing the request. An oversize
 * refusal is attributed by the sign-in check first, so its account is known before the tally is scheduled. Off, none
 * of it runs.
 */
export const handleRequest: HandleRequest = async (req, env, deps) => {
  const adminOn = adminConfigured(env)
  const state: RequestState = { account: null, adminOn, later: adminOn ? laterLedgerOf(env) : null }
  const response = await route(req, env, deps, state)
  // An oversize drafting or reading body is refused (413 payload_too_large) before its route checks sign-in, so the
  // router has not been told who asked. While the admin is on, run the same sign-in check every other refusal uses,
  // for its account alone: the refusal then belongs to a verified, approved advocate and to nobody else. No body is
  // read or kept here (the route already answered it), and with the admin off nothing is checked or written.
  if (adminOn && state.account === null && response.status === 413 && oversizeRefusalPath(req)) {
    // The answer never waits for this check (RV L2): it runs after the response, through waitUntil.
    const nowMs = deps.now().getTime()
    const waitUntil = waitUntilOf(deps)
    // A copy for the tally: the caller may read the answer's body before this check finishes.
    const answered = response.clone()
    waitUntil(
      (async () => {
        try {
          const who = await identify(req, env, deps)
          if (!who.ok) return
          noteOutcome({ adminOn, ledger: state.later, response: answered, account: who.account, nowMs, waitUntil })
        } catch {
          // A sign-in check that fails tallies nothing; the 413 has already been answered.
        }
      })(),
    )
    return response
  }
  // Fix AF-2 (Opus H1): an answer of a signed-in, allowed account only. A 401 with no token, a 404 on an unknown
  // path, a 405 and origin_not_allowed never sign anyone in, so they cost the ledger nothing.
  if (adminOn && state.account !== null) {
    noteOutcome({
      adminOn,
      ledger: state.later,
      response,
      account: state.account,
      nowMs: deps.now().getTime(),
      waitUntil: waitUntilOf(deps),
    })
  }
  return response
}

const route = async (req: Request, env: Env, deps: RouterDeps, state: RequestState): Promise<Response> => {
  const origin = req.headers.get('origin')
  const cors = corsHeaders(origin, env.ALLOWED_ORIGINS)

  // Admin page v1: every failure of the admin gate is 404, an Origin that is not listed included, so the admin
  // paths are answered before the generic origin refusal below. A preflight from a listed origin is the one
  // exception: the browser needs it before it can read the 404 that follows; from any other origin it is 404 too.
  let adminPath: string | null
  try {
    adminPath = new URL(req.url).pathname
  } catch {
    adminPath = null
  }
  const adminOp = adminPath === null ? null : adminOperation(adminPath)
  // M3b: the AI versions check, its own admin route (same gate and admin on/off switch as the other admin paths).
  const modelsListPath = adminPath === ADMIN_PREFIX + '/models-list'
  // M4b: the three switch paths exist only with MODELS_SWITCH_ON; absent, they fall through like an unknown path.
  const switchPath = adminPath !== null && modelsSwitchOn(env) ? modelsSwitchPath(adminPath) : null
  if (adminOp !== null || modelsListPath || switchPath !== null) {
    // Fix AF1 (Opus L3): admin off is 404 for the preflight too, not only for the POST that follows it.
    // Fix AF4 (Opus N2, Fable M2): admin is on from the two secrets alone and this reads no KV, so a flood of
    // OPTIONS costs no KV operation.
    if (req.method === 'OPTIONS') {
      if (cors['Access-Control-Allow-Origin'] === undefined) {
        return errorResponse('not_found', MESSAGES.notFound, cors)
      }
      return adminConfigured(env) ? preflight(cors) : errorResponse('not_found', MESSAGES.notFound, cors)
    }
    try {
      if (modelsListPath) {
        return await handleAdminModelsList(req, env, {
          ...adminDeps(deps, env, cors, state), fetchImpl: fetch,
        } as unknown as Parameters<typeof handleAdminModelsList>[2])
      }
      if (switchPath !== null) {
        return await handleAdminModelsSwitch(req, env, {
          ...adminDeps(deps, env, cors, state), fetchImpl: fetch,
        } as unknown as Parameters<typeof handleAdminModelsSwitch>[2], switchPath)
      }
      return await handleAdminRoute(req, env, adminDeps(deps, env, cors, state), adminOp as Parameters<typeof handleAdminRoute>[3])
    } catch {
      // Nothing of the admin route may answer with its own failure: fail closed, 404.
      return errorResponse('not_found', MESSAGES.notFound, cors)
    }
  }
  // Fix AF4 (DeepSeek N-L1): any other path under /v1/admin/ (and /v1/admin itself) is 404 for every method,
  // OPTIONS included, admin on or off: an unknown admin path is never a preflight 204 or another route.
  if (adminPath !== null && (adminPath === ADMIN_PREFIX || adminPath.startsWith(ADMIN_PREFIX + '/'))) {
    return errorResponse('not_found', MESSAGES.notFound, cors)
  }

  // A missing Origin is a plain tool or a server, not a page: it gets an answer with no CORS header.
  if (origin !== null && cors['Access-Control-Allow-Origin'] === undefined) {
    return errorResponse('origin_not_allowed', MESSAGES.originNotAllowed, cors)
  }
  if (req.method === 'OPTIONS') return preflight(cors)

  try {
    const { pathname } = new URL(req.url)
    // Every JSON route takes a JSON body only: another content type is refused before any route runs.
    if (req.method === 'POST' && jsonPostPath(pathname) && !isJsonContentType(req)) {
      return errorResponse('bad_request', MESSAGES.badRequest, cors)
    }
    if (pathname === API_PREFIX + '/health') {
      if (req.method !== 'GET') return errorResponse('method_not_allowed', MESSAGES.methodNotAllowed, cors)
      const body: HealthResponse = { ok: true, version: env.RELEASE_VERSION }
      return json(body, cors)
    }
    if (pathname === API_PREFIX + '/me') {
      if (req.method !== 'GET') return errorResponse('method_not_allowed', MESSAGES.methodNotAllowed, cors)
      const result = state.adminOn
        ? await authorizeFor(req, env, deps, undefined, (account) => { state.account = account })
        : await authorize(req, env, deps)
      if (!result.ok) return result.response
      const now = deps.now()
      const day = utcDayKey(now)
      const dictation = await dictationStatusFor(deps, env, result.account, now)
      // Admin page v1: a bonus raises the account's per-account limits only (ledgerBonus.effectiveLimits). It is
      // applied when there is one, so the usage counters show the limits the account really has. Admin page LATER:
      // while the admin is on, the one getBonus call becomes getMeAdmin (bonus and announcement), no extra request;
      // a failing getMeAdmin leaves today's answer without a bonus and without an announcement.
      let bonus: Bonus | null = null
      let override: LimitOverride = {}
      let shared: StoredSharedLimits = {}
      let announcement: MeResponse['announcement']
      // Reference papers (docs/REFERENCE_PAPERS.md, part S): true only when the one getMeAdmin call says so. A
      // missing, damaged or false value, a failed call and the admin off all leave the field out of the answer, so
      // no answer changes for an advocate whose switch is off.
      let referencePapers: true | undefined
      if (state.adminOn) {
        if (state.later !== null) {
          try {
            const meAdmin = await state.later.getMeAdmin(result.account, result.month, day)
            bonus = bonusOrNull(meAdmin.bonus)
            override = meAdmin.override ?? {}
            // Shared limits (set-limit): the stored values, read in the same call; an older fake may omit them.
            shared = meAdmin.shared ?? {}
            if (meAdmin.referencePapers === true) referencePapers = true
            if (meAdmin.announcement !== null) {
              const text = announcementText(meAdmin.announcement.text)
              const until = meAdmin.announcement.until
              // The request's clock: at or after the stored end instant the announcement is left out; no until
              // (an old stored value or a set without an end date) behaves exactly as today.
              const ended = until !== undefined && now.getTime() >= until
              if (text !== null && text !== '' && !ended) announcement = { id: meAdmin.announcement.id, text }
            }
          } catch {
            bonus = null
            override = {}
            shared = {}
            announcement = undefined
            referencePapers = undefined
          }
        }
      } else {
        bonus = await bonusOf(deps, result.account, result.month, day)
      }
      // Fix round AF-3 (Opus M1 / DeepSeek MEDIUM 1): while the admin is on, the usage counters show the limits the
      // account really has: its stored override (clamped to factor x base) replaces the base limit, then the bonus is
      // added. Shared limits (set-limit) come FIRST, before applyOverride drops the admin-off flag, and the stored
      // ik total decides ikConnected below, so /v1/me agrees with the claims. AF-1: while the admin is off the limits
      // carry the switch (authorizeFor), so applyStoredShared and applyOverride both ignore what is stored and show
      // the plan base, the same limits the claims enforce.
      const base = applyOverride(applyStoredShared(result.limits, shared), override)
      const effective = bonus === null ? base : effectiveLimits(base, bonus)
      // PLAN3 3c: the allowance block, only while LIMITS_JSON sets draftPeriod; a read-only ledger op (W6).
      const allowance = await allowanceOf(env, result.account, result.limits, now.getTime())
      const body: MeResponse = {
        email: result.email,
        month: result.month,
        usage: usageSnapshot(result.record, effective),
        limits: {
          pagesPerDocument: result.limits.pagesPerDocument,
          followUpsPerDocument: result.limits.followUpsPerDocument,
          followUpWarnRemaining: result.limits.followUpWarnRemaining,
        },
        // The one new field: true or false, no token, no price, no amount. It is protected like the rest of this
        // answer, which only an approved account that signed in reads. AF-1: the effective limits (override while
        // the admin is on, then the bonus) decide it, so an account whose per-account cap is overridden to 0 sees
        // ikConnected false, as its claims are refused.
        ikConnected: ikIsConnected(env, effective),
        // The dictation block: enabled false hides the site's button; seconds left is the account's UTC day.
        dictation,
        // The admin's announcement line: present only while the admin is on, a text is set and it passes the check.
        ...(announcement === undefined ? {} : { announcement }),
        ...(allowance === undefined ? {} : { allowance }),
        // Reference papers (docs/REFERENCE_PAPERS.md, part S): true only while the switch is on, never false.
        ...(referencePapers === undefined ? {} : { referencePapers }),
      }
      return json(body, cors)
    }
    // PLAN3 3c: Request more (W6); the handler lives in routes/requestMore.ts, this is only its registration.
    if (pathname === REQUEST_MORE_PATH) return await handleRequestMore(req, env, routeBase(deps, cors, state))
    // Stage 2 and 3: matched before methods, so a wrong method is the route's 405, not a 404.
    if (pathname === API_PREFIX + '/model') return await handleModel(req, env, modelDeps(deps, env, cors, state))
    // Stream S1: reading documents, one unit of the month per document whatever the number of parts.
    if (pathname === READING_PATH) return await handleReading(req, env, readingDeps(deps, env, cors, state))
    // PLAN3 3c: the cost estimate before a long reading; same sign-in, no claim and no model call.
    if (pathname === READING_ESTIMATE_PATH) return await handleReadingEstimate(req, env, readingDeps(deps, env, cors, state))
    if (pathname === DICTATE_PATH) return await handleDictate(req, env, dictationDeps(deps, env, cors, state))
    const op = ikOperation(pathname)
    if (op !== null) return await handleIk(req, env, ikDeps(deps, env, cors, state), op)
    // One sign-in: the five exact paths, matched before methods so a wrong method is the route's 405.
    const authOp = authOperation(pathname)
    if (authOp !== null) return await handleAuth(req, env, await authDeps(deps, env, cors, state), authOp)
    return errorResponse('not_found', MESSAGES.notFound, cors)
  } catch {
    // Anything unexpected (the allow-list store, a bad URL) is answered without showing its detail.
    return errorResponse('internal', MESSAGES.internal, cors)
  }
}
