// The final Word check reads one long line in one pass: 80,000 characters with many paragraph references.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const cite = (number: number): string => ['2031', 'SCC', 'OnLine', 'All', number].join(' ')
const DRAFT = ['1. The shop was sealed on 12.03.2030.', '2. The fee was Rs. 5,00,000/-.',
  `3. The rule stands in ${cite(9055)}.`, '4. The owner was not heard.'].join('\n')

describe('a long line is read quickly', () => {
  it('reads 80,000 characters with 10,000 paragraph references under the loose limit', () => {
    const line = 'para 9 '.repeat(10000) + 'x'.repeat(10000)
    expect(line).toHaveLength(80000)
    const edited = DRAFT.replace(/\n4\..*$/, `\n${line}`)
    const started = performance.now()
    const result = checkFinalWord(DRAFT, edited)
    const elapsed = Math.round(performance.now() - started)
    console.log(`checkFinalWord on one 80,000-character line: ${elapsed} ms`)
    expect(result.findings.filter((one) => one.kind === 'reference')).toHaveLength(10000)
    expect(elapsed).toBeLessThan(2800)
  }, 30000)
})
