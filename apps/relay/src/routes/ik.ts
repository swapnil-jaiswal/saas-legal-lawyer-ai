import { ERROR_STATUS, MAX_IK_QUERY_CHARS, MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import type { ErrorCode, IkAttribution, IkOperation } from '@arzi/core/api'
import type { IkCostFn } from '@arzi/core/signatures'
import type { IkPrices } from '@arzi/core/types'
import type { HandleIk, IkApi, IkClaimResult, IkConfig, IkRouteDeps, IkUpstream, Reservation, UsageLedger } from '../signatures'
import { markNotTallied } from '../admin/tally'
import { readTextLimited } from '../http'

/** Fixed texts only. A query, a doc id or any upstream text never reaches an answer. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  payloadTooLarge: 'The request is too large.',
  methodNotAllowed: 'This route does not take that method.',
  notConfigured: 'This feature is not configured.',
  capReached: 'The monthly lookup allowance is used up.',
  servicePaused: 'This service is paused for now by the person who runs the app. Try again later.',
  upstream: 'A service the relay needs could not be reached.',
  upstreamError: 'The lookup service could not answer this request.',
  upstreamTimeout: 'The lookup service took too long to answer this request.',
} as const

/** Docs are addressed by the numeric id the service uses; anything else is not a request we may send. */
const DOC_ID = /^[0-9]{1,12}$/

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** Every refusal goes through deps.respond, so a route never builds its own answer format. */
const fail = (deps: IkRouteDeps, code: ErrorCode, message: string): Response =>
  deps.respond(ERROR_STATUS[code], { error: { code, message } })

type Parsed =
  | { op: 'search'; query: string; page: number }
  | { op: 'meta'; docId: string }
  | { op: 'doc'; docId: string }
  | { op: 'fragment'; docId: string; query: string }

const isQuery = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_IK_QUERY_CHARS && value.trim().length > 0

const isDocId = (value: unknown): value is string => typeof value === 'string' && DOC_ID.test(value)

const isPage = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isBody = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Bytes and shape are checked before the ledger: a bad request never costs a ledger step or a lookup. */
const parseRequest = (op: IkOperation, body: unknown): Parsed | null => {
  if (!isBody(body)) return null
  if (op === 'search') {
    return isQuery(body.query) && isPage(body.page) ? { op, query: body.query, page: body.page } : null
  }
  if (op === 'fragment') {
    return isDocId(body.docId) && isQuery(body.query) ? { op, docId: body.docId, query: body.query } : null
  }
  return isDocId(body.docId) ? { op, docId: body.docId } : null
}

/** A body over the byte limit is refused before parsing; a body that does not parse is a bad request. */
const readJson = async (req: Request): Promise<{ ok: true; value: unknown } | { ok: false; tooLarge: boolean }> => {
  const read = await readTextLimited(req, MAX_MODEL_BODY_BYTES)
  if (!read.ok) return read
  try {
    return { ok: true, value: JSON.parse(read.text) as unknown }
  } catch {
    return { ok: true, value: null }
  }
}

type Looked =
  | { kind: 'found'; body: Record<string, unknown> }
  | { kind: 'not_found'; charged: boolean | 'unknown' }
  | { kind: 'failed'; reason: 'http_error' | 'timeout' | 'network' | 'bad_response'; charged: boolean | 'unknown' }

/** Turns one adapter answer into the contract's answer shape. Upstream shapes stay behind the adapter. */
const fromUpstream = <T>(upstream: IkUpstream<T>, found: (value: T) => Record<string, unknown>): Looked => {
  if (upstream.kind === 'found') return { kind: 'found', body: found(upstream.value) }
  if (upstream.kind === 'not_found') return { kind: 'not_found', charged: upstream.charged }
  return { kind: 'failed', reason: upstream.reason, charged: upstream.charged }
}

/** One call, one adapter method. A thrown adapter call is an upstream failure whose charge we cannot know. */
const lookup = async (ik: IkApi, parsed: Parsed): Promise<Looked> => {
  try {
    switch (parsed.op) {
      case 'search':
        return fromUpstream(await ik.search(parsed.query, parsed.page), (hits) => ({ hits }))
      case 'meta':
        return fromUpstream(await ik.meta(parsed.docId), (meta) => ({ found: true, meta }))
      case 'doc':
        return fromUpstream(await ik.doc(parsed.docId), (doc) => ({ found: true, meta: doc.meta, text: doc.text }))
      case 'fragment':
        return fromUpstream(await ik.fragment(parsed.docId, parsed.query), (fragments) => ({ found: true, fragments }))
    }
  } catch {
    return { kind: 'failed', reason: 'network', charged: 'unknown' }
  }
}

/** The price of the operation is the bound; a price the relay cannot read is a configuration error. */
const priceBound = (cost: IkCostFn, op: IkOperation, prices: IkPrices): number | null => {
  try {
    const bound = cost(op, prices)
    return isCount(bound) ? bound : null
  } catch {
    return null
  }
}

const chargedSomething = (looked: Looked): boolean => looked.kind === 'found' || looked.charged !== false

/**
 * One ledger write, so the answer is decided only after the money is reconciled. A rejected write is swallowed: an
 * unsettled reservation stays counted, and nothing that exists is hidden from the caller. The caller registers the
 * whole operation (lookup plus settlement) with waitUntil before awaiting it, so this is not registered twice.
 */
const settle = async (ledger: UsageLedger, reservation: Reservation, microUsd: number): Promise<void> => {
  try {
    await ledger.settle(reservation, microUsd)
  } catch {
    /* The outcome is unknown, so nothing is corrected here. */
  }
}

type IkBaseBody = {
  attribution: IkAttribution
  costMicroUsd: number
  permissions: { allowModelTransfer: boolean; allowSessionCache: boolean }
}

/**
 * POST /v1/ik/{search,meta,doc,fragment}: method, body shape, sign-in, configuration and price bound, then ONE
 * claim over a bound that covers the call before it is made. A definite free miss settles at zero, an unknown
 * charge settles in full, and only a failure the service does not bill gives the money back.
 */
export const handleIk: HandleIk = async (req, env, deps, op) => {
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)

  const body = await readJson(req)
  if (!body.ok) {
    return body.tooLarge
      ? fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
      : fail(deps, 'bad_request', MESSAGES.badRequest)
  }
  const parsed = parseRequest(op, body.value)
  if (parsed === null) return fail(deps, 'bad_request', MESSAGES.badRequest)

  // No need is passed: a lookup claims its own price bound through claimIk below.
  const auth = await deps.authorize(req, env, deps)
  if (!auth.ok) return auth.response

  const config: IkConfig | null = deps.config
  const ik: IkApi | null = deps.ik
  const prices = deps.prices
  const ledger = deps.ledger
  if (config === null || ik === null || prices === null || config.terms.approved !== true) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  if (ledger === null) return fail(deps, 'upstream_unavailable', MESSAGES.upstream)

  const bound = priceBound(deps.ikCost, parsed.op, prices.ik)
  if (bound === null) return fail(deps, 'not_configured', MESSAGES.notConfigured)
  // A price of 0 with an allowance above 0 would charge nothing for every lookup, so neither allowance could ever be
  // reached. The placeholder prices in the repository are 0 and so are the shipped allowances; an allowance above 0
  // needs a real price first. Either allowance counts: the account's own cap or the owner's amount for all accounts.
  if (bound === 0 && (auth.limits.ikSpendCapMicroUsdPerAccount > 0 || (auth.limits.ikSpendCapMicroUsdTotal ?? 0) > 0)) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }

  let claimed: IkClaimResult
  try {
    claimed = await ledger.claimIk(auth.account, auth.month, bound, auth.limits)
  } catch {
    // A lost answer may still have counted the bound, so nothing is claimed again and nothing is looked up; the
    // code must not promise that nothing counted. The ledger is the service that just failed, so this answer
    // must not add a tally request to it.
    return markNotTallied(fail(deps, 'upstream_error', MESSAGES.upstreamError))
  }
  if (!claimed.ok) {
    // The owner paused Indian Kanoon on the admin page: 503 service_paused, and nothing is looked up.
    if (claimed.reason === 'service_paused') return fail(deps, 'service_paused', MESSAGES.servicePaused)
    return fail(deps, 'ik_cap_reached', MESSAGES.capReached)
  }

  /**
   * The paid operation is ONE bounded promise: the lookup and its one settlement, on every path. It is registered
   * with waitUntil BEFORE it is awaited, because Cloudflare can cancel a request's outstanding work when the client
   * disconnects, and a promise registered up front is not left unregistered while the lookup is in flight. The lookup
   * keeps its own timeout and never takes the client's abort signal.
   */
  const paid: Promise<{ looked: Looked; settledAt: number }> = (async () => {
    const looked = await lookup(ik, parsed)
    const settledAt = chargedSomething(looked) ? bound : 0
    await settle(ledger, claimed.reservation, settledAt)
    return { looked, settledAt }
  })()
  deps.waitUntil(paid.catch(() => undefined))
  const { looked, settledAt } = await paid

  if (looked.kind === 'failed') {
    return looked.reason === 'timeout'
      ? fail(deps, 'upstream_timeout', MESSAGES.upstreamTimeout)
      : fail(deps, 'upstream_error', MESSAGES.upstreamError)
  }

  const base: IkBaseBody = {
    attribution: config.attribution,
    costMicroUsd: settledAt,
    permissions: {
      allowModelTransfer: config.terms.allowModelTransfer,
      allowSessionCache: config.terms.allowSessionCache,
    },
  }
  if (looked.kind === 'found') return deps.respond(200, { ...looked.body, ...base })
  // A definite miss is an answer, not a failure: an empty search, or found:false for one document.
  return deps.respond(200, parsed.op === 'search' ? { hits: [], ...base } : { found: false, ...base })
}
