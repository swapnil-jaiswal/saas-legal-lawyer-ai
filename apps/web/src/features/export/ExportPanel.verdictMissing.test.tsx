// The verdict of Check and download names what is missing in plain words, each a link to its place, never a stop.
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import { UiLangProvider } from '../../i18n/language'
import { ExportPanel } from './ExportPanel'

afterEach(cleanup)

const gateWithMissing: ExportGate = {
  canExport: true,
  blockedBy: [],
  items: [
    { id: 'details_missing', status: 'warn', detail: ['court', 'respondent'] },
    { id: 'dates_unconfirmed', status: 'warn', detail: ['1 date not confirmed'] },
  ],
}

const renderPanel = (over: Partial<Parameters<typeof ExportPanel>[0]> = {}) => render(<ExportPanel
  documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
  onPaperSize={vi.fn()} gate={gateWithMissing} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
  templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
  exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} unconfirmedFacts={2} unconfirmedDates={1}
  onRepair={vi.fn()} {...over} />)

describe('what the verdict names', () => {
  it('folds the blank side and court under Ready and puts unconfirmed facts and dates in Not ready', async () => {
    const onRepair = vi.fn()
    renderPanel({ onRepair })
    expect(screen.getByText(/^Not ready/)).toBeInTheDocument()
    expect(screen.getByText('No respondent has been added')).toBeInTheDocument()
    expect(screen.getByText('Court is blank')).toBeInTheDocument()
    expect(screen.getByText(/2 facts and 1 date are not confirmed and are left out of the draft/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '2 blanks to fill by hand' }))
    await userEvent.click(screen.getByRole('button', { name: 'No respondent has been added' }))
    await userEvent.click(screen.getByRole('button', { name: 'Court is blank' }))
    await userEvent.click(screen.getByRole('button', { name: /2 facts and 1 date are not confirmed/ }))
    expect(onRepair.mock.calls).toEqual([['entry', 'parties'], ['entry', 'case'], ['entry', 'facts']])
    expect(screen.getByRole('button', { name: 'Download anyway' })).toBeEnabled()
  })

  it('uses the second side by its own name in this paper', () => {
    renderPanel({
      gate: { canExport: true, blockedBy: [], items: [
        { id: 'details_missing', status: 'warn', detail: ['opposite party'] },
      ] } as ExportGate,
      unconfirmedFacts: 0, unconfirmedDates: 0,
    })
    expect(screen.getByText('No opposite party has been added')).toBeInTheDocument()
  })

  it('calls a blank sender address or deponent particular a blank detail, not a missing side', async () => {
    const onRepair = vi.fn()
    renderPanel({
      gate: { canExport: true, blockedBy: [], items: [
        { id: 'details_missing', status: 'warn', detail: ['sender address', 'deponent age', 'court'] },
      ] } as ExportGate,
      unconfirmedFacts: 0, unconfirmedDates: 0, onRepair,
    })
    await userEvent.click(screen.getByRole('button', { name: '3 blanks to fill by hand' }))
    expect(screen.getByRole('button', { name: 'Sender address is blank' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Age is blank' })).toBeInTheDocument()
    expect(screen.queryByText(/No sender address has been added/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Sender address is blank' }))
    await userEvent.click(screen.getByRole('button', { name: 'Age is blank' }))
    expect(onRepair.mock.calls).toEqual([['entry', 'parties'], ['entry', 'parties']])
  })

  it('says nothing about facts and dates when every one is confirmed', () => {
    renderPanel({ unconfirmedFacts: 0, unconfirmedDates: 0 })
    expect(screen.queryByText(/not confirmed and are left out/)).toBeNull()
  })

  it('reads in Hindi', () => {
    render(<UiLangProvider value="hi"><ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={gateWithMissing} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
      templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
      exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} unconfirmedFacts={1} unconfirmedDates={0} /></UiLangProvider>)
    expect(screen.getByText(/1 तथ्य पुष्ट नहीं है/)).toBeInTheDocument()
  })
})
