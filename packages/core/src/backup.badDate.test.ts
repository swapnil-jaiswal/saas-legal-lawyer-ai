// A mistyped year in a draft's dueDate or nextDate must not refuse the whole backup: only that date is cleared, and
// every draft in the file still restores. Made-up names only; the password is assembled at runtime.
import { describe, expect, it } from 'vitest'
import type { BackupPayload, DraftRecord } from './types'
import { checkBackupPayload, decryptBackup, encryptBackup, wasRestoredWithClearedDate } from './backup'
import { clearBadDraftDates } from './drafts'

const PASSWORD = 'correct ' + 'horse 1'

const draft = (id: string, title: string, dueDate: string | null, nextDate: string | null = null): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title,
    status: 'in_progress',
    dueDate: dueDate as DraftRecord['meta']['dueDate'],
    urgent: false,
    nextDate: nextDate as DraftRecord['meta']['nextDate'],
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { devA: 1 },
    revision: 1,
    deleted: false,
  },
  body: { note: `invented body ${id}` },
})

const open = async (drafts: DraftRecord[]): Promise<BackupPayload> => {
  const file = await encryptBackup(
    { schemaVersion: 1, exportedAt: '2026-12-21T10:00:00Z', drafts },
    PASSWORD,
    { iterations: 1000 },
  )
  return decryptBackup(file, PASSWORD)
}

describe('a backup that holds a bad date', () => {
  it('restores the good draft and clears only the bad date, naming that draft', async () => {
    const good = draft('d1', 'Invented good draft', '2026-12-20')
    const bad = draft('d2', 'Invented bad date draft', '20266-01-05', '2026-13-40')
    const read = await open([good, bad])
    expect(read.drafts).toHaveLength(2)
    expect(read.drafts[0]).toEqual(good)
    expect(read.drafts[0]!.meta.dueDate).toBe('2026-12-20')
    expect(read.drafts[1]!.meta.dueDate).toBeNull()
    expect(read.drafts[1]!.meta.nextDate).toBeNull()
    expect(read.drafts[1]!.meta.title).toBe('Invented bad date draft')
    expect(wasRestoredWithClearedDate(read.drafts[1]!)).toBe(true)
    expect(wasRestoredWithClearedDate(read.drafts[0]!)).toBe(false)
  })

  it('clears a year below 1000 like any other bad date', async () => {
    const early = draft('d3', 'Invented early year draft', '0002-12-12', '0999-12-31')
    const read = await open([early])
    expect(read.drafts).toHaveLength(1)
    expect(read.drafts[0]!.meta.dueDate).toBeNull()
    expect(read.drafts[0]!.meta.nextDate).toBeNull()
    expect(wasRestoredWithClearedDate(read.drafts[0]!)).toBe(true)
  })

  it('a backup made from current valid data always passes the import check', async () => {
    const drafts = [
      draft('d1', 'Invented dated draft', '2026-12-20', '2027-01-05'),
      draft('d2', 'Invented undated draft', null),
    ]
    const payload: BackupPayload = {
      schemaVersion: 1, exportedAt: '2026-12-21T10:00:00.000Z', drafts,
      settings: { reportOrder: ['LiveLaw'] },
    }
    expect(() => checkBackupPayload(payload)).not.toThrow()
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    await expect(decryptBackup(file, PASSWORD)).resolves.toMatchObject({ drafts })
  })

  it('repairs an old draft whose meta has no dueDate or nextDate key at all, filling both as null', async () => {
    const old = draft('d4', 'Invented keyless draft', null, null)
    const meta = old.meta as unknown as Record<string, unknown>
    delete meta.dueDate
    delete meta.nextDate
    const payload = { schemaVersion: 1, exportedAt: '2026-12-21T10:00:00Z', drafts: [old] }
    expect(() => checkBackupPayload(payload)).not.toThrow()
    const read = await open([old])
    expect(read.drafts).toHaveLength(1)
    expect(read.drafts[0]!.meta.dueDate).toBeNull()
    expect(read.drafts[0]!.meta.nextDate).toBeNull()
    expect(Object.prototype.hasOwnProperty.call(read.drafts[0]!.meta, 'dueDate')).toBe(true)
    expect(Object.prototype.hasOwnProperty.call(read.drafts[0]!.meta, 'nextDate')).toBe(true)
    expect(read.drafts[0]!.meta.title).toBe('Invented keyless draft')
    expect(wasRestoredWithClearedDate(read.drafts[0]!)).toBe(true)
  })

  it('still refuses a bad date in a draft from current data at the export check only when the file is unusable', () => {
    const unusable = { schemaVersion: 1, exportedAt: '2026-12-21T10:00:00Z', drafts: [{ ...draft('d1', 'Invented draft', null), body: 'not an object' }] }
    expect(() => checkBackupPayload(unusable)).toThrow()
  })
})

describe('clearBadDraftDates', () => {
  it('returns the same record when both dates are stored dates', () => {
    const clean = draft('d1', 'Invented clean draft', '2026-12-20', '2027-01-05')
    expect(clearBadDraftDates(clean)).toBe(clean)
  })

  it('fills a missing dueDate or nextDate key as null, like a bad value, and keeps a good other date', () => {
    const old = draft('d5', 'Invented keyless draft', null, '2027-01-05')
    const meta = old.meta as unknown as Record<string, unknown>
    delete meta.dueDate
    const cleared = clearBadDraftDates(old)
    expect(cleared).not.toBe(old)
    expect(Object.prototype.hasOwnProperty.call(cleared.meta, 'dueDate')).toBe(true)
    expect(cleared.meta.dueDate).toBeNull()
    expect(cleared.meta.nextDate).toBe('2027-01-05')
    const none = draft('d6', 'Invented keyless draft two', null, null)
    const noneMeta = none.meta as unknown as Record<string, unknown>
    delete noneMeta.dueDate
    delete noneMeta.nextDate
    const both = clearBadDraftDates(none)
    expect(both.meta.dueDate).toBeNull()
    expect(both.meta.nextDate).toBeNull()
    expect(both.meta.title).toBe('Invented keyless draft two')
    expect(none.meta.title).toBe('Invented keyless draft two')
  })

  it('clears an empty string and a five-digit year, keeping every other field', () => {
    const bad = draft('d2', 'Invented bad draft', '20266-01-05', '')
    const cleared = clearBadDraftDates(bad)
    expect(cleared).not.toBe(bad)
    expect(cleared.meta.dueDate).toBeNull()
    expect(cleared.meta.nextDate).toBeNull()
    expect(cleared.meta.title).toBe('Invented bad draft')
    expect(cleared.body).toEqual(bad.body)
    expect(bad.meta.dueDate).toBe('20266-01-05')
    expect(bad.meta.nextDate).toBe('')
  })
})
