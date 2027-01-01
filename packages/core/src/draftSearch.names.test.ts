// A Hindi title and party name are found typed in either script, whichever script the draft holds them in.
// Written before the code. All names are invented.
import { describe, expect, it } from 'vitest'
import { draftSearchText, nameSearchKeys, searchDraftIds, type SearchEntry } from './draftSearch'

const find = (title: string, parties: readonly string[], query: string): string[] => {
  const entry: SearchEntry = {
    id: 'a',
    searchText: draftSearchText({ title, parties }),
    nameKeys: nameSearchKeys([title, ...parties]),
  }
  return searchDraftIds([entry], query, {}, '2026-12-13')
}

describe('a title and party name stored in Latin letters', () => {
  it('is found typed in Devanagari', () => {
    expect(find('Sita Devi petition', ['Sita Devi'], 'सीता')).toEqual(['a'])
    expect(find('Sita Devi petition', ['Sita Devi'], 'देवी')).toEqual(['a'])
    expect(find('Sita Devi petition', ['Sita Devi'], 'sita')).toEqual(['a'])
  })
})

describe('a title and party name stored in Devanagari', () => {
  it('is found typed in Latin letters and in Devanagari', () => {
    expect(find('राम कुमार की याचिका', ['सीता देवी'], 'ram')).toEqual(['a'])
    expect(find('राम कुमार की याचिका', ['सीता देवी'], 'sita')).toEqual(['a'])
    expect(find('राम कुमार की याचिका', ['सीता देवी'], 'देवी')).toEqual(['a'])
  })
})
