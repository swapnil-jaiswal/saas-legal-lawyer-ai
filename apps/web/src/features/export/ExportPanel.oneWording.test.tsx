// One defect stands once, in one wording: a warning the verdict above already names is not drawn again as a row of
// the folded checks list.
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import { ExportPanel } from './ExportPanel'

afterEach(cleanup)

const gate: ExportGate = { canExport: true, blockedBy: [], items: [
  { id: 'details_missing', status: 'warn', detail: ['advocate name'] },
  { id: 'format_unconfirmed', status: 'warn', detail: [] },
  { id: 'sections_missing', status: 'warn', detail: ['facts'] },
  { id: 'dates_unconfirmed', status: 'warn', detail: [] },
  { id: 'citations', status: 'warn', detail: [] },
] }

describe('one defect stands once on Check and download', () => {
  it('does not repeat in the folded checks the warnings the verdict already names', async () => {
    const user = userEvent.setup()
    render(<ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={gate} gateText={() => 'Citation sentence.'} unconfirmed={['margins.topMm']}
      templateName="Made-up Format" templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false}
      error={null} lastExportAt={null} exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'More checks and settings' }))
    // A warning the verdict does not name still stands in the fold.
    expect(screen.getByText('Citations')).toBeVisible()
    for (const name of ['Case details', 'Layout settings', 'Required sections', 'Dates on the list']) {
      expect(screen.queryByText(name)).not.toBeInTheDocument()
    }
  })

  it('names the empty required parts once even when another check blocks the download', async () => {
    const blockedGate: ExportGate = { canExport: false, blockedBy: ['impugned_order_missing'], items: [
      { id: 'impugned_order_missing', status: 'block', detail: [] },
      { id: 'sections_missing', status: 'warn', detail: ['facts'] },
    ] }
    const user = userEvent.setup()
    render(<ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={blockedGate} gateText={() => 'Made-up step.'} unconfirmed={[]}
      templateName="Made-up Format" templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false}
      error={null} lastExportAt={null} exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'More checks and settings' }))
    expect(screen.getByText('These parts are empty: Facts')).toBeVisible()
    expect(screen.getAllByText('These parts are empty: Facts')).toHaveLength(1)
    expect(screen.queryByText('Required sections')).not.toBeInTheDocument()
  })
})
