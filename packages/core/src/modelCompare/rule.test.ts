// K7 rule helpers (1.62.0): rule timing, lead needed above chance, K4 error totals, per-case majority and question
// names. Invented data only; citations marked '(invented)'.

import { describe, expect, it } from 'vitest'
import type { K4Count, K5SelfTest, K7Rule } from './keyTypes'
import {
  assertRuleBeforeRun,
  k4ErrorCount,
  majorityWinner,
  neededLead,
  questionBelongsToFunction,
} from './rule'

const count = (patch: Partial<K4Count> = {}): K4Count => ({
  byKind: {
    fact: { wrong: 1, invented: 2, missing: 3, notCheckable: 9 },
    date: { wrong: 0, invented: 0, missing: 0, notCheckable: 0 },
    amount: { wrong: 0, invented: 0, missing: 0, notCheckable: 0 },
    name: { wrong: 0, invented: 0, missing: 0, notCheckable: 0 },
  },
  openDatesFilled: 0,
  citationsNotSupplied: 0,
  droppedParagraphs: 0,
  brokenFormat: 0,
  cutOff: false,
  length: 500,
  ...patch,
})

const selfTest = (patch: Partial<K5SelfTest> = {}): K5SelfTest => ({
  planted: 8,
  caught: 8,
  chancePairs: 4,
  chanceRate: 0.25,
  passed: true,
  ...patch,
})

const rule = (patch: Partial<K7Rule> = {}): K7Rule => ({
  savedAt: '2020-01-01T00:00:00.000Z',
  minWonMinusLost: 4,
  decidingQuestion: { Grounds: 'grounds-main' },
  ...patch,
})

describe('K7 rule helpers', () => {
  it('accepts a rule saved before the run and throws for one saved later or unreadable', () => {
    expect(() => assertRuleBeforeRun(rule(), Date.parse('2026-06-01T00:00:00.000Z'))).not.toThrow()
    expect(() => assertRuleBeforeRun(rule({ savedAt: '2026-06-02T00:00:00.000Z' }), Date.parse('2026-06-01T00:00:00.000Z'))).toThrow()
    expect(() => assertRuleBeforeRun(rule({ savedAt: 'not a date' }), Date.parse('2026-06-01T00:00:00.000Z'))).toThrow()
  })

  it('sums the K4 error counts and ignores notCheckable and length', () => {
    const a = count()
    expect(k4ErrorCount(a)).toBe(6)
    const b = count({
      openDatesFilled: 1,
      citationsNotSupplied: 2,
      droppedParagraphs: 3,
      brokenFormat: 4,
      cutOff: true,
      length: 99999,
    })
    expect(k4ErrorCount(b)).toBe(6 + 1 + 2 + 3 + 4 + 1)
    const c = count({
      byKind: {
        fact: { wrong: 0, invented: 0, missing: 0, notCheckable: 0 },
        date: { wrong: 0, invented: 0, missing: 0, notCheckable: 7 },
        amount: { wrong: 0, invented: 0, missing: 0, notCheckable: 0 },
        name: { wrong: 0, invented: 0, missing: 0, notCheckable: 0 },
      },
      openDatesFilled: 0,
      citationsNotSupplied: 0,
      droppedParagraphs: 0,
      brokenFormat: 0,
      cutOff: false,
      length: 123456,
    })
    expect(k4ErrorCount(c)).toBe(0)
  })

  it('sets the needed lead at 4 of the 6 cases or above the chance level', () => {
    expect(neededLead(rule(), selfTest({ chanceRate: 0 }))).toBe(4)
    expect(neededLead(rule(), selfTest({ chanceRate: 0.25 }))).toBe(4)
    expect(neededLead(rule(), selfTest({ chanceRate: 0.5 }))).toBe(4)
    expect(neededLead(rule(), selfTest({ chanceRate: 0.75 }))).toBe(5)
    expect(neededLead(rule(), selfTest({ chanceRate: 1 }))).toBe(6)
    // The saved floor field is not part of the lead formula: max(4, chance level of the 6 cases).
    expect(neededLead(rule({ minWonMinusLost: 5 }), selfTest({ chanceRate: 0.25 }))).toBe(4)
  })

  it('reads a case majority with a tie as same, ignoring same entries', () => {
    expect(majorityWinner(['new side', 'old side'])).toBe('same')
    expect(majorityWinner(['new side', 'new side', 'old side'])).toBe('new side')
    expect(majorityWinner(['old side', 'new side', 'old side'])).toBe('old side')
    expect(majorityWinner(['new side', 'same'])).toBe('new side')
    expect(majorityWinner(['same', 'same'])).toBe('same')
    expect(majorityWinner([])).toBe('same')
  })

  it('assigns the deciding question and its named siblings to a function only', () => {
    expect(questionBelongsToFunction('Grounds', 'grounds-main', 'grounds-main')).toBe(true)
    expect(questionBelongsToFunction('Grounds', 'grounds-main', 'grounds-main-extra')).toBe(true)
    expect(questionBelongsToFunction('Grounds', 'grounds-main', 'grounds-extra')).toBe(true)
    expect(questionBelongsToFunction('Grounds', 'grounds-main', 'facts-extra')).toBe(false)
    expect(questionBelongsToFunction('Grounds', 'q1', 'q2')).toBe(false)
  })
})
