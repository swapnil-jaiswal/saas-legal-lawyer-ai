// Admin page LATER items, piece AL-3: the new ops of the one ledger object (refusal and error reads, set-override and
// announce acts, the router's tally, /v1/me's getMeAdmin). Reuses v1's gate, rate check and done lookup shape
// (ledgerAdminGate.ts) and AL-1/AL-2's pure readers, and keeps every change with its audit row in one writes map so
// the Durable Object stores them in one transaction.
//
// Contract note (worked around here, in this file only): v1's appendAudit/cleanRow accepts only the four v1 actions
// with their own field shapes, and v1's findDone accepts only boolean or amount before/after; the two new audit
// actions ('set-override', 'announce') and their object/string answers cannot pass either check without editing
// ledgerAdminGate.ts beyond its ACTIONS list. So this file appends the new audit rows in the exact stored shape
// appendAudit writes (same auditSeq, audit:<month>:<seq> key and fields) and reads its own done records, while
// ledgerAdmin's reader accepts the rows once its ACTIONS list names the two actions.
import type { MonthKey } from '@arzi/core/types'
import type { AdminActResponse, PauseFlags } from '@arzi/core/apiAdmin'
import { isLimitKind } from '@arzi/core/limits'
import type { MoreRequestRow, MoreRequestsResponse, PeriodHistoryResponse } from '@arzi/core/limits'
import { PERIOD_HISTORY_MAX } from '@arzi/core/period'
import type { PeriodPlan, PeriodView } from '@arzi/core/period'
import {
  OVERRIDE_ACCOUNTS_MAX,
  OVERRIDE_FIELDS,
  OVERRIDE_MAX_FACTOR,
  announcementUntilAllowed,
  type AdminErrorsResponse,
  type AdminRefusalsResponse,
  type AdvocateNote,
  type LimitOverride,
  type OverrideField,
  type PapersSwitch,
} from '@arzi/core/apiAdminLater'
import { announcementId } from '@arzi/core/announcement'
import type { SharedLimitState } from '@arzi/core/apiAdminLimits'
import { monthKey } from '@arzi/core/quota'
import { isAmount, unreadable } from './ledger'
import { PAUSE_KEY, bonusKey, dictationBonusKey, readBonus } from './ledgerBonus'
import { readSpend, spendReadKeys } from './ledgerAdminSpend'
import { fnSpendKey, readFnSpend } from './ledgerFunctionSpend'
import {
  DONE_BODY_HASH_UNKNOWN,
  adminAllowBusyKey,
  adminAllowLatestKey,
  adminDoneKey,
  adminHourOf,
  adminNonceKey,
  adminOwnerKey,
  adminRateKey,
  auditKey,
  gateCheck,
  rateCheck,
  AUDIT_SEQ,
} from './ledgerAdminGate'
import { applySetSharedLimit, appendLaterAudit, sharedLimitActKeys } from './ledgerAdminLimits'
import {
  MODELS_RECORD_KEY, MODELS_TESTS_KEY, MODELS_TEST_SPEND_KEY, applyBackModelGroup, applyRecordModelTest,
  applyRecordModelTestSpend, applySetModelGroup, applySwitchModelGroup, modelSwitchActKeys, modelsRecordActKeys,
  readModelTestSpend, readModelsRecord,
} from './ledgerModelsRecord'
import { MODELS_LIST_KEY, applyModelsListStep, readModelsListStored } from './ledgerModelsList'
import { parseModelTestPassesText } from './modelSwitchRules'
import { PAUSE_BEFORE_KEY, applyPauseAll } from './ledgerAdminPauseAll'
import { applySetNote, noteKey } from './ledgerAdminNote'
import { applySetPapers, papersActKeys, papersOnKey, readPapersOn } from './ledgerAdminPapers'
import { advPlanKey } from './ledgerAdvPlan'
import { throttleKey, resetCounterWrites } from './ledgerCaps'
import { periodHistKey, periodKey } from './ledgerPeriod'
import {
  applyRenew, applySetAdvocatePlan, closeMoreRequest, moreReqKey, readPeriodHistory, renewKeys,
} from './ledgerAdminPeriod'
import { OVERRIDE_ACCOUNTS, checkOverride, overrideKey, readOverride, readOverrideAccounts } from './ledgerOverride'
import { parseMoreReqRecord } from './ledgerMoreReq'
import { SHARED_LIMITS_KEY, readSharedLimits } from './ledgerShared'
import { applyTally, errorDayKeys, readErrorDays, readRefusalDays, refusalDayKeys, tallyKeys } from './admin/tally'
import type { FnSpendRow } from './ledgerFunctionSpend'
import type { AdminRefused, AdminSessionClaim, Bonus, KvStep } from './signaturesAdmin'
import type {
  AdminLaterAct,
  AdminLaterKeys,
  AdminLaterOp,
  AdminLaterResults,
  ApplyAdminLaterOp,
  CreateAdminLaterLedger,
  ModelGroupChoiceState,
  ModelTestStoredState,
  ModelsRead,
  TallyEvent,
} from './signaturesAdminLater'

export const ANNOUNCEMENT_KEY = 'admin:announcement'

/** The one ledger instance, the same as ledgerDo.ts (kept local: ledgerDo.ts imports this file). */
const LEDGER_OBJECT_NAME = 'usage-ledger'
const LEDGER_URL = 'https://ledger.invalid/'
const OVERRIDES: readonly OverrideField[] = OVERRIDE_FIELDS

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const OUTCOMES = ['applied', 'started', 'ok', 'kv_failed'] as const

// ---- stored announcement ----------------------------------------------------------------------------------------

interface Announcement { id: string; text: string; until?: number }

/** Reads `admin:announcement`. Missing: null. Unreadable: throws. An old stored value without `until` reads as an
 *  announcement with no end date (shown until removed). Pure. */
function readAnnouncement(values: ReadonlyMap<string, unknown>): Announcement | null {
  const raw = values.get(ANNOUNCEMENT_KEY)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(ANNOUNCEMENT_KEY)
  const { id, text, until } = raw
  if (typeof id !== 'string' || id.length === 0 || typeof text !== 'string' || text.length === 0) {
    throw unreadable(ANNOUNCEMENT_KEY)
  }
  if (until === undefined) return { id, text }
  if (!isAmount(until) || until === 0) throw unreadable(ANNOUNCEMENT_KEY)
  return { id, text, until }
}

/** The stored announcement as the admin editor opens it: text and, when set, the end instant (epoch ms). */
function storedAnnouncement(values: ReadonlyMap<string, unknown>): { text: string; until?: number } | null {
  const stored = readAnnouncement(values)
  if (stored === null) return null
  return stored.until === undefined ? { text: stored.text } : { text: stored.text, until: stored.until }
}

// ---- overrideAccounts: the accounts that hold an override --------------------------------------------------------

// readOverrideAccounts lives in ledgerOverride.ts (shared with ledgerAdmin's allow-remove clear).

// ---- the done record of the two new acts --------------------------------------------------------------------------

/** The acts whose done records carry `op`, so a record of the other family (v1) or of another later act is
 *  never read as this act's first answer (fix round AF-3, Opus L3 / DeepSeek LOW 2). */
type LaterActName = 'setOverride' | 'announce' | 'setSharedLimit' | 'pauseAll' | 'setNote'
  | 'recordModelTestSpend'
  | 'renewPeriod' | 'setAdvocatePlan' | 'closeRequest' | 'resetCounter' | 'setPapers' | 'setModelGroup'
  | 'recordModelTest' | 'switchModelGroup' | 'backModelGroup'
const LATER_ACT_NAMES: readonly LaterActName[] = [
  'setOverride', 'announce', 'setSharedLimit', 'pauseAll', 'setNote', 'recordModelTestSpend',
  'renewPeriod', 'setAdvocatePlan', 'closeRequest', 'resetCounter', 'setPapers', 'setModelGroup',
  'recordModelTest', 'switchModelGroup', 'backModelGroup',
]
/** What `adminDone:<idempotencyId>` holds for these acts: same fields as v1's done record, plus the act name; the
 *  before/after are the stored override (object), the text (string), the shared limit state ({value, stored}) or the
 *  pause flags (object) or the empty note ({ text: '' }): the note's own text is never kept in a done record. */
type LaterDoneValue = LimitOverride | string | SharedLimitState | PauseFlags | AdvocateNote
  | PeriodView | Partial<PeriodPlan> | PapersSwitch | number | ModelGroupChoiceState | ModelTestStoredState | null
interface LaterDone {
  op: LaterActName
  response: AdminActResponse<LaterDoneValue>
  kvStep: KvStep
  outcome: 'applied'
  atMs: number
  bodyHash: string
}

function requireIdempotencyId(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.includes(':')) {
    throw new RangeError('idempotencyId must be a non-empty string without a colon')
  }
  return value
}

function findLaterDone(values: ReadonlyMap<string, unknown>, idempotencyId: string, expected: LaterActName): LaterDone | null {
  const id = requireIdempotencyId(idempotencyId)
  const key = adminDoneKey(id)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const { op, response, kvStep, outcome, atMs, bodyHash } = raw
  if (typeof op !== 'string' || !(LATER_ACT_NAMES as readonly string[]).includes(op)) {
    throw unreadable(key)
  }
  if (op !== expected) throw unreadable(key)
  if (atMs !== undefined && !isAmount(atMs)) throw unreadable(key)
  if (bodyHash !== undefined && (typeof bodyHash !== 'string' || bodyHash.length === 0)) throw unreadable(key)
  if (kvStep !== 'put' && kvStep !== 'delete' && kvStep !== null) throw unreadable(key)
  if (typeof outcome !== 'string' || !(OUTCOMES as readonly string[]).includes(outcome)) throw unreadable(key)
  if (!isRecord(response)) throw unreadable(key)
  if (response.result !== 'applied' && response.result !== 'repeat') throw unreadable(key)
  const { before, after } = response
  const bothStrings = typeof before === 'string' && typeof after === 'string'
  const bothRecords = isRecord(before) && isRecord(after)
  const requestState = (value: unknown): boolean => value === null || value === 'open' || value === 'done'
  let shapeOk: boolean
  if (op === 'announce') shapeOk = bothStrings
  else if (op === 'closeRequest') shapeOk = requestState(before) && requestState(after)
  else if (op === 'resetCounter' || op === 'recordModelTestSpend') shapeOk = isAmount(before) && isAmount(after)
  else if (op === 'renewPeriod') shapeOk = (before === null || isRecord(before)) && isRecord(after)
  else shapeOk = bothRecords
  if (!shapeOk) throw unreadable(key)
  return {
    op,
    response: { result: response.result, before, after } as AdminActResponse<LaterDoneValue>,
    kvStep: kvStep as KvStep,
    outcome: outcome as 'applied',
    atMs: atMs === undefined ? 0 : (atMs as number),
    bodyHash: bodyHash === undefined ? DONE_BODY_HASH_UNKNOWN : (bodyHash as string),
  }
}

// ---- the audit row of the later acts (ledgerAdminLimits.appendLaterAudit) ----------------------------------------

// ---- the ops ------------------------------------------------------------------------------------------------------

function refused(reason: AdminRefused['reason']): { result: AdminRefused; writes: Map<string, unknown> } {
  return { result: { ok: false, reason }, writes: new Map() }
}

type Applied = { result: AdminLaterResults[AdminLaterOp['op']]; writes: Map<string, unknown> }

/** Fix round AF-3 (DeepSeek LOW 1): the same rule as v1's stampPinned. gateCheck puts adminOwner:<email> in its
 *  writes only when the stored pin was missing and this call bound it, so writes.has(adminOwnerKey(email)) is
 *  exactly "pinned now"; every later ok answer carries no pinnedNow. */
function stampPinned(out: Applied, writes: ReadonlyMap<string, unknown>, email: string): Applied {
  const result = out.result as { ok?: boolean } | null
  if (result === null || typeof result !== 'object' || result.ok !== true) return out
  if (!writes.has(adminOwnerKey(email))) return out
  return { ...out, result: { ...result, pinnedNow: true } as Applied['result'] }
}

function applyLaterRead(values: ReadonlyMap<string, unknown>, op: Extract<AdminLaterOp, { op: 'adminLaterRead' }>): Applied {
  const gate = gateCheck(values, { session: op.session, nowMs: op.nowMs })
  if (!gate.result.ok) return refused(gate.result.reason)
  const read = op.read
  if (read.view === 'errors') {
    // The errors read also carries the stored announcement (text and end instant), so the admin editor opens with it.
    const value: AdminErrorsResponse = {
      days: readErrorDays(values, op.nowMs), announcement: storedAnnouncement(values),
    }
    return stampPinned(
      { result: { ok: true, value }, writes: new Map(gate.writes) },
      gate.writes, op.session.email,
    )
  }
  if (read.view === 'spend') {
    const value = readSpend(values, {
      month: read.month, advocates: read.advocates, nowMs: op.nowMs,
      ruleOn: (read.setting?.rule ?? 'off') === 'on', setting: read.setting,
      largestCallMicroUsd: read.largestCallMicroUsd ?? null,
    })
    return stampPinned(
      { result: { ok: true, value }, writes: new Map(gate.writes) },
      gate.writes, op.session.email,
    )
  }
  if (read.view === 'periodHistory') {
    const value: PeriodHistoryResponse = {
      email: read.email, periods: readPeriodHistory([...values], read.account),
    }
    return stampPinned(
      { result: { ok: true, value }, writes: new Map(gate.writes) },
      gate.writes, op.session.email,
    )
  }
  if (read.view === 'modelsList') {
    // M3b: the AI versions check's own key; the reserve step decides and records the try in this one step.
    const step = applyModelsListStep(values, read.step, op.nowMs)
    const writes = new Map(gate.writes)
    for (const [key, value] of step.writes) writes.set(key, value)
    return stampPinned({ result: { ok: true, value: step.result }, writes }, gate.writes, op.session.email)
  }
  if (read.view === 'models') {
    // One month's fnSpend counter through the ledger object, as spendSplit reaches the admin page. Missing: null.
    // A damaged counter is not a throw for this read: rows null, and the answer shows calls null everywhere.
    let rows: FnSpendRow[] | null
    try { rows = readFnSpend(values, read.month) } catch { rows = null }
    // The stored models record text comes in the same call (piece M2b), so the routes later need no second round trip.
    // M4b: the whole test state comes in the same call: passes, today's test spend (UTC day) and the stored list.
    const day = new Date(op.nowMs).toISOString().slice(0, 10)
    const value: ModelsRead = {
      rows, modelsRecord: readModelsRecord(values),
      testPasses: parseModelTestPassesText(values.get(MODELS_TESTS_KEY)),
      testSpendMicroUsd: readModelTestSpend(values, day),
      listEntries: readModelsListStored(values).entries,
    }
    return stampPinned(
      { result: { ok: true, value }, writes: new Map(gate.writes) },
      gate.writes, op.session.email,
    )
  }
  if (read.view === 'moreRequests') {
    const rows: MoreRequestRow[] = []
    // A damaged record is never a row and cannot be closed through the list, so its email is named apart: the
    // close-request act deletes such a key.
    const unreadable: string[] = []
    for (const advocate of read.advocates) {
      if (advocate.account === null) continue
      const raw = values.get(moreReqKey(advocate.account))
      if (raw === undefined) continue
      const record = parseMoreReqRecord(raw)
      if (record === null) {
        unreadable.push(advocate.email)
        continue
      }
      if (record.state !== 'open') continue
      if (record.limit !== null && !isLimitKind(record.limit)) continue
      rows.push({ email: advocate.email, askedMs: record.askedMs, limit: record.limit, note: record.note })
    }
    rows.sort((a, b) => a.askedMs - b.askedMs || (a.email < b.email ? -1 : a.email > b.email ? 1 : 0))
    unreadable.sort()
    const value: MoreRequestsResponse = unreadable.length === 0 ? { rows } : { rows, unreadable }
    return stampPinned(
      { result: { ok: true, value }, writes: new Map(gate.writes) },
      gate.writes, op.session.email,
    )
  }
  const account = read.advocate.account
  const days = account === null ? [] : readRefusalDays(values, account, op.nowMs)
  const override = account === null ? {} : readOverride(values, account)
  const base: Partial<Record<OverrideField, number>> = {
    draftsPerMonth: read.limits.draftsPerMonth,
    summaryReviewPerMonth: read.limits.summaryReviewPerMonth,
    ikSpendCapMicroUsdPerAccount: read.limits.ikSpendCapMicroUsdPerAccount,
  }
  if (read.dictationLimits !== null) base.secondsPerDayPerAccount = read.dictationLimits.secondsPerDayPerAccount
  // The live override settings of this request's parsed limits, for the screen to show beside the fields.
  const value: AdminRefusalsResponse = {
    email: read.advocate.email, days, override, base,
    overrideMaxFactor: read.limits.overrideMaxFactor ?? OVERRIDE_MAX_FACTOR,
    overrideAccountsMax: read.limits.overrideAccountsMax ?? OVERRIDE_ACCOUNTS_MAX,
    referencePapers: account === null ? false : readPapersOn(values, account),
  }
  return stampPinned(
    { result: { ok: true, value }, writes: new Map(gate.writes) },
    gate.writes, op.session.email,
  )
}

function applySetOverride(values: ReadonlyMap<string, unknown>, act: Extract<AdminLaterAct, { act: 'setOverride' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>, writes: Map<string, unknown>): Applied {
  if (!isRecord(act.override)) return refused('bad_request')
  const verdict = checkOverride(act.override, act.limits, act.dictationLimits)
  if (verdict === 'too_high') return refused('bonus_cap_reached')
  if (verdict === 'bad_value') return refused('bad_request')
  const account = act.advocate.account
  const before = readOverride(values, account)
  const accounts = readOverrideAccounts(values)
  const fields: Record<string, number> = {}
  for (const field of OVERRIDES) {
    const value = act.override[field]
    if (value !== undefined) fields[field] = value
  }
  // With no dictation limits in LIMITS_JSON the form hides the dictation field and leaves it out; its stored value
  // stays as is (AG M1). A full clear (nothing sent at all) still clears it.
  const dormantKept =
    act.dictationLimits === null || act.dictationLimits === undefined
  if (dormantKept && Object.keys(fields).length > 0 && fields.secondsPerDayPerAccount === undefined &&
    before.secondsPerDayPerAccount !== undefined) {
    fields.secondsPerDayPerAccount = before.secondsPerDayPerAccount
  }
  const clean: LimitOverride = fields
  const clearing = Object.keys(fields).length === 0
  if (clearing) {
    writes.set(overrideKey(account), null)
    if (accounts.includes(account)) writes.set(OVERRIDE_ACCOUNTS, accounts.filter((one) => one !== account))
  } else {
    if (!accounts.includes(account)) {
      // The request's parsed LIMITS_JSON setting (overrideAccountsMax, default 25). Lowering it never removes a
      // stored override: accounts already over the new count keep theirs (and may still change it), but no NEW
      // account can be added until a clear or a remove brings the list under the count.
      const maxAccounts = act.limits.overrideAccountsMax ?? OVERRIDE_ACCOUNTS_MAX
      if (accounts.length >= maxAccounts) return refused('bonus_cap_reached')
      writes.set(OVERRIDE_ACCOUNTS, [...accounts, account])
    }
    writes.set(overrideKey(account), clean)
  }
  const after: LimitOverride = clearing ? {} : clean
  appendLaterAudit(values, writes, {
    atMs: op.nowMs, by: op.session.email, action: 'set-override', outcome: 'applied', email: act.advocate.email,
  })
  const response: AdminActResponse<LimitOverride> = { result: 'applied', before, after }
  writes.set(adminDoneKey(op.idempotencyId), {
    op: 'setOverride', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  return { result: { ok: true, value: response, kvStep: null }, writes }
}

function applyAnnounce(values: ReadonlyMap<string, unknown>, act: Extract<AdminLaterAct, { act: 'announce' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>, writes: Map<string, unknown>): Applied {
  if (typeof act.text !== 'string') throw new RangeError('text must be a string')
  const until = act.until
  if (until !== undefined && (!isAmount(until) || until === 0)) {
    throw new RangeError('until must be a positive safe integer')
  }
  const stored = readAnnouncement(values)
  const before = stored === null ? '' : stored.text
  const after = act.text
  if (after === '') writes.set(ANNOUNCEMENT_KEY, null)
  else if (until === undefined) writes.set(ANNOUNCEMENT_KEY, { text: after, id: announcementId(after) })
  else writes.set(ANNOUNCEMENT_KEY, { text: after, id: announcementId(after), until })
  // The announcement text is never copied into the audit row; the end date alone is recorded (as `amount`).
  appendLaterAudit(values, writes, {
    atMs: op.nowMs, by: op.session.email, action: 'announce', outcome: 'applied', email: null,
    amount: after === '' ? null : until ?? null,
  })
  const response: AdminActResponse<string> = { result: 'applied', before, after }
  writes.set(adminDoneKey(op.idempotencyId), {
    op: 'announce', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  return { result: { ok: true, value: response, kvStep: null }, writes }
}

function applyLaterAct(values: ReadonlyMap<string, unknown>, op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>): Applied {
  if (typeof op.bodyHash !== 'string' || op.bodyHash.length === 0) {
    throw new RangeError('bodyHash must be a non-empty string')
  }
  // 1. The session check (and the first-use bind and owner pin).
  const gate = gateCheck(values, { session: op.session, nowMs: op.nowMs })
  if (!gate.result.ok) return refused(gate.result.reason)
  // 2. The done lookup before the rate counters: a repeat answers the first answer and counts nothing.
  //    A done record of the v1 family (no act name) or of the other later act is never read as this act's first
  //    answer and never thrown on (fix round AF-3, Opus L3 / DeepSeek LOW 2): bad_request, nothing written.
  const rawDone = values.get(adminDoneKey(op.idempotencyId))
  if (isRecord(rawDone) && rawDone.op !== op.act.act) return refused('bad_request')
  const done = findLaterDone(values, op.idempotencyId, op.act.act)
  if (done !== null) {
    if (done.bodyHash !== DONE_BODY_HASH_UNKNOWN && done.bodyHash !== op.bodyHash) return refused('bad_request')
    const value: AdminActResponse<LaterDoneValue> = { ...done.response, result: 'repeat' }
    return stampPinned(
      { result: { ok: true, value, kvStep: done.kvStep }, writes: new Map(gate.writes) },
      gate.writes, op.session.email,
    )
  }
  // 2b. The announce end day window (last millisecond of an IST day from today through 366 days ahead) is checked
  //     here, after the repeat lookup (AJ LOW / AG LOW 2): a retry of an applied announce whose end day has since
  //     passed still answers repeat, while a first call with a bad day is bad_request and writes nothing.
  if (op.act.act === 'announce' && op.act.until !== undefined && !announcementUntilAllowed(op.act.until, op.nowMs)) {
    return refused('bad_request')
  }
  // 3. The rate counters, only for a first call.
  const rate = rateCheck(values, { sub: op.session.sub, nowMs: op.nowMs, use: 'act' })
  if (!rate.result.ok) return refused(rate.result.reason)
  const writes = new Map(gate.writes)
  for (const [key, value] of rate.writes) writes.set(key, value)
  if (op.act.act === 'setOverride') {
    return stampPinned(applySetOverride(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'announce') {
    return stampPinned(applyAnnounce(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'setSharedLimit') {
    return stampPinned(applySetSharedLimit(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'pauseAll') {
    return stampPinned(applyPauseAll(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'setNote') {
    return stampPinned(applySetNote(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'setPapers') {
    return stampPinned(applySetPapers(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'setModelGroup') {
    return stampPinned(applySetModelGroup(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'recordModelTest') {
    return stampPinned(applyRecordModelTest(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'recordModelTestSpend') {
    return stampPinned(applyRecordModelTestSpend(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'switchModelGroup') {
    return stampPinned(applySwitchModelGroup(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'backModelGroup') {
    return stampPinned(applyBackModelGroup(values, op.act, op, writes), gate.writes, op.session.email)
  }
  if (op.act.act === 'renewPeriod') {
    const act = op.act
    const result = applyRenew(values, act.advocate.account, {
      seenN: act.seenN,
      ...(act.plan === undefined ? {} : { plan: act.plan }),
      ...(act.save === true ? { save: true as const } : {}),
    }, act.setting, op.nowMs)
    if (!result.ok) return refused(result.reason === 'allowance_changed' ? 'allowance_changed' : 'bad_request')
    for (const [key, value] of result.writes) writes.set(key, value)
    for (const key of result.deletes) writes.set(key, null)
    const response: AdminActResponse<PeriodView | null> = { result: 'applied', before: result.before, after: result.after }
    appendLaterAudit(values, writes, {
      atMs: op.nowMs, by: op.session.email, action: 'renew-period', outcome: 'applied',
      email: act.advocate.email, amount: result.after.n,
    })
    writes.set(adminDoneKey(op.idempotencyId), {
      op: 'renewPeriod', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
    })
    return stampPinned({ result: { ok: true, value: response, kvStep: null }, writes }, gate.writes, op.session.email)
  }
  if (op.act.act === 'setAdvocatePlan') {
    const act = op.act
    const result = applySetAdvocatePlan(values, act.account, act.change, act.setting)
    if (!result.ok) return refused(result.reason)
    for (const [key, value] of result.writes) writes.set(key, value)
    const response: AdminActResponse<Partial<PeriodPlan>> = {
      result: 'applied', before: result.before, after: result.after,
    }
    appendLaterAudit(values, writes, {
      atMs: op.nowMs, by: op.session.email, action: 'set-advocate-plan', outcome: 'applied', email: act.email,
    })
    writes.set(adminDoneKey(op.idempotencyId), {
      op: 'setAdvocatePlan', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
    })
    return stampPinned({ result: { ok: true, value: response, kvStep: null }, writes }, gate.writes, op.session.email)
  }
  if (op.act.act === 'closeRequest') {
    const act = op.act
    let result: { before: 'open' | 'done' | null; after: 'open' | 'done' | null; writes: Map<string, unknown> }
    if (act.account === null) {
      result = { before: null, after: null, writes: new Map<string, unknown>() }
    } else {
      try {
        result = closeMoreRequest(values, act.account)
      } catch (error) {
        // A damaged stored request is never read as none (closeMoreRequest throws unreadable through
        // ledgerMoreReq.closeRequest); the admin asked expressly to close this advocate's request, so the
        // unreadable key is removed and the answer is the same as for no request. Anything else is thrown on.
        const key = moreReqKey(act.account)
        if (!(error instanceof Error) || error.message !== `usage ledger storage is unreadable: ${key}`) throw error
        result = { before: null, after: null, writes: new Map([[key, null]]) }
      }
    }
    for (const [key, value] of result.writes) writes.set(key, value)
    const response: AdminActResponse<'open' | 'done' | null> = {
      result: 'applied', before: result.before, after: result.after,
    }
    appendLaterAudit(values, writes, {
      atMs: op.nowMs, by: op.session.email, action: 'close-request', outcome: 'applied', email: act.email,
    })
    writes.set(adminDoneKey(op.idempotencyId), {
      op: 'closeRequest', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
    })
    return stampPinned({ result: { ok: true, value: response, kvStep: null }, writes }, gate.writes, op.session.email)
  }
  if (op.act.act === 'resetCounter') {
    const act = op.act
    const result = resetCounterWrites(values, act.account, act.counter, op.nowMs)
    for (const [key, value] of result.writes) writes.set(key, value)
    const response: AdminActResponse<number> = { result: 'applied', before: result.before, after: result.after }
    // E-sweep (item 4): the audit row says what the counter held before the reset (its `amount`; the answer's after
    // is 0, and the done record keeps the full before/after response). The row shape keeps its exact ten fields.
    appendLaterAudit(values, writes, {
      atMs: op.nowMs, by: op.session.email, action: 'reset-counter', outcome: 'applied', email: act.email,
      amount: result.before,
    })
    writes.set(adminDoneKey(op.idempotencyId), {
      op: 'resetCounter', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
    })
    return stampPinned({ result: { ok: true, value: response, kvStep: null }, writes }, gate.writes, op.session.email)
  }
  throw new RangeError('bad admin later act')
}

function applyNoteOutcome(values: ReadonlyMap<string, unknown>, op: Extract<AdminLaterOp, { op: 'noteOutcome' }>): Applied {
  try {
    return { result: null, writes: applyTally(values, op.event) }
  } catch {
    // A lost count never blocks a request, and a malformed event counts nothing.
    return { result: null, writes: new Map() }
  }
}

function applyGetMeAdmin(values: ReadonlyMap<string, unknown>,
  op: Extract<AdminLaterOp, { op: 'getMeAdmin' }>): Applied {
  const bonus: Bonus = readBonus(values, op.account, op.month, op.day)
  const announcement = readAnnouncement(values)
  // Fix round AF-3 (Opus M1 / DeepSeek MEDIUM 1): the stored override is read in the same call, so /v1/me's usage
  // shows the limits the account really has (override, then the bonus). The stored shared limits are read here too
  // (piece S4), so /v1/me sees the effective shared limits (applyStoredShared in router.ts).
  const override: LimitOverride = readOverride(values, op.account)
  const shared = readSharedLimits(values)
  const referencePapers = readPapersOn(values, op.account)
  return {
    result: { bonus, announcement, override, shared, ...(referencePapers ? { referencePapers: true as const } : {}) },
    writes: new Map(),
  }
}

function apply(values: ReadonlyMap<string, unknown>, op: AdminLaterOp): Applied {
  if (op.op === 'adminLaterRead') return applyLaterRead(values, op)
  if (op.op === 'adminLaterAct') return applyLaterAct(values, op)
  if (op.op === 'getMeAdmin') return applyGetMeAdmin(values, op)
  if (op.op === 'noteOutcome') return applyNoteOutcome(values, op)
  throw new RangeError('bad admin later op')
}

export const applyAdminLaterOp: ApplyAdminLaterOp = apply as unknown as ApplyAdminLaterOp

// ---- the keys each op reads ----------------------------------------------------------------------------------------

const dedupe = (keys: string[]): string[] => [...new Set(keys)]

function sessionKeys(session: AdminSessionClaim): string[] {
  const keys = [adminNonceKey(session.nonceHash)]
  if (session.pinSub) keys.push(adminOwnerKey(session.email))
  return keys
}

function gateKeys(session: AdminSessionClaim, nowMs: number, use: 'read' | 'act'): string[] {
  const keys = sessionKeys(session)
  if (use === 'act') keys.push(adminRateKey(session.sub, adminHourOf(nowMs)))
  return keys
}

/** The audit seq of the first pass as ledgerAdmin's reader sees it; null when damaged (apply throws). */
function firstPassSeq(first: ReadonlyMap<string, unknown>): number | null {
  const raw = first.get(AUDIT_SEQ)
  if (raw === undefined) return 0
  if (isAmount(raw)) return raw
  if (isRecord(raw) && isAmount(raw.seq)) return raw.seq
  return null
}

export const adminLaterKeys: AdminLaterKeys = (op, first) => {
  if (op.op === 'adminLaterRead') {
    const keys = gateKeys(op.session, op.nowMs, 'read')
    if (op.read.view === 'models') {
      keys.push(fnSpendKey(op.read.month), MODELS_RECORD_KEY, MODELS_TESTS_KEY, MODELS_TEST_SPEND_KEY, MODELS_LIST_KEY)
    } else if (op.read.view === 'modelsList') {
      keys.push(MODELS_LIST_KEY)
    } else if (op.read.view === 'spend') {
      keys.push(...spendReadKeys({ month: op.read.month, advocates: op.read.advocates, nowMs: op.nowMs }))
    } else if (op.read.view === 'periodHistory') {
      keys.push(periodKey(op.read.account), advPlanKey(op.read.account))
      if (first !== undefined) {
        const raw = first.get(periodKey(op.read.account))
        if (isRecord(raw) && isAmount(raw.n) && raw.n >= 1) {
          for (let n = Math.max(1, raw.n - PERIOD_HISTORY_MAX); n <= raw.n; n += 1) {
            keys.push(periodHistKey(op.read.account, n))
          }
        }
      }
    } else if (op.read.view === 'moreRequests') {
      for (const advocate of op.read.advocates) {
        if (advocate.account !== null) keys.push(moreReqKey(advocate.account))
      }
    } else if (op.read.view === 'refusals') {
      const account = op.read.advocate.account
      if (account !== null) keys.push(...refusalDayKeys(account, op.nowMs), overrideKey(account), papersOnKey(account))
    } else {
      // The errors read also carries the stored announcement (text and end instant), so the admin editor opens with it.
      keys.push(...errorDayKeys(op.nowMs), ANNOUNCEMENT_KEY)
    }
    return dedupe(keys)
  }
  if (op.op === 'adminLaterAct') {
    const keys = [...gateKeys(op.session, op.nowMs, 'act'), adminDoneKey(op.idempotencyId), AUDIT_SEQ]
    const act = op.act
    if (act.act === 'setOverride') keys.push(overrideKey(act.advocate.account), OVERRIDE_ACCOUNTS)
    else if (act.act === 'setSharedLimit') keys.push(...sharedLimitActKeys(act, op.nowMs))
    else if (act.act === 'pauseAll') keys.push(PAUSE_KEY, PAUSE_BEFORE_KEY)
    else if (act.act === 'setNote') {
      // A malformed email is refused by the act (bad_request); the key list keeps its other keys and never throws.
      if (typeof act.email === 'string' && act.email.length > 0) {
        keys.push(noteKey(act.email))
        // A note (not its removal) also reads the address's allow-list lock and latest completed change.
        if (typeof act.text === 'string' && act.text !== '') {
          const email = act.email.toLowerCase()
          keys.push(adminAllowBusyKey(email), adminAllowLatestKey(email))
        }
      }
    }
    else if (act.act === 'renewPeriod') keys.push(...renewKeys(first ?? new Map(), act.advocate.account))
    else if (act.act === 'setAdvocatePlan') keys.push(advPlanKey(act.account))
    else if (act.act === 'closeRequest') {
      if (act.account !== null) keys.push(moreReqKey(act.account))
    }
    else if (act.act === 'resetCounter') keys.push(throttleKey(act.account))
    else if (act.act === 'setPapers') keys.push(...papersActKeys(act))
    else if (act.act === 'setModelGroup') keys.push(...modelsRecordActKeys())
    else if (act.act === 'recordModelTest' || act.act === 'switchModelGroup' || act.act === 'backModelGroup') {
      keys.push(...modelSwitchActKeys())
    }
    else if (act.act === 'recordModelTestSpend') keys.push(MODELS_TEST_SPEND_KEY)
    else keys.push(ANNOUNCEMENT_KEY)
    // A second pass, once auditSeq is known: the row this act may write (to never overwrite a damaged row).
    if (first !== undefined) {
      const seq = firstPassSeq(first)
      if (seq !== null) keys.push(auditKey(monthKey(new Date(op.nowMs)), seq + 1))
    }
    return dedupe(keys)
  }
  if (op.op === 'getMeAdmin') {
    return dedupe([
      bonusKey(op.month, op.account), dictationBonusKey(op.day, op.account), ANNOUNCEMENT_KEY,
      overrideKey(op.account), SHARED_LIMITS_KEY, papersOnKey(op.account),
    ])
  }
  // noteOutcome: the tally keys; a malformed event reads nothing (apply counts nothing for it too).
  try {
    return dedupe(tallyKeys(op.event))
  } catch {
    return []
  }
}

// ---- the client of the four ops ------------------------------------------------------------------------------------

/** The client of the four ops. It stays exported from this file (router.ts imports it from here); the ops themselves
 *  are wired into the object in ledgerDo.ts. */
export const createAdminLaterLedger: CreateAdminLaterLedger = (ns) => {
  async function post<R>(op: AdminLaterOp): Promise<R> {
    const res = await ns.get(ns.idFromName(LEDGER_OBJECT_NAME)).fetch(LEDGER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(op),
    })
    // Nothing is known to have changed, so the router may report an upstream failure.
    if (res.status === 400) throw new RangeError('usage ledger refused the request')
    if (res.status !== 200) throw new Error('usage ledger failed with status ' + String(res.status))
    const body = (await res.json()) as { result: R }
    return body.result
  }

  return {
    read: (session: AdminSessionClaim, nowMs: number, read) =>
      post<AdminLaterResults['adminLaterRead']>({ op: 'adminLaterRead', session, nowMs, read }),
    act: (session: AdminSessionClaim, nowMs: number, idempotencyId: string, act: AdminLaterAct, bodyHash: string) =>
      post<AdminLaterResults['adminLaterAct']>({ op: 'adminLaterAct', session, nowMs, idempotencyId, bodyHash, act }),
    // Answers with no allowed account are never sent here: not counted, on purpose (review H1; LW-1 N4).
    noteOutcome: (event: TallyEvent) => post<null>({ op: 'noteOutcome', event }).then(() => undefined),
    getMeAdmin: (account, month: MonthKey, day: string) =>
      post<AdminLaterResults['getMeAdmin']>({ op: 'getMeAdmin', account, month, day }),
  }
}
