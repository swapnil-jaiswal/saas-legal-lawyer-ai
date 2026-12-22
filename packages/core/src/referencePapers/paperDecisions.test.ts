// P2-1 DECISIONS. The plan is docs/REFERENCE_PAPERS.md.
import { describe, expect, it } from 'vitest'
import { applySetAside, decide, deleteSetAside, undecide } from './paperDecisions'
import type { UnitDecision } from './contract'
import { AT, LATER, paper } from './testPapers'

const typed = (n: number, text = 'Typed words.'): UnitDecision => ({ kind: 'typed', n, text, at: AT })
const notNeeded = (n: number): UnitDecision => ({ kind: 'not_needed', n, at: AT })
const leftOut = (n: number): UnitDecision => ({ kind: 'left_out', n, at: AT })

describe('decide', () => {
  it('keeps decisions in page order and does not change the paper it was given', () => {
    const start = paper()
    const first = decide(start, typed(88))
    expect(first).toEqual({ ok: true, paper: paper({ decisions: [typed(88)] }) })
    expect(first.ok && decide(first.paper, leftOut(5))).toEqual({ ok: true, paper: paper({ decisions: [leftOut(5), typed(88)] }) })
    expect(start.decisions).toEqual([])
  })

  it.each([
    [typed(0), 'unknown_unit'], [notNeeded(151), 'unknown_unit'], [typed(1.5), 'unknown_unit'], [typed(5), 'unit_was_read'],
    [notNeeded(5), 'unit_was_read'], [leftOut(12), 'unit_not_read'], [typed(12, ' \n\t '), 'empty_text'],
  ] as const)('refuses %j: %s', (decision, reason) => {
    expect(decide(paper(), decision)).toEqual({ ok: false, reason })
  })

  it('typed text can be edited, and no other button can take it away', () => {
    const start = paper({ decisions: [typed(12)] })
    const edited: UnitDecision = { kind: 'typed', n: 12, text: '  New words ', at: LATER }
    expect(decide(start, edited)).toEqual({ ok: true, paper: paper({ decisions: [edited] }) })
    expect(decide(start, notNeeded(12))).toEqual({ ok: false, reason: 'already_decided' })
  })

  it('a decision is taken back alone', () => {
    const start = paper({ decisions: [typed(12), notNeeded(13)] })
    expect(undecide(start, 12)).toEqual(paper({ decisions: [notNeeded(13)] }))
    expect(undecide(start, 88)).toEqual(start)
  })
})

describe('decisions set aside', () => {
  const start = paper({ setAside: [typed(12), typed(5), notNeeded(13)] })

  it('uses one again when it still fits', () => {
    expect(applySetAside(start, 0)).toEqual({ ok: true, paper: paper({ decisions: [typed(12)], setAside: [typed(5), notNeeded(13)] }) })
  })

  it('refuses one that no longer fits and keeps it', () => {
    expect(applySetAside(start, 1)).toEqual({ ok: false, reason: 'unit_was_read' })
    expect(applySetAside(start, 3)).toEqual({ ok: false, reason: 'unknown_unit' })
    expect(start.setAside).toHaveLength(3)
  })

  it('deletes only the one named', () => {
    expect(deleteSetAside(start, 1)).toEqual(paper({ setAside: [typed(12), notNeeded(13)] }))
    expect(deleteSetAside(start, 9)).toEqual(start)
  })
})

describe('typed text is kept', () => {
  const edited: UnitDecision = { kind: 'typed', n: 12, text: 'New words', at: LATER }

  it('an edit makes a new paper and leaves the old one as it was', () => {
    const before = paper({ decisions: [typed(12)] })
    expect(decide(before, edited)).toEqual({ ok: true, paper: paper({ decisions: [edited] }) })
    expect(before.decisions).toEqual([typed(12)])
  })

  it('using a set aside one that already has a decision is refused and it stays', () => {
    const withOne = paper({ decisions: [typed(12)], setAside: [notNeeded(12), typed(13)] })
    expect(applySetAside(withOne, 0)).toEqual({ ok: false, reason: 'already_decided' })
    expect(withOne.setAside).toHaveLength(2)
  })

  it('using a set aside one keeps its text exactly as typed', () => {
    const spaced: UnitDecision = { kind: 'typed', n: 13, text: '  Spaced words ', at: AT }
    const withOne = paper({ setAside: [spaced] })
    expect(applySetAside(withOne, 0)).toEqual({ ok: true, paper: paper({ decisions: [spaced] }) })
  })

  it('deleting a set aside one leaves the decisions in place', () => {
    const withOne = paper({ decisions: [typed(12)], setAside: [notNeeded(13)] })
    expect(deleteSetAside(withOne, 0)).toEqual(paper({ decisions: [typed(12)] }))
  })

  it('taking back another unit keeps the typed text', () => {
    const withOne = paper({ decisions: [typed(12), notNeeded(13)] })
    expect(undecide(withOne, 13)).toEqual(paper({ decisions: [typed(12)] }))
  })
})
