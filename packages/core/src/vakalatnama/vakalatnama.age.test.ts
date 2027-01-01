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
  const LOOSE = ['17 yrs approx', '16+', 'minor (15)', '१७ वर्ष लगभग', '17 (minor)',
    '16.5', '16-17 years', '17-6', '6 mo']
  it('is not understood, so it asks for the age in completed years and never guesses', () => {
    for (const age of LOOSE) {
      expect(isAgeUnknown(party(age), TODAY), age).toBe(true)
      const m = { ...emptyMatter(), parties: [party(age)] }
      expect(vakalatnamaGaps(m, { ...readVakalatnamaFields(m), clients: ['p1'] }), age).toContain('age_unknown')
    }
    // "about 16" is understood: about before a plain number of years.
    expect(isAgeUnknown(party('about 16'), TODAY)).toBe(false)
    expect(isMinor(party('about 16'), TODAY)).toBe(true)
  })
  it('reads a full date of birth of an adult as an adult', () => {
    for (const age of ['05/06/1990', '2010-06-05']) expect(isMinor(party(age), TODAY), age).toBe(age === '2010-06-05')
  })
})

describe('ages written as a lawyer writes them', () => {
  it('does not read an age beside other words as a minor', () => {
    for (const age of ['15 years, S/o Ram', '16/17 years', '17 1/2 years']) {
      expect(isAgeUnknown(party(age), TODAY), age).toBe(true)
    }
  })
  it('reads a date with the month in words or a two-digit year as a date of birth', () => {
    expect(isMinor(party('15 March 2020'), TODAY)).toBe(true)
    expect(isMinor(party('15-Mar-1980'), TODAY)).toBe(false)
    expect(isMinor(party('March 15, 1980'), TODAY)).toBe(false)
    expect(isMinor(party('15.3.80'), TODAY)).toBe(false)
    expect(isMinor(party('12/03/10'), TODAY)).toBe(true)
  })
  it('reads written dates in every form as dates of birth', () => {
    for (const age of ['15th March 1990', '15 03 1990', '15 मार्च 1990', '१५ मार्च १९९०']) {
      expect(isMinor(party(age), TODAY), age).toBe(false)
      expect(isAgeUnknown(party(age), TODAY), age).toBe(false)
    }
  })
  it('reads a date written after a comma, inside other text, or with a stop', () => {
    for (const age of ['15 March, 2015', 'DOB: 15/03/2015', 'born 15/03/2015', '15/03/2015 (approx)']) {
      expect(isMinor(party(age), TODAY), age).toBe(true)
      expect(isAgeUnknown(party(age), TODAY), age).toBe(false)
    }
    for (const age of ['15 March, 1990', '15/03/1990.']) {
      expect(isMinor(party(age), TODAY), age).toBe(false)
      expect(isAgeUnknown(party(age), TODAY), age).toBe(false)
    }
  })
  it('marks a date of birth in the future as unknown', () => {
    for (const age of ['01/01/2030', '31/12/26']) {
      expect(isMinor(party(age), TODAY), age).toBe(false)
      expect(isAgeUnknown(party(age), TODAY), age).toBe(true)
    }
    const p = party('01/01/2030')
    const m = { ...emptyMatter(), parties: [p] }
    expect(vakalatnamaGaps(m, { ...readVakalatnamaFields(m), clients: ['p1'] })).toContain('age_unknown')
  })
  it('marks an unreadable date shape as unknown, never as the day number', () => {
    for (const age of ['15 Foo 1990', '15 13 1990']) {
      expect(isMinor(party(age), TODAY), age).toBe(false)
      expect(isAgeUnknown(party(age), TODAY), age).toBe(true)
    }
  })
  it('marks a date that cannot be read as unknown and warns in the vakalatnama check', () => {
    const p = party('31/02/1990')
    expect(isAgeUnknown(p)).toBe(true)
    expect(isMinor(p, TODAY)).toBe(false)
    const m = { ...emptyMatter(), parties: [p] }
    expect(vakalatnamaGaps(m, { ...readVakalatnamaFields(m), clients: ['p1'] })).toContain('age_unknown')
  })
})
