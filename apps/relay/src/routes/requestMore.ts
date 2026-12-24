// PLAN3 3c relay: POST /v1/me/request-more (an advocate asks for a larger drafting allowance) and the read-only
// allowance block of GET /v1/me. The request is stored by ledgerMoreReq.askForMore through the ledger op
// 'request-more' (ledgerMoreOps.ts); onMoreRequest is an empty slot for the e-mail that comes later and never takes
// the answer with it. The note is the advocate's own text: it goes only into the stored record (through noteOf) and
// the row handed to the mail slot, never into an error text or a log.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorBody, ErrorCode } from '@arzi/core/api'
import { parseMoreRequest } from '@arzi/core/limits'
import type { AllowanceView, MoreRequestResponse, MoreRequestRow } from '@arzi/core/limits'
import { messageFor } from '@arzi/core/messages'
import type { Limits } from '@arzi/core/types'
import type { Env } from '../env'
import { createMoreOpsLedger } from '../ledgerMoreOps'
import { noteOf } from '../ledgerMoreReq'
import type { RouteDepsBase } from '../signatures'
import { readTextLimited } from '../http'

/** The body of this route is a limit name and a note of at most 200 code points: anything larger is refused. */
export const MAX_MORE_REQUEST_BYTES = 8_000 as const

const fail = (deps: RouteDepsBase, code: ErrorCode, message: string): Response => {
  const body: ErrorBody = { error: { code, message } }
  return deps.respond(ERROR_STATUS[code], body)
}

/**
 * POST /v1/me/request-more: method, bytes and shape, the note cleaned (noteOf; null = 400), sign-in, one ledger op,
 * then the answer and the mail slot. A sixth request of the India day is 429 rate_limited with no write.
 */
export async function handleRequestMore(req: Request, env: Env, deps: RouteDepsBase): Promise<Response> {
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', messageFor('method_not_allowed'))

  const read = await readTextLimited(req, MAX_MORE_REQUEST_BYTES)
  if (read.kind === 'too_large') return fail(deps, 'payload_too_large', messageFor('payload_too_large'))
  if (read.kind === 'unreadable') return fail(deps, 'bad_request', messageFor('bad_request'))
  const text = read.text
  let raw: unknown
  try {
    raw = JSON.parse(text) as unknown
  } catch {
    return fail(deps, 'bad_request', messageFor('bad_request'))
  }
  const parsed = parseMoreRequest(raw)
  if (parsed === null) return fail(deps, 'bad_request', messageFor('bad_request'))
  const note = noteOf(parsed.note)
  if (note === null) return fail(deps, 'bad_request', messageFor('bad_request'))

  let signedIn: Awaited<ReturnType<RouteDepsBase['authorize']>>
  try {
    signedIn = await deps.authorize(req, env, deps)
  } catch {
    return fail(deps, 'upstream_unavailable', messageFor('upstream_unavailable'))
  }
  if (!signedIn.ok) return signedIn.response

  const ns = env.USAGE_LEDGER
  if (ns === undefined) return fail(deps, 'upstream_unavailable', messageFor('upstream_unavailable'))

  let answer: Awaited<ReturnType<ReturnType<typeof createMoreOpsLedger>['requestMore']>>
  try {
    answer = await createMoreOpsLedger(ns).requestMore(
      signedIn.account, { limit: parsed.limit, note }, deps.now().getTime(),
    )
  } catch {
    return fail(deps, 'upstream_unavailable', messageFor('upstream_unavailable'))
  }
  if (!answer.ok) {
    if (answer.reason === 'rate_limited') return fail(deps, 'rate_limited', messageFor('rate_limited'))
    return fail(deps, 'bad_request', messageFor('bad_request'))
  }

  // The mail slot: absent is a no-op; a slot that throws or rejects never takes the answer with it. The row is the
  // only thing it ever gets (never a token, never an account id). A repeat that wrote nothing (answer.wrote
  // false, the same request again within ten seconds) does not call the slot again: the row was already sent.
  if (answer.wrote !== false) {
    const row: MoreRequestRow = { email: signedIn.email, askedMs: answer.askedMs, limit: parsed.limit, note }
    try {
      const sent = deps.onMoreRequest?.(row)
      deps.waitUntil((sent ?? Promise.resolve()).catch(() => undefined))
    } catch {
      // Nothing to do: the request is stored and the answer is this one.
    }
  }

  const body: MoreRequestResponse = { state: 'open', askedMs: answer.askedMs }
  return deps.respond(200, body)
}

/**
 * The `allowance` block of GET /v1/me: present only while LIMITS_JSON sets draftPeriod (counted or enforced), and
 * read by the read-only ledger op 'allowance' (share used, plan and end, room left, the stops reached now). A read
 * that fails leaves the block out; it never takes /v1/me with it and never lifts a limit (claims decide those).
 */
export async function allowanceOf(env: Env, account: string, limits: Limits, nowMs: number):
  Promise<AllowanceView | undefined> {
  if (limits.draftPeriod === undefined) return undefined
  const ns = env.USAGE_LEDGER
  if (ns === undefined) return undefined
  try {
    return await createMoreOpsLedger(ns).allowance(account, limits, nowMs)
  } catch {
    return undefined
  }
}
