// Margin fields beside the paper size: defaults in inches, validation 0 to 3.15 inches (0 to 80 mm, aligned with the
// page-settings margin range), and reset to the court default. Made-up values only.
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

  it('sends the whole override when every field is between 0 and 3.15 inches', async () => {
    const onMargins = vi.fn()
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />)
    await userEvent.clear(field('Top'))
    await userEvent.type(field('Top'), '2')
    expect(onMargins).toHaveBeenLastCalledWith({ topIn: 2, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 })
  })

  it('refuses a value outside 0 to 3.15 inches and names the range', async () => {
    const onMargins = vi.fn()
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />)
    await userEvent.clear(field('Left'))
    await userEvent.type(field('Left'), '4')
    expect(field('Left')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter 0 to 3.15 inches.')
    expect(onMargins).not.toHaveBeenCalled()
    fireEvent.change(field('Left'), { target: { value: '3.2' } })
    expect(onMargins).not.toHaveBeenCalled()
    await userEvent.clear(field('Left'))
    await userEvent.type(field('Left'), 'x')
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
