// Piece V3-DATES (core half): the stored date written out in words, so a day and a month swapped in a date box are
// seen at once. Fails today: dateInWords is a stub that throws.
import { describe, expect, it } from 'vitest'
import { dateInWords } from './dateWords'

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December']
// The month names of i18n-areas/facts.ts, in calendar order.
const MONTHS_HI = ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']
const DEVANAGARI_DIGIT = /[०-९]/

// The 13th of each month of a year that is not a leap year: every month has a 13th.
const theThirteenth = (month: number): string => `2026-${String(month).padStart(2, '0')}-13`

describe('dateInWords', () => {
  it('writes the day, every month in turn and the year in words in English', () => {
    MONTHS_EN.forEach((month, index) => {
      expect(dateInWords(theThirteenth(index + 1), 'en'), month).toBe(`13 ${month} 2026`)
    })
  })

  it('writes the same date in Hindi, the day and the year in Latin digits', () => {
    MONTHS_HI.forEach((month, index) => {
      const words = dateInWords(theThirteenth(index + 1), 'hi')
      expect(words, month).toBe(`13 ${month} 2026`)
      expect(words, month).not.toMatch(DEVANAGARI_DIGIT)
    })
  })

  it('writes the example the brief names, both ways', () => {
    expect(dateInWords('2026-10-13', 'en')).toBe('13 October 2026')
    expect(dateInWords('2026-10-13', 'hi')).toBe('13 अक्टूबर 2026')
  })

  it('writes a one-digit day as a person says it and keeps the year as stored', () => {
    expect(dateInWords('2026-03-04', 'en')).toBe('4 March 2026')
    expect(dateInWords('2026-03-04', 'hi')).toBe('4 मार्च 2026')
    expect(dateInWords('1926-01-01', 'en')).toBe('1 January 1926')
  })

  it('reads a leap day that exists in that year', () => {
    expect(dateInWords('2028-02-29', 'en')).toBe('29 February 2028')
    expect(dateInWords('2028-02-29', 'hi')).toBe('29 फरवरी 2028')
  })

  it('gives null for anything that is not a real calendar date', () => {
    for (const bad of ['', '0000-01-01', '0002-01-01', '0202-01-01', ' 2026-10-13', '2026-10-13 ', '31/12', '13.10.2026', '2026-2-3', '2026-13-01',
      '2026-00-10', '2026-10-00', '2026-02-31', '2026-02-29', '2026-04-31', '2026-06-31', '2026-11-31',
      '20260213', '2026-10-13T00:00:00Z', '2026-10', 'abcd-ef-gh', 'today']) {
      expect(dateInWords(bad, 'en'), bad).toBeNull()
      expect(dateInWords(bad, 'hi'), bad).toBeNull()
    }
  })

  it('answers a value that is not a string with null and never throws', () => {
    for (const notADate of [null, undefined, 20261013, {}, []]) {
      expect(dateInWords(notADate as unknown as string, 'en')).toBeNull()
    }
  })
})
