// A blank row holds nothing: an empty fact or date row is neither counted above the list nor offered or confirmed by
// the bulk press, as the request builder and the printed list do not count or send it.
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

  it('leaves a blank fact and a blank date out of the bulk press', () => {
    const props: FactsAndDatesProps = { facts: [blankFact, openFact], chronology: [blankDate, openDate],
      contradictions: [], onChange: vi.fn() }
    render(<FactsAndDates {...props} />)
    expect(screen.getByText('1 fact, not confirmed yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use this fact and this date' }))
    const call = (props.onChange as unknown as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as
      { facts: Fact[]; chronology: ChronologyEntry[] }
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f0', 'proposed'], ['f1', 'confirmed']])
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([['c0', 'proposed'], ['c1', 'confirmed']])
  })
})
