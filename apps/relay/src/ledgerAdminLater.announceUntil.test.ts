// Announcement end date in the ledger (CF-2): stored with the announcement as an absolute end instant, carried by
// getMeAdmin, read from old stored values without the field, and recorded in the audit row (date only, never text).
import { describe, expect, it } from 'vitest'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import { ANNOUNCEMENT_KEY, adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const UNTIL = Date.UTC(2030, 0, 16, 18, 29, 59, 999)
/** The last millisecond of an IST calendar day (23:59:59.999 IST), the only end instant the ledger allows. */
const endOfIstDay = (year: number, month: number, day: number): number =>
  Date.UTC(year, month - 1, day) + 86_400_000 - 330 * 60_000 - 1
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}

function store(initial: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(initial))
  const run = <O extends AdminLaterOp>(op: O): AdminLaterResults[O['op']] => {
    const first = new Map<string, unknown>()
    for (const key of adminLaterKeys(op)) if (data.has(key)) first.set(key, data.get(key))
    const values = new Map(first)
    for (const key of adminLaterKeys(op, first)) if (data.has(key)) values.set(key, data.get(key))
    const applied = applyAdminLaterOp(values, op)
    for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
    return applied.result
  }
  const auditRows = () => [...data].filter(([key]) => key.startsWith('audit:')).map(([, value]) => value)
  return { data, run, auditRows }
}

const act = (idempotencyId: string, a: Extract<AdminLaterOp, { op: 'adminLaterAct' }>['act']) =>
  ({ op: 'adminLaterAct', session, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId, act: a }) as const

describe('announcement end date in the ledger', () => {
  it('stores until with the announcement and getMeAdmin answers it beside the text', () => {
    const s = store()
    const res = s.run(act(ID(1), { act: 'announce', text: 'Office closed on Monday.', until: UNTIL }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', before: '', after: 'Office closed on Monday.' } })
    expect(s.data.get(ANNOUNCEMENT_KEY)).toEqual({
      text: 'Office closed on Monday.', id: expect.stringMatching(/^[0-9a-f]{8}$/), until: UNTIL,
    })
    const me = s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY })
    expect(me.announcement).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{8}$/), text: 'Office closed on Monday.', until: UNTIL,
    })
    // The audit row records that an end date was set and its instant, never the text.
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ action: 'announce', email: null, amount: UNTIL })
    expect(JSON.stringify(rows)).not.toContain('Office closed')
  })

  it('a set without until stores no until field and the audit row carries no end date (today\'s shape)', () => {
    const s = store()
    s.run(act(ID(2), { act: 'announce', text: 'Short notice.' }))
    const stored = s.data.get(ANNOUNCEMENT_KEY) as Record<string, unknown>
    expect(stored).toEqual({ text: 'Short notice.', id: expect.stringMatching(/^[0-9a-f]{8}$/) })
    expect('until' in stored).toBe(false)
    expect(s.auditRows()[0]).toMatchObject({ action: 'announce', amount: null })
    expect(s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY }).announcement)
      .toEqual({ id: expect.stringMatching(/^[0-9a-f]{8}$/), text: 'Short notice.' })
  })

  it('the errors read carries the stored announcement text and until, so the admin editor opens with it', () => {
    const s = store()
    const readErrors = () => s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'errors' } })
    const shown = (r: ReturnType<typeof readErrors>): unknown => (r as { ok: true; value: { announcement?: unknown } }).value.announcement
    expect(shown(readErrors())).toBeNull()
    s.run(act(ID(6), { act: 'announce', text: 'Office closed on Monday.', until: UNTIL }))
    expect(shown(readErrors())).toEqual({ text: 'Office closed on Monday.', until: UNTIL })
    s.run(act(ID(7), { act: 'announce', text: 'Short notice.' }))
    const without = shown(readErrors()) as Record<string, unknown>
    expect(without).toEqual({ text: 'Short notice.' })
    expect('until' in without).toBe(false)
    s.run(act(ID(8), { act: 'announce', text: '' }))
    expect(shown(readErrors())).toBeNull()
  })

  it('reads an old stored value without the until field, and clearing removes the whole value', () => {
    const s = store({ [ANNOUNCEMENT_KEY]: { id: '1a2b3c4d', text: 'Old notice.' } })
    expect(s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY }).announcement)
      .toEqual({ id: '1a2b3c4d', text: 'Old notice.' })
    // Setting again without until also drops an earlier until (empty field means shown until removed).
    s.run(act(ID(3), { act: 'announce', text: 'New notice.', until: UNTIL }))
    s.run(act(ID(4), { act: 'announce', text: 'New notice.' }))
    expect('until' in (s.data.get(ANNOUNCEMENT_KEY) as Record<string, unknown>)).toBe(false)
    s.run(act(ID(5), { act: 'announce', text: '' }))
    expect(s.data.has(ANNOUNCEMENT_KEY)).toBe(false)
  })

  it('a retry of an applied announce answers repeat after its end day has passed (AJ LOW / AG LOW 2)', () => {
    const s = store()
    expect(s.run(act(ID(9), { act: 'announce', text: 'Office closed on Monday.', until: UNTIL })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    // The same request (same id, same body hash, same until) is retried a minute after the end instant.
    const later = UNTIL + 60_000
    const lateSession: AdminSessionClaim = {
      ...session, nonceHash: 'hash-late', tokenHash: 'token-late',
      iatSec: Math.floor(later / 1000), expMs: later + 3_600_000, issuedAtMs: later,
    }
    const retry: AdminLaterOp = {
      op: 'adminLaterAct', session: lateSession, nowMs: later, idempotencyId: ID(9),
      bodyHash: 'h-' + ID(9), act: { act: 'announce', text: 'Office closed on Monday.', until: UNTIL },
    }
    expect(s.run(retry)).toMatchObject({
      ok: true, value: { result: 'repeat', before: '', after: 'Office closed on Monday.' },
    })
    expect(s.auditRows()).toHaveLength(1)
  })

  it('a first announce with an end instant outside the allowed window is bad_request and writes nothing', () => {
    const s = store()
    const outside = [endOfIstDay(2030, 1, 14), endOfIstDay(2031, 1, 17), UNTIL - 1, NOW]
    for (const until of outside) {
      const before = JSON.stringify([...s.data].sort())
      expect(s.run(act(ID(10), { act: 'announce', text: 'Office closed on Monday.', until })), String(until))
        .toEqual({ ok: false, reason: 'bad_request' })
      expect(JSON.stringify([...s.data].sort())).toBe(before)
    }
  })
})
