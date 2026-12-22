// Admin page v1, piece P4: counts, bonus, pause and removeAccess as ops of the one ledger object (pure, like
// ledger.ts: no clock, no I/O, no mutation of the values given; the Durable Object supplies the values and stores
// the writes).
//
// Stored shapes this file reads and writes, beside the keys of ledgerBonus.ts and ledgerAdminGate.ts:
//   bonus:<month>:<account>          {drafts, summaryReview, ikMicroUsd}   (written here, read by P1's readBonus)
//   dictation:<day>:bonus:<account>  seconds                                (written here, read by P1's readBonus)
//   bonusAccounts:<month>            AccountId[], at most BONUS_ACCOUNTS_MAX; dictation bonuses are not listed
//   admin:pause                      PauseFlags                             (written here, read by P1's pausedFor)
//   audit:<month>:<seq>              AuditRow; seq is the global audit number, month is the month of row.atMs
//   auditSeq                         the last seq written (a number; {seq} is accepted too)
//   adminDone:<idempotencyId>        {response, kvStep, outcome, atMs, bodyHash, seq?}
//   adminAllowLatest:<email>         {idempotencyId, change, atMs, seq}: the latest allow-list change finished ok
//   adminAllowSeq:<email>            number: the last order number given to a change of the email
//   adminAllowBusy:<email>           {idempotencyId, seq, atMs, token}: the one allow-list REQUEST in flight for
//                                    the email (younger than 60 s: any other request, even a copy of the same
//                                    idempotencyId, is refused 'busy') (SG7, SG9)
//   SG8/SG9: no allow:<email> KV write ever happens unless the writing request holds that email's lock. The DO
//   grants the lock with a random per-request token (crypto.randomUUID) and returns it to the route in the
//   allowStart ok or conflict answer; allowFinish and allowRepairDone carry it and release only when it matches.
//   A request whose token does not match gets busy and writes nothing.
// A stored value of the wrong shape, negative or not a safe integer makes the op throw and write nothing.
// Every answer carries counts and emails only: never a matter id, a document id or a grant.
import type { Limits, MonthKey } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import {
  AUDIT_KEEP_MONTHS, AUDIT_PAGE_ROWS, BONUS_ACCOUNTS_MAX, OVERVIEW_AUDIT_ROWS,
  type AdminActResponse, type AdminService, type AdvocateCounts, type AuditAction, type AuditOutcome, type AuditRow,
  type BonusKind, type PauseFlags, type RefusedBy,
} from '@arzi/core/apiAdmin'
import { monthKey } from '@arzi/core/quota'
import {
  ikAccountsKey, ikSpendKey, isAmount, readIkAccounts, readIkSpend, readSpend, readUsage, spendKey, unreadable, usageKey,
} from './ledger'
import { dictationAccountKey, dictationDayOf, dictationTotalKey } from './ledgerDictation'
import {
  PAUSE_KEY, bonusAccountsKey, bonusKey, dictationBonusKey, effectiveLimits, pausedFor, readBonus,
} from './ledgerBonus'
import {
  ALLOW_BUSY_MS, AUDIT_SEQ, adminAddsKey, adminAllowBusyKey, adminAllowLatestKey, adminAllowSeqKey, adminDoneKey,
  adminNonceKey, adminOwnerKey, adminRateKey, appendAudit, auditKey, DONE_BODY_HASH_UNKNOWN, findAllowBusy, findDone,
  findLatestAllowChange, gateCheck, rateCheck,
} from './ledgerAdminGate'
import { grantKey, sessionKey } from './grantOps'
import { OVERRIDE_ACCOUNTS, applyOverride, overrideKey, readOverride, readOverrideAccounts } from './ledgerOverride'
import { SHARED_LIMITS_KEY, readSharedLimits, sharedLimitInfo, withSharedLimits } from './ledgerShared'
import { PAUSE_BEFORE_KEY, pausedAllOf } from './ledgerAdminPauseAll'
import { noteKey, readNote } from './ledgerAdminNote'
import { closeRequest as closeMoreRequest, moreReqKey } from './ledgerMoreReq'
import { periodKey, readPeriod } from './ledgerPeriod'
import { advPlanKey } from './ledgerAdvPlan'
import { throttleKey } from './ledgerCaps'
import { wouldRefuse, wouldRefuseKind } from './admin/refusal'
import { draftBlockNow, type DraftBlock } from './admin/allowanceNow'
import type { AccountId } from './signatures'
import type {
  AdminAct, AdminKeys, AdminOp, AdminRead, AdminResults, AdminSessionClaim, ApplyAdminOp, Bonus, GateUse, KvStep,
} from './signaturesAdmin'

const DAY_MS = 24 * 60 * 60 * 1000
const KINDS: readonly BonusKind[] = ['drafts', 'summaryReview', 'ikMicroUsd', 'dictationSeconds']
const SERVICES: readonly AdminService[] = ['drafting', 'ik', 'dictation']
const ACTIONS: readonly AuditAction[] = ['give-bonus', 'pause', 'allow-add', 'allow-remove', 'set-override', 'announce',
  'set-limit', 'pause-all', 'set-note',
  'renew-period', 'set-advocate-plan', 'close-request', 'reset-counter'] // PLAN3 3b/3c (limits.ts)
const OUTCOMES: readonly AuditOutcome[] = ['applied', 'started', 'ok', 'kv_failed']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isKind = (value: unknown): value is BonusKind => typeof value === 'string' && (KINDS as readonly string[]).includes(value)
const isService = (value: unknown): value is AdminService =>
  typeof value === 'string' && (SERVICES as readonly string[]).includes(value)
const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value)

/** The acts whose done records ledgerAdminLater.ts writes; a record naming one of them is never a v1 record. */
const LATER_DONE_OPS: readonly string[] = ['setOverride', 'announce', 'setSharedLimit', 'pauseAll', 'setNote',
  'renewPeriod', 'setAdvocatePlan', 'closeRequest', 'resetCounter']

/** True when a stored `adminDone:<idempotencyId>` belongs to the later family (an act name of that family, or its
 *  string/object before/after shape). Fix round AF-3 (Opus L3 / DeepSeek LOW 2). */
function isLaterDoneRecord(raw: unknown): boolean {
  if (!isRecord(raw)) return false
  if (typeof raw.op === 'string' && LATER_DONE_OPS.includes(raw.op)) return true
  const response = raw.response
  if (!isRecord(response)) return false
  const bothStrings = typeof response.before === 'string' && typeof response.after === 'string'
  return bothStrings || (isRecord(response.before) && isRecord(response.after))
}

const monthOf = (nowMs: number): MonthKey => monthKey(new Date(nowMs))
const dayOf = (nowMs: number): string => dictationDayOf(nowMs)
/** hour: UTC 'YYYY-MM-DDTHH', the key adminRateKey names. */
const hourOf = (nowMs: number): string =>
  `${dictationDayOf(nowMs)}T${String(new Date(nowMs).getUTCHours()).padStart(2, '0')}`

function addMonths(month: MonthKey, delta: number): MonthKey {
  const year = Number(month.slice(0, 4))
  const index = Number(month.slice(5, 7)) - 1
  return monthKey(new Date(Date.UTC(year, index + delta, 1)))
}
/** The first moment after the UTC month, ms since epoch. */
function monthEndMs(month: MonthKey): number {
  return Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)
}
/** The first moment after the UTC day, ms since epoch. */
function dayEndMs(day: string): number {
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) + DAY_MS
}

const zeroBonus = (): Bonus => ({ drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 })

function requirePositiveAmount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError('amount must be a positive safe integer')
  }
  return value
}

/** A stored counter: missing reads 0, anything but a non-negative safe integer is unreadable. */
function readCounter(values: ReadonlyMap<string, unknown>, key: string): number {
  const raw = values.get(key)
  if (raw === undefined) return 0
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

function readBonusAccounts(values: ReadonlyMap<string, unknown>, month: MonthKey): string[] {
  const key = bonusAccountsKey(month)
  const raw = values.get(key)
  if (raw === undefined) return []
  if (!Array.isArray(raw) || !raw.every((one) => typeof one === 'string')) throw unreadable(key)
  return [...(raw as string[])]
}

/** The base (plan) limit a bonus of this kind is measured against; null: this relay has no dictation limits. */
function baseLimit(limits: Limits, dictationLimits: DictationLimits | null, kind: BonusKind): number | null {
  if (kind === 'drafts') return limits.draftsPerMonth
  if (kind === 'summaryReview') return limits.summaryReviewPerMonth
  if (kind === 'ikMicroUsd') return limits.ikSpendCapMicroUsdPerAccount
  return dictationLimits === null ? null : dictationLimits.secondsPerDayPerAccount
}

// ---- audit rows -------------------------------------------------------------------------------------------------

/** The last audit seq written. A number, or {seq} if a writer stored it so; missing is 0. */
function readAuditSeq(values: ReadonlyMap<string, unknown>): number {
  const raw = values.get(AUDIT_SEQ)
  if (raw === undefined) return 0
  if (isAmount(raw)) return raw
  if (isRecord(raw) && isAmount(raw.seq)) return raw.seq
  throw unreadable(AUDIT_SEQ)
}

/**
 * One audit row. null: an action this build does not know (a row a newer build wrote before a rollback, risk R2);
 * the row is skipped and its other fields are not judged, because another build may shape them differently.
 */
function readAuditRow(raw: unknown, key: string): AuditRow | null {
  if (!isRecord(raw)) throw unreadable(key)
  const { id, atMs, by, action, outcome, email, service, kind, amount, paused } = raw
  if (typeof action === 'string' && !isOneOf(ACTIONS, action)) return null
  if (typeof id !== 'string' || !isAmount(atMs) || typeof by !== 'string') throw unreadable(key)
  if (!isOneOf(ACTIONS, action) || !isOneOf(OUTCOMES, outcome)) throw unreadable(key)
  if (email !== null && typeof email !== 'string') throw unreadable(key)
  if (service !== null && !isService(service)) throw unreadable(key)
  if (kind !== null && !isKind(kind)) throw unreadable(key)
  if (amount !== null && !isAmount(amount)) throw unreadable(key)
  if (paused !== null && typeof paused !== 'boolean') throw unreadable(key)
  return { id, atMs, by, action, outcome, email, service, kind, amount, paused }
}

/** Every audit row the op was given, newest first (by seq); row null is an unknown action, skipped when shown. */
function auditEntries(values: ReadonlyMap<string, unknown>): { seq: number; row: AuditRow | null }[] {
  const entries: { seq: number; row: AuditRow | null }[] = []
  for (const [key, raw] of values) {
    const match = /^audit:(\d{4}-\d{2}):(\d+)$/.exec(key)
    if (match === null) continue
    const seq = Number(match[2])
    if (!Number.isSafeInteger(seq)) throw unreadable(key)
    entries.push({ seq, row: readAuditRow(raw, key) })
  }
  entries.sort((a, b) => b.seq - a.seq)
  return entries
}

/** The audit rows this build knows, newest first. An unknown action is skipped, never an error. */
function auditRows(values: ReadonlyMap<string, unknown>): { seq: number; row: AuditRow }[] {
  return auditEntries(values).flatMap((entry) => (entry.row === null ? [] : [{ seq: entry.seq, row: entry.row }]))
}

/** The 12 UTC months the audit keeps, the current one first. */
function auditMonths(nowMs: number): MonthKey[] {
  const current = monthOf(nowMs)
  const months: MonthKey[] = []
  for (let back = 0; back < AUDIT_KEEP_MONTHS; back++) months.push(addMonths(current, -back))
  return months
}

/** The audit row keys that may hold seqs fromSeq down to fromSeq - count + 1 in the kept months. */
function auditCandidateKeys(nowMs: number, fromSeq: number, count: number): string[] {
  const keys: string[] = []
  const months = auditMonths(nowMs)
  const first = Math.max(1, fromSeq - count + 1)
  for (let seq = first; seq <= fromSeq; seq += 1) {
    for (const month of months) keys.push(auditKey(month, seq))
  }
  return keys
}

const CURSOR = /^[1-9]\d*$/
function parseCursor(cursor: unknown): number | null {
  if (typeof cursor !== 'string' || !CURSOR.test(cursor)) return null
  const seq = Number(cursor)
  return Number.isSafeInteger(seq) ? seq : null
}

// ---- counts and totals ------------------------------------------------------------------------------------------

function pausedFlags(values: ReadonlyMap<string, unknown>): PauseFlags {
  return {
    drafting: pausedFor(values, 'drafting'),
    ik: pausedFor(values, 'ik'),
    dictation: pausedFor(values, 'dictation'),
  }
}

function totalsFor(values: ReadonlyMap<string, unknown>, month: MonthKey, day: string) {
  const modelSpendMicroUsd = readSpend(values, month)
  const stored = readIkSpend(values, month)
  let ikSpendMicroUsd = stored
  if (ikSpendMicroUsd === undefined) {
    ikSpendMicroUsd = 0
    for (const spend of Object.values(readIkAccounts(values, month))) ikSpendMicroUsd += spend
  }
  const dictationSeconds = readCounter(values, dictationTotalKey(day))
  return { modelSpendMicroUsd, ikSpendMicroUsd, dictationSeconds }
}

/** The counts of one advocate. account null: allowed but never signed in, so every count reads 0 (bonus 0). */
function countsFor(values: ReadonlyMap<string, unknown>, account: string | null, month: MonthKey, day: string,
  limits: Limits, dictationLimits: DictationLimits | null, bonusGiven?: Bonus): AdvocateCounts {
  const zero = zeroBonus()
  const baseDictation = dictationLimits === null ? null : effectiveLimits(dictationLimits, zero)
  if (account === null) {
    const base = effectiveLimits(limits, zero)
    return {
      drafts: { used: 0, limit: base.draftsPerMonth, bonus: 0 },
      summaryReview: { used: 0, limit: base.summaryReviewPerMonth, bonus: 0 },
      ikMicroUsd: { used: 0, limit: base.ikSpendCapMicroUsdPerAccount, bonus: 0 },
      dictationSeconds: { used: 0, limit: baseDictation === null ? 0 : baseDictation.secondsPerDayPerAccount, bonus: 0 },
    }
  }
  const bonus = bonusGiven ?? readBonus(values, account, month, day)
  // Fix round AF-3 (Opus M1 / DeepSeek MEDIUM 1): the account's stored override replaces its base limits on the
  // admin screens too, BEFORE the bonus, exactly as every claim and /v1/me compute them.
  const override = readOverride(values, account)
  const effective = effectiveLimits(applyOverride(limits, override), bonus)
  const effectiveDictation = dictationLimits === null
    ? null
    : effectiveLimits(applyOverride(dictationLimits, override), bonus)
  const record = readUsage(values, account, month)
  return {
    drafts: { used: record.draftMatterIds.length, limit: effective.draftsPerMonth, bonus: bonus.drafts },
    summaryReview: { used: record.summaryReview, limit: effective.summaryReviewPerMonth, bonus: bonus.summaryReview },
    ikMicroUsd: { used: record.ikSpendMicroUsd, limit: effective.ikSpendCapMicroUsdPerAccount, bonus: bonus.ikMicroUsd },
    dictationSeconds: {
      used: readCounter(values, dictationAccountKey(day, account)),
      limit: effectiveDictation === null ? 0 : effectiveDictation.secondsPerDayPerAccount,
      bonus: bonus.dictationSeconds,
    },
  }
}

// ---- reads -------------------------------------------------------------------------------------------------------

type ReadResult = AdminResults['adminRead']
/** The latest completed allow-list change a conflict refusal carries (SFR N1): the route re-applies its KV step. */
type LatestAllow = { idempotencyId: string; change: 'add' | 'remove'; atMs: number; seq: number }
/**
 * SG5 fence read: the route asks the DO again for the latest completed change of one email after its repair write,
 * so a change that completed in the gap is re-applied once and KV ends matching the latest completed change. The
 * shared AdminRead union does not name this view; the route casts it and this file handles it.
 */
type AllowLatestRead = { view: 'allowLatest'; email: string }
function asAllowLatestRead(read: AdminRead): AllowLatestRead | null {
  const raw = read as unknown as { view?: unknown; email?: unknown }
  if (raw.view !== 'allowLatest') return null
  return { view: 'allowLatest', email: typeof raw.email === 'string' ? raw.email : '' }
}
function readAllowLatest(values: ReadonlyMap<string, unknown>, read: AllowLatestRead): ReadResult {
  const latest = findLatestAllowChange(values, read.email)
  return { ok: true, value: { latest } } as unknown as ReadResult
}
type Refusal = {
  ok: false; reason: 'no_session' | 'rate_limited' | 'bonus_cap_reached' | 'bad_request' | 'conflict' | 'busy';
  latest?: LatestAllow; lockToken?: string
}
const refused = (reason: Refusal['reason'], latest?: LatestAllow): { result: Refusal; writes: Map<string, unknown> } =>
  ({ result: latest === undefined ? { ok: false, reason } : { ok: false, reason, latest }, writes: new Map() })

/**
 * Decision (SOLC PR 46 MEDIUM): an allow-list add or remove whose KV step is still outstanding is superseded once a
 * later allow-list change for the same email has completed (adminAllowLatest:<email>). Retrying the older change
 * answers conflict and writes nothing, so its stale KV step can never restore or undo the later change. The latest
 * change itself, and a change for another email, are never refused this way.
 * Decision (SFR N1): the conflict refusal names the latest completed change, so the route can re-apply that change's
 * KV step after an in-flight older request has already written its own stale step.
 * Decision (SG6): order comes from the per-email seq assigned at allowStart (adminAllowSeq:<email>). A change is
 * superseded ONLY when the latest completed change has a greater seq, so a new change started after an earlier one
 * completed is never refused by it.
 */
function supersedingChange(values: ReadonlyMap<string, unknown>, email: string, ownSeq: number): LatestAllow | null {
  const latest = findLatestAllowChange(values, email)
  return latest !== null && latest.seq > ownSeq ? latest : null
}

/** SG6: the order number stored in an allow-list done record; missing reads 0 (older records, other actions). */
function doneSeq(done: { seq?: unknown }): number {
  return typeof done.seq === 'number' ? done.seq : 0
}

/**
 * SG7/SG9: true when this email's in-flight lock (adminAllowBusy:<email>) is still younger than ALLOW_BUSY_MS.
 * The lock belongs to one REQUEST: any other request for the email, including a retry copy of the same
 * idempotencyId, is refused 'busy' while a fresh lock is held. Only the lock's own token (allowFinish,
 * allowRepairDone) or a takeover after ALLOW_BUSY_MS may use it.
 */
function lockFresh(lock: { atMs: number } | null, nowMs: number): boolean {
  return lock !== null && nowMs - lock.atMs < ALLOW_BUSY_MS
}

/** SG9: the random token of one lock grant (one request). */
function newLockToken(): string {
  return crypto.randomUUID()
}

/** SG9: the lock token a request carries on allowFinish / allowRepairDone, or null when absent or malformed. */
function carriedToken(act: AdminAct): string | null {
  const raw = act as unknown as { token?: unknown }
  return typeof raw.token === 'string' && raw.token.length > 0 ? raw.token : null
}

/** SG9: the stored lock record a grant writes. */
function lockRecord(idempotencyId: string, seq: number, nowMs: number, token: string) {
  return { idempotencyId, seq, atMs: nowMs, token }
}

/**
 * SG8/SG9: the repair path must hold the email's lock too. When an older change's allowStart retry or allowFinish
 * is answered conflict, the request first checks the lock: while a fresh lock is held by another request (another
 * token) the answer is busy (no repair, nothing written). A request that already holds the lock (its token matches)
 * keeps it. Otherwise the conflict takes the lock under the superseded request's own id and seq with a NEW random
 * token, returned to the route, which does the repair KV write(s) and fence and releases it with allowRepairDone.
 */
function conflictWithLock(values: ReadonlyMap<string, unknown>, email: string, idempotencyId: string, ownSeq: number,
  latest: LatestAllow, nowMs: number, presentedToken: string | null): { result: Refusal; writes: Map<string, unknown> } {
  const lock = findAllowBusy(values, email)
  const heldByThis = lock !== null && presentedToken !== null && lock.token === presentedToken
  if (lockFresh(lock, nowMs) && !heldByThis) return refused('busy')
  const writes = new Map<string, unknown>()
  let token: string
  if (heldByThis) {
    token = lock.token
  } else {
    token = newLockToken()
    writes.set(adminAllowBusyKey(email), lockRecord(idempotencyId, ownSeq >= 1 ? ownSeq : 1, nowMs, token))
  }
  return { result: { ok: false, reason: 'conflict', latest, lockToken: token }, writes }
}

/** The shared AdminAct union does not name allowRepairDone; the route casts the act and this file handles it. */
type AllowRepairDoneAct = { act: 'allowRepairDone'; email: string; token?: unknown }
function asRepairDone(act: AdminAct): AllowRepairDoneAct | null {
  const raw = act as unknown as { act?: unknown; email?: unknown; token?: unknown }
  if (raw.act !== 'allowRepairDone') return null
  const done: AllowRepairDoneAct = { act: 'allowRepairDone', email: typeof raw.email === 'string' ? raw.email : '' }
  if (raw.token !== undefined) done.token = raw.token
  return done
}

/**
 * Fix AF5 (ARV3 M1): the route mirrors the first-use pin to KV only on the request where the DO itself wrote it.
 * gateCheck puts adminOwner:<email> in its writes only when the stored pin was missing and this request bound it,
 * so writes.has(adminOwnerKey(email)) is exactly "pinned now"; every later ok answer carries no pinnedNow.
 */
function stampPinned<R extends { result: { ok: boolean } }>(
  out: R, writes: ReadonlyMap<string, unknown>, email: string,
): R {
  if (!out.result.ok || !writes.has(adminOwnerKey(email))) return out
  return { ...out, result: { ...out.result, pinnedNow: true } } as R
}

function readOverview(values: ReadonlyMap<string, unknown>, read: Extract<AdminRead, { view: 'overview' }>,
  month: MonthKey, day: string, nowMs: number) {
  const totals = totalsFor(values, month, day)
  const paused = pausedFlags(values)
  // A damaged stored limit refuses the read, as a damaged pause does. The meters show the effective ceiling (the
  // stored value when one is set) and carry the form's details built from the LIMITS_JSON limits.
  const stored = readSharedLimits(values)
  const limits = withSharedLimits(read.limits, values)
  const dictationLimits = read.dictationLimits === null ? null : withSharedLimits(read.dictationLimits, values)
  const draftingLimit = sharedLimitInfo('drafting', stored, read.limits, read.dictationLimits, totals.modelSpendMicroUsd)
  const ikLimit = sharedLimitInfo('ik', stored, read.limits, read.dictationLimits, totals.ikSpendMicroUsd)
  const dictationLimit = dictationLimits === null
    ? null
    : sharedLimitInfo('dictation', stored, read.limits, read.dictationLimits, totals.dictationSeconds)
  const meters = {
    drafting: {
      used: totals.modelSpendMicroUsd, ceiling: limits.modelSpendCeilingMicroUsd,
      ...(draftingLimit === null ? {} : { limit: draftingLimit }),
    },
    ik: {
      used: totals.ikSpendMicroUsd, ceiling: limits.ikSpendCapMicroUsdTotal ?? 0,
      ...(ikLimit === null ? {} : { limit: ikLimit }),
    },
    dictation: {
      used: totals.dictationSeconds,
      ceiling: dictationLimits === null ? 0 : dictationLimits.secondsPerDayTotal,
      ...(dictationLimit === null ? {} : { limit: dictationLimit }),
    },
  }
  // pausedAll (T2): "Pause all AI" is on when a remembered value is readable AND all three switches are paused.
  // A damaged or absent remembered value is simply false; it never fails the overview (pausedAllOf never throws).
  const pausedAll = pausedAllOf(values, paused)
  // PLAN3 3b: with the allowance rule on, the drafting label uses the same capCheck a draft claim runs. The reserve
  // is the smallest reserve a real draft claim can send (smallestDraftCallMicroUsd, largestCall.ts): a dollar cap
  // counts as reached only when even the smallest draft is refused, and a larger document may be refused with room
  // left (the label says so). Absent: 1.
  const ruleOn = limits.draftPeriod?.rule === 'on'
  const smallestDraftReserve = typeof read.smallestDraftCallMicroUsd === 'number'
    && Number.isSafeInteger(read.smallestDraftCallMicroUsd) && read.smallestDraftCallMicroUsd > 0
    ? read.smallestDraftCallMicroUsd : 1
  const advocates = read.advocates.map((ref) => {
    const counts = countsFor(values, ref.account, month, day, limits, dictationLimits)
    // The order a claim decides in: not allowed, paused, the month's spend ceiling. When one of those already
    // refuses, the period, advPlan and throttle keys are not read at all (a damaged one cannot fail the row).
    const decidedEarlier = !ref.allowed || paused.drafting
      || totals.modelSpendMicroUsd >= limits.modelSpendCeilingMicroUsd
    let allowance: DraftBlock = { blocked: false, newMatterOnly: false }
    let unreadableDrafting = false
    if (ruleOn && ref.account !== null && !decidedEarlier) {
      try {
        allowance = draftBlockNow(values, ref.account, limits, nowMs, smallestDraftReserve)
      } catch {
        // A damaged counting key changes only this advocate's drafting state: it is shown as unreadable, and every
        // other advocate's row is read as usual.
        unreadableDrafting = true
      }
    }
    const refusedBy: Readonly<Record<AdminService, RefusedBy>> = wouldRefuse({
      allowed: ref.allowed, paused, counts, totals, limits, dictationLimits, allowanceBlocked: allowance.blocked,
    })
    // The admin's own note about this advocate (adminNote.ts): a label only, shown to the admin page only, and
    // left out entirely when none is stored or the stored value is damaged.
    const note = readNote(values, ref.email)
    // Two extra labels for the drafting cell: its counters could not be read, or the block is only for a new matter.
    // The drafting label under the rule on judges the smallest draft a claim can send, so the table notes that a
    // larger document may still be stopped earlier.
    const draftState = unreadableDrafting
      ? { draftingUnreadable: true }
      : {
        ...(allowance.newMatterOnly && refusedBy.drafting === 'drafts' ? { draftingNewMatterOnly: true } : {}),
        ...(ruleOn && allowance.blocked && refusedBy.drafting === 'drafts' ? { draftingSmallestDraft: true } : {}),
      }
    return {
      email: ref.email, bound: ref.bound, counts, refusedBy,
      ...(note === '' ? {} : { note }),
      ...draftState,
    }
  })
  const audit = auditRows(values).slice(0, OVERVIEW_AUDIT_ROWS).map((entry) => entry.row)
  return { meters, paused, pausedAll, audit, advocates }
}

function readPreview(values: ReadonlyMap<string, unknown>, read: Extract<AdminRead, { view: 'preview' }>,
  month: MonthKey, day: string, nowMs: number): ReadResult {
  const amount = requirePositiveAmount(read.amount)
  if (!isKind(read.kind)) throw new RangeError('bad bonus kind')
  const advocate = read.advocate
  // Decision (fix round AF2, DeepSeek M2 / Fable L3): a bonus hangs on the account, so an advocate who has not signed
  // in yet is refused here exactly as give-bonus refuses them, never promised a bonus that cannot be given.
  if (advocate.account === null) return { ok: false, reason: 'bad_request' }
  // Fix round AF-3: the preview judges the base the account really has (its stored override on the plan base), and
  // the shared limits set on the admin page replace the plan's ceilings and totals first.
  const override = readOverride(values, advocate.account)
  const limits = withSharedLimits(read.limits, values)
  const dictationLimits = read.dictationLimits === null ? null : withSharedLimits(read.dictationLimits, values)
  const overLimits = applyOverride(limits, override)
  const overDictation = dictationLimits === null ? null : applyOverride(dictationLimits, override)
  const base = baseLimit(overLimits, overDictation, read.kind)
  // No dictation limits configured: there is no dictation limit to raise.
  if (base === null) return { ok: false, reason: 'bonus_cap_reached' }
  const bonus = readBonus(values, advocate.account, month, day)
  const current = bonus[read.kind]
  if (current + amount > base) return { ok: false, reason: 'bonus_cap_reached' }
  // The month's cap on accounts counts monthly bonuses only; a dictation bonus is swept with its day.
  if (read.kind !== 'dictationSeconds') {
    const accounts = readBonusAccounts(values, month)
    if (!accounts.includes(advocate.account) && accounts.length >= BONUS_ACCOUNTS_MAX) {
      return { ok: false, reason: 'bonus_cap_reached' }
    }
  }
  const bonusAfter: Bonus = { ...bonus, [read.kind]: current + amount }
  const counts = countsFor(values, advocate.account, month, day, limits, dictationLimits, bonusAfter)
  const totals = totalsFor(values, month, day)
  const paused = pausedFlags(values)
  // PLAN3 3b: under the allowance rule on a drafts bonus cannot lift the period's caps (giving it adds to the
  // period only, and the allowance check still sees the period's figures), so the preview runs the same check the
  // overview's drafting label runs. Only when the rule is on, a draft kind is being given and no earlier check
  // (allowed, paused, month ceiling) already answers. A damaged counting key leaves the check as not blocked.
  const decidedEarlier = !advocate.allowed || paused.drafting
    || totals.modelSpendMicroUsd >= overLimits.modelSpendCeilingMicroUsd
  let allowanceBlocked = false
  if (read.kind === 'drafts' && (overLimits.draftPeriod?.rule ?? 'off') === 'on' && !decidedEarlier) {
    const smallestDraftReserve = typeof read.smallestDraftCallMicroUsd === 'number'
      && Number.isSafeInteger(read.smallestDraftCallMicroUsd) && read.smallestDraftCallMicroUsd > 0
      ? read.smallestDraftCallMicroUsd : 1
    try {
      allowanceBlocked = draftBlockNow(values, advocate.account, overLimits, nowMs, smallestDraftReserve).blocked
    } catch {
      // A damaged counting key cannot be read; the preview keeps its other clauses and does not throw.
    }
  }
  // Decision (fix round AF2, Fable M5 / Opus M7): the preview judges only the kind being given, because the relay's
  // claims are per kind: a drafts bonus is never blocked by a spent summary-review limit and the reverse.
  const refusedByAfter = wouldRefuseKind({
    allowed: advocate.allowed, paused, counts, totals, limits: overLimits, dictationLimits: overDictation,
    allowanceBlocked,
  }, read.kind)
  const endsAt = read.kind === 'dictationSeconds' ? dayEndMs(day) : monthEndMs(month)
  return { ok: true, value: { before: base + current, after: base + current + amount, cap: base, refusedByAfter, endsAt } }
}

function readAudit(values: ReadonlyMap<string, unknown>, read: Extract<AdminRead, { view: 'audit' }>): ReadResult {
  let from: number
  if (read.cursor === undefined || read.cursor === null) {
    from = readAuditSeq(values)
  } else {
    const parsed = parseCursor(read.cursor)
    if (parsed === null) return { ok: false, reason: 'bad_request' }
    from = parsed
  }
  // The page window is the AUDIT_PAGE_ROWS newest seqs, known action or not: an unknown action is skipped, but it
  // still marks the border, so the cursor never stops early and older rows are never lost behind a short page.
  const window = auditEntries(values).filter((entry) => entry.seq <= from).slice(0, AUDIT_PAGE_ROWS)
  const rows = window.flatMap((entry) => (entry.row === null ? [] : [entry.row]))
  const last = window.length === AUDIT_PAGE_ROWS ? window[window.length - 1]?.seq ?? 0 : 0
  const next = last > 1 ? String(last - 1) : null
  return { ok: true, value: { rows, next } }
}

// ---- acts --------------------------------------------------------------------------------------------------------

const actUse = (act: AdminAct): GateUse => {
  const raw = act as unknown as { act?: unknown; change?: unknown }
  if (raw.act === 'allowStart') return raw.change === 'add' ? 'add' : 'act'
  if (raw.act === 'allowFinish' || raw.act === 'allowRepairDone') return 'read'
  return 'act'
}

const auditActionOf = (change: 'add' | 'remove'): AuditAction => change === 'add' ? 'allow-add' : 'allow-remove'
const kvStepOf = (change: 'add' | 'remove'): KvStep => change === 'add' ? 'put' : 'delete'

/** SG9: an ok answer may carry the lock token this request was granted (allowStart ok). */
function okAct(value: AdminActResponse<number | boolean>, kvStep: KvStep, writes: Map<string, unknown>,
  lockToken?: string) {
  const result = lockToken === undefined
    ? { ok: true as const, value, kvStep }
    : { ok: true as const, value, kvStep, lockToken }
  return { result, writes }
}

function applyGiveBonus(values: ReadonlyMap<string, unknown>, act: Extract<AdminAct, { act: 'giveBonus' }>,
  session: AdminSessionClaim, nowMs: number, idempotencyId: string, bodyHash: string,
  gateWrites: Map<string, unknown>) {
  const month = monthOf(nowMs)
  const day = dayOf(nowMs)
  const amount = requirePositiveAmount(act.amount)
  if (!isKind(act.kind)) throw new RangeError('bad bonus kind')
  const account = act.advocate.account
  // Fix round AF-3: the bonus cap is measured against the base the account really has (its stored override).
  const override = readOverride(values, account)
  const base = baseLimit(
    applyOverride(act.limits, override),
    act.dictationLimits === null ? null : applyOverride(act.dictationLimits, override),
    act.kind,
  )
  if (base === null) return refused('bonus_cap_reached')
  const bonus = readBonus(values, account, month, day)
  const current = bonus[act.kind]
  // A bonus only adds, never above one month's worth (one day's for dictation) of the base limit.
  if (current + amount > base) return refused('bonus_cap_reached')
  const monthKind = act.kind !== 'dictationSeconds'
  const accounts = monthKind ? readBonusAccounts(values, month) : []
  if (monthKind && !accounts.includes(account) && accounts.length >= BONUS_ACCOUNTS_MAX) {
    return refused('bonus_cap_reached')
  }
  const before = base + current
  const after = before + amount
  const writes = new Map(gateWrites)
  if (monthKind) {
    writes.set(bonusKey(month, account), {
      drafts: bonus.drafts,
      summaryReview: bonus.summaryReview,
      ikMicroUsd: bonus.ikMicroUsd,
      [act.kind]: current + amount,
    })
    if (!accounts.includes(account)) writes.set(bonusAccountsKey(month), [...accounts, account])
  } else {
    writes.set(dictationBonusKey(day, account), current + amount)
  }
  // PLAN3 3b (C9): extra drafting drafts join the current period.
  if (act.kind === 'drafts') {
    try {
      const current = readPeriod(values, account)
      // Only a period with a draft limit gains drafts: 0 stays "no limit" of that kind.
      if (current !== null && current.endedMs === null && current.plan.drafts > 0) {
        writes.set(periodKey(account), {
          ...current, plan: { ...current.plan, drafts: current.plan.drafts + amount },
        })
      }
    } catch {
      // A damaged period is left alone: giving a bonus never fails on the counting key.
    }
  }
  const auditWrites = appendAudit(values, {
    atMs: nowMs, by: session.email, action: 'give-bonus', outcome: 'applied',
    email: act.advocate.email, service: null, kind: act.kind, amount, paused: null,
  })
  for (const [key, value] of auditWrites.writes) writes.set(key, value)
  const response: AdminActResponse<number> = { result: 'applied', before, after }
  writes.set(adminDoneKey(idempotencyId), { response, kvStep: null, outcome: 'applied', atMs: nowMs, bodyHash })
  return okAct(response, null, writes)
}

function applyPause(values: ReadonlyMap<string, unknown>, act: Extract<AdminAct, { act: 'pause' }>,
  session: AdminSessionClaim, nowMs: number, idempotencyId: string, bodyHash: string,
  gateWrites: Map<string, unknown>) {
  if (!isService(act.service)) throw new RangeError('bad service')
  if (typeof act.paused !== 'boolean') throw new RangeError('bad paused flag')
  const flags = pausedFlags(values)
  const before = flags[act.service]
  const after = act.paused
  const writes = new Map(gateWrites)
  writes.set(PAUSE_KEY, { drafting: flags.drafting, ik: flags.ik, dictation: flags.dictation, [act.service]: after })
  // T2: a single pause switch deletes the remembered "as they stood before Pause all AI" value in its own step:
  // the manual choice wins, so "Resume as before" can no longer put the old mix back.
  writes.set(PAUSE_BEFORE_KEY, null)
  const auditWrites = appendAudit(values, {
    atMs: nowMs, by: session.email, action: 'pause', outcome: 'applied',
    email: null, service: act.service, kind: null, amount: null, paused: after,
  })
  for (const [key, value] of auditWrites.writes) writes.set(key, value)
  const response: AdminActResponse<boolean> = { result: 'applied', before, after }
  writes.set(adminDoneKey(idempotencyId), { response, kvStep: null, outcome: 'applied', atMs: nowMs, bodyHash })
  return okAct(response, null, writes)
}

/**
 * FIX3B (1) and S-LOW (1): true when a NEW add is for an address the ledger knows is not on the allow list, so its
 * left-over note is deleted. The address is off the list when the latest completed change is a removal, or when
 * the email's (stale) in-flight lock still names a removal whose done record started and never finished AND whose
 * seq is newer than the latest completed change's seq: an older unfinished removal is superseded by a newer
 * completed add, so the address is still allowed and keeps its note. A repeat of the same add never reaches
 * applyAllowStart, so a repeat never deletes a note.
 */
function addDropsLeftOverNote(values: ReadonlyMap<string, unknown>, email: string): boolean {
  const latest = findLatestAllowChange(values, email)
  if (latest?.change === 'remove') return true
  const lock = findAllowBusy(values, email)
  if (lock === null) return false
  const done = findDone(values, lock.idempotencyId)
  if (done === null || done.outcome !== 'started' || done.kvStep !== 'delete') return false
  return doneSeq(done as { seq?: unknown }) > (latest === null ? 0 : latest.seq)
}

function applyAllowStart(values: ReadonlyMap<string, unknown>, act: Extract<AdminAct, { act: 'allowStart' }>,
  session: AdminSessionClaim, nowMs: number, idempotencyId: string, bodyHash: string,
  gateWrites: Map<string, unknown>) {
  if (act.change !== 'add' && act.change !== 'remove') throw new RangeError('bad change')
  const before = act.change === 'remove'
  const after = act.change === 'add'
  const kvStep = kvStepOf(act.change)
  const writes = new Map(gateWrites)
  // SG6: every first allowStart takes the next per-email order number; the change carries it in its done record.
  const seq = readCounter(values, adminAllowSeqKey(act.email)) + 1
  if (!Number.isSafeInteger(seq)) throw unreadable(adminAllowSeqKey(act.email))
  writes.set(adminAllowSeqKey(act.email), seq)
  // SG7/SG9: the change takes the email's in-flight lock, granted with this request's own random token. allowFinish
  // of this holder (ok or kv_failed) releases it only while the token it carries matches.
  const token = newLockToken()
  writes.set(adminAllowBusyKey(act.email), lockRecord(idempotencyId, seq, nowMs, token))
  // T2 / FIX3B (1): adding an advocate who was removed earlier must not bring a left-over note back. The note is
  // deleted in this same step only when the address was not on the allow list before this add (the latest
  // completed change is a removal, or a newer removal started and never finished); an address still allowed keeps
  // its note.
  if (act.change === 'add' && addDropsLeftOverNote(values, act.email)) {
    writes.set(noteKey(act.email), null)
  }
  // The DO audits the start; the route then writes or deletes KV `allow:<email>` and calls allowFinish.
  const auditWrites = appendAudit(values, {
    atMs: nowMs, by: session.email, action: auditActionOf(act.change), outcome: 'started',
    email: act.email, service: null, kind: null, amount: null, paused: null,
  })
  for (const [key, value] of auditWrites.writes) writes.set(key, value)
  const response: AdminActResponse<boolean> = { result: 'applied', before, after }
  const doneRecord: Record<string, unknown> = { response, kvStep, outcome: 'started', atMs: nowMs, bodyHash, seq }
  // LW-1 N3: a remove carries its account in the done record; allowFinish clears the override then, and only
  // on outcome ok, so a remove that ends kv_failed leaves the advocate's override in place.
  if (act.change === 'remove' && act.account !== null) doneRecord.account = act.account
  writes.set(adminDoneKey(idempotencyId), doneRecord)
  return okAct(response, kvStep, writes, token)
}

/** LW-1 N3: the account a remove's done record carries (written at allowStart); null when absent. */
function doneRemoveAccount(raw: unknown, key: string): string | null {
  if (!isRecord(raw)) return null
  const account = raw.account
  if (account === undefined || account === null) return null
  if (typeof account !== 'string' || account.length === 0) throw unreadable(key)
  return account
}

function applyAllowFinish(values: ReadonlyMap<string, unknown>, act: Extract<AdminAct, { act: 'allowFinish' }>,
  session: AdminSessionClaim, nowMs: number, idempotencyId: string, gateWrites: Map<string, unknown>) {
  if (act.change !== 'add' && act.change !== 'remove') throw new RangeError('bad change')
  if (act.outcome !== 'ok' && act.outcome !== 'kv_failed') throw new RangeError('bad outcome')
  const done = findDone(values, idempotencyId)
  if (done === null) return refused('bad_request')
  const ownSeq = doneSeq(done as { seq?: unknown })
  const response = done.response
  if (done.outcome === 'ok') {
    // Already finished: a repeat of the finish answers what the first one did (no write, no lock needed).
    return okAct({ ...response, result: 'repeat' }, null, new Map(gateWrites))
  }
  // SG9: the lock belongs to one request. A finish whose token is not the lock's token (absent, replaced after a
  // stale takeover, or released) gets busy and writes nothing: no done change, no audit row, no latest, no lock.
  const lock = findAllowBusy(values, act.email)
  const token = carriedToken(act)
  if (lock === null || token === null || lock.token !== token) return refused('busy')
  const latest = supersedingChange(values, act.email, ownSeq)
  // SG8/SG9: the repair holds the lock, so it is refused busy while another fresh request holds it; this request
  // keeps its own lock and token for the repair.
  if (latest !== null) return conflictWithLock(values, act.email, idempotencyId, ownSeq, latest, nowMs, token)
  const kvStep: KvStep = act.outcome === 'ok' ? null : (done.kvStep ?? kvStepOf(act.change))
  const writes = new Map(gateWrites)
  const doneKey = adminDoneKey(idempotencyId)
  const account = act.change === 'remove' ? doneRemoveAccount(values.get(doneKey), doneKey) : null
  const auditWrites = appendAudit(values, {
    atMs: nowMs, by: session.email, action: auditActionOf(act.change), outcome: act.outcome,
    email: act.email, service: null, kind: null, amount: null, paused: null,
  })
  for (const [key, value] of auditWrites.writes) writes.set(key, value)
  const nextDone: Record<string, unknown> = { ...done, outcome: act.outcome, kvStep, atMs: nowMs }
  if (account !== null) nextDone.account = account
  writes.set(doneKey, nextDone)
  // The change is completed: this email's latest completed change is now this one, superseding any older KV step.
  if (act.outcome === 'ok') {
    writes.set(adminAllowLatestKey(act.email), { idempotencyId, change: act.change, atMs: nowMs, seq: ownSeq })
  }
  // LW-1 N3 (Opus L1): removing an advocate clears their override and frees its slot only when the remove ends ok,
  // in the same transaction as its ok audit row, so a remove that ends kv_failed leaves the override in place.
  if (act.outcome === 'ok' && account !== null) {
    const accounts = readOverrideAccounts(values)
    if (accounts.includes(account)) writes.set(OVERRIDE_ACCOUNTS, accounts.filter((one) => one !== account))
    if (values.has(overrideKey(account))) writes.set(overrideKey(account), null)
    // PLAN3 3b (C9): access removed -> the current record STAYS under period:<account> ended 'removed' (no
    // history row yet, so a late settle still finds it and the page shows it as ended); the next claim after a
    // re-add moves it to history n and starts n + 1. advPlan and paperCost stay.
    try {
      const current = readPeriod(values, account)
      if (current !== null && current.endedMs === null) {
        writes.set(periodKey(account), { ...current, endedMs: nowMs, endedBy: 'removed' })
      }
    } catch {
      // A damaged period is left alone: removing access is never blocked by the counting key.
    }
  }
  // T2: removing an advocate deletes their note only when the remove ends ok, in the same transaction as its ok
  // audit row; a remove that ends kv_failed leaves the note in place (the admin may retry it).
  if (act.outcome === 'ok' && act.change === 'remove' && values.has(noteKey(act.email))) {
    writes.set(noteKey(act.email), null)
  }
  // Removing access closes an open request for more in the same step.
  if (act.outcome === 'ok' && act.change === 'remove' && account !== null && account.length > 0) {
    try {
      const closed = closeMoreRequest(values, account)
      if (closed.ok) {
        for (const [key, value] of closed.writes) writes.set(key, value)
      }
    } catch (error) {
      const key = moreReqKey(account)
      if (!(error instanceof Error) || error.message !== unreadable(key).message) throw error
      writes.set(key, null)
    }
  }
  // SG7/SG9: allowFinish (ok or kv_failed) of the lock's own request releases the email's in-flight lock.
  writes.set(adminAllowBusyKey(act.email), null)
  return okAct({ ...response, result: 'applied' }, kvStep, writes)
}

/**
 * SG8/SG9: releases the email's in-flight lock after a repair (conflict with latest) only when the token the
 * request carries is the lock's own token; a request whose token does not match gets busy and writes nothing. An
 * allowed release writes nothing else (no audit row, no done change, no latest, no KV). A lost release leaves the
 * lock to go stale after ALLOW_BUSY_MS.
 */
function applyAllowRepairDone(values: ReadonlyMap<string, unknown>, act: AllowRepairDoneAct, idempotencyId: string,
  done: NonNullable<ReturnType<typeof findDone>>, gateWrites: Map<string, unknown>) {
  const lock = findAllowBusy(values, act.email)
  const token = carriedToken(act as unknown as AdminAct)
  if (lock === null || token === null || lock.token !== token) return refused('busy')
  const writes = new Map(gateWrites)
  writes.set(adminAllowBusyKey(act.email), null)
  return okAct({ ...done.response, result: 'repeat' }, null, writes)
}

function applyAct(values: ReadonlyMap<string, unknown>, op: Extract<AdminOp, { op: 'adminAct' }>) {
  const act = op.act
  if (typeof op.bodyHash !== 'string' || op.bodyHash.length === 0) {
    throw new RangeError('bodyHash must be a non-empty string')
  }
  // 1. The session check (and the first-use bind and owner pin).
  const gate = gateCheck(values, { session: op.session, nowMs: op.nowMs })
  if (!gate.result.ok) return refused(gate.result.reason)
  // 2. The done lookup right after the session check and BEFORE the rate counters (fix round AF2, Opus M6 / Fable L2):
  //    a repeat never counts a rate slot and never answers 429. A repeat with another body hash is bad_request and
  //    writes nothing (Fable M3).
  //    Fix round AF-3 (Opus L3 / DeepSeek LOW 2): a done record of the later family (set-override, announce) is
  //    refused bad_request here, never read as a v1 repeat and never thrown on (which would answer 503).
  if (isLaterDoneRecord(values.get(adminDoneKey(op.idempotencyId)))) return refused('bad_request')
  const done = findDone(values, op.idempotencyId)
  const repairDone = asRepairDone(act)
  if (repairDone !== null) {
    if (done === null) return refused('bad_request')
    if (done.bodyHash !== DONE_BODY_HASH_UNKNOWN && done.bodyHash !== op.bodyHash) return refused('bad_request')
    return stampPinned(
      applyAllowRepairDone(values, repairDone, op.idempotencyId, done, gate.writes),
      gate.writes, op.session.email,
    )
  }
  if (act.act === 'allowFinish') {
    if (done === null) return refused('bad_request')
    if (done.bodyHash !== DONE_BODY_HASH_UNKNOWN && done.bodyHash !== op.bodyHash) return refused('bad_request')
    return stampPinned(
      applyAllowFinish(values, act, op.session, op.nowMs, op.idempotencyId, gate.writes),
      gate.writes, op.session.email,
    )
  }
  if (done !== null) {
    if (done.bodyHash !== DONE_BODY_HASH_UNKNOWN && done.bodyHash !== op.bodyHash) return refused('bad_request')
    // A retry of an older allow-list change whose KV step is still outstanding is superseded by a later completed
    // change for the same email: conflict, nothing written (SOLC PR 46 MEDIUM). SG8: the conflict takes the email's
    // lock under this request's own id (or is refused busy while another fresh change holds it) so the route's
    // repair write runs under the lock.
    if (act.act === 'allowStart' && done.outcome !== 'ok') {
      const ownSeq = doneSeq(done as { seq?: unknown })
      const latest = supersedingChange(values, act.email, ownSeq)
      if (latest !== null) {
        // SG9: a retry carries no token; a repair lock is granted only when the lock is free or stale.
        return stampPinned(
          conflictWithLock(values, act.email, op.idempotencyId, ownSeq, latest, op.nowMs, null),
          gate.writes, op.session.email,
        )
      }
      // SG7/SG9: the retry of an unfinished change runs under the email's in-flight lock so no other request's KV
      // step can race its outstanding one. The lock belongs to one request: any fresh lock, even one held under this
      // same idempotencyId by another copy, is refused busy. A retry that finds the lock free or stale takes it
      // with a new random token and returns that token to its route.
      const lock = findAllowBusy(values, act.email)
      if (lockFresh(lock, op.nowMs)) return refused('busy')
      const writes = new Map(gate.writes)
      const token = newLockToken()
      writes.set(adminAllowBusyKey(act.email), lockRecord(op.idempotencyId, ownSeq >= 1 ? ownSeq : 1, op.nowMs, token))
      return stampPinned(
        okAct({ ...done.response, result: 'repeat' }, done.kvStep, writes, token),
        gate.writes, op.session.email,
      )
    }
    const kvStep: KvStep = done.outcome === 'ok' ? null : done.kvStep
    return stampPinned(
      okAct({ ...done.response, result: 'repeat' }, kvStep, new Map(gate.writes)),
      gate.writes, op.session.email,
    )
  }
  // SG7/SG9: a first allowStart for an email whose in-flight lock any request holds (younger than ALLOW_BUSY_MS) is
  // refused busy before any write or counter: nothing stored, nothing audited, no order number.
  if (act.act === 'allowStart' && lockFresh(findAllowBusy(values, act.email), op.nowMs)) return refused('busy')
  // 3. The rate counters, only for a first call.
  const rate = rateCheck(values, { sub: op.session.sub, nowMs: op.nowMs, use: actUse(act) })
  if (!rate.result.ok) return refused(rate.result.reason)
  const gateWrites = new Map(gate.writes)
  for (const [key, value] of rate.writes) gateWrites.set(key, value)
  const args = [op.session, op.nowMs, op.idempotencyId, op.bodyHash, gateWrites] as const
  if (act.act === 'giveBonus') return stampPinned(applyGiveBonus(values, act, ...args), gate.writes, op.session.email)
  if (act.act === 'pause') return stampPinned(applyPause(values, act, ...args), gate.writes, op.session.email)
  return stampPinned(applyAllowStart(values, act, ...args), gate.writes, op.session.email)
}

// ---- the op table ------------------------------------------------------------------------------------------------

function apply(values: ReadonlyMap<string, unknown>, op: AdminOp): { result: unknown; writes: Map<string, unknown> } {
  if (op.op === 'adminSignOut') {
    // Decision (fix round AF2, Opus L2 / Fable L1): sign-out marks the bound nonce record ended inside the DO, so a
    // token copied before Sign out is refused (no_session, 404) at once instead of living until its exp.
    const gate = gateCheck(values, { session: op.session, nowMs: op.nowMs })
    if (!gate.result.ok) return refused(gate.result.reason)
    const writes = new Map(gate.writes)
    writes.set(adminNonceKey(op.session.nonceHash), {
      issuedAtMs: op.session.issuedAtMs, sub: op.session.sub, tokenHash: op.session.tokenHash,
      expMs: op.session.expMs, ended: true,
    })
    return stampPinned({ result: { ok: true as const }, writes }, gate.writes, op.session.email)
  }
  if (op.op === 'getBonus') {
    return { result: readBonus(values, op.account, op.month, op.day), writes: new Map() }
  }
  if (op.op === 'removeAccess') {
    // Every session and the stored grant go in one step; the grant is never read to remove it.
    const writes = new Map<string, unknown>()
    writes.set(sessionKey(op.account), null)
    writes.set(grantKey(op.account), null)
    return { result: null, writes }
  }
  if (op.op === 'adminRead') {
    const month = monthOf(op.nowMs)
    const day = dayOf(op.nowMs)
    const gate = gateCheck(values, { session: op.session, nowMs: op.nowMs })
    if (!gate.result.ok) return refused(gate.result.reason)
    const read = op.read
    if (read.view === 'overview') {
      return stampPinned(
        { result: { ok: true, value: readOverview(values, read, month, day, op.nowMs) }, writes: gate.writes },
        gate.writes, op.session.email,
      )
    }
    if (read.view === 'preview') {
      const result = readPreview(values, read, month, day, op.nowMs)
      return stampPinned({ result, writes: result.ok ? gate.writes : new Map() }, gate.writes, op.session.email)
    }
    const latestView = asAllowLatestRead(read)
    if (latestView !== null) {
      const result = readAllowLatest(values, latestView)
      return stampPinned({ result, writes: gate.writes }, gate.writes, op.session.email)
    }
    const result = readAudit(values, read)
    return stampPinned({ result, writes: result.ok ? gate.writes : new Map() }, gate.writes, op.session.email)
  }
  return applyAct(values, op)
}

export const applyAdminOp: ApplyAdminOp = apply as unknown as ApplyAdminOp

// ---- the keys each op reads --------------------------------------------------------------------------------------

const dedupe = (keys: string[]): string[] => [...new Set(keys)]

function sessionKeys(session: AdminSessionClaim): string[] {
  const keys = [adminNonceKey(session.nonceHash)]
  if (session.pinSub) keys.push(adminOwnerKey(session.email))
  return keys
}

function gateKeys(session: AdminSessionClaim, nowMs: number, use: GateUse): string[] {
  const keys = sessionKeys(session)
  if (use === 'act' || use === 'add') keys.push(adminRateKey(session.sub, hourOf(nowMs)))
  if (use === 'add') keys.push(adminAddsKey(session.sub, dayOf(nowMs)))
  return keys
}

const totalsKeys = (month: MonthKey, day: string): string[] =>
  [spendKey(month), ikSpendKey(month), ikAccountsKey(month), dictationTotalKey(day), PAUSE_KEY, SHARED_LIMITS_KEY]

const advocateKeys = (account: string, month: MonthKey, day: string): string[] =>
  [usageKey(account, month), bonusKey(month, account), dictationBonusKey(day, account), dictationAccountKey(day, account),
    overrideKey(account)]

/** True when the allowance check of this read will look at the period, advPlan and throttle keys of the account:
 *  the rule is on, the advocate is allowed, drafting is not paused and the month's spend has not reached its
 *  ceiling. The order is the one a claim decides in (refusal.ts), so a key is never read for a row already decided
 *  by an earlier answer. A damaged first-pass value leaves the keys in, so the row reports them unreadable. */
function allowanceKeysNeeded(read: { limits: Limits }, first: ReadonlyMap<string, unknown>, month: MonthKey,
  account: AccountId, allowed: boolean): boolean {
  if (!allowed || (read.limits.draftPeriod?.rule ?? 'off') !== 'on') return false
  let paused: PauseFlags
  try {
    paused = pausedFlags(first)
  } catch {
    return true
  }
  if (paused.drafting) return false
  let limits: Limits
  let total: number
  try {
    limits = withSharedLimits(read.limits, first)
    total = readSpend(first, month)
  } catch {
    return true
  }
  if (total >= limits.modelSpendCeilingMicroUsd) return false
  return account !== ''
}

export const adminKeys: AdminKeys = (op, first) => {
  if (op.op === 'adminSignOut') return sessionKeys(op.session)
  if (op.op === 'getBonus') return [bonusKey(op.month, op.account), dictationBonusKey(op.day, op.account)]
  if (op.op === 'removeAccess') return [sessionKey(op.account), grantKey(op.account)]
  if (op.op === 'adminRead') {
    const month = monthOf(op.nowMs)
    const day = dayOf(op.nowMs)
    const keys = gateKeys(op.session, op.nowMs, 'read')
    const read = op.read
    if (read.view === 'overview') {
      keys.push(...totalsKeys(month, day), AUDIT_SEQ, PAUSE_BEFORE_KEY)
      for (const advocate of read.advocates) {
        keys.push(noteKey(advocate.email))
        if (advocate.account !== null) {
          keys.push(...advocateKeys(advocate.account, month, day))
        }
      }
      // A second pass, once auditSeq is known: the last rows may sit in any of the kept months. The drafting
      // allowance keys are read in this pass only, and only for an advocate whose drafting label is not already
      // decided by an earlier check (not allowed, paused, the month's spend ceiling), in the order a claim checks.
      if (first !== undefined) {
        keys.push(...auditCandidateKeys(op.nowMs, readAuditSeq(first), OVERVIEW_AUDIT_ROWS))
        for (const advocate of read.advocates) {
          if (advocate.account === null) continue
          if (!allowanceKeysNeeded(read, first, month, advocate.account, advocate.allowed)) continue
          keys.push(periodKey(advocate.account), advPlanKey(advocate.account), throttleKey(advocate.account))
        }
      }
      return dedupe(keys)
    }
    if (read.view === 'preview') {
      keys.push(...totalsKeys(month, day), bonusAccountsKey(month))
      if (read.advocate.account !== null) {
        keys.push(...advocateKeys(read.advocate.account, month, day))
      }
      // The drafting-allowance keys of a drafts preview under the rule on: second pass only, and only when no earlier
      // check (not allowed, paused, the month's spend ceiling) already answers the preview.
      if (first !== undefined && read.kind === 'drafts' && read.advocate.account !== null) {
        if (allowanceKeysNeeded(read, first, month, read.advocate.account, read.advocate.allowed)) {
          keys.push(periodKey(read.advocate.account), advPlanKey(read.advocate.account),
            throttleKey(read.advocate.account))
        }
      }
      return dedupe(keys)
    }
    const latestView = asAllowLatestRead(read)
    if (latestView !== null) {
      keys.push(adminAllowLatestKey(latestView.email))
      return dedupe(keys)
    }
    keys.push(AUDIT_SEQ)
    if (first !== undefined) {
      const from = read.cursor === undefined || read.cursor === null
        ? readAuditSeq(first)
        : (parseCursor(read.cursor) ?? readAuditSeq(first))
      keys.push(...auditCandidateKeys(op.nowMs, from, AUDIT_PAGE_ROWS))
    }
    return dedupe(keys)
  }
  const month = monthOf(op.nowMs)
  const day = dayOf(op.nowMs)
  const act = op.act
  const keys = gateKeys(op.session, op.nowMs, actUse(act))
  // Decision (fix round AF2, DeepSeek H1): the act reads auditSeq so appendAudit numbers a NEW row under the DO
  // instead of writing seq 1 over the month's earlier row.
  keys.push(adminDoneKey(op.idempotencyId), AUDIT_SEQ)
  if (act.act === 'giveBonus') {
    keys.push(bonusKey(month, act.advocate.account), dictationBonusKey(day, act.advocate.account), bonusAccountsKey(month),
      overrideKey(act.advocate.account))
    if (act.kind === 'drafts') keys.push(periodKey(act.advocate.account))
  }
  if (act.act === 'pause') keys.push(PAUSE_KEY)
  const repairDone = asRepairDone(act)
  if (repairDone !== null) {
    keys.push(adminAllowBusyKey(repairDone.email))
    return dedupe(keys)
  }
  if (act.act === 'allowStart' || act.act === 'allowFinish') {
    keys.push(adminAllowLatestKey(act.email), adminAllowBusyKey(act.email))
  }
  // T2: a remove that ends ok deletes the advocate's note (advocateNote:<email>, keyed by the act's own email).
  if (act.act === 'allowFinish' && act.change === 'remove') keys.push(noteKey(act.email))
  // T2: an add deletes a left-over note when the address was not on the allow list, so the add reads the note.
  if (act.act === 'allowStart' && act.change === 'add') keys.push(noteKey(act.email))
  // FIX3B (1): the add also judges a removal that started and never finished, named by the stale lock read in the
  // first pass, so a second pass reads that removal's done record.
  if (act.act === 'allowStart' && act.change === 'add' && first !== undefined) {
    const lock = first.get(adminAllowBusyKey(act.email))
    if (isRecord(lock) && typeof lock.idempotencyId === 'string' && lock.idempotencyId.length > 0
      && !lock.idempotencyId.includes(':')) {
      keys.push(adminDoneKey(lock.idempotencyId))
    }
  }
  if (act.act === 'allowStart') keys.push(adminAllowSeqKey(act.email))
  // LW-1 N3: a remove's override clear runs at allowFinish ok. The account is in the done record read in the
  // first pass, so the second pass names the override keys of that account.
  if (act.act === 'allowFinish' && act.change === 'remove' && first !== undefined) {
    const raw = first.get(adminDoneKey(op.idempotencyId))
    if (isRecord(raw) && typeof raw.account === 'string' && raw.account.length > 0) {
      keys.push(overrideKey(raw.account), OVERRIDE_ACCOUNTS, periodKey(raw.account), moreReqKey(raw.account))
    }
  }
  return dedupe(keys)
}