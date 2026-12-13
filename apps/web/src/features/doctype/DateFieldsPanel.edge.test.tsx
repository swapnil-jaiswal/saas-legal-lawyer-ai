// Piece N-6-date-fields: the hard edges of the panel the given test does not reach (two panels on one page,
// no message for a good or empty row, the message tied to its input).
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { DateFieldsView } from '@arzi/core/signaturesNext'
import { DateFieldsPanel } from './DateFieldsPanel'

const t = (key: string): string => `[${key}]`
const view = (over: Partial<DateFieldsView> = {}): DateFieldsView => ({
  rows: [
    { key: 'order_date', label: 'Date of the order', required: true, value: '2026-12-01', status: 'ok' },
    { key: 'notice_date', label: 'Date of the notice', required: false, value: '', status: 'empty' },
  ],
  missingRequired: [],
  showLimitationNotice: false,
  ...over,
})

describe('DateFieldsPanel, hard edges', () => {
  it('keeps ids unique when two panels render on one page', () => {
    const { container } = render(
      <>
        <DateFieldsPanel t={t} view={view()} onChange={() => undefined} />
        <DateFieldsPanel t={t} view={view()} onChange={() => undefined} />
      </>,
    )
    const inputs = Array.from(container.querySelectorAll('input'))
    expect(inputs).toHaveLength(4)
    expect(new Set(inputs.map((input) => input.id)).size).toBe(4)
    const orderLabels = screen.getAllByLabelText(/Date of the order/)
    expect(orderLabels).toHaveLength(2)
    expect(orderLabels[0]!.id).not.toBe(orderLabels[1]!.id)
  })

  it('shows no message for a row that is ok or empty', () => {
    render(<DateFieldsPanel t={t} view={view()} onChange={() => undefined} />)
    expect(screen.queryAllByText(/\[date\./)).toHaveLength(0)
  })

  it('ties a message to its own input through aria-describedby', () => {
    render(
      <DateFieldsPanel
        t={t}
        view={view({
          rows: [
            { key: 'order_date', label: 'Date of the order', required: true, value: '2026-12-25', status: 'after_today' },
          ],
          missingRequired: [],
        })}
        onChange={() => undefined}
      />,
    )
    const input = screen.getByLabelText(/Date of the order/)
    const describedBy = input.getAttribute('aria-describedby')
    expect(describedBy).not.toBeNull()
    // The box names its message and the line of words under it, so the message is one of the ids it names.
    const message = describedBy!.split(' ').map((id) => document.getElementById(id))
      .find((element) => element?.textContent === '[date.after_today]')
    expect(message).toHaveTextContent('[date.after_today]')
  })

  it('says date.required on the field itself and no other date message beside it', () => {
    render(
      <DateFieldsPanel
        t={t}
        view={view({ missingRequired: ['order_date'] })}
        onChange={() => undefined}
      />,
    )
    expect(screen.getAllByText(/\[date\./)).toHaveLength(1)
    expect(screen.getByText('[date.required]')).toBeInTheDocument()
  })
})
