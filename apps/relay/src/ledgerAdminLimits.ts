// Admin page shared limits, piece S4: the setSharedLimit act inside the one ledger object. The three limits that all
// advocates share (drafting micro-USD a UTC month, Indian Kanoon micro-USD a UTC month, dictation seconds a UTC day)
// are written to `admin:sharedLimits` (ledgerShared.ts) together with their audit row and done record in one writes
// map, so the Durable Object stores them in one transaction. The session gate, the done lookup and the rate check
// run in ledgerAdminLater.ts before this file's checks (same order as setOverride). Pure: no clock, no I/O.
import type { MonthKey } from '@arzi/core/types'
import type { AdminActResponse, AdminService } from '@arzi/core/apiAdmin'
import type { AdminSetLimitResponse, SharedLimitName, SharedLimitState, StoredSharedLimits } from '@arzi/core/apiAdminLimits'
import { SHARED_LIMIT_NAMES } from '@arzi/core/apiAdminLimits'
import { monthKey } from '@arzi/core/quota'
import { isAmount, readIkAccounts, readIkSpend, readSpend, unreadable } from './ledger'
import { dictationDayOf, dictationTotalKey } from './ledgerDictation'
import { SHARED_LIMITS_KEY, readSharedLimits, sharedLimitInfo } from './ledgerShared'
import { AUDIT_SEQ, adminDoneKey, auditKey } from './ledgerAdminGate'
import type { AdminRefused } from './signaturesAdmin'
import type { AdminLaterAct, AdminLaterOp, AdminLaterResults, ApplySetSharedLimit, SharedLimitActKeys } from './signaturesAdminLater'
import type { RecordGroupName, RecordLevel } from './modelsRecord'

const isName = (value: unknown): value is SharedLimitName =>
  typeof value === 'string' && (SHARED_LIMIT_NAMES as readonly string[]).includes(value)

// ---- the audit row of the later acts ----------------------------------------------------------------------------

export interface LaterAuditRow {
  atMs: number
  by: string
  action: 'set-override' | 'announce' | 'set-limit' | 'pause-all' | 'set-note'
    | 'renew-period' | 'set-advocate-plan' | 'close-request' | 'reset-counter' | 'papers-on' | 'papers-off'
    | 'set-model-group'
  outcome: 'applied'
  email: string | null
  /** set-limit: the limit name (same three words as AdminService); set-override, announce, pause-all and set-note:
   *  null. */
  service?: AdminService | null
  /** announce: the end instant (epoch ms) when an end date was set, else null; set-limit: the new effective value;
   *  set-override, pause-all and set-note: null. The announcement text and the note text are never copied into a
   *  row. */
  amount?: number | null
  /** pause-all: true when all three were paused, false when the earlier mix was put back; every other action: null. */
  paused?: boolean | null
  /** set-model-group (ledgerModelsRecord.ts): the group and its old and new model name and level. Never a price or
   *  a key. Absent on every other action. */
  group?: RecordGroupName
  beforeModel?: string | null
  beforeLevel?: RecordLevel
  afterModel?: string | null
  afterLevel?: RecordLevel
}

/** Appends one audit row exactly as ledgerAdminGate.appendAudit stores it (same auditSeq and audit:<month>:<seq>
 *  key). The audit page reads it back once its ACTIONS list names the action (ledgerAdminGate.ACTIONS here,
 *  ledgerAdmin.ACTIONS in the admin reads). */
export function appendLaterAudit(values: ReadonlyMap<string, unknown>, writes: Map<string, unknown>,
  row: LaterAuditRow): void {
  const rawSeq = values.get(AUDIT_SEQ)
  if (rawSeq !== undefined && !isAmount(rawSeq)) throw unreadable(AUDIT_SEQ)
  const seq = rawSeq === undefined ? 0 : rawSeq
  const next = seq + 1
  if (!Number.isSafeInteger(next)) throw unreadable(AUDIT_SEQ)
  const month = monthKey(new Date(row.atMs))
  const id = `${month}:${next}`
  const key = auditKey(month, next)
  // A row already sitting under the next sequence is damaged state: never overwrite an audit row.
  if (values.get(key) !== undefined) throw unreadable(key)
  writes.set(AUDIT_SEQ, next)
  const rowFields: Record<string, unknown> = {
    id, atMs: row.atMs, by: row.by, action: row.action, outcome: row.outcome,
    email: row.email, service: row.service ?? null, kind: null, amount: row.amount ?? null, paused: row.paused ?? null,
  }
  if (row.action === 'set-model-group') {
    rowFields.group = row.group ?? null
    rowFields.beforeModel = row.beforeModel ?? null
    rowFields.beforeLevel = row.beforeLevel ?? null
    rowFields.afterModel = row.afterModel ?? null
    rowFields.afterLevel = row.afterLevel ?? null
  }
  writes.set(key, rowFields)
}

// ---- the used amount, read from the ledger's own values in the same step ----------------------------------------

/** A stored counter of one dictation day: missing reads 0, anything else unreadable. */
function readDictationTotal(values: ReadonlyMap<string, unknown>, day: string): number {
  const key = dictationTotalKey(day)
  const raw = values.get(key)
  if (raw === undefined) return 0
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

/** What is already used this UTC month (drafting, ik) or this UTC day (dictation): the lowest value the page may
 *  set. IK reads the month's total or, while no total was ever written, the sum of the month's account records
 *  (decision 16, as ledgerAdmin's totalsFor). */
function usedOf(values: ReadonlyMap<string, unknown>, name: SharedLimitName, month: MonthKey, day: string): number {
  if (name === 'drafting') return readSpend(values, month)
  if (name === 'ik') {
    const total = readIkSpend(values, month)
    if (total !== undefined) return total
    let sum = 0
    for (const spend of Object.values(readIkAccounts(values, month))) sum += spend
    if (!Number.isSafeInteger(sum)) throw unreadable(`ikAccounts:${month}`)
    return sum
  }
  return readDictationTotal(values, day)
}

/** The keys the act reads besides the gate's, the done key and auditSeq: the stored limits and the month's or day's
 *  used amount. An unknown limit name reads the stored limits only; apply refuses it bad_request. */
export const sharedLimitActKeys: SharedLimitActKeys = (act, nowMs) => {
  const keys = [SHARED_LIMITS_KEY]
  if (!isName(act.limit)) return keys
  const month = monthKey(new Date(nowMs))
  if (act.limit === 'drafting') keys.push(`spend:${month}`)
  else if (act.limit === 'ik') keys.push(`ikSpend:${month}`, `ikAccounts:${month}`)
  else keys.push(dictationTotalKey(dictationDayOf(nowMs)))
  return keys
}

// ---- the act ------------------------------------------------------------------------------------------------------

function refused(reason: AdminRefused['reason']): { result: AdminRefused; writes: Map<string, unknown> } {
  return { result: { ok: false, reason }, writes: new Map() }
}

/** One atomic ledger step: checks the value against what is used now, the highest allowed, the default and (ik) the
 *  owner's amount, then writes the stored limits, the audit row and the done record into `writes` (which already
 *  holds the gate's and the rate check's writes). A refusal returns an empty writes map, so nothing is stored: not
 *  even the rate count, as in setOverride.
 *  - value null: back to the default (the field is removed; the key is deleted when no field is left).
 *  - value equal to the default while nothing is stored: stored all the same (the admin chose it).
 *  - dictation while dictation has no limits (dictation off): bad_request.
 *  - below what is used now: limit_below_used; above the highest allowed: limit_above_max; ik above the owner's
 *    amount without aboveOwnerAmount true: confirm_needed. */
export const applySetSharedLimit: ApplySetSharedLimit = (
  values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'setSharedLimit' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>,
): { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> } => {
  const name = act.limit
  if (!isName(name)) return refused('bad_request')
  const dictation = act.dictationLimits ?? null
  if (name === 'dictation' && dictation === null) return refused('bad_request')
  const value = act.value
  if (value !== null && !isAmount(value)) return refused('bad_request')

  const stored: StoredSharedLimits = readSharedLimits(values)
  const month = monthKey(new Date(op.nowMs))
  const day = dictationDayOf(op.nowMs)
  const used = usedOf(values, name, month, day)
  const info = sharedLimitInfo(name, stored, act.limits, dictation, used)
  if (info === null) return refused('bad_request')

  const before: SharedLimitState = stored[name] === undefined
    ? { value: info.default, stored: false }
    : { value: Math.min(stored[name] as number, info.max), stored: true }
  const target = value === null ? info.default : value
  if (target < info.min) return refused('limit_below_used')
  if (target > info.max) return refused('limit_above_max')
  // Going back to the default never needs it: the default is the owner's own setting, and a rupee rate rounded to whole
  // micro-USD may put his amount a hair below it.
  if (name === 'ik' && value !== null && info.ownerAmount !== null && value > info.ownerAmount && act.aboveOwnerAmount !== true) {
    return refused('confirm_needed')
  }

  const next: Partial<Record<SharedLimitName, number>> = { ...stored }
  if (value === null) delete next[name]
  else next[name] = value
  const after: SharedLimitState = value === null
    ? { value: info.default, stored: false }
    : { value: target, stored: true }
  if (Object.keys(next).length === 0) writes.set(SHARED_LIMITS_KEY, null)
  else writes.set(SHARED_LIMITS_KEY, next)

  appendLaterAudit(values, writes, {
    atMs: op.nowMs, by: op.session.email, action: 'set-limit', outcome: 'applied', email: null,
    service: name, amount: after.value,
  })
  const response: AdminActResponse<SharedLimitState> = { result: 'applied', before, after }
  writes.set(adminDoneKey(op.idempotencyId), {
    op: 'setSharedLimit', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  const answer: AdminSetLimitResponse = response
  return { result: { ok: true, value: answer, kvStep: null }, writes }
}
