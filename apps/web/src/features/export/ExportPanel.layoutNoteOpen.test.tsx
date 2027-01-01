// The layout nobody has confirmed stands in the open above Download, in the folded screen as before the fold came:
// Ready and a Download never stand without it in sight.
import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import { ExportPanel } from './ExportPanel'

afterEach(cleanup)

const passGate: ExportGate = { canExport: true, blockedBy: [], items: [{ id: 'format_unconfirmed', status: 'warn', detail: [] }] }

describe('the layout note on the check and download screen', () => {
  it('stands in the open above Download, before the fold is opened', () => {
    render(<ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={['margins.topMm', 'body.fontFamily']}
      templateName="Made-up Format" templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false}
      error={null} lastExportAt={null} exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} />)
    const more = screen.getByRole('button', { name: 'More checks and settings' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    const note = screen.getByText(/The layout "Made-up Format" \(revision 1\) has not been confirmed by an advocate yet\./)
    expect(note).toBeVisible()
    const download = screen.getByRole('button', { name: 'Download Word file' })
    expect((note.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true)
    // The settings behind it stay folded until asked for.
    expect(screen.queryByText('margins.topMm')).not.toBeInTheDocument()
  })
})
