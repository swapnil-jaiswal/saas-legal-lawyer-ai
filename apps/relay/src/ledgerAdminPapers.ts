// S-1 LEDGER STEP: the reference papers switch of one advocate. Contract: signaturesAdminLater.ts.
// Stored as `papersOn:<account>` = { v: 1, on: true }; missing or damaged is off. Off deletes the key. The session
// gate, the done lookup and the rate check run in ledgerAdminLater.ts before this file's checks (same order as
// setNote). Pure: no clock, no I/O.
import type { AdminActResponse } from '@arzi/core/apiAdmin'
import type { PapersSwitch } from '@arzi/core/apiAdminLater'
import { ALLOW_BUSY_MS, adminAllowBusyKey, adminAllowLatestKey, adminDoneKey, findAllowBusy, findLatestAllowChange } from './ledgerAdminGate'
import { appendLaterAudit } from './ledgerAdminLimits'
import type { AccountId } from './signatures'
import type { AdminRefused } from './signaturesAdmin'
import type { AdminLaterAct, AdminLaterOp, AdminLaterResults, ApplySetPapers, PapersActKeys, ReadPapersOn } from './signaturesAdminLater'

/** The stored value of an advocate whose switch is on. Only this exact object reads as on. */
const ON = { v: 1, on: true } as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const papersOnKey = (account: AccountId): string => `papersOn:${account}`

/** True only for exactly { v: 1, on: true }. Never throws: a damaged value is off, so it can neither turn the
 *  feature on nor take /v1/me or the drawer down with it. */
export const readPapersOn: ReadPapersOn = (values, account) => {
  const raw = values.get(papersOnKey(account))
  if (!isRecord(raw)) return false
  const keys = Object.keys(raw)
  return keys.length === 2 && keys.includes('v') && keys.includes('on') && raw.v === 1 && raw.on === true
}

/** The keys the act reads besides the gate's, the done key and auditSeq: the switch and the two allow-list checks. */
export const papersActKeys: PapersActKeys = (act) => {
  const email = typeof act.email === 'string' ? act.email.toLowerCase() : ''
  return [papersOnKey(act.account), adminAllowBusyKey(email), adminAllowLatestKey(email)]
}

function refused(reason: AdminRefused['reason']): { result: AdminRefused; writes: Map<string, unknown> } {
  return { result: { ok: false, reason }, writes: new Map() }
}

const validKeyPart = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && !value.includes(':')

/**
 * setPapers (ledgerAdminLater.ts runs the session gate, the done lookup and the rate check before this).
 * - On stores { v: 1, on: true }; off deletes the key. before and after are { on } objects, never bare booleans: a
 *   v1 done record holds bare booleans and could be mistaken for this one.
 * - Every applied act writes one audit row, 'papers-on' or 'papers-off', with the advocate's email.
 * - Turning on is bad_request while an allow-list change of this address runs (a lock younger than ALLOW_BUSY_MS)
 *   and while its latest completed change is a removal, as in applySetNote. Turning off always goes through.
 */
export const applySetPapers: ApplySetPapers = (
  values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'setPapers' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>,
): { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> } => {
  if (!validKeyPart(act.email) || !validKeyPart(act.account) || typeof act.on !== 'boolean') {
    return refused('bad_request')
  }
  const email = act.email.toLowerCase()
  const before: PapersSwitch = { on: readPapersOn(values, act.account) }
  if (act.on) {
    const lock = findAllowBusy(values, email)
    if (lock !== null && op.nowMs - lock.atMs < ALLOW_BUSY_MS) return refused('bad_request')
    if (findLatestAllowChange(values, email)?.change === 'remove') return refused('bad_request')
  }
  if (act.on) writes.set(papersOnKey(act.account), ON)
  else writes.set(papersOnKey(act.account), null)
  appendLaterAudit(values, writes, {
    atMs: op.nowMs, by: op.session.email, action: act.on ? 'papers-on' : 'papers-off', outcome: 'applied', email,
  })
  const response: AdminActResponse<PapersSwitch> = {
    result: 'applied', before, after: { on: act.on },
  }
  writes.set(adminDoneKey(op.idempotencyId), {
    op: 'setPapers', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  return { result: { ok: true, value: response, kvStep: null }, writes }
}
