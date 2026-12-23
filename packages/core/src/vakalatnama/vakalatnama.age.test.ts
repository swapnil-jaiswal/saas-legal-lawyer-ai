import { describe, expect, it } from 'vitest'
import type { Party } from '../matter'
import { isAgeUnknown, isMinor, readVakalatnamaFields, vakalatnamaGaps } from './fields'
import { emptyMatter } from '../matterOps'

const party = (age: string): Party =>
  ({ id: 'p1', role: 'petitioner', order: 1, name: 'Invented Person', aliases: [], description: '', age })
// Local calendar date, so the test is the same on every machine.
const TODAY = new Date(2026, 11, 23)

describe('an age field holding a date of birth', () => {
  it('does not read a date of birth as an age below 18', () => {
    for (const age of ['12/03/1990', '1990-03-12', '12.03.1990']) {
      expect(isMinor(party(age), TODAY), age).toBe(false)
    }
  })

  it('treats a date of birth less than 18 years before today as a minor', () => {
    for (const age of ['12/03/2015', '2015-03-12', '12.03.2015', '१२/०३/२०१५']) {
      expect(isMinor(party(age), TODAY), age).toBe(true)
    }
    expect(isMinor(party('23/12/2008'), TODAY)).toBe(false)
    expect(isMinor(party('24/12/2008'), TODAY)).toBe(true)
  })

  it('treats a date or number it cannot read as an age as unknown, never a minor', () => {
    for (const age of ['31/02/1990', '12/13/2010', '12/03', '12 March 1990', 'born 12']) {
      expect(isMinor(party(age), TODAY), age).toBe(false)
    }
  })
})

describe('a loose age written in words or with a unit', () => {
  const LOOSE = ['17 yrs approx', 'about 16', '16+', 'minor (15)', '१७ वर्ष लगभग', '17 (minor)',
    '16.5', '16-17 years', '17-6', '6 mo']
  it('reads each of them as an age below 18', () => {
    for (const age of LOOSE) expect(isMinor(party(age), TODAY), age).toBe(true)
  })
  it('reads a full date of birth of an adult as an adult', () => {
    for (const age of ['05/06/1990', '2010-06-05']) expect(isMinor(party(age), TODAY), age).toBe(age === '2010-06-05')
  })
})

describe('ages written as a lawyer writes them', () => {
  it('reads an age beside a relative as a minor age', () => {
    for (const age of ['15 years, S/o Ram', '16/17 years', '17 1/2 years']) {
      expect(isMinor(party(age), TODAY), age).toBe(true)
    }
  })
  it('reads a date with the month in words or a two-digit year as a date of birth', () => {
    expect(isMinor(party('15 March 2020'), TODAY)).toBe(true)
    expect(isMinor(party('15-Mar-1980'), TODAY)).toBe(false)
    expect(isMinor(party('March 15, 1980'), TODAY)).toBe(false)
    expect(isMinor(party('15.3.80'), TODAY)).toBe(false)
    expect(isMinor(party('12/03/10'), TODAY)).toBe(true)
  })
  it('marks a date that cannot be read as unknown and warns in the vakalatnama check', () => {
    const p = party('31/02/1990')
    expect(isAgeUnknown(p)).toBe(true)
    expect(isMinor(p, TODAY)).toBe(false)
    const m = { ...emptyMatter(), parties: [p] }
    expect(vakalatnamaGaps(m, { ...readVakalatnamaFields(m), clients: ['p1'] })).toContain('age_unknown')
  })
})
