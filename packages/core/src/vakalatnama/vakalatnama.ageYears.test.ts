// An age written as a date of birth with a two-digit year is a date of birth, not a future date. Invented person only.
import { describe, expect, it } from 'vitest'
import type { Party } from '../matter'
import { isAgeUnknown, isMinor } from './fields'

const party = (age: string): Party =>
  ({ id: 'p1', role: 'petitioner', order: 1, name: 'Invented Person', aliases: [], description: '', age })
// Local calendar date, so the test is the same on every machine.
const TODAY = new Date(2026, 11, 23)

describe('a date of birth with a two-digit year', () => {
  it('reads a year in the last century as a grown person, not a future date', () => {
    for (const age of ['15/03/80', '15.3.95', '15 March 65']) {
      expect(isMinor(party(age), TODAY), age).toBe(false)
      expect(isAgeUnknown(party(age), TODAY), age).toBe(false)
    }
  })

  it('reads a leap day in a two-digit leap year of the last century', () => {
    expect(isMinor(party('29/02/72'), TODAY)).toBe(false)
    expect(isAgeUnknown(party('29/02/72'), TODAY)).toBe(false)
  })

  it('still treats a date later this year as a future date', () => {
    expect(isAgeUnknown(party('31/12/26'), TODAY)).toBe(true)
  })
})
