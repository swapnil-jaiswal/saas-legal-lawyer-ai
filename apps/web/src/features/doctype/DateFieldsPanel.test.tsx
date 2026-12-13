// Piece N-6-date-fields (screen half). Fails today: DateFieldsPanel is a stub.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { DateFieldsView } from '@arzi/core/signaturesNext'
import { DateFieldsPanel } from './DateFieldsPanel'

const t = (key: string): string => `[${key}]`
const view = (over: Partial<DateFieldsView> = {}): DateFieldsView => ({
  rows: [
    { key: 'order_date', label: 'Date of the order', required: true, value: '2026-12-01', status: 'ok' },
    { key: 'notice_date', label: 'Date of the notice', required: false, value: '2026-12-31', status: 'after_today' },
    { key: 'other_date', label: 'Another date', required: false, value: '31/12', status: 'not_a_date' },
  ],
  missingRequired: [],
  showLimitationNotice: true,
  ...over,
})

describe('DateFieldsPanel', () => {
  it('gives each field a date input labelled with its label and holding its value', () => {
    render(<DateFieldsPanel t={t} view={view()} onChange={() => undefined} />)
    const order = screen.getByLabelText(/Date of the order/)
    expect(order).toHaveAttribute('type', 'date')
    expect(order).toHaveValue('2026-12-01')
    expect(order).toBeRequired()
    expect(screen.getByLabelText(/Date of the notice/)).not.toBeRequired()
  })

  it('says what is wrong with a field, through t, and nothing for a good one', () => {
    render(<DateFieldsPanel t={t} view={view()} onChange={() => undefined} />)
    expect(screen.getByText('[date.after_today]')).toBeInTheDocument()
    expect(screen.getByText('[date.not_a_date]')).toBeInTheDocument()
    expect(screen.getAllByText(/\[date\./)).toHaveLength(2)
  })

  it('shows the limitation notice as a note when asked, and not otherwise', () => {
    const { rerender } = render(<DateFieldsPanel t={t} view={view()} onChange={() => undefined} />)
    expect(screen.getByRole('note')).toHaveTextContent('[doctype.limitation_notice]')
    rerender(<DateFieldsPanel t={t} view={view({ showLimitationNotice: false })} onChange={() => undefined} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('names missing required fields with date.required', () => {
    render(<DateFieldsPanel t={t} view={view({ missingRequired: ['order_date'] })} onChange={() => undefined} />)
    expect(screen.getByText('[date.required]')).toBeInTheDocument()
  })

  it('reports a change with the field key and the typed value, nothing else', () => {
    const onChange = vi.fn()
    render(<DateFieldsPanel t={t} view={view()} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText(/Date of the order/), { target: { value: '2026-11-30' } })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('order_date', '2026-11-30')
  })

  it('renders nothing but the notice for a type with no date fields', () => {
    render(<DateFieldsPanel t={t} view={view({ rows: [] })} onChange={() => undefined} />)
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    expect(document.querySelectorAll('input')).toHaveLength(0)
    expect(screen.getByRole('note')).toBeInTheDocument()
  })
})
