import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { filingChecklistFor } from '@arzi/core/filingChecklist'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import { ownDefectTickId } from '@arzi/core/defectSettings'
import type { OwnDefectCheck } from '@arzi/core/defectSettings'
import { saveDefectSettings, resetDefectSettingsCache } from '../../lib/defectSettingsStore'
import { FilingChecklistPanel } from './FilingChecklistPanel'

const own = (over: Partial<OwnDefectCheck> = {}): OwnDefectCheck =>
  ({ id: 'own-1', title: 'Made-up own check', description: 'Made-up plain text.', enabled: true, ...over })
const items = filingChecklistFor('petition')

describe('FilingChecklistPanel own checks', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })
  afterEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })

  it('shows own checks after every built-in point, never in the middle', () => {
    render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined}
      ownChecks={[own()]} />)
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes).toHaveLength(items.length + 1)
    const ownBox = screen.getByRole('checkbox', { name: 'Made-up own check' })
    expect(boxes[boxes.length - 1]).toBe(ownBox)
    for (const box of boxes.slice(0, items.length)) expect(box).not.toBe(ownBox)
    expect(screen.getByText('Made-up plain text.')).toBeInTheDocument()
    expect(screen.getByText('Your own check')).toBeInTheDocument()
  })

  it('ticks an own check with its prefixed id and takes the tick back out', async () => {
    const onChange = vi.fn()
    const tickId = ownDefectTickId('own-1')
    const { rerender } = render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={onChange}
      ownChecks={[own()]} />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Made-up own check' }))
    expect(onChange).toHaveBeenLastCalledWith([tickId])
    rerender(<FilingChecklistPanel docTypeId="petition" checked={[tickId]} onChange={onChange} ownChecks={[own()]} />)
    expect(screen.getByRole('checkbox', { name: 'Made-up own check' })).toBeChecked()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Made-up own check' }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('leaves a switched-off own check out and reads the saved ones when no prop is handed over', () => {
    saveDefectSettings({
      kind: 'arzi-defect-checks', version: 1,
      own: [own(), own({ id: 'own-2', title: 'Off made-up check', enabled: false }),
        own({ id: 'own-3', title: 'Second made-up check', description: '' })],
      disabledBuiltIn: [],
    })
    render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} />)
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes).toHaveLength(items.length + 2)
    expect(screen.getByRole('checkbox', { name: 'Made-up own check' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Second made-up check' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Off made-up check' })).not.toBeInTheDocument()
    // Built-in points stay exactly as they were.
    for (const point of items) {
      expect(screen.getByLabelText(UI_CATALOGUE[point.labelKey]?.en ?? point.labelKey)).toBeInTheDocument()
    }
  })
})
