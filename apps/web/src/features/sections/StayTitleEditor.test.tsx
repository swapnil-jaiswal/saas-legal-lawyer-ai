// The editor beside the stay application section: above it the title as it will print (never a {{...}} token, and a
// title that cannot be filled naming what is missing), the editor itself folded behind "Change title"; once open it
// shows the title lines with their placeholders explained in plain words, lets the advocate edit, add or remove a
// line, and offers a reset to the court default.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { translate } from '@arzi/core/i18n'
import { renderHindi, englishLeft } from '../../i18n/testing'
import type { StayTitleOverride } from '@arzi/core/stayTitle'
import {
  MAX_STAY_TITLE_LINE_LENGTH, MAX_STAY_TITLE_LINES, STAY_TITLE_PLACEHOLDERS,
} from '@arzi/core/stayTitle'
import { StayTitleEditor } from './StayTitleEditor'

const DEFAULT_LINES = ['{{court}}', '{{bench}}', 'Civil Misc. Stay Application No. {{application_number}}', 'In re:',
  '{{case_number}}', '{{parties}}']
const overrideOf = (lines: string[]): StayTitleOverride => ({ kind: 'arzi-stay-title', version: 1, lines })

function setup(props: Partial<ComponentProps<typeof StayTitleEditor>> = {}) {
  const onChange = vi.fn()
  render(<StayTitleEditor defaultLines={DEFAULT_LINES} override={null} onChange={onChange} {...props} />)
  return { onChange }
}

const openEditor = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Change title' }))
}

describe('StayTitleEditor', () => {
  it('shows the title as it will print above the fold and never a placeholder token', () => {
    const preview = { lines: ['Invented Court', 'Invented Bench',
      'Civil Misc. Stay Application No. 12 of 2031', 'In re:', 'W.P. No. 45 of 2031', '1. Invented Petitioner'],
      missing: [] }
    const { container } = render(<StayTitleEditor defaultLines={DEFAULT_LINES} override={null} onChange={vi.fn()}
      preview={preview} />)
    const button = screen.getByRole('button', { name: 'Change title' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    expect(screen.getByText('Invented Court')).toBeInTheDocument()
    expect(screen.getByText('1. Invented Petitioner')).toBeInTheDocument()
    expect(container.textContent).not.toContain('{{')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('textbox')).toHaveLength(DEFAULT_LINES.length)
  })

  it('names what a title that cannot be filled is missing, in plain words and never a token', () => {
    const { container } = render(<StayTitleEditor defaultLines={DEFAULT_LINES} override={null} onChange={vi.fn()}
      preview={{ lines: ['__________', '__________'], missing: ['{{court}}', '{{bench}}'] }} />)
    expect(screen.getByText(/Missing: Name of the court, Name of the bench/)).toBeInTheDocument()
    expect(container.textContent).not.toContain('{{')
  })

  it('shows the court default lines, once opened, and explains every placeholder in plain words', () => {
    setup()
    openEditor()
    const inputs = screen.getAllByRole('textbox') as HTMLInputElement[]
    expect(inputs.map((input) => input.value)).toEqual(DEFAULT_LINES)
    for (const entry of STAY_TITLE_PLACEHOLDERS) {
      expect(screen.getByText(entry.token)).toBeInTheDocument()
      expect(screen.getByText(translate('en', entry.descriptionKey))).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: /Reset to court default/ })).not.toBeInTheDocument()
  })

  it('edits one line and reports the whole edited list', () => {
    const { onChange } = setup()
    openEditor()
    const second = screen.getByLabelText('Line 2')
    fireEvent.change(second, { target: { value: 'Invented Bench at Lucknow' } })
    expect(onChange).toHaveBeenCalledWith(['{{court}}', 'Invented Bench at Lucknow',
      'Civil Misc. Stay Application No. {{application_number}}', 'In re:', '{{case_number}}', '{{parties}}'])
  })

  it('adds a line and removes a line', () => {
    const { onChange } = setup()
    openEditor()
    fireEvent.click(screen.getByRole('button', { name: 'Add a line' }))
    expect(onChange).toHaveBeenLastCalledWith([...DEFAULT_LINES, ''])
    fireEvent.click(screen.getByRole('button', { name: 'Remove line 4' }))
    expect(onChange).toHaveBeenLastCalledWith(['{{court}}', '{{bench}}',
      'Civil Misc. Stay Application No. {{application_number}}', '{{case_number}}', '{{parties}}'])
  })

  it('refuses to remove the last title line', () => {
    const { onChange } = setup({ override: overrideOf(['Only line']) })
    openEditor()
    const remove = screen.getByRole('button', { name: 'Remove line 1' }) as HTMLButtonElement
    expect(remove.disabled).toBe(true)
    fireEvent.click(remove)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows the edited lines of a draft and resets to the court default', () => {
    const edited = ['In the matter of {{court}}', 'Stay Application No. {{application_number}}']
    const { onChange } = setup({ override: overrideOf(edited) })
    openEditor()
    const inputs = screen.getAllByRole('textbox') as HTMLInputElement[]
    expect(inputs.map((input) => input.value)).toEqual(edited)
    fireEvent.click(screen.getByRole('button', { name: 'Reset to court default' }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('goes back to the default when an edit makes the lines equal to the court default again', () => {
    const edited = ['{{court}}', 'Invented Bench at Lucknow',
      'Civil Misc. Stay Application No. {{application_number}}', 'In re:', '{{case_number}}', '{{parties}}']
    const { onChange } = setup({ override: overrideOf(edited) })
    openEditor()
    fireEvent.change(screen.getByLabelText('Line 2'), { target: { value: '{{bench}}' } })
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('warns in plain words about a placeholder the court title does not fill', () => {
    setup({ override: overrideOf(['{{court}}', 'No. {{invented_thing}}']) })
    openEditor()
    expect(screen.getByText(/\{\{invented_thing\}\}/)).toBeInTheDocument()
  })

  it('warns about a malformed or uppercase placeholder line', () => {
    setup({ override: overrideOf(['x {{Court}} y']) })
    openEditor()
    expect(screen.getAllByText(/\{\{Court\}\}/).length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Line 1')).toHaveAttribute('aria-invalid', 'true')
  })

  it('limits each input to the stored line length', () => {
    setup()
    openEditor()
    for (const input of screen.getAllByRole('textbox') as HTMLInputElement[]) {
      expect(input.maxLength).toBe(MAX_STAY_TITLE_LINE_LENGTH)
    }
  })

  it('stops at the line limit: Add is disabled and a message explains why', () => {
    const many = Array.from({ length: MAX_STAY_TITLE_LINES }, (_, i) => `Line ${i + 1}`)
    setup({ override: overrideOf(many) })
    openEditor()
    const add = screen.getByRole('button', { name: 'Add a line' }) as HTMLButtonElement
    expect(add.disabled).toBe(true)
    expect(screen.getByText(translate('en', 'stay_title.lines_limit', { max: MAX_STAY_TITLE_LINES }))).toBeInTheDocument()
    fireEvent.click(add)
    expect(screen.getAllByRole('textbox')).toHaveLength(MAX_STAY_TITLE_LINES)
  })

  it('allows adding while below the line limit', () => {
    const many = Array.from({ length: MAX_STAY_TITLE_LINES - 1 }, (_, i) => `Line ${i + 1}`)
    setup({ override: overrideOf(many) })
    openEditor()
    expect((screen.getByRole('button', { name: 'Add a line' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('explains only the placeholders the court template offers', () => {
    const offered = STAY_TITLE_PLACEHOLDERS.filter((entry) => entry.token !== '{{bench}}' && entry.token !== '{{court}}')
    setup({ placeholders: offered })
    openEditor()
    expect(screen.queryByText('{{bench}}')).toBeNull()
    expect(screen.queryByText('{{court}}')).toBeNull()
    for (const entry of offered) expect(screen.getByText(entry.token)).toBeInTheDocument()
  })

  it('shows every catalogue placeholder when no list is given', () => {
    setup()
    openEditor()
    for (const entry of STAY_TITLE_PLACEHOLDERS) expect(screen.getByText(entry.token)).toBeInTheDocument()
  })

  it('reads in Hindi without leaving English interface words on the screen', () => {
    const { container } = renderHindi(
      <StayTitleEditor defaultLines={DEFAULT_LINES} override={overrideOf(['{{court}}'])} onChange={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: 'शीर्षक बदलें' }))
    expect(englishLeft(container, DEFAULT_LINES.concat(['{{court}}', ...STAY_TITLE_PLACEHOLDERS.map((p) => p.token)])))
      .toEqual([])
  })
})
