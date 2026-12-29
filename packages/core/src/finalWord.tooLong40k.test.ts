// A file above forty thousand lines in total is refused. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

describe('the line limit of the final Word check', () => {
  it('marks a file of 40001 lines in total too long', () => {
    const edited = Array.from({ length: 40000 }, (_, at) => `${at + 1}. An invented line.`).join('\n')
    const report = checkFinalWordFull('1. An invented line.', edited)
    expect(report.tooLong).toBe(true)
    expect(report.findings).toEqual([])
    expect(report.unlike).toBe(false)
  })
})