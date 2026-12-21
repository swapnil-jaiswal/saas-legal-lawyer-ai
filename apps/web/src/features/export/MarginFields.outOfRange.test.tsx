// A stored margin outside 0.25 to 3 inches is named on the settings, never dropped silently. Made-up values only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { MarginOverride } from '@arzi/core/margins'
import { MarginFields } from './ExportChecks'

const DEFAULTS: MarginOverride = { topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 }

describe('MarginFields with a stored margin outside the range', () => {
  it('shows the note with the stored value and the court default is what the fields show', () => {
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={vi.fn()} outOfRange={[3.15]} />)
    const note = screen.getByText('A saved margin of 3.15 in was outside 0.25 to 3 in, so the court default is used.')
    expect(note).toBeInTheDocument()
    expect(note).toHaveAttribute('role', 'status')
    expect(note.id).not.toBe('')
    for (const label of ['Top', 'Bottom', 'Left', 'Right']) {
      const field = screen.getByLabelText(label)
      expect((field.getAttribute('aria-describedby') ?? '').split(/\s+/)).toContain(note.id)
    }
    expect((screen.getByLabelText('Top') as HTMLInputElement).value).toBe('1.5')
  })

  it('shows one note per out-of-range value', () => {
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={vi.fn()} outOfRange={[3.15, 0.1]} />)
    expect(screen.getByText('A saved margin of 3.15 in was outside 0.25 to 3 in, so the court default is used.')).toBeInTheDocument()
    expect(screen.getByText('A saved margin of 0.1 in was outside 0.25 to 3 in, so the court default is used.')).toBeInTheDocument()
  })

  it('shows no note when nothing stored is out of range', () => {
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={vi.fn()} />)
    expect(screen.queryByText(/was outside 0.25 to 3 in/)).toBeNull()
  })
})
