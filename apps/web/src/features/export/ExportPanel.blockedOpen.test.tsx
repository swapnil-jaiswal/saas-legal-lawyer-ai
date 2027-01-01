// Under a blocked verdict the open points are still named: the blanks to fill by hand fold under the count, and a
// section 138 notice out of time stands in the open, as they do under Ready and Not ready.
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import { ExportPanel } from './ExportPanel'
import type { OpenPoint } from './notReady'

afterEach(cleanup)

const blockedGate: ExportGate = {
  canExport: false,
  blockedBy: ['citations'],
  items: [
    { id: 'citations', status: 'block', detail: [] },
    { id: 'details_missing', status: 'warn', detail: ['court', 'respondent'] },
  ],
}

const renderPanel = (over: Partial<Parameters<typeof ExportPanel>[0]> = {}) => render(<ExportPanel
  documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
  onPaperSize={vi.fn()} gate={blockedGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
  templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
  exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} onRepair={vi.fn()} {...over} />)

const lateNotice: OpenPoint = { key: 'cheque', kind: 'cheque', sectionIds: [],
  cheque: { issue: 'late', noticeDate: '1 January 2030', lastDay: '15 January 2030' } }

describe('what a blocked verdict still names', () => {
  it('folds the blanks to fill by hand under a counted title, each a link', async () => {
    const onRepair = vi.fn()
    renderPanel({ onRepair })
    expect(screen.getByRole('button', { name: 'Not ready. 1 thing to fix before download' })).toBeInTheDocument()
    expect(screen.getByText('Blocked')).toBeInTheDocument()
    const fold = screen.getByRole('button', { name: '2 blanks to fill by hand' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(fold)
    await userEvent.click(screen.getByRole('button', { name: 'Court is blank' }))
    await userEvent.click(screen.getByRole('button', { name: 'No respondent has been added' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'case'], ['entry', 'parties']])
  })

  it('names a section 138 notice out of time in the open', () => {
    renderPanel({ openPoints: [lateNotice] })
    expect(screen.getByText(/The notice is out of time: it is dated 1 January 2030, after its last day 15 January 2030/))
      .toBeInTheDocument()
  })
})
