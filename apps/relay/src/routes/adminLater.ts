// Admin page LATER items, piece AL-4: the four new admin paths. routes/admin.ts recognises them (adminOperation) and
// hands them here after its own gate (checkAdmin), so every failure before this point is v1's 404.
// Answers carry counts, codes, emails and flags only: never a matter id, a document id, a grant or any text but the
// announcement the admin itself set. Error answers are v1's fixed texts, so no request body ever comes back.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { announcementText } from '@arzi/core/announcement'
import { OVERRIDE_FIELDS, announcementUntilAllowed } from '@arzi/core/apiAdminLater'
import type { AdminActResponse } from '@arzi/core/apiAdmin'
import type {
  AdminAnnounceResponse, AdminErrorsResponse, AdminLaterPath, AdminRefusalsResponse, AdminSetOverrideResponse,
  LimitOverride,
} from '@arzi/core/apiAdminLater'
import type { Env } from '../env'
import type { AdminRouteDeps, AdminSessionClaim, AdvocateRef } from '../signaturesAdmin'
import type { AdminLaterAct, AdminLaterLedger, AdminLaterRead } from '../signaturesAdminLater'
import {
  MESSAGES, REFUSAL, advocateRef, bodyHashOf, emailOf, hasExactKeys, idOf, isRecord, limitsAt, mirrorPinOnce,
} from './admin'

/** The checked body of each path, or null (the route answers 400 bad_request). Exact keys only, like v1:
 *  refusals {email}; errors {}; set-override {email, override, idempotencyId} with override's keys among
 *  OVERRIDE_FIELDS and each value a non-negative safe integer; announce {text, idempotencyId} or
 *  {text, idempotencyId, until} with text passing announcementText (packages/core/src/announcement.ts, which also
 *  trims it) and until a positive safe integer (its allowed day is checked against the request clock in
 *  handleAdminLater; a clear, text '', ignores and drops until). email is lowercased; idempotencyId a UUID. */
export type LaterBody =
  | { path: 'refusals'; email: string }
  | { path: 'errors' }
  | { path: 'set-override'; email: string; override: LimitOverride; idempotencyId: string }
  | { path: 'announce'; text: string; idempotencyId: string; until?: number }

/** The override object as stored: only the four per-account fields, each a non-negative safe integer. */
function overrideOf(value: unknown): LimitOverride | null {
  if (!isRecord(value)) return null
  const override: Record<string, number> = {}
  for (const [key, raw] of Object.entries(value)) {
    if (!(OVERRIDE_FIELDS as readonly string[]).includes(key)) return null
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0) return null
    override[key] = raw
  }
  return override as LimitOverride
}

export function parseLaterBody(path: AdminLaterPath, body: unknown): LaterBody | null {
  if (!isRecord(body)) return null
  switch (path) {
    case 'refusals': {
      if (!hasExactKeys(body, ['email'])) return null
      const email = emailOf(body.email)
      return email === null ? null : { path: 'refusals', email }
    }
    case 'errors':
      return Object.keys(body).length === 0 ? { path: 'errors' } : null
    case 'set-override': {
      if (!hasExactKeys(body, ['email', 'override', 'idempotencyId'])) return null
      const email = emailOf(body.email)
      const override = overrideOf(body.override)
      const idempotencyId = idOf(body.idempotencyId)
      return email === null || override === null || idempotencyId === null
        ? null
        : { path: 'set-override', email, override, idempotencyId }
    }
    case 'announce': {
      const withUntil = hasExactKeys(body, ['text', 'idempotencyId', 'until'])
      if (!withUntil && !hasExactKeys(body, ['text', 'idempotencyId'])) return null
      if (typeof body.text !== 'string') return null
      const idempotencyId = idOf(body.idempotencyId)
      if (idempotencyId === null) return null
      let until: number | undefined
      if (withUntil) {
        if (typeof body.until !== 'number' || !Number.isSafeInteger(body.until) || body.until <= 0) return null
        until = body.until
      }
      const text = announcementText(body.text)
      if (text === null) return null
      // A clear (text '') ignores until: no end date is stored with it and none is handed to the ledger.
      if (text === '') return { path: 'announce', text, idempotencyId }
      return until === undefined
        ? { path: 'announce', text, idempotencyId }
        : { path: 'announce', text, idempotencyId, until }
    }
  }
}

/** After v1's gate: refusals and errors are reads (adminLaterRead), set-override and announce are acts
 *  (adminLaterAct) with v1's body hash, idempotency and refusal mapping (no_session 404, rate_limited 429,
 *  bonus_cap_reached 409, bad_request 400, a rejected ledger 503). ledger null: 404. */
export async function handleAdminLater(
  req: Request, env: Env, deps: AdminRouteDeps & { laterLedger: AdminLaterLedger | null }, path: AdminLaterPath,
  admin: AdminSessionClaim, body: unknown,
): Promise<Response> {
  void req
  const fail = (code: ErrorCode, message: string): Response =>
    deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const refused = (reason: 'no_session' | 'rate_limited' | 'bonus_cap_reached' | 'bad_request'): Response => {
    const [code, message] = REFUSAL[reason]
    return fail(code, message)
  }
  const ledger = deps.laterLedger
  if (ledger === null) return fail('not_found', MESSAGES.notFound)
  const session = admin as AdminSessionClaim | null
  if (session === null) return fail('not_found', MESSAGES.notFound)

  // A checker that throws (never a plain text check's own failure) fails closed as a bad body, 400.
  let parsed: LaterBody | null
  try {
    parsed = parseLaterBody(path, body)
  } catch {
    parsed = null
  }
  if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
  const nowMs = deps.auth.nowMs()
  // An end date must be the last millisecond of an IST day from today through 366 days ahead; a bad one is refused
  // like any other bad body, before the ledger is called. A clear carries no until (parseLaterBody drops it).
  if (parsed.path === 'announce' && parsed.text !== '' && parsed.until !== undefined
    && !announcementUntilAllowed(parsed.until, nowMs)) {
    return fail('bad_request', MESSAGES.badRequest)
  }

  if (parsed.path === 'refusals') {
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    let advocate: AdvocateRef
    try {
      advocate = await advocateRef(deps.kv, parsed.email)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    const read: AdminLaterRead = { view: 'refusals', advocate, ...limits }
    try {
      const answer = await ledger.read(session, nowMs, read)
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
      return deps.respond(200, answer.value as AdminRefusalsResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (parsed.path === 'errors') {
    try {
      const answer = await ledger.read(session, nowMs, { view: 'errors' })
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
      return deps.respond(200, answer.value as AdminErrorsResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  let act: AdminLaterAct
  if (parsed.path === 'set-override') {
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    let advocate: AdvocateRef
    try {
      advocate = await advocateRef(deps.kv, parsed.email)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    // An override hangs on the account: an address with no bound Google account has none yet (as give-bonus).
    if (advocate.account === null) return fail('bad_request', MESSAGES.badRequest)
    act = { act: 'setOverride', advocate: { ...advocate, account: advocate.account }, override: parsed.override, ...limits }
  } else {
    act = parsed.until === undefined
      ? { act: 'announce', text: parsed.text }
      : { act: 'announce', text: parsed.text, until: parsed.until }
  }

  try {
    const hash = await bodyHashOf(deps, path, body as Record<string, unknown>)
    const answer = await ledger.act(session, nowMs, parsed.idempotencyId, act, hash)
    if (!answer.ok) return refused(answer.reason)
    await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
    const value = answer.value as AdminActResponse<LimitOverride | string>
    return deps.respond(200, parsed.path === 'set-override'
      ? value as AdminSetOverrideResponse
      : value as AdminAnnounceResponse)
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
}
