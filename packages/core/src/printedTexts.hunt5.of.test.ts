// "13th of October 2026" holds the date: the export screen must not say a date that is on the page is missing.
import { describe, expect, it } from 'vitest'
import { holdsWrittenDate } from './printedTexts'
import type { IsoDate } from './types'

const DATE = '2026-10-13' as IsoDate

describe('holdsWrittenDate: usual ways of writing the date', () => {
  it.each([
    'The notice is dated 13th of October, 2026.',
    'The notice is dated the 13th of Oct. 2026.',
    'The notice is dated 13-Oct-2026.',
    'नोटिस दिनांक १३ अप्रेल २०२६ का है।',
  ])('reads %s', (text) => {
    expect(holdsWrittenDate(text, (text.includes('अप्रेल') ? '2026-04-13' : DATE) as IsoDate)).toBe(true)
  })

  it.each([
    'The notice is dated 3rd of October, 2026.',
    'The notice is dated 13th of November, 2026.',
    'The notice is dated 13-Oct-2025.',
    'Clause 13-of October 2026.',
    'नोटिस दिनांक १३ अप्रेल २०२५ का है।',
  ])('does not read %s', (text) => {
    expect(holdsWrittenDate(text, DATE)).toBe(false)
  })
})
