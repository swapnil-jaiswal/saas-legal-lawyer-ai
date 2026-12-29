// A bare denial of the other side's paragraph is an answer in a reply. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const paper = (line: string): string =>
  ['COUNTER AFFIDAVIT', '1. The deponent is the clerk of the office.', '2. The shop is open.', line].join('\n')

describe('a bare denial of a paragraph in a reply', () => {
  it('answers the other paper, so leaves the number alone', () => {
    expect(checkFinalWordFull(paper('3. Para 12 is denied.'), paper('3. Para 12 is denied.')).findings).toEqual([])
    expect(checkFinalWordFull('WRITTEN STATEMENT\n1. The suit is late.\n2. The shop is open.\n3. Para 9 is denied.',
      'WRITTEN STATEMENT\n1. The suit is late.\n2. The shop is open.\n3. Para 9 is denied.').findings).toEqual([])
  })
  it('reports the changed number of the answered paragraph', () => {
    const found = checkFinalWordFull(paper('3. Para 12 is denied.'), paper('3. Para 13 is denied.'))
      .findings.filter((one) => one.kind === 'reference').map((one) => one.words)
    expect(found).toEqual(['Para 13'])
  })
})