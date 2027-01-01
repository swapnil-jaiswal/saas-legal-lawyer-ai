// A blank row holds nothing: an empty fact row is neither counted above the list nor offered or confirmed by the
// bulk press, as the request builder and the printed list do not count or send it. A single Confirm on a fact or a
// date does not confirm a linked blank row either.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { FactsAndDatesProps } from '../../contract'
import type { ChronologyEntry, Fact } from '@arzi/core/matter'
import { FactsAndDates } from './FactsAndDates'

const at = '2026-01-05T09:00:00.000Z'
const blankFact: Fact = { id: 'f0', text: '', source: 'advocate', status: 'proposed', quote: null, createdAt: at }
const openFact: Fact = { id: 'f1', text: 'Zorvan Quillfeather was transferred.', source: 'impugned_order',
  status: 'proposed', quote: 'the petitioner is hereby transferred', createdAt: at }
const blankDate: ChronologyEntry = { id: 'c0', date: null, dateText: '', event: '', factIds: [], annexureId: null,
  quote: null, status: 'proposed' }
const openDate: ChronologyEntry = { id: 'c1', date: '2025-04-10', dateText: '10 April 2025', event: 'Transfer order',
  factIds: [], annexureId: null, quote: 'dated 10.04.2025', status: 'proposed' }

describe('FactsAndDates: blank rows', () => {
  it('counts no blank fact in the line above the list and offers it to no press', () => {
    const props: FactsAndDatesProps = { facts: [blankFact], chronology: [], contradictions: [], onChange: vi.fn() }
    render(<FactsAndDates {...props} />)
    expect(screen.queryByText('1 fact, not confirmed yet')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Use this fact/ })).not.toBeInTheDocument()
  })

  it('leaves a blank fact out of the bulk press, and a date it does not confirm keeps its own Confirm', () => {
    const props: FactsAndDatesProps = { facts: [blankFact, openFact], chronology: [blankDate, openDate],
      contradictions: [], onChange: vi.fn() }
    render(<FactsAndDates {...props} />)
    expect(screen.getByText('1 fact, not confirmed yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use this fact' }))
    const call = (props.onChange as unknown as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as
      { facts: Fact[]; chronology: ChronologyEntry[] }
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f0', 'proposed'], ['f1', 'confirmed']])
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([['c0', 'proposed'], ['c1', 'proposed']])
  })

  it('Confirm on a date leaves a linked blank fact open', () => {
    const onChange = vi.fn()
    const linkedBlankFact: Fact = { ...blankFact }
    const props: FactsAndDatesProps = { facts: [linkedBlankFact],
      chronology: [{ ...openDate, factIds: ['f0'] }], contradictions: [], onChange }
    render(<FactsAndDates {...props} />)
    // The date row's Confirm is the second Confirm on the screen (facts list first, then the dates list).
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm' })[1]!)
    const call = onChange.mock.calls.at(-1)![0] as { facts: Fact[]; chronology: ChronologyEntry[] }
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f0', 'proposed']])
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([['c1', 'confirmed']])
  })

  it('Confirm on a fact leaves a linked blank date open', () => {
    const onChange = vi.fn()
    const props: FactsAndDatesProps = { facts: [openFact],
      chronology: [{ ...blankDate, factIds: ['f1'] }], contradictions: [], onChange }
    render(<FactsAndDates {...props} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm' })[0]!)
    const call = onChange.mock.calls.at(-1)![0] as { facts: Fact[]; chronology: ChronologyEntry[] }
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'confirmed']])
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([['c0', 'proposed']])
  })
})
