// Signing lines at the end of the paper leave their blanks and their year alone. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('signing lines at the end of the paper', () => {
  it.each([
    'Counsel for the Petitioner: ____',
    'Through: ____',
    'Dated: ____ Lucknow',
    'Dated ____ Place ____',
    'Verified at Lucknow on this ___ day of ____ 2026',
  ])('leaves %s alone', (line) => {
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toEqual([])
  })
  it.each([
    'WRIT PETITION NO. ____ OF 2026',
    'Rs. ____ only',
    'Enrolment No. ____',
  ])('still reports %s', (line) => {
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings)
      .toContainEqual({ kind: 'blank', words: /_{2,}/.exec(line)![0], line })
  })
})