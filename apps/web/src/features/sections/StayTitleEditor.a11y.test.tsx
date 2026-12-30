// Accessibility of the stay application title editor: a named region, labelled lines and remove buttons, a keyboard
// Tab order that follows the screen, and a placeholder warning tied to the line that holds it.
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { StayTitleOverride } from '@arzi/core/stayTitle'
import { MAX_STAY_TITLE_LINES } from '@arzi/core/stayTitle'
import { StayTitleEditor } from './StayTitleEditor'

const DEFAULT_LINES = ['{{court}}', '{{bench}}', 'Civil Misc. Stay Application No. {{application_number}}']
const overrideOf = (lines: string[]): StayTitleOverride => ({ kind: 'arzi-stay-title', version: 1, lines })

describe('StayTitleEditor accessibility', () => {
  it('folds the editor behind Change title; once open Tab walks lines, remove buttons, Add and Reset in order', async () => {
    const user = userEvent.setup()
    render(<StayTitleEditor defaultLines={DEFAULT_LINES} override={overrideOf(['First line', 'Second line'])}
      onChange={() => undefined} />)
    expect(screen.getByRole('region', { name: 'Title of the stay application' })).toBeInTheDocument()
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    const change = screen.getByRole('button', { name: 'Change title' })
    await user.click(change)
    expect(change).toHaveAttribute('aria-expanded', 'true')
    await user.click(change)
    expect(change).toHaveAttribute('aria-expanded', 'false')
    await user.click(change)
    const order = [
      screen.getByLabelText('Line 1'),
      screen.getByRole('button', { name: 'Remove line 1' }),
      screen.getByLabelText('Line 2'),
      screen.getByRole('button', { name: 'Remove line 2' }),
      screen.getByRole('button', { name: 'Add a line' }),
      screen.getByRole('button', { name: 'Reset to court default' }),
    ]
    for (const control of order) {
      await user.tab()
      expect(document.activeElement).toBe(control)
    }
  })

  it('ties an unknown placeholder warning to the line that holds it', () => {
    render(<StayTitleEditor defaultLines={DEFAULT_LINES}
      override={overrideOf(['{{court}}', 'No. {{invented_thing}}'])} onChange={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: 'Change title' }))
    const first = screen.getByLabelText('Line 1')
    const second = screen.getByLabelText('Line 2')
    expect(second).toHaveAttribute('aria-invalid', 'true')
    const describedBy = second.getAttribute('aria-describedby')
    expect(describedBy).not.toBeNull()
    const warning = document.getElementById(describedBy as string)
    expect(warning).not.toBeNull()
    expect(warning).toHaveTextContent('{{invented_thing}}')
    expect(warning).toHaveAttribute('role', 'status')
    expect(first).toHaveAttribute('aria-invalid', 'false')
    expect(first).not.toHaveAttribute('aria-describedby')
  })

  it('explains the line limit on the disabled Add button through aria-describedby', () => {
    const many = Array.from({ length: MAX_STAY_TITLE_LINES }, (_, i) => `Line ${i + 1}`)
    render(<StayTitleEditor defaultLines={DEFAULT_LINES} override={overrideOf(many)} onChange={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: 'Change title' }))
    const add = screen.getByRole('button', { name: 'Add a line' })
    expect(add).toBeDisabled()
    const describedBy = add.getAttribute('aria-describedby')
    expect(describedBy).not.toBeNull()
    const limit = document.getElementById(describedBy as string)
    expect(limit).not.toBeNull()
    expect(limit).toHaveTextContent(`up to ${MAX_STAY_TITLE_LINES} lines`)
  })
})
