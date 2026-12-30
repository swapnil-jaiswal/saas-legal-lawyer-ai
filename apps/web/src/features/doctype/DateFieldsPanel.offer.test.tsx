// A date a confirmed fact holds for an empty field is only offered beside the field: nothing is taken until the
// advocate presses Use this date.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { DateFieldsView } from '@arzi/core/signaturesNext'
import { DateFieldsPanel } from './DateFieldsPanel'

const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params?.date === undefined ? `[${key}]` : `[${key}:${String(params.date)}]`
const view = (): DateFieldsView => ({
  rows: [{ key: 'return_memo_date', label: "Date of the bank's return memo", required: true, value: '', status: 'empty' }],
  missingRequired: ['return_memo_date'],
  showLimitationNotice: false,
})

describe('DateFieldsPanel offers', () => {
  it('shows the offered date beside the field and takes it only on the button press', () => {
    const onChange = vi.fn()
    const onUseOffer = vi.fn()
    render(<DateFieldsPanel t={t} view={view()} onChange={onChange}
      offers={{ return_memo_date: '5 November 2026' }} onUseOffer={onUseOffer} />)
    expect(screen.getByText(/\[date.from_facts:5 November 2026\]/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Date of the bank's return memo/)).toHaveValue('')
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '[date.use_this_date]' }))
    expect(onUseOffer).toHaveBeenCalledWith('return_memo_date')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows no offer when none is given', () => {
    render(<DateFieldsPanel t={t} view={view()} onChange={() => undefined} />)
    expect(screen.queryByRole('button', { name: '[date.use_this_date]' })).toBeNull()
  })
})
