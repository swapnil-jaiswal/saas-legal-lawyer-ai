// Accessibility of the registry defect checks settings: named region and controls, the missing-title message tied to
// the title field it belongs to, focus moved into the edit form and back, and checkbox descriptions read out.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DefectCheck } from '@arzi/core/courtFormat'
import { resetDefectSettingsCache } from '../../lib/defectSettingsStore'
import { DefectChecksSettings } from './DefectChecksSettings'

const builtIn: DefectCheck[] = [
  { id: 'built-in-1', question: 'Is the made-up page signed?', lookAt: 'Last page', severity: 'stop' },
]

async function addOwnCheck(user: ReturnType<typeof userEvent.setup>, title = 'Made-up own check',
  description = 'Made-up plain text.') {
  await user.type(screen.getByLabelText('Short title'), title)
  await user.type(screen.getByLabelText('Description'), description)
  await user.click(screen.getByRole('button', { name: 'Add check' }))
}

describe('DefectChecksSettings accessibility', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })
  afterEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })

  it('names the region and every control, and gives each checkbox its detail as a description', () => {
    render(<DefectChecksSettings builtIn={builtIn} />)
    expect(screen.getByRole('region', { name: 'Registry defect checks' })).toBeInTheDocument()
    const box = screen.getByRole('checkbox', { name: 'Is the made-up page signed?' })
    expect(box).toHaveAccessibleDescription('Last page')
    expect(screen.getByLabelText('Short title')).toBeInTheDocument()
    expect(screen.getByLabelText('Description')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add check' })).toBeInTheDocument()
  })

  it('ties the missing-title error to the title field through aria-invalid and aria-describedby', async () => {
    const user = userEvent.setup()
    render(<DefectChecksSettings builtIn={builtIn} />)
    const title = screen.getByLabelText('Short title')
    await user.click(screen.getByRole('button', { name: 'Add check' }))
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Enter a short title first.')
    expect(alert.style.color).toBe('var(--danger)')
    expect(title).toHaveAttribute('aria-invalid', 'true')
    const describedBy = title.getAttribute('aria-describedby')
    expect(describedBy).toBe(alert.id)
    expect(alert.id).not.toBe('')
    await user.type(title, 'Made-up title')
    expect(title).toHaveAttribute('aria-invalid', 'false')
    expect(title).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('moves focus into the edit form, explains an empty title there, and returns focus on Save or Cancel', async () => {
    const user = userEvent.setup()
    render(<DefectChecksSettings builtIn={builtIn} />)
    await addOwnCheck(user)
    const edit = screen.getByRole('button', { name: 'Edit Made-up own check' })
    await user.click(edit)
    const ownList = (): HTMLElement => screen.getByRole('list', { name: 'Your own defect checks' })
    const editTitle = within(ownList()).getByLabelText('Short title')
    expect(editTitle).toHaveFocus()
    await user.clear(editTitle)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Enter a short title first.')
    expect(editTitle).toHaveAttribute('aria-invalid', 'true')
    expect(editTitle.getAttribute('aria-describedby')).toBe(alert.id)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.type(editTitle, 'Edited made-up title')
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: 'Edit Edited made-up title' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Edit Edited made-up title' }))
    expect(within(ownList()).getByLabelText('Short title')).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Edit Edited made-up title' })).toHaveFocus()
  })

  it('reads the own check description and guidance as its description, not by colour or layout alone', async () => {
    const user = userEvent.setup()
    render(<DefectChecksSettings builtIn={builtIn} />)
    await addOwnCheck(user)
    const ownBox = screen.getByRole('checkbox', { name: 'Made-up own check' })
    expect(ownBox).toHaveAccessibleDescription(/Made-up plain text/)
    expect(ownBox).toHaveAccessibleDescription(/Show in the checklist/)
  })
})
