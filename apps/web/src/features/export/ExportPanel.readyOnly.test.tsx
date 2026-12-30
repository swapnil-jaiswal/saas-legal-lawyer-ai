// The verdict is only Not ready (with what is wrong named, unapproved sections included) or Ready (with the blanks to
// fill by hand folded under it); a check with nothing to compare says Nothing entered, never Pass.
import { render, screen, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import { ExportChecks } from './ExportChecks'
import { ExportPanel } from './ExportPanel'

afterEach(cleanup)

const renderPanel = (gate: ExportGate, over: Partial<Parameters<typeof ExportPanel>[0]> = {}) => render(<ExportPanel
  documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
  onPaperSize={vi.fn()} gate={gate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
  templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
  exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} {...over} />)

const verdict = (): string => document.querySelector('.check-verdict')?.textContent ?? ''

describe('the verdict says Not ready or Ready, nothing between', () => {
  it('puts unapproved sections in Not ready, one line that names them, with Download anyway', async () => {
    const onExport = vi.fn()
    const onOpenSection = vi.fn()
    renderPanel({ canExport: true, blockedBy: [], items: [] },
      { unapprovedSections: ['facts', 'grounds', 'prayer'], onOpenSection, onExport })
    expect(screen.getByText(/^Not ready/)).toBeInTheDocument()
    const line = screen.getByText(/3 sections are not approved yet:/).closest('p') as HTMLElement
    for (const name of ['Facts', 'Grounds', 'Prayer']) {
      await userEvent.click(within(line).getByRole('button', { name }))
    }
    expect(onOpenSection.mock.calls).toEqual([['facts'], ['grounds'], ['prayer']])
    expect(screen.queryByRole('button', { name: 'Download Word file' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Download anyway' }))
    expect(within(screen.getByRole('region', { name: 'Download anyway?' }))
      .getByText(/3 sections are not approved yet: Facts, Grounds, Prayer/)).toBeInTheDocument()
  })

  it('folds the blanks to fill by hand under Ready, 3 in one fold, and keeps the ordinary button', async () => {
    renderPanel({ canExport: true, blockedBy: [], items: [
      { id: 'details_missing', status: 'warn', detail: ['court', 'respondent', 'advocate name'] },
    ] }, { onRepair: vi.fn() })
    expect(verdict()).toBe('Ready to download.')
    const fold = screen.getByRole('button', { name: '3 blanks to fill by hand' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(fold)
    expect(screen.getByRole('button', { name: 'Court is blank' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No respondent has been added' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Download anyway' })).toBeNull()
  })

  it('says Not ready for empty required parts and names them', () => {
    renderPanel({ canExport: true, blockedBy: [], noParty: true, items: [
      { id: 'sections_missing', status: 'warn', detail: ['facts', 'grounds'] },
    ] } as ExportGate)
    expect(screen.getByText(/^Not ready/)).toBeInTheDocument()
    expect(screen.getByText('No party is entered and these parts are empty: Facts, Grounds')).toBeInTheDocument()
  })
})

describe('a check that had nothing to compare', () => {
  it('says Nothing entered, never Pass', () => {
    render(<ExportChecks gate={{ canExport: false, blockedBy: [], items: [
      { id: 'cheque_demand_amount', status: 'empty', detail: [] },
    ] } as unknown as ExportGate} gateText={() => ''} hideVerdict />)
    const status = screen.getByText('Nothing entered')
    expect(status).toBeInTheDocument()
    expect(screen.queryByText('Pass')).toBeNull()
  })
})
