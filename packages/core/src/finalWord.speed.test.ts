// The final Word check reads one long line in one pass: 80,000 characters with many paragraph references.
import { describe, expect, it } from 'vitest'
import { checkFinalWord, checkFinalWordFull } from './finalWord'

const cite = (number: number): string => ['2031', 'SCC', 'OnLine', 'All', number].join(' ')
const DRAFT = ['1. The shop was sealed on 12.03.2030.', '2. The fee was Rs. 5,00,000/-.',
  `3. The rule stands in ${cite(9055)}.`, '4. The owner was not heard.'].join('\n')

describe('a long line is read quickly', () => {
  it('reads 80,000 characters with 10,000 paragraph references under the loose limit', () => {
    const line = 'para 9 '.repeat(10000) + 'x'.repeat(10000)
    expect(line).toHaveLength(80000)
    const edited = DRAFT.replace(/\n4\..*$/, `\n${line}`)
    const started = performance.now()
    const result = checkFinalWordFull(DRAFT, edited)
    const elapsed = Math.round(performance.now() - started)
    console.log(`checkFinalWordFull on one 80,000-character line: ${elapsed} ms`)
    expect(result.findings.filter((one) => one.kind === 'reference')).toHaveLength(10000)
    expect(elapsed).toBeLessThan(2800)
  }, 30000)
})

describe('one 200,000-character paragraph finishes in 5 s', () => {
  it('reads and compares a paragraph of over 200,000 characters quickly', () => {
    const long = `1. ${'The fee of Rs. 500 was paid on 12.03.2030 and the rule is 2031 SCC OnLine All 9055. '.repeat(2400)}`
    expect(long.length).toBeGreaterThanOrEqual(200000)
    const edited = long.replace('paid on 12.03.2030', 'paid on 13.03.2030')
    const started = performance.now()
    const result = checkFinalWord(long, edited)
    const elapsed = Math.round(performance.now() - started)
    console.log(`checkFinalWord on one 200,000-character paragraph: ${elapsed} ms`)
    expect(result.findings.length).toBeGreaterThan(0)
    expect(elapsed).toBeLessThan(5000)
  })
})

describe('a long file is compared quickly', () => {
  it('compares 4,000 numbered paragraphs that all differ slightly under 2 s', () => {
    const make = (flip: boolean): string => Array.from({ length: 4000 }, (_, at) => {
      const n = at + 1
      const day = flip && at % 2 === 0 ? '13.03.2030' : '12.03.2030'
      return `${n}. Paragraph ${n} says the shop was sealed on ${day} and the fee was Rs. ${n + 100} to the buyer.`
    }).join('\n')
    const draft = make(false)
    const edited = make(true)
    const started = performance.now()
    const result = checkFinalWordFull(draft, edited)
    const elapsed = Math.round(performance.now() - started)
    console.log(`checkFinalWordFull on 4,000 numbered paragraphs: ${elapsed} ms`)
    expect(result.findings.length).toBeGreaterThan(0)
    expect(elapsed).toBeLessThan(2000)
  }, 30000)
  it('compares 19,000 and 19,000 lines with three figures on every line under 2 s', () => {
    const line = 'The fee was Rs. 1 and 1 and 1.'
    const draft = Array.from({ length: 19000 }, (_, at) => `${at + 1}. ${line}`).join('\n')
    const edited = Array.from({ length: 19000 }, (_, at) => `${at + 1}. ${line.replace('fee', 'charge')}`).join('\n')
    const started = performance.now()
    const result = checkFinalWordFull(draft, edited)
    const elapsed = Math.round(performance.now() - started)
    console.log(`checkFinalWordFull on 19,000 and 19,000 lines with three figures: ${elapsed} ms`)
    expect(result.tooLong).not.toBe(true)
    expect(elapsed).toBeLessThan(2000)
  }, 30000)
  it('compares a file whose paragraphs hold 1,000 paragraph references in total under 1,500 ms', () => {
    const make = (flip: boolean): string => Array.from({ length: 1000 }, (_, at) => {
      const n = at + 1
      return `${n}. The record of Meerpur states that the notice was ${flip ? 'delivered' : 'served'} on the shop of the petitioner and that para ${n} of the reply records the answer given by the steward of the board at the hall and that the petitioner waited for many days for a reply from the hall of the board and kept a copy of the papers in a file at the shop and that the clerk told the petitioner to come again on the next day of the week and the petitioner came again at the hall of the board and asked the steward for a copy of the order.`
    }).join('\n')
    const draft = make(false)
    const edited = make(true)
    const references = (draft.match(/para [0-9]+/g) ?? []).length
    expect(references).toBe(1000)
    const started = performance.now()
    const result = checkFinalWordFull(draft, edited)
    const elapsed = Math.round(performance.now() - started)
    console.log(`checkFinalWordFull on paragraphs with 1,000 references: ${elapsed} ms`)
    expect(result.referencesChecked).toBe(true)
    expect(elapsed).toBeLessThan(1500)
  }, 30000)
})
