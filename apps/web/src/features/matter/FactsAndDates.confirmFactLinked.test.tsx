// Confirm on a fact also confirms the linked proposed dates it can stand for, and leaves alone the linked dates the
// bulk press holds back: a model date, a date whose words name another day, or one a contradiction marks.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { FactsAndDatesProps } from '../../contract'
import type { ChronologyEntry, Contradiction, Fact } from '@arzi/core/matter'
import { FactsAndDates } from './FactsAndDates'

const at = '2026-01-05T09:00:00.000Z'
const fact: Fact = { id: 'f1', text: 'Zorvan Quillfeather was transferred.', source: 'impugned_order',
  status: 'proposed', quote: 'the petitioner is hereby transferred', createdAt: at }
const date = (id: string, over: Partial<ChronologyEntry> = {}): ChronologyEntry => ({ id, date: '2025-04-10',
  dateText: '10 April 2025', event: 'Transfer order', factIds: ['f1'], annexureId: null, quote: 'dated 10.04.2025',
  status: 'proposed', ...over })
const model = date('c2', { date: '2025-05-01', dateText: '1 May 2025', quote: null, proposedBy: 'model' })
const differs = date('c3', { date: '2025-05-01', dateText: '2 May 2025' })
const marked = date('c4')
const contradiction: Contradiction = { id: 'k1', sectionIds: ['list_of_dates'], paragraphIds: ['c4'],
  kind: 'date_not_in_chronology', message: '10 April 2025 is not in the List of dates.' }

describe('Confirm on one fact and its linked dates', () => {
  it('confirms the linked date it may and leaves the held dates open', () => {
    const onChange = vi.fn()
    const props: FactsAndDatesProps = { facts: [fact], chronology: [date('c1'), model, differs, marked],
      contradictions: [contradiction], onChange }
    render(<FactsAndDates {...props} />)
    // The facts list stands first on the screen, so its Confirm is the first one.
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm' })[0]!)
    const call = onChange.mock.calls.at(-1)![0] as { facts: Fact[]; chronology: ChronologyEntry[] }
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'confirmed']])
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([
      ['c1', 'confirmed'], ['c2', 'proposed'], ['c3', 'proposed'], ['c4', 'proposed'],
    ])
  })
})
