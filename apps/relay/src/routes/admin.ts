// Admin page v1, piece P5: POST /v1/admin/{nonce, overview, preview-bonus, give-bonus, pause, allow-add,
// allow-remove, audit}. The gate (admin/adminAuth.ts) runs first and every failure there is 404. After the gate a
// bad body is 400 bad_request, a DO rule refusal is its own code (404 no_session, 429 rate_limited, 409
// bonus_cap_reached), and a DO client that is missing or rejects is 503 upstream_unavailable with nothing changed.
// Answers carry counts, emails and flags only: never a matter id, a document id, a grant or a token.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { ADMIN_PREFIX } from '@arzi/core/apiAdmin'
import type {
  AdminActResponse, AdminAllowResponse, AdminAuditResponse, AdminOverviewResponse, AdminPath,
  AdminPreviewBonusResponse, AdminService, BonusKind,
} from '@arzi/core/apiAdmin'
import { parseDictationLimits } from '@arzi/core/dictationConfig'
import { monthKey, parseLimits } from '@arzi/core/quota'
import type { Env } from '../env'
import type {
  AdminAct, AdminLedger, AdminLimits, AdminOperationFor, AdminRead, AdminRefused, AdvocateRef, HandleAdmin,
  NonceIssueResult,
} from '../signaturesAdmin'
import { checkAdmin } from '../admin/adminAuth'
import { utcDayKey } from './dictate'

/** Fixed texts only: no token, email or request body ever reaches an answer. */
const MESSAGES = {
  notFound: 'No such route.',
  badRequest: 'The request is missing a valid field.',
  rateLimited: 'Too many changes in a short time. Wait a while, then try again.',
  bonusCap: 'That is more extra allowance than can be given. Choose a smaller amount.',
  upstream: 'A service the relay needs could not be reached.',
  internal: 'The relay could not answer this request.',
} as const satisfies Record<string, string>

/** Where a refused DO answer goes. no_session is the expired or bound-elsewhere session: 404 like every gate failure. */
const REFUSAL: Readonly<Record<AdminRefused['reason'], readonly [ErrorCode, string]>> = {
  no_session: ['not_found', MESSAGES.notFound],
  rate_limited: ['rate_limited', MESSAGES.rateLimited],
  bonus_cap_reached: ['bonus_cap_reached', MESSAGES.bonusCap],
  bad_request: ['bad_request', MESSAGES.badRequest],
}

const ADMIN_PATHS: readonly AdminPath[] = [
  'nonce', 'overview', 'preview-bonus', 'give-bonus', 'pause', 'allow-add', 'allow-remove', 'audit',
]
const KINDS: readonly BonusKind[] = ['drafts', 'summaryReview', 'ikMicroUsd', 'dictationSeconds']
const SERVICES: readonly AdminService[] = ['drafting', 'ik', 'dictation']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** The word docs/SETUP_RELAY.md writes under an `allow:` key; any non-empty word is an approval. */
const ALLOW_VALUE = 'approved'
const MAX_CURSOR_CHARS = 512

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasExactKeys = (body: Json, keys: readonly string[]): boolean => {
  const actual = Object.keys(body)
  return actual.length === keys.length && keys.every((key) => key in body)
}

const emailOf = (value: unknown): string | null =>
  typeof value === 'string' && value.length <= 254 && !/\s/.test(value) && EMAIL.test(value) ? value.toLowerCase() : null
const kindOf = (value: unknown): BonusKind | null =>
  typeof value === 'string' && (KINDS as readonly string[]).includes(value) ? (value as BonusKind) : null
const serviceOf = (value: unknown): AdminService | null =>
  typeof value === 'string' && (SERVICES as readonly string[]).includes(value) ? (value as AdminService) : null
const amountOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : null
const idOf = (value: unknown): string | null =>
  typeof value === 'string' && UUID.test(value) ? value : null

/** '/v1/admin/<path>' → its operation; anything else null (the router answers 404). */
export const adminOperation: AdminOperationFor = (pathname) => {
  const prefix = ADMIN_PREFIX + '/'
  if (!pathname.startsWith(prefix)) return null
  const tail = pathname.slice(prefix.length)
  return (ADMIN_PATHS as readonly string[]).includes(tail) ? (tail as AdminPath) : null
}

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

async function advocateRef(kv: KVNamespace, email: string): Promise<AdvocateRef> {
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
function limitsAt(env: Env, now: Date): AdminLimits | null {
  let limits
  try {
    limits = parseLimits(env.LIMITS_JSON)
  } catch {
    return null
  }
  // Missing or invalid dictation limits read as null: the other limits still work (as in the dictation routes).
  return { month: monthKey(now), day: utcDayKey(now), limits, dictationLimits: parseDictationLimits(env.LIMITS_JSON) }
}

// ---------------------------------------------------------------------------------------------------------------

export const handleAdmin: HandleAdmin = async (req, env, deps, op) => {
  const fail = (code: ErrorCode, message: string): Response =>
    deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const refused = (reason: AdminRefused['reason']): Response => {
    const [code, message] = REFUSAL[reason]
    return fail(code, message)
  }

  const gate = await checkAdmin(req, env, deps.auth, op)
  if (!gate.ok) return gate.response
  const body = gate.body as Json
  const ledger = deps.adminLedger
  const nowMs = deps.auth.nowMs()

  if (op === 'nonce') {
    if (Object.keys(body).length !== 0) return fail('bad_request', MESSAGES.badRequest)
    if (ledger === null) return fail('upstream_unavailable', MESSAGES.upstream)
    const nonce = deps.randomNonce()
    let issued: NonceIssueResult
    try {
      issued = await ledger.issueNonce(await deps.auth.sha256Hex(nonce), nowMs)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    if (!issued.ok) return fail('rate_limited', MESSAGES.rateLimited)
    return deps.respond(200, { nonce, expiresAtMs: issued.expiresAtMs })
  }

  const session = gate.admin
  if (session === null) return fail('not_found', MESSAGES.notFound)
  if (ledger === null) return fail('upstream_unavailable', MESSAGES.upstream)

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
    const read: AdminRead = { view: 'preview', advocate, kind: parsed.kind, amount: parsed.amount, ...limits }
    try {
      const answer = await ledger.read(session, nowMs, read)
      if (!answer.ok) return refused(answer.reason)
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
      const answer = await ledger.act(session, nowMs, parsed.idempotencyId, act)
      if (!answer.ok) return refused(answer.reason)
      return deps.respond(200, answer.value as AdminActResponse<number>)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (op === 'pause') {
    const parsed = parsePause(body)
    if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
    try {
      const answer = await ledger.act(session, nowMs, parsed.idempotencyId, {
        act: 'pause', service: parsed.service, paused: parsed.paused,
      })
      if (!answer.ok) return refused(answer.reason)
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

  let started: Awaited<ReturnType<AdminLedger['act']>>
  try {
    started = await ledger.act(session, nowMs, parsed.idempotencyId, {
      act: 'allowStart', change, email: parsed.email, account: advocate.account,
    })
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
  if (!started.ok) return refused(started.reason)
  if (started.kvStep === null) return deps.respond(200, started.value as AdminAllowResponse)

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
    if (started.kvStep === 'put') await deps.kv.put('allow:' + parsed.email, ALLOW_VALUE)
    else await deps.kv.delete('allow:' + parsed.email)
  } catch {
    kvOk = false
  }

  let finished: Awaited<ReturnType<AdminLedger['act']>> | null
  try {
    finished = await ledger.act(session, nowMs, parsed.idempotencyId, {
      act: 'allowFinish', change, email: parsed.email, outcome: kvOk ? 'ok' : 'kv_failed',
    })
  } catch {
    finished = null
  }
  if (!kvOk) return fail('upstream_unavailable', MESSAGES.upstream)
  if (finished === null) return fail('upstream_unavailable', MESSAGES.upstream)
  if (!finished.ok) return refused(finished.reason)
  return deps.respond(200, finished.value as AdminActResponse<boolean>)
}
