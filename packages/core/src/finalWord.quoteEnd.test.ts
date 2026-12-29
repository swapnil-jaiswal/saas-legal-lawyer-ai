// An open quotation does not run to the end of the file: inch marks, continuing paragraphs and new headings. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('quotation marks that end an open quotation', () => {
  it('reports an ellipsis after an inch mark on an earlier line', () => {
    const wall = 'The wall is 6" thick here.'
    const rent = 'The rent was paid on ... by the tenant.'
    const report = checkFinalWordFull(base, [base, wall, 'The deed was noted.', rent].join('\n'))
    expect(report.findings).toContainEqual({ kind: 'blank', words: '...', line: rent })
  })
  it('reports the same ellipsis when the inch mark line is absent', () => {
    const rent = 'The rent was paid on ... by the tenant.'
    expect(checkFinalWordFull(base, [base, 'The deed was noted.', rent].join('\n')).findings)
      .toContainEqual({ kind: 'blank', words: '...', line: rent })
  })
  it.each(['The wall is 6" thick here.', 'The wall is 12 " thick here.'])('reads %s as no quotation mark', (wall) => {
    const rent = 'The rent was paid on ... by the tenant.'
    expect(checkFinalWordFull(base, [base, wall, rent].join('\n')).findings)
      .toContainEqual({ kind: 'blank', words: '...', line: rent })
  })
  it('ends an open quotation at the next numbered paragraph', () => {
    const report = checkFinalWordFull(base, [base, 'The witness said, "the court waited', '4. The rent was paid on ... by the tenant.'].join('\n'))
    expect(report.findings).toContainEqual({ kind: 'blank', words: '...', line: '4. The rent was paid on ... by the tenant.' })
  })
  it('ends an open quotation at the next heading', () => {
    const report = checkFinalWordFull(base, [base, 'The witness said, "the court waited', 'PRAYER', 'The rent was paid on ... by the tenant.'].join('\n'))
    expect(report.findings).toContainEqual({ kind: 'blank', words: '...', line: 'The rent was paid on ... by the tenant.' })
  })
  it('does not open a second quotation at each paragraph opening with a curly quote', () => {
    const quoted = [
      'The witness said “the court waited',
      '“In the second paragraph the witness said the clerk ...',
      '“and in the third paragraph came again ... and left.”',
    ]
    const rent = 'The rent was paid on ... by the tenant.'
    const report = checkFinalWordFull(base, [base, ...quoted, rent].join('\n'))
    expect(report.findings).toContainEqual({ kind: 'blank', words: '...', line: rent })
    expect(report.findings.filter((one) => one.kind === 'blank' && quoted.includes(one.line))).toEqual([])
  })
  it('leaves an ellipsis alone over a quotation of several paragraphs that closes at the last', () => {
    const quoted = [
      'The witness said “the court waited',
      '“the clerk ... came again',
      '“and left ... with the reply.”',
    ]
    const report = checkFinalWordFull(base, [base, ...quoted, 'The deed was noted.'].join('\n'))
    expect(report.findings.filter((one) => one.kind === 'blank')).toEqual([])
  })
  it('leaves an ellipsis alone over a real quotation of two or three lines', () => {
    const lines = ['The witness said, "the court waited', 'for a reply ... and then the clerk', 'came again ... and left."']
    const report = checkFinalWordFull(base, [base, ...lines, 'The deed was noted.'].join('\n'))
    expect(report.findings.filter((one) => one.kind === 'blank')).toEqual([])
  })
})
