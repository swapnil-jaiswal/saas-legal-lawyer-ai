// A row of the list of dates whose written words and calendar date are different days: the file prints the words, so the
// advocate is told before the download. Invented data only.
import { describe, expect, it } from 'vitest'
import type { ChronologyEntry, MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import { noteIsLeft, notesBeforeDownload, readLeftNotes, setLeftNote } from './notesBeforeDownload'

const row = (over: Partial<ChronologyEntry>): ChronologyEntry => ({ id: 'c-1', date: '2026-03-03', dateText: '3 March 2026',
  event: 'The made-up order was passed.', factIds: [], annexureId: null, quote: null, status: 'confirmed', ...over })
const paper = (entry: ChronologyEntry): MatterBodyV1 => ({ ...emptyMatter(), chronology: [entry] })
const found = (m: MatterBodyV1) => notesBeforeDownload({ matter: m, document: 'petition', template: null, left: readLeftNotes(m) })
  .filter((note) => note.detail === 'row_two_days')

describe('a date row with two different days', () => {
  it('is named, with the row it stands in', () => {
    expect(found(paper(row({ date: '2026-04-09' })))).toMatchObject([{ kind: 'date_order', sectionId: 'list_of_dates', itemId: 'c-1' }])
  })
  it('is named in Hindi words too', () => {
    expect(found(paper(row({ date: '2026-04-09', dateText: '३ मार्च २०२६' })))).toHaveLength(1)
  })
  it.each([
    ['the same day', {}], ['the same day in numbers', { dateText: '03.03.2026' }], ['no calendar date', { date: null }],
    ['no written words', { dateText: '' }], ['words that name no whole date', { dateText: 'early March 2026' }],
    ['a row that is not printed', { date: '2026-04-09', status: 'proposed' as const, quote: 'x' }],
  ])('is not named for %s', (_name, over) => {
    expect(found(paper(row(over)))).toEqual([])
  })
  it('left by the advocate, it comes back when the calendar date changes again', () => {
    const m = paper(row({ date: '2026-04-09' }))
    const note = found(m)[0]!
    const left = setLeftNote(m, note.key, note.fingerprint, true)
    expect(noteIsLeft(readLeftNotes(left), note)).toBe(true)
    expect(found(left)).toEqual([])
    expect(found({ ...left, chronology: [row({ date: '2026-04-10' })] })).toHaveLength(1)
  })
  it('the order of the rows is read from the written words, which the file prints', () => {
    const rows = (second: Partial<ChronologyEntry>): string[] => notesBeforeDownload({
      matter: { ...emptyMatter(), chronology: [row({}), row({ id: 'c-2', ...second })] },
      document: 'petition', template: null, left: readLeftNotes(emptyMatter()) }).map((note) => note.detail)
    expect(rows({ date: '2026-04-09', dateText: '9 February 2026' })).toContain('list_out_of_order')
    expect(rows({ date: '2026-02-09', dateText: '9 April 2026' })).not.toContain('list_out_of_order')
  })
})
