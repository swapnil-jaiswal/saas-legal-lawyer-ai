// FX1 finding 1: the next date the advocate typed, met at a sync by a diary that names a date of its own. A typed date
// (the marker 'advocate', or no marker at all and a date already there) always wins over a date the diary filled,
// whichever record is the newer one; a date cleared by hand stays cleared; two typed dates that differ keep the copy
// rule. Both diaries' entries are kept and the answer never depends on which side is named first. Made-up words only.
import { describe, expect, it } from 'vitest'
import type { DiaryEntry } from './caseDiary'
import { readDiary } from './caseDiary'
import { mergeDrafts } from './drafts'
import type { DraftMeta, DraftRecord, IsoDateTime } from './types'

const NOW = '2031-03-01T10:00:00.000Z'
const EARLY = '2031-03-01T10:00:01.000Z'
const LATE = '2031-03-01T10:00:02.000Z'
const LATER = '2031-03-01T10:00:03.000Z'

const record = (over: Partial<DraftMeta> = {}, diary: readonly DiaryEntry[] = []): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id: 'm1', title: 'Invented bail plea', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: NOW, updatedAt: NOW, versions: { d1: 1 }, revision: 1, deleted: false,
    ...over,
  },
  body: { kind: 'matter', version: 2, bareFacts: 'Invented facts of an invented matter.', diary: [...diary] },
})

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: '', nextDate: null, courtOrJudge: '', toDo: '',
  createdAt: EARLY, updatedAt: EARLY, removedAt: null, ...over,
})

const ids = (value: unknown): string[] => readDiary(value).map((one) => one.id)

/** The typed date lives on the older record; the later record only added a hearing that names a date of its own. */
const typedFirst = record({ versions: { d1: 1 }, revision: 1, updatedAt: EARLY, nextDate: '2026-12-24', nextDateFrom: 'advocate' },
  [entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: null })])
const heardLater = record({ versions: { d2: 1 }, revision: 1, updatedAt: LATE, nextDate: null },
  [entry({ id: 'e2', hearingDate: '2026-06-11', nextDate: '2026-05-20', createdAt: LATE, updatedAt: LATE })])

describe('a next date the advocate typed, met by a diary date at a sync', () => {
  it('keeps the typed date, joins both hearings and makes no copy', () => {
    const merged = mergeDrafts(typedFirst, heardLater, NOW, () => 'copy-1')
    expect(merged.conflictCopy).toBeNull()
    expect(merged.record?.meta.nextDate).toBe('2026-12-24')
    expect(merged.record?.meta.nextDateFrom).toBe('advocate')
    expect(ids(merged.record?.body.diary)).toEqual(['e1', 'e2'])
  })

  it('gives the same answer whichever side is named first', () => {
    const left = mergeDrafts(typedFirst, heardLater, NOW, () => 'copy-1')
    const right = mergeDrafts(heardLater, typedFirst, NOW, () => 'copy-1')
    expect(right.record?.meta.nextDate).toBe(left.record?.meta.nextDate)
    expect(right.record?.meta.nextDateFrom).toBe(left.record?.meta.nextDateFrom)
    expect(right.record?.meta).toEqual(left.record?.meta)
    expect(ids(right.record?.body.diary)).toEqual(ids(left.record?.body.diary))
  })

  it('keeps a typed date that carries no marker at all, from a build before the marker existed', () => {
    const old = record({ versions: { d1: 1 }, revision: 1, updatedAt: EARLY, nextDate: '2026-12-24' },
      [entry({ id: 'e1', hearingDate: '2026-04-02' })])
    const merged = mergeDrafts(old, heardLater, NOW, () => 'copy-1')
    expect(merged.record?.meta.nextDate).toBe('2026-12-24')
    expect(merged.record?.meta.nextDateFrom).toBeUndefined()
    expect(ids(merged.record?.body.diary)).toEqual(['e1', 'e2'])
  })

  it('leaves a date the advocate cleared by hand empty', () => {
    const cleared = record({ versions: { d1: 1 }, revision: 1, updatedAt: EARLY, nextDate: null, nextDateFrom: 'advocate' },
      [entry({ id: 'e1', hearingDate: '2026-04-02' })])
    const merged = mergeDrafts(cleared, heardLater, NOW, () => 'copy-1')
    expect(merged.record?.meta.nextDate).toBeNull()
    expect(merged.record?.meta.nextDateFrom).toBe('advocate')
    expect(ids(merged.record?.body.diary)).toEqual(['e1', 'e2'])
  })

  it('keeps the copy rule when the two typed dates differ, and both dates survive', () => {
    const otherTyped = record({ versions: { d2: 1 }, revision: 1, updatedAt: LATER, nextDate: '2027-01-05', nextDateFrom: 'advocate' },
      [entry({ id: 'e2', hearingDate: '2026-06-11', createdAt: LATER, updatedAt: LATER })])
    const merged = mergeDrafts(typedFirst, otherTyped, NOW, () => 'copy-1')
    expect(merged.conflictCopy).not.toBeNull()
    const kept = [merged.record?.meta.nextDate, merged.conflictCopy?.meta.nextDate].sort()
    expect(kept).toEqual(['2026-12-24', '2027-01-05'])
    // The later record wins the draft as it is, as every other field already rules.
    expect(merged.winner).toBe('remote')
    expect(merged.record?.meta.nextDate).toBe('2027-01-05')
    expect(merged.conflictCopy?.meta.nextDate).toBe('2026-12-24')
    expect(merged.conflictCopy?.meta.nextDateFrom).toBe('advocate')
    // The same answer from the other side.
    const flipped = mergeDrafts(otherTyped, typedFirst, NOW, () => 'copy-1')
    expect(flipped.record?.meta.nextDate).toBe('2027-01-05')
    expect(flipped.conflictCopy?.meta.nextDate).toBe('2026-12-24')
  })

  it('still fills an empty date from the joined diary when nobody typed one', () => {
    const blankOne = record({ versions: { d1: 1 }, revision: 1, updatedAt: EARLY }, [entry({ id: 'e1', hearingDate: '2026-04-02' })])
    const merged = mergeDrafts(blankOne, heardLater, NOW, () => 'copy-1')
    expect(merged.conflictCopy).toBeNull()
    expect(merged.record?.meta.nextDate).toBe('2026-05-20')
    expect(merged.record?.meta.nextDateFrom).toBe('diary')
  })
})

// The next date a diary names is the one of its latest hearing, so a typed date must not be handed back by a hearing
// that is later still. Written as a date and time the record holds, so the check reads the same as a stored record.
describe('a typed date and a hearing that is later still', () => {
  it('keeps the typed date even when the joined diary names a later one', () => {
    const late = '2031-03-01T10:00:09.000Z' as IsoDateTime
    const typed = record({ versions: { d1: 1 }, revision: 1, updatedAt: EARLY, nextDate: '2026-05-20', nextDateFrom: 'advocate' },
      [entry({ id: 'e1', hearingDate: '2026-04-02' })])
    const laterHearing = record({ versions: { d2: 1 }, revision: 1, updatedAt: late, nextDate: '2026-05-20', nextDateFrom: 'diary' },
      [entry({ id: 'e2', hearingDate: '2026-09-09', nextDate: '2026-11-11', createdAt: late, updatedAt: late })])
    const merged = mergeDrafts(typed, laterHearing, NOW, () => 'copy-1')
    expect(merged.record?.meta.nextDate).toBe('2026-05-20')
    expect(merged.record?.meta.nextDateFrom).toBe('advocate')
    expect(ids(merged.record?.body.diary)).toEqual(['e1', 'e2'])
  })
})
