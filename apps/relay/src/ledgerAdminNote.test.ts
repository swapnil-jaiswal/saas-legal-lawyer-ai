// Admin page: the setNote act of the one ledger object, pure (applyAdminLaterOp over a Map). Made-up data only.
// The real ledgerAdminGate.ts, ledgerAdminLater.ts, ledgerAdminNote.ts and ledgerAdminLimits.ts are tested here.
import { describe, expect, it } from 'vitest'
import { NOTE_MAX_CHARS } from '@arzi/core/adminNote'
import type { AdminOp, AdminResults, AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import { adminKeys, applyAdminOp } from './ledgerAdmin'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { noteKey, readNote } from './ledgerAdminNote'
import {
  AUDIT_SEQ, adminAllowBusyKey, adminAllowLatestKey, adminDoneKey, adminRateKey, sweepAdmin,
} from './ledgerAdminGate'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const EMAIL = ['advocate', 'example.com'].join('@')
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const NOTE = 'District Court, Room 4'
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const ID = (n: number) => `2f2e2d2c-2b2a-4928-8726-2524232221${String(n).padStart(2, '0')}`

function store(seed: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(seed))
  const run = <O extends AdminLaterOp>(op: O): AdminLaterResults[O['op']] => {
    const first = new Map<string, unknown>()
    for (const key of adminLaterKeys(op)) if (data.has(key)) first.set(key, data.get(key))
    const values = new Map(first)
    for (const key of adminLaterKeys(op, first)) if (data.has(key)) values.set(key, data.get(key))
    const applied = applyAdminLaterOp(values, op)
    for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
    return applied.result
  }
  const snapshot = () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  const auditRows = () => [...data].filter(([key]) => key.startsWith('audit:')).map(([, value]) => value) as
    Record<string, unknown>[]
  return { data, run, snapshot, auditRows }
}

/** Runs an admin op the way the Durable Object does: only the keys adminKeys names, first pass then second pass. */
function runAct<O extends AdminOp>(data: Map<string, unknown>, op: O): { result: AdminResults[O['op']]; writes: Map<string, unknown> } {
  const first = new Map<string, unknown>()
  for (const key of adminKeys(op)) if (data.has(key)) first.set(key, data.get(key))
  const values = new Map(first)
  for (const key of adminKeys(op, first)) if (data.has(key)) values.set(key, data.get(key))
  const applied = applyAdminOp(values, op) as { result: AdminResults[O['op']]; writes: Map<string, unknown> }
  for (const [key, value] of applied.writes) {
    if (value === null) data.delete(key)
    else data.set(key, value)
  }
  return applied
}

const allowStartOp = (idempotencyId: string, change: 'add' | 'remove', nowMs: number = NOW) => ({
  op: 'adminAct' as const, session, nowMs, idempotencyId, bodyHash: 'h-' + idempotencyId,
  act: { act: 'allowStart' as const, change, email: EMAIL, account: ACC },
})

const allowFinishOp = (idempotencyId: string, change: 'add' | 'remove', outcome: 'ok' | 'kv_failed', token: string,
  nowMs: number = NOW) => ({
  op: 'adminAct' as const, session, nowMs, idempotencyId, bodyHash: 'h-' + idempotencyId,
  act: { act: 'allowFinish' as const, change, email: EMAIL, outcome, token },
})

const lockTokenOf = (result: unknown): string => (result as { lockToken: string }).lockToken

const setNote = (idempotencyId: string, email: string, text: unknown, bodyHash = 'h-' + idempotencyId) => ({
  op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash,
  act: { act: 'setNote' as const, email, text: text as string },
}) as const

describe('setNote', () => {
  it('stores the trimmed note; the audit row and the done record carry no note text', () => {
    const s = store()
    expect(s.run(setNote(ID(1), EMAIL, `  ${NOTE}  `))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'applied', before: { text: '' }, after: { text: NOTE } },
    })
    expect(s.data.get(noteKey(EMAIL))).toBe(NOTE)
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      action: 'set-note', by: ADMIN_EMAIL, email: EMAIL, service: null, kind: null, amount: null, paused: null,
      outcome: 'applied',
    })
    expect(JSON.stringify(rows)).not.toContain(NOTE)
    const done = s.data.get(adminDoneKey(ID(1)))
    expect(done).toMatchObject({
      op: 'setNote', kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'h-' + ID(1),
      response: { result: 'applied', before: { text: '' }, after: { text: '' } },
    })
    expect(JSON.stringify(done)).not.toContain(NOTE)
    // The text sits under the one note key only: not in the rate, nonce or audit values.
    const holders = [...s.data].filter(([, value]) => JSON.stringify(value).includes(NOTE)).map(([key]) => key)
    expect(holders).toEqual([noteKey(EMAIL)])
    // /v1/me's one call carries no note.
    const me = s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY })
    expect(JSON.stringify(me)).not.toContain(NOTE)
    expect('note' in me).toBe(false)
  })

  it('uses the lowercase key and audit email whatever case the email arrives in', () => {
    const s = store()
    expect(s.run(setNote(ID(1), ['ADVOCATE', 'EXAMPLE.COM'].join('@'), NOTE))).toMatchObject({ ok: true })
    expect(s.data.get(['advocateNote:advocate', 'example.com'].join('@'))).toBe(NOTE)
    expect(s.data.has(noteKey(['ADVOCATE', 'EXAMPLE.COM'].join('@')))).toBe(true)
    expect(s.auditRows()[0]).toMatchObject({ action: 'set-note', email: EMAIL })
    expect(readNote(new Map(s.data), ['ADVOCATE', 'EXAMPLE.COM'].join('@'))).toBe(NOTE)
  })

  it('a repeat answers the stored empty notes, not the text, and writes nothing; another body is bad_request', () => {
    const s = store()
    s.run(setNote(ID(1), EMAIL, NOTE))
    const after = s.snapshot()
    expect(s.data.get(adminRateKey('sub-admin', '2030-01-15T10'))).toBe(1)
    expect(s.run(setNote(ID(1), EMAIL, NOTE))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'repeat', before: { text: '' }, after: { text: '' } },
    })
    expect(s.snapshot()).toBe(after)
    expect(s.auditRows()).toHaveLength(1)
    expect(s.data.get(adminRateKey('sub-admin', '2030-01-15T10'))).toBe(1)
    // Same id, other body: bad_request and nothing written.
    expect(s.run(setNote(ID(1), EMAIL, 'Another note', 'h-other'))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(after)
  })

  it('a repeat of a removed note answers the stored empty notes too', () => {
    const s = store({ [noteKey(EMAIL)]: NOTE })
    expect(s.run(setNote(ID(1), EMAIL, ''))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'applied', before: { text: NOTE }, after: { text: '' } },
    })
    const after = s.snapshot()
    expect(s.run(setNote(ID(1), EMAIL, ''))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'repeat', before: { text: '' }, after: { text: '' } },
    })
    expect(s.snapshot()).toBe(after)
    expect(s.data.has(noteKey(EMAIL))).toBe(false)
  })

  it('removing with empty text deletes the key; before holds the stored note, after is empty', () => {
    const s = store({ [noteKey(EMAIL)]: NOTE })
    expect(s.run(setNote(ID(1), EMAIL, ''))).toMatchObject({
      ok: true, value: { result: 'applied', before: { text: NOTE }, after: { text: '' } },
    })
    expect(s.data.has(noteKey(EMAIL))).toBe(false)
    expect(s.auditRows()[0]).toMatchObject({ action: 'set-note', email: EMAIL, service: null, amount: null })
    expect(JSON.stringify(s.auditRows())).not.toContain(NOTE)
    expect(JSON.stringify(s.data.get(adminDoneKey(ID(1))))).not.toContain(NOTE)
    // Whitespace only is '' after noteText: it removes too.
    const blank = store({ [noteKey(EMAIL)]: NOTE })
    expect(blank.run(setNote(ID(2), EMAIL, '   '))).toMatchObject({
      ok: true, value: { result: 'applied', before: { text: NOTE }, after: { text: '' } },
    })
    expect(blank.data.has(noteKey(EMAIL))).toBe(false)
    // Removing when there is none is applied with empty before and after.
    const none = store()
    expect(none.run(setNote(ID(3), EMAIL, ''))).toMatchObject({
      ok: true, value: { result: 'applied', before: { text: '' }, after: { text: '' } },
    })
    expect(none.data.has(noteKey(EMAIL))).toBe(false)
  })

  it('a text that fails noteText is bad_request and nothing is written', () => {
    const s = store({ [noteKey(EMAIL)]: NOTE })
    const before = s.snapshot()
    const bads: unknown[] = [
      'a'.repeat(NOTE_MAX_CHARS + 1), 'https://example.com', 'www.example.com', 'one\ntwo', '<b>x</b>', 5, null,
    ]
    for (const [i, bad] of bads.entries()) {
      expect(s.run(setNote(ID(10 + i), EMAIL, bad))).toEqual({ ok: false, reason: 'bad_request' })
    }
    expect(s.snapshot()).toBe(before)
    expect(s.auditRows()).toHaveLength(0)
    expect(s.data.has(adminDoneKey(ID(10)))).toBe(false)
    expect(s.data.has(adminRateKey('sub-admin', '2030-01-15T10'))).toBe(false)
    // The longest allowed passes.
    expect(s.run(setNote(ID(30), EMAIL, 'a'.repeat(NOTE_MAX_CHARS)))).toMatchObject({
      ok: true, value: { after: { text: 'a'.repeat(NOTE_MAX_CHARS) } },
    })
  })

  it('a bad email is bad_request and nothing is written', () => {
    const s = store()
    const before = s.snapshot()
    expect(s.run(setNote(ID(1), '', NOTE))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.run(setNote(ID(2), ['advocate:1', 'example.com'].join('@'), NOTE))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.run(setNote(ID(3), 42 as unknown as string, NOTE))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('a damaged stored note reads as none and never blocks a page; the next good note replaces it', () => {
    for (const bad of [42, { text: NOTE }, ['x'], 'https://example.com', 'one\ntwo']) {
      const values = new Map<string, unknown>([[noteKey(EMAIL), bad]])
      expect(readNote(values, EMAIL)).toBe('')
    }
    const s = store({ [noteKey(EMAIL)]: 42 })
    expect(s.run(setNote(ID(1), EMAIL, NOTE))).toMatchObject({
      ok: true, value: { result: 'applied', before: { text: '' }, after: { text: NOTE } },
    })
    expect(s.data.get(noteKey(EMAIL))).toBe(NOTE)
  })

  it('a v1 done record under the same id is bad_request and nothing is written', () => {
    const s = store({
      [noteKey(EMAIL)]: NOTE,
      [adminDoneKey(ID(9))]: {
        response: { result: 'applied', before: false, after: true }, kvStep: null, outcome: 'applied', atMs: NOW,
        bodyHash: 'h',
      },
    })
    const before = s.snapshot()
    expect(s.run(setNote(ID(9), EMAIL, 'Another note'))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('a done record of another later act under the same id is bad_request too', () => {
    const s = store({
      [adminDoneKey(ID(10))]: {
        op: 'pauseAll', response: { result: 'applied', before: { drafting: true, ik: true, dictation: true },
          after: { drafting: true, ik: true, dictation: true } }, kvStep: null, outcome: 'applied', atMs: NOW,
        bodyHash: 'h',
      },
    })
    const before = s.snapshot()
    expect(s.run(setNote(ID(10), EMAIL, NOTE))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('one atomic write set: the note, the audit row and the done record go out together', () => {
    const applied = applyAdminLaterOp(new Map(), setNote(ID(1), EMAIL, NOTE))
    expect(applied.result.ok).toBe(true)
    const writes = applied.writes
    expect(writes.get(noteKey(EMAIL))).toBe(NOTE)
    expect(writes.get(adminDoneKey(ID(1)))).toMatchObject({ op: 'setNote' })
    expect(writes.get(AUDIT_SEQ)).toBe(1)
    expect(writes.get('audit:2030-01:1')).toMatchObject({
      action: 'set-note', email: EMAIL, service: null, amount: null, paused: null,
    })
    expect(JSON.stringify(writes.get('audit:2030-01:1'))).not.toContain(NOTE)
    expect(JSON.stringify(writes.get(adminDoneKey(ID(1))))).not.toContain(NOTE)
    expect(writes.has(adminRateKey('sub-admin', '2030-01-15T10'))).toBe(true)
  })

  it('the act reads its note key', () => {
    const keys = adminLaterKeys(setNote(ID(1), ['ADVOCATE', 'EXAMPLE.COM'].join('@'), NOTE))
    expect(keys).toContain(['advocateNote:advocate', 'example.com'].join('@'))
  })

  it('the daily sweep recognises a setNote done record', () => {
    const record = {
      op: 'setNote', response: { result: 'applied', before: { text: '' }, after: { text: '' } }, kvStep: null,
      outcome: 'applied', atMs: NOW, bodyHash: 'h',
    }
    const key = adminDoneKey(ID(1))
    expect(sweepAdmin(new Map([[key, record]]), Date.UTC(2031, 0, 15)).get(key)).toBeNull()
    expect(sweepAdmin(new Map([[key, record]]), Date.UTC(2030, 10, 15)).has(key)).toBe(false)
  })

  it('a note is refused while an allow-list change (a removal) of the address is running', () => {
    const lock = { idempotencyId: ID(50), seq: 2, atMs: NOW - 1000, token: 'token-1' }
    const s = store({ [adminAllowBusyKey(EMAIL)]: lock, [noteKey(EMAIL)]: NOTE })
    const before = s.snapshot()
    expect(s.run(setNote(ID(1), EMAIL, 'Another note'))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
    expect(s.auditRows()).toHaveLength(0)
    // A stale lock (60 s old) no longer refuses the note.
    const stale = store({ [adminAllowBusyKey(EMAIL)]: { ...lock, atMs: NOW - 60_000 } })
    expect(stale.run(setNote(ID(2), EMAIL, 'Another note'))).toMatchObject({ ok: true })
    expect(stale.data.get(noteKey(EMAIL))).toBe('Another note')
  })

  it('a note is refused after the latest completed allow-list change was a removal', () => {
    const latest = { idempotencyId: ID(51), change: 'remove', atMs: NOW - 2000, seq: 2 }
    const s = store({ [adminAllowLatestKey(EMAIL)]: latest, [noteKey(EMAIL)]: NOTE })
    const before = s.snapshot()
    expect(s.run(setNote(ID(1), EMAIL, 'Another note'))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('removing the note with empty text goes through for an address off the list and while its removal runs', () => {
    const lock = { idempotencyId: ID(52), seq: 3, atMs: NOW - 1000, token: 'token-2' }
    const latest = { idempotencyId: ID(52), change: 'remove', atMs: NOW - 2000, seq: 3 }
    const s = store({
      [adminAllowBusyKey(EMAIL)]: lock, [adminAllowLatestKey(EMAIL)]: latest, [noteKey(EMAIL)]: NOTE,
    })
    expect(s.run(setNote(ID(1), EMAIL, ''))).toEqual({
      ok: true, kvStep: null, value: { result: 'applied', before: { text: NOTE }, after: { text: '' } },
    })
    expect(s.data.has(noteKey(EMAIL))).toBe(false)
  })

  it('adding an advocate again deletes a left-over note only when the address was not on the list before', () => {
    const allowStart = (id: string, change: 'add' | 'remove') => ({
      op: 'adminAct', session, nowMs: NOW, idempotencyId: id, bodyHash: 'h-' + id,
      act: { act: 'allowStart', change, email: EMAIL, account: ACC },
    }) as const
    // Last completed change was a removal: the address was not on the list before this add, so the leftover note goes.
    const afterRemove = applyAdminOp(new Map<string, unknown>([
      [adminAllowLatestKey(EMAIL), { idempotencyId: ID(53), change: 'remove', atMs: NOW - 2000, seq: 2 }],
      [noteKey(EMAIL), NOTE],
    ]), allowStart(ID(54), 'add'))
    expect(afterRemove.writes.get(noteKey(EMAIL))).toBeNull()
    // Last completed change was an add: the address was already on the list and keeps its note.
    const afterAdd = applyAdminOp(new Map<string, unknown>([
      [adminAllowLatestKey(EMAIL), { idempotencyId: ID(55), change: 'add', atMs: NOW - 2000, seq: 1 }],
      [noteKey(EMAIL), NOTE],
    ]), allowStart(ID(56), 'add'))
    expect(afterAdd.writes.has(noteKey(EMAIL))).toBe(false)
    // The add step reads the address's note key.
    const op = allowStart(ID(57), 'add')
    expect(adminKeys(op)).toContain(noteKey(EMAIL))
  })

  it('a new add drops a left-over note after a removal that started and never finished (stale lock)', () => {
    const data = new Map<string, unknown>([[noteKey(EMAIL), NOTE]])
    // 1. A real add completes ok: the address is on the list and its note stays.
    const addStart = runAct(data, allowStartOp(ID(60), 'add'))
    expect(addStart.result).toMatchObject({ ok: true, kvStep: 'put' })
    const addFinish = runAct(data, allowFinishOp(ID(60), 'add', 'ok', lockTokenOf(addStart.result)))
    expect(addFinish.result).toMatchObject({ ok: true })
    expect(data.get(noteKey(EMAIL))).toBe(NOTE)
    // 2. A removal starts (its KV delete happens; its allowFinish never arrives) and its lock goes stale.
    const removeStart = runAct(data, allowStartOp(ID(61), 'remove', NOW + 1000))
    expect(removeStart.result).toMatchObject({ ok: true, kvStep: 'delete' })
    expect(data.get(adminDoneKey(ID(61)))).toMatchObject({ outcome: 'started', kvStep: 'delete' })
    expect(data.get(noteKey(EMAIL))).toBe(NOTE)
    // 3. A new add with a new id starts after the lock is stale: the started, unfinished removal counts as a removal.
    const nextAdd = runAct(data, allowStartOp(ID(62), 'add', NOW + 62_000))
    expect(nextAdd.result).toMatchObject({ ok: true, kvStep: 'put' })
    expect(nextAdd.writes.get(noteKey(EMAIL))).toBeNull()
    expect(data.has(noteKey(EMAIL))).toBe(false)
  })

  it('a repeat of the same add id never deletes a left-over note', () => {
    // A completed add: repeating the same id answers repeat and leaves the note alone.
    const data = new Map<string, unknown>()
    const first = runAct(data, allowStartOp(ID(70), 'add'))
    expect(runAct(data, allowFinishOp(ID(70), 'add', 'ok', lockTokenOf(first.result))).result).toMatchObject({ ok: true })
    data.set(noteKey(EMAIL), NOTE)
    const repeat = runAct(data, allowStartOp(ID(70), 'add', NOW + 1000))
    expect(repeat.result).toMatchObject({ ok: true, value: { result: 'repeat' } })
    expect(repeat.writes.has(noteKey(EMAIL))).toBe(false)
    expect(data.get(noteKey(EMAIL))).toBe(NOTE)
    // A repeat of an unfinished add leaves the note too, even when the latest completed change is a removal.
    const other = new Map<string, unknown>([
      [noteKey(EMAIL), NOTE],
      [adminAllowLatestKey(EMAIL), { idempotencyId: ID(71), change: 'remove', atMs: NOW - 2000, seq: 1 }],
      [adminDoneKey(ID(72)), {
        response: { result: 'applied', before: false, after: true }, kvStep: 'put', outcome: 'started', atMs: NOW - 1000,
        bodyHash: 'h-' + ID(72), seq: 2,
      }],
    ])
    const again = runAct(other, allowStartOp(ID(72), 'add'))
    expect(again.result).toMatchObject({ ok: true, value: { result: 'repeat' } })
    expect(again.writes.has(noteKey(EMAIL))).toBe(false)
    expect(other.get(noteKey(EMAIL))).toBe(NOTE)
  })

  it('an add of an address that is still allowed keeps its note', () => {
    const data = new Map<string, unknown>([[noteKey(EMAIL), NOTE]])
    const first = runAct(data, allowStartOp(ID(80), 'add'))
    expect(runAct(data, allowFinishOp(ID(80), 'add', 'ok', lockTokenOf(first.result))).result).toMatchObject({ ok: true })
    const again = runAct(data, allowStartOp(ID(81), 'add', NOW + 1000))
    expect(again.result).toMatchObject({ ok: true, kvStep: 'put' })
    expect(again.writes.has(noteKey(EMAIL))).toBe(false)
    expect(data.get(noteKey(EMAIL))).toBe(NOTE)
  })

  it('an unfinished removal counts only when its seq is newer than the latest completed add', () => {
    const allowStart = (id: string) => ({
      op: 'adminAct', session, nowMs: NOW, idempotencyId: id, bodyHash: 'h-' + id,
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    }) as const
    const startedRemove = (seq: number) => ({
      response: { result: 'applied', before: true, after: false }, kvStep: 'delete', outcome: 'started',
      atMs: NOW - 1000, bodyHash: 'h-r', seq,
    })
    const staleLock = (id: string, seq: number) => ({ idempotencyId: id, seq, atMs: NOW - 60_000, token: 'tok-1' })
    // Older unfinished removal (seq 2) after a newer completed add (seq 3): the address is still allowed, note stays.
    const older = applyAdminOp(new Map<string, unknown>([
      [adminAllowLatestKey(EMAIL), { idempotencyId: ID(60), change: 'add', atMs: NOW - 2000, seq: 3 }],
      [adminAllowBusyKey(EMAIL), staleLock(ID(61), 2)],
      [adminDoneKey(ID(61)), startedRemove(2)],
      [noteKey(EMAIL), NOTE],
    ]), allowStart(ID(62)))
    expect(older.writes.has(noteKey(EMAIL))).toBe(false)
    // Newer unfinished removal (seq 4) after an older completed add (seq 3): the address was removed, note goes.
    const newer = applyAdminOp(new Map<string, unknown>([
      [adminAllowLatestKey(EMAIL), { idempotencyId: ID(63), change: 'add', atMs: NOW - 2000, seq: 3 }],
      [adminAllowBusyKey(EMAIL), staleLock(ID(64), 4)],
      [adminDoneKey(ID(64)), startedRemove(4)],
      [noteKey(EMAIL), NOTE],
    ]), allowStart(ID(65)))
    expect(newer.writes.get(noteKey(EMAIL))).toBeNull()
    // No completed change yet: an unfinished removal (seq 1) counts.
    const first = applyAdminOp(new Map<string, unknown>([
      [adminAllowBusyKey(EMAIL), staleLock(ID(66), 1)],
      [adminDoneKey(ID(66)), startedRemove(1)],
      [noteKey(EMAIL), NOTE],
    ]), allowStart(ID(67)))
    expect(first.writes.get(noteKey(EMAIL))).toBeNull()
    // The second key pass reads that unfinished removal's done record.
    const firstPass = new Map<string, unknown>([[adminAllowBusyKey(EMAIL), staleLock(ID(68), 2)]])
    expect(adminKeys(allowStart(ID(69)), firstPass)).toContain(adminDoneKey(ID(68)))
  })

  it('a note reads its address allow-list keys for a note, and not for its removal', () => {
    expect(adminLaterKeys(setNote(ID(1), EMAIL, NOTE))).toContain(adminAllowBusyKey(EMAIL))
    expect(adminLaterKeys(setNote(ID(1), EMAIL, NOTE))).toContain(adminAllowLatestKey(EMAIL))
    expect(adminLaterKeys(setNote(ID(1), EMAIL, ''))).not.toContain(adminAllowBusyKey(EMAIL))
    expect(adminLaterKeys(setNote(ID(1), EMAIL, ''))).not.toContain(adminAllowLatestKey(EMAIL))
  })
})
