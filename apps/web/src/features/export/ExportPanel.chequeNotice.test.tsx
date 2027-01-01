// The section 138 notice in Check and download: a late notice or dates that cannot be right is Not ready, with the two
// dates and a link to them; not enough dates only warns that the time could not be checked.
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExportGate } from '@arzi/core/export'
import { UiLangProvider } from '../../i18n/language'
import { ExportPanel } from './ExportPanel'
import type { OpenPoint } from './notReady'

afterEach(cleanup)

const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] }

const renderPanel = (over: Partial<Parameters<typeof ExportPanel>[0]> = {}) => render(<ExportPanel
  documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
  onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
  templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
  exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} {...over} />)

describe('the notice time in the verdict', () => {
  const late: OpenPoint[] = [{ key: 'cheque_late', kind: 'cheque', sectionIds: [],
    cheque: { issue: 'late', noticeDate: '2031-02-01', lastDay: '2031-01-31' } }]

  it('says Not ready with the two dates, links to them, and offers only Download anyway', async () => {
    const onRepair = vi.fn()
    const onExport = vi.fn()
    renderPanel({ openPoints: late, onRepair, onExport })
    expect(screen.getByText(/^Not ready/)).toBeInTheDocument()
    const row = screen.getByRole('button',
      { name: 'The notice is out of time: it is dated 2031-02-01, after its last day 2031-01-31' })
    await userEvent.click(row)
    expect(onRepair.mock.calls).toEqual([['entry', 'case']])
    expect(screen.queryByRole('button', { name: 'Download Word file' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Download anyway' }))
    const ask = screen.getByRole('region', { name: 'Download anyway?' })
    expect(ask.textContent).toContain('2031-02-01')
    expect(ask.textContent).toContain('2031-01-31')
  })

  it('says may be out of time, never out of time, when the last day is counted from the return memo', () => {
    renderPanel({ openPoints: [{ key: 'cheque_late', kind: 'cheque', sectionIds: [],
      cheque: { issue: 'maybe_late', noticeDate: '2031-02-01', lastDay: '2031-01-31' } }], onRepair: vi.fn() })
    expect(screen.getByText(/^Not ready/)).toBeInTheDocument()
    expect(screen.getByRole('button',
      { name: 'The notice may be out of time: counted from the return memo it is dated 2031-02-01, after 2031-01-31' }))
      .toBeInTheDocument()
    expect(screen.queryByText(/The notice is out of time/)).toBeNull()
  })

  it('names dates that cannot be right', () => {
    renderPanel({ openPoints: [{ key: 'cheque_dates', kind: 'cheque', sectionIds: [],
      cheque: { issue: 'date_problem', problem: { key: 'notice_date', problem: 'before_earlier_step', than: 'return_memo_date' } } }],
    onRepair: vi.fn() })
    expect(screen.getByText(/^Not ready/)).toBeInTheDocument()
    expect(screen.getByRole('button',
      { name: /The dates under section 138 cannot be right\. Check the date of the notice: it is before the date of the return memo\./ }))
      .toBeInTheDocument()
  })

  it('warns that the time could not be checked without making it Not ready', () => {
    renderPanel({ noticeTimeWarning: true })
    expect(screen.getByText('Ready to download.')).toBeInTheDocument()
    expect(screen.getByText(/The time of the notice could not be checked/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeEnabled()
  })

  it('reads the warning in Hindi', () => {
    render(<UiLangProvider value="hi"><ExportPanel
      documentId="petition" onDocument={vi.fn()} paperOptions={[{ value: 'A4', label: 'A4' }]} paperSize="A4"
      onPaperSize={vi.fn()} gate={passGate} gateText={() => ''} unconfirmed={[]} templateName="Made-up Format"
      templateRevision={1} indexNote="" fileNamePreview="made-up.docx" busy={false} error={null} lastExportAt={null}
      exportWarnings={[]} onExport={vi.fn()} onBackup={vi.fn()} noticeTimeWarning /></UiLangProvider>)
    expect(screen.getByText(/माँग नोटिस का समय जाँचा नहीं जा सका/)).toBeInTheDocument()
  })
})
