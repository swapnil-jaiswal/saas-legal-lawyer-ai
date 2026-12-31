// The short Check and download page says only what must be read: no list of passed checks, no button to show the
// layout settings on this page, and no promise that nothing is saved while a check blocks.
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import { ExportPanel } from './ExportPanel'

afterEach(cleanup)

const renderPanel = (gate: ExportGate, over: Partial<Parameters<typeof ExportPanel>[0]> = {}) => render(<ExportPanel
  documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
  onPaperSize={vi.fn()} gate={gate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
  templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
  exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} {...over} />)

describe('the shorter Check and download page', () => {
  it('lists no passed checks on the page, open or folded', async () => {
    renderPanel({ canExport: true, blockedBy: [], items: [
      { id: 'citations', status: 'pass', detail: [] },
      { id: 'annexures', status: 'warn', detail: [] },
    ] })
    await userEvent.click(screen.getByRole('button', { name: 'More checks and settings' }))
    expect(screen.getByText('Annexures')).toBeInTheDocument()
    expect(screen.queryByText('Citations')).toBeNull()
    expect(screen.queryByRole('button', { name: /passed check/ })).toBeNull()
    expect(screen.queryByText('Pass')).toBeNull()
  })

  it('shows the layout note without a button for its settings', () => {
    renderPanel({ canExport: true, blockedBy: [], items: [] }, { unconfirmed: ['margins.topMm', 'body.fontFamily'] })
    expect(screen.getByText(/has not been confirmed by an advocate yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /layout settings/ })).toBeNull()
    expect(screen.queryByText('margins.topMm')).toBeNull()
  })

  it('does not say nothing is saved while a check blocks', async () => {
    renderPanel({ canExport: false, blockedBy: ['citations'], items: [
      { id: 'citations', status: 'block', detail: [] },
    ] })
    await userEvent.click(screen.getByRole('button', { name: 'Not ready. 1 thing to fix before download' }))
    expect(screen.getByText('The file cannot be written until the blocked items above are cleared.'))
      .toBeInTheDocument()
    expect(screen.queryByText(/Nothing is saved while a check blocks/)).toBeNull()
  })
})
