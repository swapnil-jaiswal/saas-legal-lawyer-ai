// The number of the suit, asked by the paper itself, is found by the search of the drafts. Invented data only.
import { describe, expect, it } from 'vitest'
import { bodySearchFields, draftSearchText, searchDraftIds } from './draftSearch'

const find = (body: unknown, query: string): string[] => {
  const fields = bodySearchFields(body)
  const text = draftSearchText({ title: 'Temporary injunction', parties: fields.parties, caseNumber: fields.caseNumber, diaryNotes: fields.diaryNotes })
  return searchDraftIds([{ id: 'd1', docType: 'injunction_application', status: 'in_progress', nextDate: null, searchText: text }], query, {}, '2026-12-24')
}

describe('the suit number of a paper filed in a suit', () => {
  it('finds the suit number typed as the court-line question answer', () => {
    const body = {
      docTypeId: 'injunction_application',
      parties: [],
      caseDetails: {},
      docAnswers: { court: 'District Court Patna', suit_number: 'Title Suit 45/2026' },
      diary: [],
    }
    expect(find(body, '45/2026')).toEqual(['d1'])
  })

  it('finds the same number when it sits in the case details', () => {
    const body = { parties: [], caseDetails: { caseNumber: 'Title Suit 45/2026' }, diary: [] }
    expect(find(body, '45/2026')).toEqual(['d1'])
  })

  it('holds a number typed in both places once, and reads a damaged answer as nothing', () => {
    const both = { parties: [], caseDetails: { caseNumber: 'Title Suit 45/2026' }, docAnswers: { suit_number: 'Title Suit 45/2026' } }
    expect(bodySearchFields(both).caseNumber).toBe('Title Suit 45/2026')
    expect(bodySearchFields({ docAnswers: { suit_number: true } }).caseNumber).toBe('')
    expect(bodySearchFields({ docAnswers: ['x'] }).caseNumber).toBe('')
  })
})
