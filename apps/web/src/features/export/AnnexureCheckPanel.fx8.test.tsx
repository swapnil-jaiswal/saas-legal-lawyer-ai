// FX8 point E: an annexure with no file that the text never names is not reported as noted in the text.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { AnnexureCheckPanelProps } from '../../contract45'
import type { AnnexureReport } from '@arzi/core/export'
import { messageFor } from '@arzi/core/messages'
import { AnnexureCheckPanel } from './AnnexureCheckPanel'

const report: AnnexureReport = { complete: false, items: [
  { annexureId: 'an-1', label: 'Made-up A-1', status: 'not_attached',
    referencedIn: [{ sectionId: 'facts', paragraphId: 'f-1' }],
    query: 'Made-up A-1 is on the list, but no copy is attached. Attach a copy before the draft is downloaded.' },
  { annexureId: 'an-2', label: 'Made-up A-2', status: 'not_attached', referencedIn: [],
    query: 'Made-up A-2 is on the list, but no copy is attached. Attach a copy before the draft is downloaded.' },
] }

const renderPanel = () => {
  const props: AnnexureCheckPanelProps = { report, statusText: messageFor, defects: [], onOpenAnnexures: vi.fn() }
  render(<AnnexureCheckPanel {...props} />)
}

const statusCell = (label: string): string => {
  const row = screen.getByText(label).closest('tr') as HTMLElement
  return within(row).getAllByRole('cell')[1]?.textContent ?? ''
}

describe('AnnexureCheckPanel: an annexure with no file, named or never named', () => {
  it('gives the two cases their own sentences', () => {
    renderPanel()
    const named = statusCell('Made-up A-1')
    const unnamed = statusCell('Made-up A-2')
    // The annexure the text names keeps the sentence about the note in the text.
    expect(named).toBe(messageFor('not_attached'))
    expect(named).toContain('noted in the text')
    // The one the text never names is never told it is noted in the text.
    expect(unnamed).not.toBe(named)
    expect(unnamed).not.toContain('noted in the text')
    expect(unnamed).toMatch(/no file is attached/i)
    expect(unnamed).toMatch(/does not name it/i)
    expect(unnamed).toMatch(/mention it in the text/i)
  })
})
