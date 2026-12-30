import { describe, expect, it } from 'vitest'
import { foldSearchText, searchDraftIds, type SearchEntry } from './draftSearch'
import type { DraftStatus } from './types'

const entry = (id: string, over: Partial<SearchEntry> = {}): SearchEntry => ({
  id,
  docType: 'petition',
  status: 'in_progress' as DraftStatus,
  nextDate: null,
  searchText: '',
  ...over,
})

describe('searchDraftIds', () => {
  it('stays quick with five hundred drafts, and still answers exactly', () => {
    const many: SearchEntry[] = Array.from({ length: 500 }, (_, index) =>
      entry(`id-${index}`, {
        docType: index % 2 === 0 ? 'petition' : 'stay',
        nextDate: index % 5 === 0 ? '2026-12-13' : null,
        searchText: foldSearchText(`Invented draft ${index} ${index % 7 === 0 ? 'Zorvan Quillfeather' : 'Mirel Tandakar'} 1024`),
      }))
    const started = Date.now()
    const found = searchDraftIds(many, 'zorvan 1024', {}, '2026-12-13')
    expect(found).toHaveLength(Math.ceil(500 / 7))
    expect(searchDraftIds(many, '', { nextDate: 'week' }, '2026-12-13')).toHaveLength(100)
    expect(Date.now() - started).toBeLessThan(500)
  })
})
