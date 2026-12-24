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
  it.each(['234/2024', '1234 of 2023'])('is not found by %s', (query) => {
    expect(find({ caseNumber: 'Writ Petition No. 1234 (MB) of 2024' }, query)).toEqual([])
  })
})

describe('a case number of several matters, or with a prefix', () => {
  it.each(['Appeals Nos. 1234 & 1235 of 2024', '1234-A of 2024', '1234 (S/B)(Lko) of 2024', 'WP(C)1234 of 2024',
    'W.P.(C)/1234 of 2024', '1234 of the year 2024'])('%s is still found by 1234 of 2024', (caseNumber) => {
    expect(find({ caseNumber }, '1234 of 2024')).toEqual(['a'])
  })
})
