import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

describe('brackets in a true quotation', () => {
  it('accepts an editorial note that itself holds "not"', () => {
    const source = 'The appeal must fail on this ground alone.'
    expect(compareQuotation('The appeal must fail on this ground [emphasis not in original]', source).exact).toBe(true)
    expect(compareQuotation('The appeal must fail [citation not reproduced] on this ground', source).exact).toBe(true)
  })

  it('stays quick when the first words recur all through a very long judgment', () => {
    const source = `${'the court of record '.repeat(15000)}${'filler '.repeat(20)}zebra`
    const began = Date.now()
    expect(compareQuotation('the [x] zebra', source).exact).toBe(false)
    expect(compareQuotation('the [x] of [y] zebra', source).exact).toBe(false)
    expect(Date.now() - began).toBeLessThan(2000)
  })
})
