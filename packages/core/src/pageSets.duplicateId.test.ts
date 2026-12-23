import { describe, expect, it } from 'vitest'
import { parsePageSetLibrary } from './pageSets'

const NOW = '2026-12-23T10:00:00.000Z'

describe('a stored library with two sets of one id', () => {
  it('keeps the first set and counts the second as dropped', () => {
    const raw = {
      kind: 'arzi-page-sets', version: 1, defaults: { petition: 'dup' }, sets: [
        { id: 'dup', name: 'One', values: {}, updatedAt: NOW },
        { id: 'dup', name: 'Two', values: {}, updatedAt: NOW },
      ],
    }
    const read = parsePageSetLibrary(raw)
    expect(read.library.sets.map((set) => set.id)).toEqual(['dup'])
    expect(read.library.sets[0]!.name).toBe('One')
    expect(read.dropped).toBe(1)
    expect(read.library.defaults).toEqual({ petition: 'dup' })
  })

  it('keeps the first set of two with one name and counts the second as dropped', () => {
    const raw = {
      kind: 'arzi-page-sets', version: 1, defaults: {}, sets: [
        { id: 'a', name: 'One', values: {}, updatedAt: NOW },
        { id: 'b', name: 'One', values: {}, updatedAt: NOW },
      ],
    }
    const read = parsePageSetLibrary(raw)
    expect(read.library.sets.map((set) => [set.id, set.name])).toEqual([['a', 'One']])
    expect(read.dropped).toBe(1)
  })
})
