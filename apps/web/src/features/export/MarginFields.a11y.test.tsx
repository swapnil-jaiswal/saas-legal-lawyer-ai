// Accessibility of the per-document margin fields: the four fields sit in one named group, every field has a label,
// Tab walks them in reading order to Reset to court default, and an unusable value is tied to its own field.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MarginOverride } from '@arzi/core/margins'
import { MarginFields } from './ExportChecks'

const DEFAULTS: MarginOverride = { topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 }

describe('MarginFields accessibility', () => {
  it('names the group and every field, and walks them by Tab in reading order to Reset', async () => {
    const user = userEvent.setup()
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={vi.fn()} />)
    expect(screen.getByRole('group', { name: 'Margins (inches)' })).toBeInTheDocument()
    const top = screen.getByLabelText('Top')
    const bottom = screen.getByLabelText('Bottom')
    const left = screen.getByLabelText('Left')
    const right = screen.getByLabelText('Right')
    const reset = screen.getByRole('button', { name: 'Reset to court default' })
    for (const control of [top, bottom, left, right, reset]) {
      await user.tab()
      expect(document.activeElement).toBe(control)
    }
  })

  it('ties an unusable value to its own field with aria-invalid and aria-describedby', async () => {
    const user = userEvent.setup()
    const onMargins = vi.fn()
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />)
    const left = screen.getByLabelText('Left')
    const right = screen.getByLabelText('Right')
    await user.clear(left)
    await user.type(left, '4')
    expect(left).toHaveAttribute('aria-invalid', 'true')
    const messageId = left.getAttribute('aria-describedby')
    expect(messageId).not.toBeNull()
    const message = document.getElementById(messageId as string)
    expect(message).not.toBeNull()
    expect(message).toHaveTextContent('Enter 0.25 to 3 inches.')
    expect(message).toHaveAttribute('role', 'alert')
    expect(message?.style.color).toBe('var(--danger)')
    // The side that is still usable is not marked wrong and names no message.
    expect(right).toHaveAttribute('aria-invalid', 'false')
    expect(right).not.toHaveAttribute('aria-describedby')
    expect(onMargins).not.toHaveBeenCalled()
  })

  it('resets to the court default from the keyboard', async () => {
    const user = userEvent.setup()
    const onMargins = vi.fn()
    const value: MarginOverride = { topIn: 2, bottomIn: 2, leftIn: 2, rightIn: 2 }
    render(<MarginFields value={value} defaults={DEFAULTS} onMargins={onMargins} />)
    const reset = screen.getByRole('button', { name: 'Reset to court default' })
    reset.focus()
    await user.keyboard('{Enter}')
    expect(onMargins).toHaveBeenCalledWith(null)
  })
})
