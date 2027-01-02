// Admin page v1, piece P5 with fix round AF1: POST /v1/admin/{nonce, overview, preview-bonus, give-bonus, pause,
// allow-add, allow-remove, audit, sign-out}. The gate (admin/adminAuth.ts) runs first and every failure there is 404.
// After the gate a bad body is 400 bad_request, a DO rule refusal is its own code (404 no_session, 429 rate_limited,
// 409 bonus_cap_reached, 409 conflict for a superseded allow-list retry, 409 busy while another allow-list change
// for the same email is still in flight), and a DO client that is missing or rejects
// is 503 upstream_unavailable with nothing changed. A 409 conflict means a later allow-list change for that email
// already completed: the DO took the email's lock under this request's id, this route re-applies the latest
// change's KV step under that lock and releases it with allowRepairDone (SG8), then answers 409. A 409 busy means
// nothing was written at all.
// SG8/SG9: no allow:<email> KV write ever happens unless the writing request holds that email's lock in the DO.
// The DO grants the lock with a random per-request token (returned in the allowStart ok or conflict answer); the
// route carries that token on allowFinish and allowRepairDone, which release only when it matches. The route's own
// step runs between allowStart and allowFinish; there is no post-finish re-apply. A repair (conflict with latest)
// is written only while the DO has taken the lock for it. A request without the lock's token gets busy and writes
// nothing to KV and runs no removeAccess.
// Answers carry counts, emails and flags only: never a matter id, a document id, a grant or a token.
//
// Fix AF1 (shared contract): /nonce answers a stateless signed nonce and writes nothing anywhere; sign-out asks the DO
// to end the bound session; allow-add on an address already allowed writes nothing and answers before true/after
// true; preview-bonus refuses an unbound advocate with the same 400 give-bonus uses; every act carries a hash of
// (path + canonical JSON body without idempotencyId) so a repeat with another body is 400 bad_request.
// Fix AF4: when the gate had pinSub true and the DO answers ok, the pinned sub is mirrored to KV admin:<email> =
// {"sub":"<sub>"} once, best effort (a failed put is ignored; the DO pin stays the authority). /nonce never writes.
// Fix AF5 (ARV3 M1): only on the DO answer that says it wrote adminOwner:<email> on this request (pinnedNow true),
// and only while KV still holds exactly {"sub":null}: an owner delete or re-pin is never overwritten.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { ADMIN_PREFIX } from '@arzi/core/apiAdmin'
import type {
  AdminActResponse, AdminAllowResponse, AdminAuditResponse, AdminOverviewResponse, AdminPath,
  AdminPreviewBonusResponse, AdminService, BonusKind,
} from '@arzi/core/apiAdmin'
import type { AdminLaterPath } from '@arzi/core/apiAdminLater'
import { ADMIN_CAPS_PATHS } from '@arzi/core/limits'
import type { AdminCapsPath } from '@arzi/core/limits'
import { parseDictationLimits } from '@arzi/core/dictationConfig'
import { monthKey, parseLimits } from '@arzi/core/quota'
import type { Env } from '../env'
import type {
  AdminAct, AdminLedger, AdminLimits, AdminRead, AdminRefused, AdminRouteDeps, AdminSessionClaim, AdminSignOutResult,
  AdvocateRef, HandleAdmin,
} from '../signaturesAdmin'
import type { AdminLaterLedger } from '../signaturesAdminLater'
import { checkAdmin } from '../admin/adminAuth'
import { issueAdminNonce } from '../admin/adminNonce'
import { utcDayKey } from './dictate'
import { handleAdminLater } from './adminLater'

/** Fixed texts only: no token, email or request body ever reaches an answer. */
export const MESSAGES = {
  notFound: 'No such route.',
  badRequest: 'The request is missing a valid field.',
  rateLimited: 'Too many changes in a short time. Wait a while, then try again.',
  bonusCap: 'That is more extra allowance than can be given. Choose a smaller amount.',
  conflict: 'A newer change to this address has already finished. Start the change again.',
  busy: 'Another change for this advocate is still finishing. Try again in a minute.',
  upstream: 'A service the relay needs could not be reached.',
  internal: 'The relay could not answer this request.',
} as const satisfies Record<string, string>

/** The refusal reasons the route can answer; conflict is the DO's superseded allow-list retry (SOLC PR 46 MEDIUM);
 *  busy is the DO's per-email in-flight allow-list lock (SG7). */
type RefusalReason = AdminRefused['reason'] | 'conflict' | 'busy'

/** Where a refused DO answer goes. no_session is the expired or bound-elsewhere session: 404 like every gate failure. */
export const REFUSAL: Readonly<Record<AdminRefused['reason'], readonly [ErrorCode, string]>> = {
  no_session: ['not_found', MESSAGES.notFound],
  rate_limited: ['rate_limited', MESSAGES.rateLimited],
  bonus_cap_reached: ['bonus_cap_reached', MESSAGES.bonusCap],
  bad_request: ['bad_request', MESSAGES.badRequest],
  // Shared limits (set-limit): plain English, no numbers; the site shows its own text with the numbers.
  limit_below_used: ['bonus_cap_reached', 'That limit is below what has already been used. Choose a higher limit.'],
  limit_above_max: ['bonus_cap_reached', 'That limit is above the highest allowed. The highest is a server setting.'],
  confirm_needed: ['bad_request', 'Going above the owner amount needs the second confirmation.'],
  // renew-period: the page's seenN is no longer the stored n (409, the one conflict code).
  allowance_changed: ['bonus_cap_reached', 'This allowance has changed since the page was read. Refresh and look again.'],
  // set-model-group (piece M2b): the stored record's rev is no longer the one the page showed (409, the one conflict
  // code), and a choice resolveModel would refuse for a live prompt record of its group (400).
  changed: ['bonus_cap_reached', 'These model settings have changed since the page was read. Refresh and look again.'],
  not_usable: ['bad_request', 'That model choice cannot be used by a live prompt of its group. Nothing was saved.'],
  // M4b: the switch refusal names (ModelSwitchRefusal) carried in the same shape.
  needs_test: ['bad_request', 'Test this model before switching to it.'],
  needs_reason: ['bad_request', 'Write a short reason for this switch.'],
  needs_verdict: ['bad_request', 'This group needs a comparison verdict before a switch.'],
  drafting_locked: ['bad_request', 'This group can only use its set line.'],
  bad_price: ['bad_request', 'The prices given are not valid.'],
  check_price: ['bad_request', 'The price moved a long way; confirm the price first.'],
  nothing_before: ['bad_request', 'There is no earlier choice to go back to.'],
  stopped: ['bad_request', 'That model has stopped.'],
  not_offered: ['bad_request', 'That model is not in the stored list.'],
  test_limit: ['bad_request', 'The test limit is reached for now.'],
}

const ADMIN_PATHS: readonly AdminPath[] = [
  'nonce', 'overview', 'preview-bonus', 'give-bonus', 'pause', 'allow-add', 'allow-remove', 'audit', 'sign-out',
]
/** Every LATER path: the apiAdminLater.ts paths and the ADMIN_CAPS_PATHS (core limits.ts, PLAN3 3b/3c).
 *  v1's gate first, then routes/adminLater.ts. */
export type AdminLaterRoutePath = AdminLaterPath | AdminCapsPath
export const LATER_PATHS: readonly AdminLaterRoutePath[] = [
  'refusals', 'errors', 'set-override', 'announce', 'set-limit', 'pause-all', 'set-note',
  'spend', 'set-reference-papers', 'models',
  ...ADMIN_CAPS_PATHS,
]
const KINDS: readonly BonusKind[] = ['drafts', 'summaryReview', 'ikMicroUsd', 'dictationSeconds']
const SERVICES: readonly AdminService[] = ['drafting', 'ik', 'dictation']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** The word docs/SETUP_RELAY.md writes under an `allow:` key; any non-empty word is an approval. */
const ALLOW_VALUE = 'approved'
const MAX_CURSOR_CHARS = 512

/** The last path of the contract adds sign-out (fix AF1); the core AdminPath union names the other eight. */
export type AdminRouteOp = AdminPath | AdminLaterRoutePath

const isLaterPath = (op: AdminRouteOp): op is AdminLaterRoutePath =>
  (LATER_PATHS as readonly string[]).includes(op)

type Json = Record<string, unknown>

export const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const hasExactKeys = (body: Json, keys: readonly string[]): boolean => {
  const actual = Object.keys(body)
  return actual.length === keys.length && keys.every((key) => key in body)
}

export const emailOf = (value: unknown): string | null =>
  typeof value === 'string' && value.length <= 254 && !/\s/.test(value) && EMAIL.test(value) ? value.toLowerCase() : null
const kindOf = (value: unknown): BonusKind | null =>
  typeof value === 'string' && (KINDS as readonly string[]).includes(value) ? (value as BonusKind) : null
const serviceOf = (value: unknown): AdminService | null =>
  typeof value === 'string' && (SERVICES as readonly string[]).includes(value) ? (value as AdminService) : null
const amountOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : null
export const idOf = (value: unknown): string | null =>
  typeof value === 'string' && UUID.test(value) ? value : null

/** '/v1/admin/<path>' → its operation; anything else null (the router answers 404). */
export const adminOperation = (pathname: string): AdminRouteOp | null => {
  const prefix = ADMIN_PREFIX + '/'
  if (!pathname.startsWith(prefix)) return null
  const tail = pathname.slice(prefix.length)
  if ((LATER_PATHS as readonly string[]).includes(tail)) return tail as AdminLaterRoutePath
  return (ADMIN_PATHS as readonly string[]).includes(tail) ? (tail as AdminPath) : null
}

/** A canonical JSON text: object keys sorted at every level, no whitespace. Used for the done-record body hash. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']'
  if (isRecord(value)) {
    const keys = Object.keys(value).sort()
    return '{' + keys.map((key) => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}'
  }
  return JSON.stringify(value) ?? 'null'
}

/**
 * The hash stored in adminDone:<idempotencyId>: SHA-256 hex of the path and the canonical JSON body without the
 * idempotencyId (shared contract, AF1). A repeat with another body has another hash and is refused by the DO.
 */
export async function bodyHashOf(deps: { auth: { sha256Hex(text: string): Promise<string> } }, op: AdminRouteOp, body: Json): Promise<string> {
  const rest: Json = {}
  for (const [key, value] of Object.entries(body)) if (key !== 'idempotencyId') rest[key] = value
  return deps.auth.sha256Hex(op + '\n' + canonicalJson(rest))
}

/** The DO client as fix round AF2 widens it: signOut, and act carrying the body hash. */
interface AdminLedgerFix {
  signOut(session: AdminSessionClaim, nowMs: number): Promise<AdminSignOutResult>
  act(
    session: AdminSessionClaim, nowMs: number, idempotencyId: string, act: AdminAct, bodyHash: string,
  ): Promise<Awaited<ReturnType<AdminLedger['act']>>>
}
const actOf = (ledger: AdminLedger): AdminLedgerFix['act'] => (ledger as unknown as AdminLedgerFix).act.bind(ledger)

// ---------------------------------------------------------------------------------------------------------------
// The allow-list as KV holds it (allowList.ts): `allow:<email>` exists means approved and its JSON `sub`, when it
// has one, wins; otherwise `bind:<email>` names the bound Google account. Only `allow:` is written here, and only
// deleted for a removal: `bind:` is kept.

/** A stored allow: or bind: value as fields, the way allowList.ts reads it: a JSON object as it stands, else text. */
function readRecord(raw: string): Json {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (isRecord(parsed)) return parsed
  } catch {
    // A plain word, the way approvals are first written.
  }
  return { value: raw }
}

function subOf(record: Json | null): string | null {
  if (record === null) return null
  const sub = record.sub
  return typeof sub === 'string' && sub !== '' ? sub : null
}

/** One advocate from the allow: and bind: values read for the email. */
function refFromValues(email: string, allowRaw: string | null, bindRaw: string | null): AdvocateRef {
  const allowed = allowRaw !== null
  const allowRecord = allowRaw === null ? null : readRecord(allowRaw)
  // A `sub` in the approval record wins over the binding, and a malformed one binds nobody (as in allowList.ts).
  const sub = allowRecord !== null && 'sub' in allowRecord
    ? subOf(allowRecord)
    : subOf(bindRaw === null ? null : readRecord(bindRaw))
  return { email, account: sub, allowed, bound: sub !== null }
}

export async function advocateRef(kv: KVNamespace, email: string): Promise<AdvocateRef> {
  const [allowRaw, bindRaw] = await Promise.all([kv.get('allow:' + email), kv.get('bind:' + email)])
  return refFromValues(email, allowRaw, bindRaw)
}

/** Every address with an `allow:` or `bind:` key, lowercased and sorted. */
async function listAdvocateEmails(kv: KVNamespace): Promise<string[]> {
  const emails = new Set<string>()
  for (const prefix of ['allow:', 'bind:'] as const) {
    let cursor: string | undefined
    for (;;) {
      const page = cursor === undefined ? await kv.list({ prefix }) : await kv.list({ prefix, cursor })
      for (const key of page.keys) {
        const email = key.name.slice(prefix.length).trim().toLowerCase()
        if (email !== '') emails.add(email)
      }
      if (page.list_complete) break
      cursor = page.cursor
    }
  }
  return [...emails].sort()
}

async function advocateRefs(kv: KVNamespace): Promise<AdvocateRef[]> {
  const emails = await listAdvocateEmails(kv)
  const refs: AdvocateRef[] = []
  for (const email of emails) refs.push(await advocateRef(kv, email))
  return refs
}

// ---------------------------------------------------------------------------------------------------------------
// Body checks: a small fixed shape per path, unknown fields refused so the wrong request cannot look right.

function parsePreview(body: Json): { email: string; kind: BonusKind; amount: number } | null {
  if (!hasExactKeys(body, ['email', 'kind', 'amount'])) return null
  const email = emailOf(body.email)
  const kind = kindOf(body.kind)
  const amount = amountOf(body.amount)
  return email === null || kind === null || amount === null ? null : { email, kind, amount }
}

function parseGive(body: Json): { email: string; kind: BonusKind; amount: number; idempotencyId: string } | null {
  if (!hasExactKeys(body, ['email', 'kind', 'amount', 'idempotencyId'])) return null
  const preview = parsePreview({ email: body.email, kind: body.kind, amount: body.amount })
  const idempotencyId = idOf(body.idempotencyId)
  return preview === null || idempotencyId === null ? null : { ...preview, idempotencyId }
}

function parsePause(body: Json): { service: AdminService; paused: boolean; idempotencyId: string } | null {
  if (!hasExactKeys(body, ['service', 'paused', 'idempotencyId'])) return null
  const service = serviceOf(body.service)
  const paused = body.paused
  const idempotencyId = idOf(body.idempotencyId)
  if (service === null || typeof paused !== 'boolean' || idempotencyId === null) return null
  return { service, paused, idempotencyId }
}

function parseAllow(body: Json): { email: string; idempotencyId: string } | null {
  if (!hasExactKeys(body, ['email', 'idempotencyId'])) return null
  const email = emailOf(body.email)
  const idempotencyId = idOf(body.idempotencyId)
  return email === null || idempotencyId === null ? null : { email, idempotencyId }
}

/** {} for the newest rows, or {cursor: text} for an older page. */
function parseAudit(body: Json): { cursor: string | null } | null {
  if (Object.keys(body).length === 0) return { cursor: null }
  if (!hasExactKeys(body, ['cursor'])) return null
  const cursor = body.cursor
  if (typeof cursor !== 'string' || cursor === '' || cursor.length > MAX_CURSOR_CHARS) return null
  return { cursor }
}

/** The month, day and limits of the request's clock; null when LIMITS_JSON is broken (500 internal). */
export function limitsAt(env: Env, now: Date): AdminLimits | null {
  let limits
  try {
    limits = parseLimits(env.LIMITS_JSON)
  } catch {
    return null
  }
  // Missing or invalid dictation limits read as null: the other limits still work (as in the dictation routes).
  return { month: monthKey(now), day: utcDayKey(now), limits, dictationLimits: parseDictationLimits(env.LIMITS_JSON) }
}

/**
 * Fix AF5 (ARV3 M1): mirror the first-use pin to KV admin:<email> = {"sub":"<sub>"} only on the request where the DO
 * itself wrote adminOwner:<email> (answer.pinnedNow true), and only while a fresh KV read still holds exactly
 * {"sub":null}. A later owner delete or re-pin is therefore never overwritten: no later DO answer has pinnedNow. A
 * failed read or put is ignored, because the DO pin stays the authority. /nonce never writes: it has no answer.
 */
export async function mirrorPinOnce(answer: { pinnedNow?: boolean }, kv: KVNamespace, session: AdminSessionClaim): Promise<void> {
  if (answer.pinnedNow !== true) return
  try {
    const key = 'admin:' + session.email
    if (await kv.get(key) !== JSON.stringify({ sub: null })) return
    await kv.put(key, JSON.stringify({ sub: session.sub }))
  } catch {
    // Best effort: the DO pin stays the authority.
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** The latest completed allow-list change a DO conflict refusal carries (SFR N1); seq is its order (SG6). */
type ConflictLatest = { idempotencyId: string; change: 'add' | 'remove'; atMs: number; seq: number }
type ActAnswer = Awaited<ReturnType<AdminLedger['act']>>
/** SG9: the lock token the DO grants a request on its allowStart ok or conflict answer (the shared answer type does
 *  not name it yet, so it is checked field by field). Anything else reads null. */
function lockTokenOf(answer: ActAnswer): string | null {
  const raw = answer as unknown as { lockToken?: unknown }
  return typeof raw.lockToken === 'string' && raw.lockToken.length > 0 ? raw.lockToken : null
}
/** A conflict refusal may carry the latest completed change; the shared AdminRefused type does not name it, so it is
 *  checked field by field here. Anything else (or an older DO client) reads null. */
function conflictLatest(answer: ActAnswer): ConflictLatest | null {
  if (answer.ok) return null
  const raw = answer as unknown as { reason?: unknown; latest?: unknown }
  if (raw.reason !== 'conflict' || typeof raw.latest !== 'object' || raw.latest === null) return null
  const { idempotencyId, change, atMs, seq } = raw.latest as Record<string, unknown>
  if (typeof idempotencyId !== 'string' || (change !== 'add' && change !== 'remove') || typeof atMs !== 'number') return null
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1) return null
  return { idempotencyId, change, atMs, seq }
}

/**
 * Fix SG5 (repair fence): asks the DO again for the latest completed allow-list change of this email after a repair
 * write. The DO reads adminAllowLatest:<email> with the "allowLatest" read view (ledgerAdmin.ts); a refused or
 * malformed answer throws so the route answers 503 and the older change's KV step stays outstanding for a retry.
 */
async function latestCompletedFor(
  ledger: AdminLedger, session: AdminSessionClaim, nowMs: number, email: string,
): Promise<ConflictLatest | null> {
  const read = { view: 'allowLatest', email } as unknown as AdminRead
  const answer = await ledger.read(session, nowMs, read)
  if (!answer.ok) throw new Error('allowLatest read refused')
  const value = (answer as unknown as { value?: unknown }).value
  if (!isRecord(value) || !('latest' in value)) throw new Error('allowLatest read malformed')
  const latest = value.latest
  if (latest === null) return null
  if (!isRecord(latest)) throw new Error('allowLatest read malformed')
  const { idempotencyId, change, atMs, seq } = latest
  if (typeof idempotencyId !== 'string' || (change !== 'add' && change !== 'remove') || typeof atMs !== 'number') {
    throw new Error('allowLatest read malformed')
  }
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1) throw new Error('allowLatest read malformed')
  return { idempotencyId, change, atMs, seq }
}

export async function handleAdminRoute(req: Request, env: Env, deps: AdminRouteDeps, op: AdminRouteOp): Promise<Response> {
  const fail = (code: ErrorCode, message: string): Response =>
    deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const refused = (reason: RefusalReason): Response => {
    if (reason === 'conflict') {
      // 409 conflict, nothing written to KV. 'conflict' is not named in core's ErrorCode yet (as dictation answers
      // dictation_piece_charged at 409), so it is answered directly rather than through ERROR_STATUS.
      return deps.respond(409, { error: { code: 'conflict', message: MESSAGES.conflict } })
    }
    if (reason === 'busy') {
      // 409 busy (SG7): another allow-list change for this email is still finishing. Nothing was written.
      return deps.respond(409, { error: { code: 'busy', message: MESSAGES.busy } })
    }
    const [code, message] = REFUSAL[reason]
    return fail(code, message)
  }

  const gate = await checkAdmin(req, env, deps.auth, op as Parameters<typeof checkAdmin>[3])
  if (!gate.ok) return gate.response
  const body = gate.body as Json
  const ledger = deps.adminLedger
  const nowMs = deps.auth.nowMs()

  // The four LATER paths: after v1's gate, to routes/adminLater.ts with the verified session and body. No session
  // is the gate's 404; the later ledger missing (old router, admin off in practice) is 404 too, never a hint.
  if (isLaterPath(op)) {
    const laterSession = gate.admin
    if (laterSession === null) return fail('not_found', MESSAGES.notFound)
    const laterLedger = (deps as AdminRouteDeps & { laterLedger?: AdminLaterLedger | null }).laterLedger ?? null
    return handleAdminLater(req, env, { ...deps, laterLedger }, op, laterSession, body)
  }

  if (op === 'nonce') {
    if (Object.keys(body).length !== 0) return fail('bad_request', MESSAGES.badRequest)
    const secret = env.ADMIN_NONCE_SECRET
    if (secret === undefined || secret === '') return fail('not_found', MESSAGES.notFound)
    // Stateless nonce (shared contract, AF1): signed with ADMIN_NONCE_SECRET for 10 minutes, written nowhere.
    const issued = await issueAdminNonce(secret, nowMs)
    return deps.respond(200, { nonce: issued.nonce, expiresAtMs: issued.expiresAtMs })
  }

  const session = gate.admin
  if (session === null) return fail('not_found', MESSAGES.notFound)
  if (ledger === null) return fail('upstream_unavailable', MESSAGES.upstream)

  if (op === 'sign-out') {
    if (Object.keys(body).length !== 0) return fail('bad_request', MESSAGES.badRequest)
    // The DO marks the bound adminNonce record ended: later calls with this token answer no_session (404).
    const signOut = (ledger as unknown as AdminLedgerFix).signOut
    if (typeof signOut !== 'function') return fail('upstream_unavailable', MESSAGES.upstream)
    try {
      const answer = await signOut.call(ledger, session, nowMs)
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer, deps.kv, session)
      // The wire answer stays { ok: true }; pinnedNow is for this route only (fix AF5).
      return deps.respond(200, { ok: true })
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (op === 'overview') {
    if (Object.keys(body).length !== 0) return fail('bad_request', MESSAGES.badRequest)
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    let advocates: AdvocateRef[]
    try {
      advocates = await advocateRefs(deps.kv)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    const read: AdminRead = { view: 'overview', advocates, ...limits }
    try {
      const answer = await ledger.read(session, nowMs, read)
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer, deps.kv, session)
      const value = answer.value as Omit<AdminOverviewResponse, 'refreshedAtMs'>
      const overview: AdminOverviewResponse = { ...value, refreshedAtMs: nowMs }
      return deps.respond(200, overview)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (op === 'audit') {
    const parsed = parseAudit(body)
    if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
    try {
      const answer = await ledger.read(session, nowMs, { view: 'audit', cursor: parsed.cursor })
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer, deps.kv, session)
      return deps.respond(200, answer.value as AdminAuditResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (op === 'preview-bonus') {
    const parsed = parsePreview(body)
    if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    let advocate: AdvocateRef
    try {
      advocate = await advocateRef(deps.kv, parsed.email)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    // Fix AF1 (DeepSeek M2, Fable L3): the preview refuses an unbound advocate with the same 400 as give-bonus, so
    // the drawer never promises a bonus the grant would refuse.
    if (advocate.account === null) return fail('bad_request', MESSAGES.badRequest)
    const read: AdminRead = { view: 'preview', advocate, kind: parsed.kind, amount: parsed.amount, ...limits }
    try {
      const answer = await ledger.read(session, nowMs, read)
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer, deps.kv, session)
      return deps.respond(200, answer.value as AdminPreviewBonusResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (op === 'give-bonus') {
    const parsed = parseGive(body)
    if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    let advocate: AdvocateRef
    try {
      advocate = await advocateRef(deps.kv, parsed.email)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    // A bonus hangs on the account (the bonus:<month>:<account> key): an address with no bound Google account has
    // nothing to raise yet. Decision (P5): that is a bad request, not a silent zero.
    if (advocate.account === null) return fail('bad_request', MESSAGES.badRequest)
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: advocate.account },
      kind: parsed.kind, amount: parsed.amount, ...limits,
    }
    try {
      const answer = await actOf(ledger)(session, nowMs, parsed.idempotencyId, act, await bodyHashOf(deps, op, body))
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer, deps.kv, session)
      return deps.respond(200, answer.value as AdminActResponse<number>)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (op === 'pause') {
    const parsed = parsePause(body)
    if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
    try {
      const answer = await actOf(ledger)(session, nowMs, parsed.idempotencyId, {
        act: 'pause', service: parsed.service, paused: parsed.paused,
      }, await bodyHashOf(deps, op, body))
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer, deps.kv, session)
      return deps.respond(200, answer.value as AdminActResponse<boolean>)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  // allow-add and allow-remove. The DO audits `started`, a remove also ends the account's sessions and grant
  // (removeAccess on the grants instance), then this route writes or deletes KV `allow:<email>` (`bind:` kept),
  // then the DO appends `ok` or `kv_failed`. A retry with the same idempotencyId has kvStep again and repeats
  // only the KV step.
  const parsed = parseAllow(body)
  if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
  const change: 'add' | 'remove' = op === 'allow-add' ? 'add' : 'remove'
  let advocate: AdvocateRef
  try {
    advocate = await advocateRef(deps.kv, parsed.email)
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
  // Fix AF1 (Opus M4, Fable M6): an address already allowed (allow:<email> exists, maybe carrying a pinned sub) is
  // not rewritten. The DO still checks the session and records the act; the answer says before true, after true.
  // SG9 (MEDIUM D): this first read only shapes the before/after words; whether to put is decided under the lock
  // (a remove completing between this read and allowStart must not make the add skip its write).
  const alreadyAllowed = change === 'add' && advocate.allowed
  // Only a first application is rewritten to before true/after true; a repeat keeps its stored first answer
  // (fix AF1: Opus M4, Fable M6).
  const withBeforeAfter = (value: AdminActResponse<boolean>): AdminActResponse<boolean> =>
    alreadyAllowed && value.result === 'applied' ? { ...value, before: true, after: true } : value
  const hash = await bodyHashOf(deps, op, body)

  /**
   * Fix SFR N1 (fail-open race): the superseded check runs inside the DO, after this request's own KV write may
   * already have landed. A conflict refusal therefore names the latest completed change for this email, and the
   * route re-applies that change's KV step BEFORE answering 409, so an older add retry can never leave
   * allow:<email> present after a completed remove (or an older remove leave it absent after a completed add).
   * If the repair write fails, answer 503: the DO kept the older change unfinished with its KV step still
   * outstanding, so retrying the same request runs the repair again.
   * Fix SG5 (NEW MEDIUM 1): a repair for a completed add puts 'approved' only when allow:<email> is absent. An
   * existing record (which may carry a pinned sub) is left as it is; a repair for a remove deletes.
   * Fix SG5 (NEW MEDIUM 2): the repair is fenced. After each repair write the route asks the DO again for the
   * latest completed change of the email. If a newer change completed in the gap, its repair is applied once; if
   * the latest changed once more, the answer is 503 (the outstanding step stays, so a retry repairs). At most two
   * repairs, never a loop.
   */
  const applyRepair = async (latest: ConflictLatest): Promise<boolean> => {
    try {
      if (latest.change === 'add') {
        if (await deps.kv.get('allow:' + parsed.email) === null) await deps.kv.put('allow:' + parsed.email, ALLOW_VALUE)
      } else {
        await deps.kv.delete('allow:' + parsed.email)
      }
      return true
    } catch {
      return false
    }
  }
  /**
   * SG8/SG9: the DO took the email's lock for this request when it answered conflict and returned that request's
   * lock token, so the repair writes run under that lock. allowRepairDone carries the token and releases the lock
   * only when it matches. A lost release is not retried: the lock then goes stale after 60 s (ALLOW_BUSY_MS).
   */
  const releaseRepairLock = async (token: string): Promise<void> => {
    try {
      await actOf(ledger)(session, nowMs, parsed.idempotencyId, {
        act: 'allowRepairDone', email: parsed.email, token,
      } as unknown as AdminAct, hash)
    } catch {
      // A lost release leaves the lock to go stale after 60 s.
    }
  }
  const conflictAnswer = async (answer: ActAnswer): Promise<Response> => {
    let latest = conflictLatest(answer)
    if (latest === null) return refused(answer.ok ? 'conflict' : (answer.reason as RefusalReason))
    const token = lockTokenOf(answer)
    // SG9: a repair writes KV only under a lock this request holds; a conflict answer without its token gets 503
    // and writes nothing, so the outstanding step stays for a retry.
    if (token === null) return fail('upstream_unavailable', MESSAGES.upstream)
    const settled = async (response: Response): Promise<Response> => {
      await releaseRepairLock(token)
      return response
    }
    for (let pass = 0; pass < 2; pass += 1) {
      if (!(await applyRepair(latest))) return settled(fail('upstream_unavailable', MESSAGES.upstream))
      let current: ConflictLatest | null
      try {
        current = await latestCompletedFor(ledger, session, nowMs, parsed.email)
      } catch {
        return settled(fail('upstream_unavailable', MESSAGES.upstream))
      }
      if (current === null) return settled(fail('upstream_unavailable', MESSAGES.upstream))
      if (current.idempotencyId === latest.idempotencyId && current.change === latest.change
        && current.seq === latest.seq) {
        return settled(refused('conflict'))
      }
      if (pass === 1) return settled(fail('upstream_unavailable', MESSAGES.upstream))
      latest = current
    }
    return settled(fail('upstream_unavailable', MESSAGES.upstream))
  }

  let answer: Awaited<ReturnType<AdminLedger['act']>>
  try {
    answer = await actOf(ledger)(session, nowMs, parsed.idempotencyId, {
      act: 'allowStart', change, email: parsed.email, account: advocate.account,
    }, hash)
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
  // At most two grants: the first allowStart, plus one more when allowFinish reports (SG9) that this request's
  // token no longer matches the lock because it went stale and was released or taken over while the KV step was in
  // flight. That second allowStart either answers conflict (superseded: repair with its token, then 409) or grants
  // a fresh token for the same id so this request repeats its KV step once and finishes.
  for (let grant = 0; grant < 2; grant += 1) {
    if (!answer.ok) {
      return conflictLatest(answer) !== null ? conflictAnswer(answer) : refused(answer.reason as RefusalReason)
    }
    // The DO answered ok: mirror the first-use pin to KV only if the DO wrote it on this call, best effort (fix AF5).
    await mirrorPinOnce(answer, deps.kv, session)
    if (answer.kvStep === null) {
      return deps.respond(200, withBeforeAfter(answer.value as AdminAllowResponse))
    }
    // SG9: the KV step runs only under the lock this request was granted; without its token nothing is written and
    // removeAccess does not run (the change stays outstanding for a retry).
    const token = lockTokenOf(answer)
    if (token === null) return fail('upstream_unavailable', MESSAGES.upstream)

    if (change === 'remove' && advocate.account !== null) {
      // Access ends first: the sessions and the grant are removed before the approval itself goes.
      try {
        await ledger.removeAccess(advocate.account)
      } catch {
        return fail('upstream_unavailable', MESSAGES.upstream)
      }
    }

    let kvOk = true
    try {
      if (answer.kvStep === 'put') {
        // SG9 (MEDIUM D): the skip is decided under the lock. The first read above may be stale (a remove completed
        // between the read and allowStart), so re-read allow:<email> and put 'approved' only when it is absent; an
        // existing record (maybe carrying a pinned sub) is never overwritten.
        if (await deps.kv.get('allow:' + parsed.email) === null) {
          await deps.kv.put('allow:' + parsed.email, ALLOW_VALUE)
        }
      } else {
        await deps.kv.delete('allow:' + parsed.email)
      }
    } catch {
      kvOk = false
    }

    let finished: Awaited<ReturnType<AdminLedger['act']>> | null
    try {
      finished = await actOf(ledger)(session, nowMs, parsed.idempotencyId, {
        act: 'allowFinish', change, email: parsed.email, outcome: kvOk ? 'ok' : 'kv_failed', token,
      } as unknown as AdminAct, hash)
    } catch {
      finished = null
    }
    if (!kvOk) return fail('upstream_unavailable', MESSAGES.upstream)
    if (finished === null) return fail('upstream_unavailable', MESSAGES.upstream)
    if (finished.ok) {
      // Decision (SG8): the post-finish re-apply is deleted. The change's own KV step ran between allowStart and
      // allowFinish, under the email's lock, so no KV write happens after the lock is released.
      return deps.respond(200, withBeforeAfter(finished.value as AdminActResponse<boolean>))
    }
    if (conflictLatest(finished) !== null) return conflictAnswer(finished)
    const reason = (finished as unknown as { reason?: unknown }).reason
    if (grant === 0 && reason === 'busy') {
      // SG9: this request's token no longer matches the email's lock (it went stale and was released or taken over
      // after the KV step began). Ask the DO for the lock again under the same idempotencyId, once.
      try {
        answer = await actOf(ledger)(session, nowMs, parsed.idempotencyId, {
          act: 'allowStart', change, email: parsed.email, account: advocate.account,
        }, hash)
      } catch {
        return fail('upstream_unavailable', MESSAGES.upstream)
      }
      continue
    }
    return refused(finished.reason as RefusalReason)
  }
  return fail('upstream_unavailable', MESSAGES.upstream)
}

/** The HandleAdmin entry point (its AdminOperation union names the eight core paths); router uses handleAdminRoute. */
export const handleAdmin: HandleAdmin = (req, env, deps, op) => handleAdminRoute(req, env, deps, op as AdminRouteOp)
