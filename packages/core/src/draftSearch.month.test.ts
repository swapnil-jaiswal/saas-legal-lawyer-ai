// The month filter and the week filter are judged separately when the week crosses the end of the month.
import { describe, expect, it } from 'vitest'
import { searchDraftIds, type SearchEntry } from './draftSearch'

const entry = (id: string, nextDate: string | null): SearchEntry => ({
  id, docType: 'petition', status: 'in_progress', nextDate, searchText: '',
})

describe('the month filter at the end of December 2026', () => {
  const rows = [
    entry('dec31', '2026-12-31'),
    entry('jan1', '2027-01-01'),
    entry('jan4', '2027-01-04'),
  ]

  it('leaves 1 January 2027 out of this month on 30 December 2026', () => {
    expect(searchDraftIds(rows, '', { nextDate: 'month' }, '2026-12-30')).toEqual(['dec31'])
  })

  it('keeps 1 January 2027 in this week on 30 December 2026', () => {
    expect(searchDraftIds(rows, '', { nextDate: 'week' }, '2026-12-30')).toEqual(['dec31', 'jan1'])
  })

  it('still gives the rest of the same month for both filters away from the end of the month', () => {
    expect(searchDraftIds(rows, '', { nextDate: 'month' }, '2026-12-13')).toEqual(['dec31'])
    expect(searchDraftIds(rows, '', { nextDate: 'week' }, '2026-12-13')).toEqual([])
  })
})
