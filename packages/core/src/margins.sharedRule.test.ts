// One margin rule for typed, stored and shared values: 0.25 to 3 inches a side. Made-up values only.
import { describe, expect, it } from 'vitest'
import { readMarginOverride, storedMarginsOutOfRange, validateMarginOverride } from './margins'

const VALID = { topIn: 1, bottomIn: 1, leftIn: 1, rightIn: 1 }

describe('one margin rule for stored and shared values', () => {
  it('a stored side of 3.15 inches still opens the draft (validation stays tolerant, see margins.ts)', () => {
    expect(validateMarginOverride({ ...VALID, topIn: 3.15 })).toEqual([])
  })

  it('a stored side of 0 inches still opens the draft (see margins.ts)', () => {
    expect(validateMarginOverride({ ...VALID, leftIn: 0 })).toEqual([])
  })

  it('reports each out-of-range side of the value that applies to the document', () => {
    const store = { marginsByDoc: { petition: { ...VALID, topIn: 3.15, rightIn: 0.1 } } }
    expect(storedMarginsOutOfRange(store, 'petition')).toEqual([
      { key: 'topIn', inches: 3.15 },
      { key: 'rightIn', inches: 0.1 },
    ])
  })

  it('reads the old shared value the same way for a document with no entry of its own', () => {
    expect(storedMarginsOutOfRange({ margins: { ...VALID, bottomIn: 3.15 } }, 'stay')).toEqual([
      { key: 'bottomIn', inches: 3.15 },
    ])
  })

  it('a usable value or a court-default entry has nothing to note', () => {
    expect(storedMarginsOutOfRange({ marginsByDoc: { petition: VALID } }, 'petition')).toEqual([])
    expect(storedMarginsOutOfRange({ marginsByDoc: { petition: null }, margins: { ...VALID, topIn: 9 } }, 'petition')).toEqual([])
    expect(storedMarginsOutOfRange({}, 'petition')).toEqual([])
  })

  it('an out-of-range value still reads as no override, so the court default is used', () => {
    expect(readMarginOverride({ ...VALID, topIn: 3.15 })).toBeNull()
  })
})
