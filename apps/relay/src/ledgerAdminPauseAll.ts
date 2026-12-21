// Admin page "Pause all AI": the key and the reader shared by the act (this file) and the overview (ledgerAdmin.ts).
// One atomic step: `admin:pause` = all three true and `admin:pauseBefore` = the flags as they stood (unless it is already on), or back to the remembered flags and the key deleted. Pure: no clock, no I/O.
import type { AdminActResponse, PauseFlags } from '@arzi/core/apiAdmin'
import { PAUSE_KEY, pausedFor } from './ledgerBonus'
import { adminDoneKey } from './ledgerAdminGate'
import { appendLaterAudit } from './ledgerAdminLimits'
import type { AdminRefused } from './signaturesAdmin'
import type { AdminLaterAct, AdminLaterOp, ApplyPauseAll } from './signaturesAdminLater'

/** How the three switches stood before "Pause all AI" (PauseFlags); missing: nothing to put back. */
export const PAUSE_BEFORE_KEY = 'admin:pauseBefore'

const ALL_PAUSED: PauseFlags = { drafting: true, ik: true, dictation: true }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Three booleans as PauseFlags, or null when the value is not that shape (damaged reads as none, never throws). */
function readFlags(raw: unknown): PauseFlags | null {
  if (!isRecord(raw)) return null
  const { drafting, ik, dictation } = raw
  if (typeof drafting !== 'boolean' || typeof ik !== 'boolean' || typeof dictation !== 'boolean') return null
  return { drafting, ik, dictation }
}

/** The remembered flags, or null when missing or damaged. A damaged value reads as none: it never blocks the page. */
export function readPauseBefore(values: ReadonlyMap<string, unknown>): PauseFlags | null {
  return readFlags(values.get(PAUSE_BEFORE_KEY))
}

/** The overview's pausedAll: true only when admin:pauseBefore is readable AND all three services are paused. */
export function pausedAllOf(values: ReadonlyMap<string, unknown>, paused: PauseFlags): boolean {
  return readPauseBefore(values) !== null && paused.drafting && paused.ik && paused.dictation
}

/** The three switches as they are stored in `admin:pause`; a damaged value throws (fail closed, as in every claim). */
function currentFlags(values: ReadonlyMap<string, unknown>): PauseFlags {
  return {
    drafting: pausedFor(values, 'drafting'),
    ik: pausedFor(values, 'ik'),
    dictation: pausedFor(values, 'dictation'),
  }
}

function refused(reason: AdminRefused['reason']): { result: AdminRefused; writes: Map<string, unknown> } {
  return { result: { ok: false, reason }, writes: new Map() }
}

/**
 * pauseAll (ledgerAdminLater.ts runs the session gate, the done lookup and the rate check before this).
 * - paused true: writes `admin:pause` = all three true; writes `admin:pauseBefore` = the flags as they stood unless
 *   "Pause all" is already on. Pressed again under a new id: applied, before = after = all true, the
 *   remembered flags stay. One writes map holds the pause, the remembered flags, the audit row and the done record.
 * - paused false ("Resume as before"): needs a readable `admin:pauseBefore`; writes `admin:pause` = it and deletes
 *   the key. Missing or damaged: bad_request, nothing written.
 * - A non-boolean paused flag: bad_request, nothing written.
 */
export const applyPauseAll: ApplyPauseAll = (
  values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'pauseAll' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>,
): ReturnType<ApplyPauseAll> => {
  if (typeof act.paused !== 'boolean') return refused('bad_request')
  const before = currentFlags(values)
  let after: PauseFlags
  if (act.paused) {
    after = ALL_PAUSED
    writes.set(PAUSE_KEY, { drafting: true, ik: true, dictation: true })
    // Remembered flags count only while all three are paused: anything else is left over (an older build does not delete
    // it when one switch is used) and must not decide what comes back.
    if (!pausedAllOf(values, before)) {
      writes.set(PAUSE_BEFORE_KEY, { drafting: before.drafting, ik: before.ik, dictation: before.dictation })
    }
  } else {
    const remembered = readPauseBefore(values)
    if (remembered === null || !pausedAllOf(values, before)) return refused('bad_request')
    after = { drafting: remembered.drafting, ik: remembered.ik, dictation: remembered.dictation }
    writes.set(PAUSE_KEY, after)
    writes.set(PAUSE_BEFORE_KEY, null)
  }
  appendLaterAudit(values, writes, {
    atMs: op.nowMs, by: op.session.email, action: 'pause-all', outcome: 'applied', email: null,
    paused: act.paused,
  })
  const response: AdminActResponse<PauseFlags> = { result: 'applied', before, after }
  writes.set(adminDoneKey(op.idempotencyId), {
    op: 'pauseAll', response, kvStep: null, outcome: 'applied', atMs: op.nowMs, bodyHash: op.bodyHash,
  })
  return { result: { ok: true, value: response, kvStep: null }, writes }
}
