// Admin page: the short note about one advocate. Keys and reader shared with the overview and the remove (ledgerAdmin.ts).
// A note is stored and answered only after noteText (adminNote.ts): one plain line, no link or markup, at most
// NOTE_MAX_CHARS code points; '' removes it. The text never goes into an audit row, /v1/me, an error or a log, and the
// done record keeps { text: '' } before and after so a repeat never carries it either. Pure: no clock, no I/O.
import { noteText } from '@arzi/core/adminNote'
import type { AdminActResponse } from '@arzi/core/apiAdmin'
import type { AdvocateNote } from '@arzi/core/apiAdminLater'
import { ALLOW_BUSY_MS, adminDoneKey, findAllowBusy, findLatestAllowChange } from './ledgerAdminGate'
import { appendLaterAudit } from './ledgerAdminLimits'
import type { AdminRefused } from './signaturesAdmin'
import type { AdminLaterAct, AdminLaterOp, ApplySetNote } from './signaturesAdminLater'

export const noteKey = (email: string): string => `advocateNote:${email.toLowerCase()}`

/** The stored note, or '' for none. A damaged value reads as none: a note is only a label, so it never blocks the page. */
export function readNote(values: ReadonlyMap<string, unknown>, email: string): string {
  const raw = values.get(noteKey(email))
  return typeof raw === 'string' ? (noteText(raw) ?? '') : ''
}

function refused(reason: AdminRefused['reason']): { result: AdminRefused; writes: Map<string, unknown> } {
  return { result: { ok: false, reason }, writes: new Map() }
}

/**
 * setNote (ledgerAdminLater.ts runs the session gate, the done lookup and the rate check before this).
 * - The email is a non-empty string without a colon; the key is always lowercase (noteKey).
 * - The text must pass noteText; anything else is bad_request and nothing is written. '' (after trim) removes the
 *   note (the key is deleted).
 * - The applied answer carries the note in before/after ({ text }); the audit row carries the email only and the
 *   done record keeps { text: '' } before and after, so neither an audit row nor a repeat ever holds the text.
 * One writes map holds the note, the audit row and the done record.
 */
export const applySetNote: ApplySetNote = (
  values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'setNote' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>,
): ReturnType<ApplySetNote> => {
  if (typeof act.email !== 'string' || act.email.length === 0 || act.email.includes(':')) return refused('bad_request')
  if (typeof act.text !== 'string') return refused('bad_request')
  const text = noteText(act.text)
  if (text === null) return refused('bad_request')
  const email = act.email.toLowerCase()
  const before = readNote(values, email)
  const after = text
  if (after !== '') {
    // T2: the ledger is the judge of the allow list, not a KV read made before this step. A note is refused while
    // an allow-list change of this address is running (the removal keeps its per-email lock until its note delete
    // is done) and while the latest completed change is a removal (the address is no longer on the list). '' (a
    // removal of the note) always goes through, also for an address off the list.
    const lock = findAllowBusy(values, email)
    if (lock !== null && op.nowMs - lock.atMs < ALLOW_BUSY_MS) return refused('bad_request')
    if (findLatestAllowChange(values, email)?.change === 'remove') return refused('bad_request')
  }
  if (after === '') writes.set(noteKey(email), null)
  else writes.set(noteKey(email), after)
  // The note text is never copied into the audit row; only the advocate's email is recorded.
  appendLaterAudit(values, writes, {
    atMs: op.nowMs, by: op.session.email, action: 'set-note', outcome: 'applied', email,
  })
  const answer: AdminActResponse<AdvocateNote> = {
    result: 'applied', before: { text: before }, after: { text: after },
  }
  // The done record never keeps the text: a repeat answers these empty notes (the site does not use them).
  const kept: AdminActResponse<AdvocateNote> = {
    result: 'applied', before: { text: '' }, after: { text: '' },
  }
  writes.set(adminDoneKey(op.idempotencyId), {
    op: 'setNote', response: kept, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  return { result: { ok: true, value: answer, kvStep: null }, writes }
}
