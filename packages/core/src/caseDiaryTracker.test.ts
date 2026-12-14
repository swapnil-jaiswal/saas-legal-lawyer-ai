// Piece S4A-3: the one value the diary writes, and the proof that a diary never doubles a matter in the lists and
// never works a date out.
import { describe, expect, it } from 'vitest'
import type { DiaryEntry } from './caseDiary'
import { diaryNextDate, nextDatePatch } from './caseDiaryTracker'
import { trackerRows } from './tracker'
import { dueList } from './drafts'
import type { DraftMeta } from './types'

const T1 = '2030-01-10T10:00:00.000Z'
const T2 = '2030-01-10T10:00:01.000Z'

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20', courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt: T1, removedAt: null, ...over,
})

/** A draft's meta, plus the marker this stream adds to it. The marker is a plain string here, not DraftMeta's two
 *  words: these cases feed a stored word this build never writes ('DIARY', ' diary', '') and must still see it read as
 *  the advocate's own. */
type TestMeta = Omit<DraftMeta, 'nextDateFrom'> & { nextDateFrom?: string }

const meta = (over: Partial<TestMeta> = {}): TestMeta => ({
  id: 'm1', title: 'Invented bail plea', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: T1, updatedAt: T1, versions: { d1: 1 }, revision: 1, deleted: false, ...over,
})

// A stored word the type does not name reaches the screens as a DraftMeta too: it is read from a file, not typed by this
// build. These two calls are the only places the cases hand such a record to a screen.
const asDraft = (value: TestMeta): DraftMeta => value as unknown as DraftMeta

describe('diaryNextDate', () => {
  it('names the next date of the latest hearing', () => {
    const entries = [entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: '2026-05-20' }),
      entry({ id: 'e2', hearingDate: '2026-06-11', nextDate: '2026-07-30' })]
    expect(diaryNextDate(entries)).toBe('2026-07-30')
  })

  it('passes over an entry with no next date and over an entry with no hearing date', () => {
    const entries = [entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: null }),
      entry({ id: 'e2', hearingDate: null, nextDate: '2026-09-01' }),
      entry({ id: 'e3', hearingDate: '2026-03-01', nextDate: '2026-03-20' })]
    expect(diaryNextDate(entries)).toBe('2026-03-20')
  })

  it('ignores a removed entry and an empty list, and works no date out of a hearing date', () => {
    expect(diaryNextDate([entry({ id: 'e1', removedAt: T2, updatedAt: T2 })])).toBeNull()
    expect(diaryNextDate([])).toBeNull()
    expect(diaryNextDate([entry({ hearingDate: '2026-04-02', nextDate: null })])).toBeNull()
  })
})

describe('nextDatePatch', () => {
  const entries = [entry({ id: 'e1', hearingDate: '2026-06-11', nextDate: '2026-07-30' })]

  it('fills an empty next date the advocate never set', () => {
    expect(nextDatePatch(meta(), entries)).toEqual({ nextDate: '2026-07-30', nextDateFrom: 'diary' })
  })

  it('leaves a next date the advocate set by hand, whatever the diary says', () => {
    expect(nextDatePatch(meta({ nextDate: '2026-08-01' }), entries)).toBeNull()
    expect(nextDatePatch(meta({ nextDate: '2026-08-01', nextDateFrom: 'advocate' }), entries)).toBeNull()
    expect(nextDatePatch(meta({ nextDate: null, nextDateFrom: 'advocate' }), entries)).toBeNull()
    expect(nextDatePatch(meta({ nextDate: '2026-08-01', nextDateFrom: 'DIARY' }), entries)).toBeNull()
  })

  it('keeps a value the diary owns up to date and clears it when the diary names none', () => {
    expect(nextDatePatch(meta({ nextDate: '2026-07-30', nextDateFrom: 'diary' }), entries)).toBeNull()
    expect(nextDatePatch(meta({ nextDate: '2026-06-01', nextDateFrom: 'diary' }), entries))
      .toEqual({ nextDate: '2026-07-30', nextDateFrom: 'diary' })
    expect(nextDatePatch(meta({ nextDate: '2026-06-01', nextDateFrom: 'diary' }), []))
      .toEqual({ nextDate: null, nextDateFrom: 'diary' })
  })

  it('writes the next date and nothing else: no due date, no order note, no limit', () => {
    const patch = nextDatePatch(meta(), entries)
    expect(Object.keys(patch ?? {}).sort()).toEqual(['nextDate', 'nextDateFrom'])
  })
})

describe('the lists', () => {
  const today = '2026-05-01'
  const three = [entry({ id: 'e1', hearingDate: '2026-04-02', nextDate: '2026-05-20' }),
    entry({ id: 'e2', hearingDate: '2026-06-11', nextDate: '2026-07-30' }),
    entry({ id: 'e3', hearingDate: '2026-03-01', nextDate: null })]

  it('lists one matter once however many hearings its diary holds', () => {
    const patch = nextDatePatch(meta(), three)
    const filled = meta({ nextDate: patch?.nextDate ?? null, nextDateFrom: 'diary' })
    const rows = trackerRows([asDraft(filled)], {}, today)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.due).toBe('2026-07-30')
    expect(dueList([asDraft(filled)], today, 400).map((row) => row.id)).toEqual(['m1'])
  })

  it('leaves the due date of the draft exactly as it was', () => {
    const draft = meta({ dueDate: '2026-05-05' })
    nextDatePatch(draft, three)
    expect(draft.dueDate).toBe('2026-05-05')
  })

  it('counts a draft with no diary exactly as it counted before', () => {
    expect(nextDatePatch(meta({ nextDate: '2026-05-20' }), [])).toBeNull()
    expect(trackerRows([asDraft(meta({ nextDate: '2026-05-20' }))], {}, today)).toHaveLength(1)
  })
})
