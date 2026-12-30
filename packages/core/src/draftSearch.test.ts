// The search of the drafts list (piece N6). Pure: no store, no clock, no screen. Written before the code.
import { describe, expect, it } from 'vitest'
import {
  bodySearchFields,
  draftSearchText,
  foldSearchText,
  nextDateBucket,
  searchDraftIds,
  searchTerms,
  type SearchEntry,
} from './draftSearch'
import type { DraftStatus } from './types'

const entry = (id: string, over: Partial<SearchEntry> = {}): SearchEntry => ({
  id,
  docType: 'petition',
  status: 'in_progress' as DraftStatus,
  nextDate: null,
  searchText: '',
  ...over,
})

describe('foldSearchText', () => {
  it('reads no difference between capitals', () => {
    expect(foldSearchText('Zorvan QUILLFEATHER')).toBe('zorvan quillfeather')
  })

  it('reads the digits of both scripts as the same digits', () => {
    expect(foldSearchText('वाद संख्या १०२४/२०२३')).toBe('वाद संख्या 1024/2023')
    expect(foldSearchText('1024')).toBe(foldSearchText('१०२४'))
    // The other way round as well: a Latin query finds a Devanagari number.
    expect(foldSearchText('क १०२४')).toContain('1024')
  })

  it('reads a nukta consonant as its plain letter, however it was typed', () => {
    // क़ may be stored precomposed (U+0958) or as क with a nukta: both read as क, so either spelling finds the other.
    expect(foldSearchText('\u0958')).toBe('क')
    expect(foldSearchText('क\u093C')).toBe('क')
    expect(foldSearchText('बड़ा')).toBe(foldSearchText('बडा'))
  })

  it('collapses runs of space and drops zero width characters, so a stored text is found however it was spaced', () => {
    expect(foldSearchText('  a \n\t b  ')).toBe('a b')
    expect(foldSearchText('राम\u200dकुमार')).toBe('रामकुमार')
  })

  it('reads anything that is not a text as no text, never throwing', () => {
    expect(foldSearchText('')).toBe('')
    expect(foldSearchText(undefined as unknown as string)).toBe('')
    expect(foldSearchText(42 as unknown as string)).toBe('')
  })
})

describe('searchTerms', () => {
  it('splits on space, folds every word and drops a repeat', () => {
    expect(searchTerms(' Sharma   LUCKNOW sharma ')).toEqual(['sharma', 'lucknow'])
    expect(searchTerms('१०२४')).toEqual(['1024'])
  })

  it('asks nothing of a blank query, so a blank search hides nothing', () => {
    expect(searchTerms('')).toEqual([])
    expect(searchTerms('   ')).toEqual([])
  })

  it('keeps the work of one query bounded, however long it is', () => {
    const terms = searchTerms(`${'x '.repeat(100)}${'y'.repeat(500)}`)
    expect(terms.length).toBeLessThanOrEqual(12)
    expect(Math.max(...terms.map((term) => term.length))).toBeLessThanOrEqual(64)
  })
})

describe('draftSearchText', () => {
  it('folds every field of a draft into one text', () => {
    const text = draftSearchText({
      title: 'Invented Writ',
      parties: ['Zorvan Quillfeather'],
      caseNumber: '१०२४/२०२३',
      court: 'Invented High Court',
      docType: 'Writ petition',
      diaryNotes: ['matter adjourned'],
      orderNote: 'Urgent',
    })
    for (const needle of ['invented writ', 'zorvan', '1024/2023', 'invented high court', 'writ petition',
      'matter adjourned', 'urgent']) expect(text).toContain(needle)
  })

  it('holds a missing field as no text, never as the word undefined', () => {
    const text = draftSearchText({ title: 'Only a title' })
    expect(text).toBe('only a title')
    expect(text).not.toContain('undefined')
  })
})

describe('bodySearchFields', () => {
  it('reads the party names and their other spellings, the case number and the diary notes', () => {
    const body = {
      parties: [
        { id: 'p1', name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'] },
        { id: 'p2', name: 'Mirel Tandakar', aliases: [] },
      ],
      caseDetails: { caseNumber: '1024 of 2023', court: 'Invented Waqf Tribunal' },
      diary: [
        { id: 'e1', hearingDate: '2026-04-02', orderNote: 'matter adjourned', nextDate: null,
          courtOrJudge: 'Invented Bench', toDo: 'bring the order', createdAt: '2026-04-02T10:00:00.000Z',
          updatedAt: '2026-04-02T10:00:00.000Z', removedAt: null },
      ],
    }
    const fields = bodySearchFields(body)
    expect(fields.parties).toEqual(['Zorvan Quillfeather', 'Z. Quillfeather', 'Mirel Tandakar'])
    expect(fields.caseNumber).toBe('1024 of 2023')
    expect(fields.court).toBe('Invented Waqf Tribunal')
    expect(fields.diaryNotes).toEqual(['matter adjourned', 'Invented Bench', 'bring the order'])
  })

  it('leaves out a removed entry and a name the advocate hid, which is never a party', () => {
    const body = {
      parties: [{ id: 'p1', name: 'Zorvan Quillfeather' }, { id: 'p2', name: 'hidden thing', hidden: true }],
      diary: [{ id: 'e1', orderNote: 'kept', createdAt: '2026-04-02T10:00:00.000Z',
        updatedAt: '2026-04-02T10:00:00.000Z', removedAt: '2026-04-03T10:00:00.000Z' }],
    }
    const fields = bodySearchFields(body)
    expect(fields.parties).toEqual(['Zorvan Quillfeather'])
    expect(fields.diaryNotes).toEqual([])
  })

  it('reads a damaged or missing body as nothing to search, never throwing', () => {
    for (const damaged of [null, undefined, 'a text', 42, [], { parties: 'not a list', diary: 'not a list',
      caseDetails: 'not an object' }, { parties: [null, 3, { name: 7 }], caseDetails: { caseNumber: 9 } }]) {
      expect(() => bodySearchFields(damaged)).not.toThrow()
      const fields = bodySearchFields(damaged)
      expect(fields.parties).toEqual([])
      expect(fields.caseNumber).toBe('')
      expect(fields.court).toBe('')
      expect(fields.diaryNotes).toEqual([])
    }
  })
})

describe('nextDateBucket', () => {
  it('puts this week from today to its Sunday, the week opening on Monday', () => {
    // 2026-12-13 is a Sunday: its week began on Monday 2026-12-07, so the Sunday itself is the last day of the week.
    expect(nextDateBucket('2026-12-13', '2026-12-13')).toBe('week')
    expect(nextDateBucket('2026-12-14', '2026-12-13')).toBe('month')
    expect(nextDateBucket('2026-12-12', '2026-12-13')).toBe('past')
    expect(nextDateBucket('2026-12-07', '2026-12-09')).toBe('past')
    expect(nextDateBucket('2026-12-10', '2026-12-09')).toBe('week')
  })

  it('puts the rest of this month in the month and anything later aside', () => {
    expect(nextDateBucket('2026-12-31', '2026-12-13')).toBe('month')
    expect(nextDateBucket('2027-01-01', '2026-12-13')).toBe('later')
    expect(nextDateBucket('2026-02-28', '2026-02-01')).toBe('month')
  })

  it('reads a day that is not a date, and a day it cannot work from, as no bucket it could filter by', () => {
    expect(nextDateBucket(null, '2026-12-13')).toBe('none')
    expect(nextDateBucket('', '2026-12-13')).toBe('none')
    expect(nextDateBucket('not a date', '2026-12-13')).toBe('none')
    // An unreal today: no week and no month can be worked out, so no date is claimed for either.
    expect(nextDateBucket('2026-12-13', '')).toBe('later')
  })
})

describe('searchDraftIds', () => {
  const rows: SearchEntry[] = [
    entry('a', { docType: 'petition', searchText: foldSearchText('Invented writ Zorvan Quillfeather 1024') }),
    entry('b', { docType: 'stay', searchText: foldSearchText('Zorvan stay application'), nextDate: '2026-12-13' }),
    entry('c', { docType: 'petition', status: 'filed', searchText: foldSearchText('Mirel appeal'), nextDate: '2026-12-01' }),
    entry('d', { docType: 'petition', searchText: foldSearchText('quiet draft') }),
  ]

  it('finds a draft by any one word of any field, in either script or case', () => {
    expect(searchDraftIds(rows, 'zorvan', {}, '2026-12-13')).toEqual(['a', 'b'])
    expect(searchDraftIds(rows, 'ZORVAN', {}, '2026-12-13')).toEqual(['a', 'b'])
    expect(searchDraftIds(rows, '१०२४', {}, '2026-12-13')).toEqual(['a'])
  })

  it('asks every word to be found, the order of the words not mattering', () => {
    expect(searchDraftIds(rows, 'quillfeather writ', {}, '2026-12-13')).toEqual(['a'])
    expect(searchDraftIds(rows, 'writ quillfeather', {}, '2026-12-13')).toEqual(['a'])
    expect(searchDraftIds(rows, 'zorvan writ', {}, '2026-12-13')).toEqual(['a'])
    expect(searchDraftIds(rows, 'zorvan nothing', {}, '2026-12-13')).toEqual([])
  })

  it('shows every draft of an empty search, in the order it was given', () => {
    expect(searchDraftIds(rows, '', {}, '2026-12-13')).toEqual(['a', 'b', 'c', 'd'])
    expect(searchDraftIds(rows, '   ', {}, '2026-12-13')).toEqual(['a', 'b', 'c', 'd'])
  })

  it('narrows by type, by the next date and by finished or not, all at once', () => {
    expect(searchDraftIds(rows, '', { docType: 'petition' }, '2026-12-13')).toEqual(['a', 'c', 'd'])
    expect(searchDraftIds(rows, '', { state: 'finished' }, '2026-12-13')).toEqual(['c'])
    expect(searchDraftIds(rows, '', { state: 'open' }, '2026-12-13')).toEqual(['a', 'b', 'd'])
    expect(searchDraftIds(rows, '', { nextDate: 'week' }, '2026-12-13')).toEqual(['b'])
    expect(searchDraftIds(rows, '', { nextDate: 'month' }, '2026-12-13')).toEqual(['b'])
    expect(searchDraftIds(rows, '', { nextDate: 'past' }, '2026-12-13')).toEqual(['c'])
    expect(searchDraftIds(rows, '', { nextDate: 'none' }, '2026-12-13')).toEqual(['a', 'd'])
    expect(searchDraftIds(rows, 'zorvan', { docType: 'stay', nextDate: 'week' }, '2026-12-13')).toEqual(['b'])
    expect(searchDraftIds(rows, 'zorvan', { docType: 'petition' }, '2026-12-13')).toEqual(['a'])
  })

  it('reads a stored type this build does not know by the exact value it was stored with', () => {
    const odd = [entry('x', { docType: 'retired_type', searchText: 'one' })]
    expect(searchDraftIds(odd, '', { docType: 'retired_type' }, '2026-12-13')).toEqual(['x'])
    expect(searchDraftIds(odd, '', { docType: 'petition' }, '2026-12-13')).toEqual([])
  })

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
