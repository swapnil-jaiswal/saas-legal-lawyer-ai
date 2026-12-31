// DECIDED LATER, WINS OVER THE TEXT ABOVE: one button "Use these N facts" (the true number of facts) and no second
// button for dates. The date of a confirmed event is confirmed with it; a date that belongs to no fact, and a date
// whose linked fact is held back by the press, keeps its own Confirm.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { FactsAndDatesProps } from '../../contract'
import type { ChronologyEntry, Fact } from '@arzi/core/matter'
import { FactsAndDates } from './FactsAndDates'

const at = '2026-01-05T09:00:00.000Z'
const fact = (id: string, over: Partial<Fact> = {}): Fact => ({ id, text: `Fact ${id} was recorded.`,
  source: 'bare_facts', status: 'proposed', quote: `quote of ${id}`, createdAt: at, ...over })
const date = (id: string, factIds: string[]): ChronologyEntry => ({ id, date: '2025-04-10', dateText: '10 April 2025',
  event: `Event ${id}`, factIds, annexureId: null, quote: 'dated 10.04.2025', status: 'proposed' })
const callOf = (onChange: unknown): { facts: Fact[]; chronology: ChronologyEntry[] } =>
  ((onChange as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0]) as { facts: Fact[]; chronology: ChronologyEntry[] }

describe('FactsAndDates: the bulk press uses facts only', () => {
  it('names the fact alone and leaves a date that belongs to no fact proposed', () => {
    const onChange = vi.fn()
    const props: FactsAndDatesProps = { facts: [fact('f1')], chronology: [date('c1', [])], contradictions: [], onChange }
    render(<FactsAndDates {...props} />)
    expect(screen.getByRole('button', { name: 'Use this fact' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Use this fact and/ })).not.toBeInTheDocument()
    const rows = within(screen.getByRole('list', { name: 'Rows this press covers' })).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringContaining('Fact f1 was recorded.')])
    expect(screen.getByRole('list', { name: 'Rows this press covers' }).textContent).not.toContain('Event c1')
    fireEvent.click(screen.getByRole('button', { name: 'Use this fact' }))
    const call = callOf(onChange)
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'confirmed']])
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([['c1', 'proposed']])
  })

  it('names the true number of facts, not facts and dates together', () => {
    const props: FactsAndDatesProps = { facts: [fact('f1'), fact('f2')], chronology: [date('c1', ['f1']), date('c2', [])],
      contradictions: [], onChange: vi.fn() }
    render(<FactsAndDates {...props} />)
    expect(screen.getByRole('button', { name: 'Use these 2 facts' })).toBeInTheDocument()
  })

  it('offers no bulk press when only dates are open', () => {
    const props: FactsAndDatesProps = { facts: [], chronology: [date('c1', [])], contradictions: [], onChange: vi.fn() }
    render(<FactsAndDates {...props} />)
    expect(screen.queryByRole('button', { name: /^Use / })).not.toBeInTheDocument()
  })

  it('confirms the date of a fact it confirms, and not a date of a held fact nor one of no fact', () => {
    const onChange = vi.fn()
    const props: FactsAndDatesProps = {
      facts: [fact('f1'), fact('f2', { quote: null })],
      chronology: [date('c1', ['f1']), date('c2', ['f2']), date('c3', [])],
      contradictions: [], onChange,
    }
    render(<FactsAndDates {...props} />)
    expect(screen.getByRole('button', { name: 'Use this fact' })).toBeInTheDocument()
    expect(screen.getByText('1 left out: doubtful or in conflict')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use this fact' }))
    const call = callOf(onChange)
    expect(call.facts.map((f) => [f.id, f.status])).toEqual([['f1', 'confirmed'], ['f2', 'proposed']])
    expect(call.chronology.map((c) => [c.id, c.status])).toEqual([
      ['c1', 'confirmed'], ['c2', 'proposed'], ['c3', 'proposed'],
    ])
  })
})
