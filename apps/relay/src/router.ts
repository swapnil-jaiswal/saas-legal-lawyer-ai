import { API_PREFIX } from '@arzi/core/api'
import type { ErrorCode, HealthResponse, MeResponse } from '@arzi/core/api'
import { monthKey, parseLimits, usageSnapshot } from '@arzi/core/quota'
import type { Limits } from '@arzi/core/types'
import type { Authorize, AuthorizeResult, HandleRequest, UsageNeed } from './signatures'
import { JSON_HEADERS, corsHeaders, errorResponse } from './http'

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
      const body: MeResponse = {
        email: result.email,
        month: result.month,
        usage: usageSnapshot(result.record, result.limits),
        limits: {
          pagesPerDocument: result.limits.pagesPerDocument,
          followUpsPerDocument: result.limits.followUpsPerDocument,
          followUpWarnRemaining: result.limits.followUpWarnRemaining,
        },
      }
      return json(body, cors)
    }
    return errorResponse('not_found', MESSAGES.notFound, cors)
  } catch {
    // Anything unexpected (the allow-list store, a bad URL) is answered without showing its detail.
    return errorResponse('internal', MESSAGES.internal, cors)
  }
}
