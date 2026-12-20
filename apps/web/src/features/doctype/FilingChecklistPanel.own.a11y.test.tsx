// Accessibility of the advocate's own checks in the pre-download checklist: every box is named, an own check reads
// out its plain-text description and the "Your own check" tag, and the checkboxes work from the keyboard.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ownDefectTickId } from '@arzi/core/defectSettings'
import type { OwnDefectCheck } from '@arzi/core/defectSettings'
import { filingChecklistFor } from '@arzi/core/filingChecklist'
import { resetDefectSettingsCache } from '../../lib/defectSettingsStore'
import { FilingChecklistPanel } from './FilingChecklistPanel'

const own = (over: Partial<OwnDefectCheck> = {}): OwnDefectCheck =>
  ({ id: 'own-1', title: 'Made-up own check', description: 'Made-up plain text.', enabled: true, ...over })

describe('FilingChecklistPanel own checks accessibility', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })
  afterEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })

  it('names every built-in and own checkbox and describes the own check with its text and tag', () => {
    const items = filingChecklistFor('petition')
    render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined}
      ownChecks={[own()]} />)
    expect(screen.getByRole('region', { name: 'Before filing' })).toBeInTheDocument()
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes).toHaveLength(items.length + 1)
    for (const box of boxes) expect(box).toHaveAccessibleName()
    const ownBox = screen.getByRole('checkbox', { name: 'Made-up own check' })
    expect(ownBox).toHaveAccessibleDescription(/Made-up plain text/)
    expect(ownBox).toHaveAccessibleDescription(/Your own check/)
  })

  it('ticks an own check with the keyboard and gives each panel its own ids', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { container } = render(
      <>
        <FilingChecklistPanel docTypeId="petition" checked={[]} onChange={onChange} ownChecks={[own()]} />
        <FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} ownChecks={[own()]} />
      </>,
    )
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(new Set(boxes.map((box) => box.id)).size).toBe(boxes.length)
    const ownBoxes = screen.getAllByRole('checkbox', { name: 'Made-up own check' })
    expect(ownBoxes).toHaveLength(2)
    expect(ownBoxes[0]!.id).not.toBe(ownBoxes[1]!.id)
    ownBoxes[0]!.focus()
    await user.keyboard(' ')
    expect(onChange).toHaveBeenCalledWith([ownDefectTickId('own-1')])
    expect(container.querySelectorAll('label[for]')).not.toHaveLength(0)
  })
})
