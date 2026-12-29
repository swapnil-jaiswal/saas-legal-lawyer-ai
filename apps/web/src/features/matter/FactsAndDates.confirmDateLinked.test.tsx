// Confirm on a date confirms the linked proposed facts it can stand for, and leaves alone a linked fact the press
// holds back: a model fact with no quote it could show, or one a contradiction marks. The held row stays open.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { FactsAndDatesProps } from '../../contract'
import type { ChronologyEntry, Fact } from '@arzi/core/matter'
import { FactsAndDates } from './FactsAndDates'

const at = '2026-01-05T09:00:00.000Z'
const heldFact: Fact = { id: 'f1', text: 'Zorvan Quillfeather was transferred.', source: 'impugned_order',
  status: 'proposed', quote: null, createdAt: at }
const openFact: Fact = { id: 'f2', text: 'The notice was served in May.', source: 'bare_facts', status: 'proposed',
  quote: 'served in May', createdAt: at }
const date: ChronologyEntry = { id: 'c1', date: '2025-04-10', dateText: '10 April 2025', event: 'Transfer order',
  factIds: ['f1', 'f2'], annexureId: null, quote: 'dated 10.04.2025', status: 'proposed' }

describe('Confirm on one date and its linked facts', () => {
  it('confirms the linked fact it may and leaves a held fact open', () => {
    const onChange = vi.fn()
    const props: FactsAndDatesProps = { facts: [heldFact, openFact], chronology: [date], contradictions: [], onChange }
    render(<FactsAndDates {...props} />)
    // The facts list stands first on the screen, so the date's Confirm comes after both fact buttons.
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm' })[2]!)
    const call = onChange.mock.calls.at(-1)![0] as { facts: Fact[]; chronology: ChronologyEntry[] }
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([['c1', 'confirmed']])
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'proposed'], ['f2', 'confirmed']])
  })
})
