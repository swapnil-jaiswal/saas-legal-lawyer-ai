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

const idsOf = (element: Element): string[] =>
  (element.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '');

// The line of words a box points at, or null when it points at none. Read from the page, so an id that is not
// there, or a line joined to another box, fails the test.
const wordsUnder = (input: Element): string | null => {
  const lines = idsOf(input).map((id) => document.getElementById(id)).filter((line) => line?.id.endsWith('-words') === true);
  return lines.length === 0 ? null : lines.map((line) => line!.textContent).join(' ');
};

const idsAreThereAndUnique = (): void => {
  const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const input of Array.from(document.querySelectorAll('input'))) {
    for (const id of idsOf(input)) expect(document.getElementById(id), id).not.toBeNull();
  }
};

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

  it('writes the stored date in words under its own box, and no line under an empty one', () => {
    render(
      <DateFieldsPanel
        t={t}
        view={view({
          rows: [
            { key: 'order_date', label: 'Date of the order', required: true, value: '2026-10-13', status: 'ok' },
            { key: 'notice_date', label: 'Date of the notice', required: false, value: '', status: 'empty' },
          ],
        })}
        onChange={() => undefined}
      />,
    )
    expect(wordsUnder(screen.getByLabelText(/Date of the order/))).toBe('13 October 2026')
    expect(wordsUnder(screen.getByLabelText(/Date of the notice/))).toBeNull()
    expect(screen.getAllByText(/^\d{1,2} [A-Z][a-z]+ \d{4}$/)).toHaveLength(1)
    idsAreThereAndUnique()
  })

  it('joins the line of words to the message the box already points at, and to nothing else', () => {
    render(
      <DateFieldsPanel
        t={t}
        view={view({
          rows: [
            { key: 'order_date', label: 'Date of the order', required: true, value: '2026-12-25', status: 'after_today' },
          ],
        })}
        onChange={() => undefined}
      />,
    )
    const input = screen.getByLabelText(/Date of the order/)
    expect(idsOf(input)).toHaveLength(2)
    expect(wordsUnder(input)).toBe('25 December 2026')
    const message = idsOf(input).map((id) => document.getElementById(id)).find((element) => element?.tagName === 'P' && element.id.endsWith('-message-0'))
    expect(message).toHaveTextContent('[date.after_today]')
    idsAreThereAndUnique()
  })
})
