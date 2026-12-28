// A phone and Word write the apostrophe as ’ where a keyboard writes ': a name is found by either. Invented names only.
import { describe, expect, it } from 'vitest'
import { draftSearchText, searchDraftIds } from './draftSearch'

const found = (title: string, query: string): boolean =>
  searchDraftIds([{ id: 'x', searchText: draftSearchText({ title }) }], query, {}, '2031-01-01').length === 1

describe('search and the apostrophe', () => {
  it.each([
    ["Zorvan's appeal", 'Zorvan’s'],
    ['Zorvan’s appeal', "zorvan's"],
    ['D’Zorvan v. State', "d'zorvan"],
    ["D'Zorvan v. State", 'D‘Zorvan'],
  ])('%s is found by %s', (title, query) => {
    expect(found(title, query)).toBe(true)
  })
})
