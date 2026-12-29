// A file too long to compare is refused and says so. Invented words only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

describe('checkFinalWordFull on a file too long to compare', () => {
  it('marks the report too long, with no finding and no unlike warning', () => {
    const edited = Array.from({ length: 100001 }, (_, i) => `${i + 1}. An invented line.`).join('\n')
    const report = checkFinalWordFull('1. An invented line.', edited)
    expect(report.tooLong).toBe(true)
    expect(report.findings).toEqual([])
    expect(report.unlike).toBe(false)
  })
  it('leaves an ordinary file unmarked', () => {
    expect(checkFinalWordFull('1. The fee was Rs. 500/-.', '1. The fee was Rs. 600/-.').tooLong).toBeUndefined()
  })
})