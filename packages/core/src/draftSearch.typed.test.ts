// The words a lawyer types for a draft, against the words the draft holds. Invented data only.
import { describe, expect, it } from 'vitest'
import { draftSearchText, searchDraftIds } from './draftSearch'

const find = (fields: Parameters<typeof draftSearchText>[0], query: string): string[] =>
  searchDraftIds([{ id: 'a', searchText: draftSearchText(fields) }], query, {}, '2026-12-13')

describe('a case number stored with a stroke', () => {
  it.each(['1234 of 2024', 'W.P. 1234 of 2024'])('is found by %s', (query) => {
    expect(find({ caseNumber: 'W.P. 1234/2024' }, query)).toEqual(['a'])
  })
})

describe('a case number with the bench in brackets', () => {
  it.each(['1234 of 2024', '1234/2024', '1234 (MB) of 2024'])('is found by %s', (query) => {
    expect(find({ caseNumber: 'Writ Petition No. 1234 (MB) of 2024' }, query)).toEqual(['a'])
  })
  it.each(['234 of 2024', '1234 of 2023'])('is not found by %s', (query) => {
    expect(find({ caseNumber: 'Writ Petition No. 1234 (MB) of 2024' }, query)).toEqual([])
  })
})
