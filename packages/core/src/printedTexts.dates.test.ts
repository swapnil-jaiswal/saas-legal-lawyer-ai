// The written forms of one date: the reader the export gate uses to say whether the printed text holds a date the
// advocate entered for this document type. Nothing here computes a period from a date and nothing prints one.
import { describe, expect, it } from 'vitest'
import { asciiDigits, holdsAnyWrittenDate, holdsWrittenDate } from './printedTexts'
import { enforceGrounding } from './grounding'
import type { EnforceGroundingFn } from './signatures'
import type { IsoDate } from './types'

const DATE = '2026-10-13' as IsoDate

// Every form a completed file may hold the date in: the day and month with one or two digits, the English month names
// and their usual short forms, the month first, and the Hindi months with Latin or Devanagari digits.
const HELD = [
  'The cheque is dated 13 October 2026.',
  'The cheque is dated 13th October 2026.',
  'Dated 13 October, 2026.',
  'Dated this the 13th day of October, 2026.',
  'Dated 13 day of October 2026.',
  'Dated October 13 2026.',
  'Dated October 13, 2026.',
  'Dated 13 Oct 2026.',
  'Dated 13 Oct. 2026.',
  'Dated Oct 13, 2026.',
  'Dated 13.10.2026.',
  'Dated 13/10/2026.',
  'Dated 13-10-2026.',
  'Dated 2026-10-13.',
  'दिनांक 13 अक्तूबर 2026 को।',
  'दिनांक १३ अक्तूबर २०२६ को।',
  'दिनांक १३.१०.२०२६ को।',
  'दिनांक १३/१०/२०२६ को।',
  'दिनांक २०२६-१०-१३ को।',
  'दिनांक १३ अक्टूबर 2026 को।',
]

// The spellings a formal Hindi date is written with: the era word before the year, its usual short forms, and the
// abbreviation after the year. The gate and grounding must read one set, so each row is put to both below.
const HINDI_EPOCH: readonly { form: string; right: string; wrong: string }[] = [
  { form: 'no era word', right: 'दिनांक १३ अक्टूबर २०२६ को।', wrong: 'दिनांक १३ अक्टूबर २०२७ को।' },
  { form: 'सन् before the year', right: 'दिनांक १३ अक्टूबर सन् २०२६ को।', wrong: 'दिनांक १३ अक्टूबर सन् २०२७ को।' },
  { form: 'सन before the year', right: 'दिनांक १३ अक्टूबर सन २०२६ को।', wrong: 'दिनांक १३ अक्टूबर सन २०२७ को।' },
  { form: 'ई. before the year', right: 'दिनांक १३ अक्टूबर ई. २०२६ को।', wrong: 'दिनांक १३ अक्टूबर ई. २०२७ को।' },
  { form: 'ईस्वी before the year', right: 'दिनांक १३ अक्टूबर ईस्वी २०२६ को।', wrong: 'दिनांक १३ अक्टूबर ईस्वी २०२७ को।' },
  { form: 'ई. after the year', right: 'दिनांक १३ अक्टूबर २०२६ ई. को।', wrong: 'दिनांक १३ अक्टूबर २०२७ ई. को।' },
  { form: 'a comma before the year', right: 'दिनांक १३ अक्टूबर, २०२६ को।', wrong: 'दिनांक १३ अक्टूबर, २०२७ को।' },
  { form: 'Latin digits with सन्', right: 'दिनांक 13 अक्टूबर सन् 2026 को।', wrong: 'दिनांक 13 अक्टूबर सन् 2027 को।' },
]
// Wording that states some other date, or no whole date: the reader must not answer for it.
const NOT_HELD = [
  'The cheque is dated 14 October 2026.',
  'The cheque is dated 13 October 2025.',
  'Dated this the 14th day of October, 2026.',
  'The cheque is dated 13 November 2026.',
  'The cheque is dated 1 October 2026.',
  'The cheque is dated 31 October 2026.',
  'The cheque is dated 13 October 26.',
  'The cheque is dated 13.10.',
  'The cheque is dated 13.10.26.',
  'The cheque is dated 10.13.2026.',
  'दिनांक १३ नवंबर २०२६ को।',
  'No date is written here at all.',
  '113 October 2026.',
  'The cheque is dated 13 October 20260.',
]

describe('holdsWrittenDate', () => {
  it.each(HELD)('reads %s', (text) => {
    expect(holdsWrittenDate(text, DATE)).toBe(true)
  })

  it.each(NOT_HELD)('does not read %s', (text) => {
    expect(holdsWrittenDate(text, DATE)).toBe(false)
  })

  it('reads a day and month of one digit written with or without a leading zero', () => {
    const first = '2026-10-01' as IsoDate
    for (const text of ['Dated 1 October 2026.', 'Dated 01 October 2026.', 'Dated 1.10.2026.', 'Dated 01/10/2026.'])
      expect(holdsWrittenDate(text, first), text).toBe(true)
    expect(holdsWrittenDate('Dated 11 October 2026.', first)).toBe(false)
  })

  it('answers for one date only, whatever else the text holds', () => {
    const text = 'The cheque is dated 13 October 2026 and the notice is dated 1 December 2026.'
    expect(holdsWrittenDate(text, DATE)).toBe(true)
    expect(holdsWrittenDate(text, '2026-12-01' as IsoDate)).toBe(true)
    expect(holdsWrittenDate(text, '2026-12-02' as IsoDate)).toBe(false)
  })

  it('answers no for a value that is not a date at all', () => {
    for (const value of ['', '13 October 2026', '2026-13-01', '2026-10-32', '2026-1-1']) {
      expect(holdsWrittenDate('Dated 13 October 2026.', value as IsoDate), value).toBe(false)
    }
  })
})

describe('asciiDigits', () => {
  it('reads Devanagari digits as the same numbers and leaves everything else alone', () => {
    expect(asciiDigits('दिनांक १३.१०.२०२६')).toBe('दिनांक 13.10.2026')
    expect(asciiDigits('Annexure No. 2')).toBe('Annexure No. 2')
    expect(asciiDigits('अनुलग्नक क')).toBe('अनुलग्नक क')
  })
})

// ---- One table, two readers --------------------------------------------------------------------------------------
// The gate's reader and grounding's reader must read one set of spellings. A spelling grounding reads and the gate
// does not is a false warning before a download; a spelling the gate reads and grounding does not would be a date
// quietly gone from a draft. Each row is therefore put to both, and the year is changed in the same spelling.
describe('the Hindi spellings of a date, read by the gate and by grounding alike', () => {
  const FACT = 'The order is dated 13 October 2026.'
  const UNSUPPORTED = [{ paragraphId: 'p1', reason: 'unsupported_date' }]
  const context: Parameters<EnforceGroundingFn>[1] = {
    sectionId: 'facts', requiresFacts: true, facts: new Map([['f1', FACT]]), knownTokens: new Set(['[[PARTY_1]]']),
    existingIds: new Set(['p1']), now: '2030-02-01T10:00:00Z', newId: () => 'id-1',
  }
  const dropped = (text: string) =>
    enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] }, context).dropped

  it.each(HINDI_EPOCH)('reads $form, and no other year in it', ({ right, wrong }) => {
    expect({ right, read: holdsWrittenDate(right, DATE) }).toEqual({ right, read: true })
    expect({ right, dropped: dropped(right) }).toEqual({ right, dropped: [] })
    expect({ wrong, read: holdsWrittenDate(wrong, DATE) }).toEqual({ wrong, read: false })
    expect({ wrong, dropped: dropped(wrong) }).toEqual({ wrong, dropped: UNSUPPORTED })
  })
})

// ---- the reader with no date to look for -------------------------------------------------------------------------
// An empty date box asks whether the body states any full date at all, in the forms an advocate writes: figures,
// English or Hindi month words, Devanagari digits.
describe('holdsAnyWrittenDate', () => {
  it.each([
    'The order is dated 5 January 2030.',
    'The order is dated 5th of Jan. 2030.',
    'Dated 5-Jan-2030.',
    'Dated this the 5th day of January, 2030.',
    'Dated January 5, 2030.',
    'Dated 05.01.2030.',
    'Dated 5/1/2030.',
    'Dated 2030-01-05.',
    'आदेश दिनांकित ५ जनवरी २०३० है।',
    'आदेश दिनांकित ५ जनवरी सन् २०३० है।',
  ])('finds the date in %s', (text) => {
    expect(holdsAnyWrittenDate(text)).toBe(true)
  })
  it('finds none where the text states no full date', () => {
    for (const text of ['The order is challenged.', 'Annexure 5 of 2030.', 'The order dated 5 January.', '5 January.']) {
      expect(holdsAnyWrittenDate(text), text).toBe(false)
    }
  })
})
