// Rules of compareFinalWord on the invented set: 60 faults and 1,120 clean Word-style edits.
import { describe, expect, it } from 'vitest'
import { compareFinalWord } from './finalWordDiff'
import type { ConfirmedFacts } from './finalWordDiff'
import { CLEAN_CASES, FAULT_CASES, PAPER_TYPES } from './finalWordDiff.cases'

describe('finalWordDiff.cases: the invented set', () => {
  it('holds 60 faults, one per paper, every paper type, and 1,120 clean cases', () => {
    expect(FAULT_CASES).toHaveLength(60)
    expect(new Set(FAULT_CASES.map((one) => one.produced + one.word)).size).toBe(60)
    expect(new Set(FAULT_CASES.map((one) => one.paperType)).size).toBe(PAPER_TYPES.length)
    expect(CLEAN_CASES).toHaveLength(1120)
    for (const type of PAPER_TYPES) {
      expect(FAULT_CASES.some((one) => one.paperType === type)).toBe(true)
      expect(CLEAN_CASES.some((one) => one.paperType === type)).toBe(true)
    }
    expect(FAULT_CASES.some((one) => one.lang === 'hi')).toBe(true)
    expect(CLEAN_CASES.some((one) => one.lang === 'hi')).toBe(true)
    const counts: Record<string, number> = {}
    for (const one of FAULT_CASES) counts[one.kind] = (counts[one.kind] ?? 0) + 1
    expect(counts).toEqual({ name: 10, section: 10, date: 10, amount: 10, side: 5, not: 5, relief: 5, other: 5 })
  })
})

describe('compareFinalWord: the 60 faults', () => {
  it('lists every fault with its line, its group and its reason', () => {
    let listed = 0
    let check = 0
    for (const one of FAULT_CASES) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      expect(report.differences, one.id).toHaveLength(1)
      const difference = report.differences[0]!
      expect(difference.line, one.id).toBe(one.expectedLine)
      expect(difference.group, one.id).toBe(one.expectedGroup)
      expect(difference.reason, one.id).toBe(one.expectedReason)
      if (difference.group === 'check') check += 1
      expect(difference.notInFacts, one.id).toBe(true)
      listed += 1
    }
    expect(listed).toBe(60)
    expect(check).toBeGreaterThanOrEqual(55)
  })

  it('lists every Hindi fault in check as well', () => {
    const hindi = FAULT_CASES.filter((one) => one.lang === 'hi')
    expect(hindi.length).toBeGreaterThan(0)
    for (const one of hindi) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      expect(report.differences.length, one.id).toBe(1)
      expect(report.differences[0]!.group, one.id).toBe('check')
      expect(report.differences[0]!.line, one.id).toBe(one.expectedLine)
    }
  })

  it('marks a new value that is among the confirmed facts as in facts', () => {
    const one = FAULT_CASES.find((each) => each.kind === 'name')!
    const unknownReport = compareFinalWord(one.produced, one.word, { facts: [] })
    if ('noDraft' in unknownReport) throw new Error('unexpected noDraft')
    expect(unknownReport.differences).toHaveLength(1)
    expect(unknownReport.differences[0]!.notInFacts).toBe(true)
    const added = unknownReport.differences[0]!.added
    const known: ConfirmedFacts = { facts: [`The new value is ${added}.`] }
    const knownReport = compareFinalWord(one.produced, one.word, known)
    if ('noDraft' in knownReport) throw new Error('unexpected noDraft')
    expect(knownReport.differences[0]!.notInFacts).toBe(false)
  })
})

describe('compareFinalWord: the 1,120 clean cases', () => {
  it('finds no difference on any clean Word-style edit', () => {
    let withDifference = 0
    for (const one of CLEAN_CASES) {
      const report = compareFinalWord(one.produced, one.word, one.facts)
      if ('noDraft' in report) throw new Error(`${one.id}: unexpected noDraft`)
      if (report.differences.length > 0) withDifference += 1
      expect(report.differences, one.id).toEqual([])
      expect(report.check, one.id).toBe(0)
      expect(report.other, one.id).toBe(0)
    }
    expect(withDifference).toBe(0)
  })
})

describe('compareFinalWord: no draft text', () => {
  it('returns { noDraft: true } when the app has no produced text', () => {
    const one = FAULT_CASES[0]!
    expect(compareFinalWord('', one.word, one.facts)).toEqual({ noDraft: true })
    expect(compareFinalWord('   \n\t ', one.word, one.facts)).toEqual({ noDraft: true })
  })
})
