import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DefectCheck } from '@arzi/core/courtFormat'
import { DEFECT_SETTINGS_STORAGE_KEY } from '@arzi/core/defectSettings'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import { renderHindi } from '../../i18n/testing'
import { resetDefectSettingsCache } from '../../lib/defectSettingsStore'
import { DefectChecksSettings } from './DefectChecksSettings'

const builtIn: DefectCheck[] = [
  { id: 'built-in-1', question: 'Is the made-up page signed?', lookAt: 'Last page', severity: 'stop' },
  { id: 'built-in-2', question: 'Is the made-up index numbered?', lookAt: 'Index page', severity: 'fix' },
]
const stored = () => JSON.parse(window.localStorage.getItem(DEFECT_SETTINGS_STORAGE_KEY) ?? 'null') as unknown

describe('DefectChecksSettings', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })
  afterEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })

  it('shows the built-in checks with switches on, and switches one off and on again', () => {
    render(<DefectChecksSettings builtIn={builtIn} />)
    const boxes = builtIn.map((check) => screen.getByRole('checkbox', { name: check.question }))
    for (const box of boxes) expect(box).toBeChecked()
    expect(screen.getByText('Last page')).toBeInTheDocument()
    fireEvent.click(boxes[0] as HTMLInputElement)
    expect(boxes[0]).not.toBeChecked()
    expect(stored()).toMatchObject({ disabledBuiltIn: ['built-in-1'] })
    fireEvent.click(boxes[0] as HTMLInputElement)
    expect(boxes[0]).toBeChecked()
    expect(stored()).toMatchObject({ disabledBuiltIn: [] })
  })

  it('adds an own check with a short title and a plain-text description, kept in settings storage', async () => {
    render(<DefectChecksSettings builtIn={builtIn} />)
    const title = screen.getByLabelText('Short title')
    const description = screen.getByLabelText('Description')
    await userEvent.type(title, 'Made-up own check')
    await userEvent.type(description, 'Made-up plain text.')
    await userEvent.click(screen.getByRole('button', { name: 'Add check' }))
    expect(screen.getByText('Made-up own check')).toBeInTheDocument()
    expect(screen.getByText('Made-up plain text.')).toBeInTheDocument()
    const saved = stored() as { own: { title: string; description: string; enabled: boolean }[] }
    expect(saved.own).toHaveLength(1)
    expect(saved.own[0]).toMatchObject({ title: 'Made-up own check', description: 'Made-up plain text.', enabled: true })
    expect((title as HTMLInputElement).value).toBe('')
  })

  it('refuses an own check with no title', async () => {
    render(<DefectChecksSettings builtIn={builtIn} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add check' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a short title first.')
    expect((stored() as { own?: unknown[] } | null)?.own ?? []).toEqual([])
  })

  it('edits, switches off and deletes an own check', async () => {
    render(<DefectChecksSettings builtIn={builtIn} />)
    await userEvent.type(screen.getByLabelText('Short title'), 'First made-up title')
    await userEvent.type(screen.getByLabelText('Description'), 'First made-up text.')
    await userEvent.click(screen.getByRole('button', { name: 'Add check' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit First made-up title' }))
    const ownList = screen.getByRole('list', { name: 'Your own defect checks' })
    const editTitle = within(ownList).getByLabelText('Short title')
    const editDescription = within(ownList).getByLabelText('Description')
    await userEvent.clear(editTitle)
    await userEvent.type(editTitle, 'Second made-up title')
    await userEvent.clear(editDescription)
    await userEvent.type(editDescription, 'Second made-up text.')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Second made-up title')).toBeInTheDocument()
    expect(screen.getByText('Second made-up text.')).toBeInTheDocument()

    const ownBox = within(ownList).getByRole('checkbox', { name: 'Second made-up title' })
    fireEvent.click(ownBox)
    expect(ownBox).not.toBeChecked()
    expect((stored() as { own: { enabled: boolean }[] }).own[0]?.enabled).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: 'Delete Second made-up title' }))
    expect(screen.queryByText('Second made-up title')).not.toBeInTheDocument()
    expect((stored() as { own: unknown[] }).own).toEqual([])
  })

  it('says there are no built-in checks when the registry ships empty', () => {
    render(<DefectChecksSettings builtIn={[]} />)
    expect(screen.getByText('This version has no built-in checks.')).toBeInTheDocument()
    expect(screen.getByText('You have not added any checks.')).toBeInTheDocument()
  })

  it('reads in Hindi with no English left in the fixed labels', () => {
    const { container } = renderHindi(<DefectChecksSettings builtIn={builtIn} />)
    expect(screen.getByRole('heading', { name: UI_CATALOGUE['defect_checks.heading']?.hi })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: UI_CATALOGUE['defect_checks.add']?.hi })).toBeInTheDocument()
    // The built-in question is data from the registry, so only the screen's own words are checked here.
    expect(container.textContent).not.toContain(UI_CATALOGUE['defect_checks.note']?.en)
  })
})
