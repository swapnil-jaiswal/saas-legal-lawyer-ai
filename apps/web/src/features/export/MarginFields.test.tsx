// Margin fields beside the paper size: defaults in inches, validation 0.25 to 3 inches, a comma as the decimal separator, and reset to the court default. Made-up values only.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MarginOverride } from '@arzi/core/margins'
import { MarginFields } from './ExportChecks'

const DEFAULTS: MarginOverride = { topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 }

const field = (label: string): HTMLInputElement => screen.getByLabelText(label) as HTMLInputElement

describe('MarginFields', () => {
  it('shows the four fields with the current defaults when there is no override', () => {
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={vi.fn()} />)
    expect(field('Top').value).toBe('1.5')
    expect(field('Bottom').value).toBe('1')
    expect(field('Left').value).toBe('1.75')
    expect(field('Right').value).toBe('0.5')
    expect(screen.getByRole('button', { name: 'Reset to court default' })).toBeInTheDocument()
  })

  it('sends the whole override when every field is between 0.25 and 3 inches', async () => {
    const onMargins = vi.fn()
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />)
    await userEvent.clear(field('Top'))
    await userEvent.type(field('Top'), '2')
    expect(onMargins).toHaveBeenLastCalledWith({ topIn: 2, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 })
  })

  it('refuses a value outside 0.25 to 3 inches and names the range', async () => {
    const onMargins = vi.fn()
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />)
    await userEvent.clear(field('Left'))
    await userEvent.type(field('Left'), '4')
    expect(field('Left')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter 0.25 to 3 inches.')
    expect(onMargins).not.toHaveBeenCalled()
    fireEvent.change(field('Left'), { target: { value: '3.2' } })
    expect(onMargins).not.toHaveBeenCalled()
    await userEvent.clear(field('Left'))
    await userEvent.type(field('Left'), 'x')
    expect(onMargins).not.toHaveBeenCalled()
  })

  it('accepts a comma as the decimal separator and still refuses an out-of-range comma value', () => {
    const onMargins = vi.fn()
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />)
    fireEvent.change(field('Top'), { target: { value: '1,25' } })
    expect(field('Top')).toHaveAttribute('aria-invalid', 'false')
    expect(onMargins).toHaveBeenLastCalledWith({ ...DEFAULTS, topIn: 1.25 })
    // A comma value equal to the default is no override at all, exactly as the dot spelling is.
    fireEvent.change(field('Top'), { target: { value: '1,5' } })
    expect(onMargins).toHaveBeenLastCalledWith(null)
    fireEvent.change(field('Top'), { target: { value: '2,25' } })
    expect(onMargins).toHaveBeenLastCalledWith({ ...DEFAULTS, topIn: 2.25 })
    onMargins.mockClear()
    for (const text of ['3,5', '0,1', '0', '3,01']) {
      fireEvent.change(field('Left'), { target: { value: text } })
      expect(field('Left')).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Enter 0.25 to 3 inches.')
    }
    expect(onMargins).not.toHaveBeenCalled()
  })

  it('reset sends null and puts the court defaults back', async () => {
    const onMargins = vi.fn()
    const value: MarginOverride = { topIn: 2, bottomIn: 2, leftIn: 2, rightIn: 2 }
    render(<MarginFields value={value} defaults={DEFAULTS} onMargins={onMargins} />)
    expect(field('Top').value).toBe('2')
    await userEvent.click(screen.getByRole('button', { name: 'Reset to court default' }))
    expect(onMargins).toHaveBeenCalledWith(null)
    expect(field('Top').value).toBe('1.5')
    expect(field('Left').value).toBe('1.75')
  })
})
