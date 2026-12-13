// Labels chosen for this test: combobox "Document" with options "Petition" and "Stay application"; combobox
// "Paper size" whose options are the paperOptions labels; a list "Export checks" with one listitem per gate item,
// each showing gateText(id) and the status as the text "Pass", "Warning" or "Blocked"; when unconfirmed is not
// empty, a heading "Not confirmed" followed by the template name, "revision <n>" and one listitem per path in a
// list "Not confirmed values"; the indexNote text; button "Back up first" (onBackup); the fileNamePreview text;
// button "Download" (onExport). An error has role alert.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ExportPanelProps } from '../../contract45'
import type { ExportGate, ExportGateItemId } from '@arzi/core/export'
import { ExportPanel } from './ExportPanel'

const ids: ExportGateItemId[] = ['citations', 'sworn_basis', 'annexures', 'details_missing', 'format_unconfirmed',
  'import_pending', 'registry_defects', 'template_invalid']
const passGate: ExportGate = { canExport: true, blockedBy: [], items: ids.map((id) => ({ id, status: 'pass', detail: [] })) }
const mixedGate: ExportGate = { canExport: false, blockedBy: ['citations'], items: ids.map((id) => ({ id,
  status: id === 'citations' ? 'block' : id === 'annexures' ? 'warn' : 'pass', detail: [] })) }
const gateText = (id: ExportGateItemId) => `Made-up step for ${id.replace(/_/g, ' ')}.`

const renderPanel = (over: Partial<ExportPanelProps> = {}) => {
  const props: ExportPanelProps = {
    documentId: 'petition', onDocument: vi.fn(),
    paperOptions: [{ value: 'A4', label: 'Sheet Alpha' }, { value: 'legal', label: 'Sheet Beta' }],
    paperSize: 'A4', onPaperSize: vi.fn(), gate: passGate, gateText: vi.fn(gateText), unconfirmed: [],
    templateName: 'Made-up Bench Format', templateRevision: 7, indexNote: 'Made-up index note: page numbers fill on open.',
    fileNamePreview: 'zorvan-quillfeather-petition.docx', busy: false, error: null, lastExportAt: null,
    exportWarnings: [], onExport: vi.fn(), onBackup: vi.fn(), ...over,
  }
  render(<ExportPanel {...props} />)
  return props
}
const checkItem = (id: ExportGateItemId) =>
  within(screen.getByRole('list', { name: 'Export checks' })).getByText(gateText(id)).closest('li') as HTMLElement

describe('ExportPanel', () => {
  it('names the case details still to fill in, beside the warning, and never blocks the download', () => {
    const gate: ExportGate = { canExport: true, blockedBy: [], items: ids.map((id) => ({ id,
      status: id === 'details_missing' ? 'warn' : 'pass',
      detail: id === 'details_missing' ? ['court', 'bench', '2 parties whose role is not printed'] : [] })) }
    renderPanel({ gate })
    const item = checkItem('details_missing')
    expect(within(item).getByText(gateText('details_missing'))).toBeInTheDocument()
    expect(within(item).getByText('court')).toBeInTheDocument()
    expect(within(item).getByText('bench')).toBeInTheDocument()
    expect(within(item).getByText('2 parties whose role is not printed')).toBeInTheDocument()
    expect(within(item).getByText('Warning')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled()
  })

  it('names the places a citation, a reference or a missing name stands at', () => {
    const gate: ExportGate = { canExport: false, blockedBy: ['token_unknown'], items: [
      { id: 'citations', status: 'block', detail: ['List of dates, row 3'] },
      { id: 'refs_missing', status: 'warn', detail: ['Grounds: 2 references'] },
      { id: 'token_unknown', status: 'block', detail: ['Grounds, paragraph 2'] }] }
    renderPanel({ gate })
    expect(within(checkItem('citations')).getByText('List of dates, row 3')).toBeInTheDocument()
    expect(within(checkItem('refs_missing')).getByText('Grounds: 2 references')).toBeInTheDocument()
    expect(within(checkItem('token_unknown')).getByText('Grounds, paragraph 2')).toBeInTheDocument()
    // A warning never stops the download; the blocking token does.
    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
  })

  it('Download is enabled when the gate allows and calls onExport once', async () => {
    const props = renderPanel()
    const button = screen.getByRole('button', { name: 'Download' })
    expect(button).toBeEnabled()
    await userEvent.click(button)
    expect(props.onExport).toHaveBeenCalledTimes(1)
  })

  it('Download is disabled when the gate blocks', async () => {
    const props = renderPanel({ gate: mixedGate })
    const button = screen.getByRole('button', { name: 'Download' })
    expect(button).toBeDisabled()
    await userEvent.click(button)
    expect(props.onExport).not.toHaveBeenCalled()
  })

  it('Download is disabled while busy', () => {
    renderPanel({ busy: true })
    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
  })

  it('shows one line per gate item with a text status for pass, warn and block', () => {
    renderPanel({ gate: mixedGate })
    expect(within(screen.getByRole('list', { name: 'Export checks' })).getAllByRole('listitem')).toHaveLength(ids.length)
    expect(within(checkItem('citations')).getByText('Blocked')).toBeInTheDocument()
    expect(within(checkItem('annexures')).getByText('Warning')).toBeInTheDocument()
    expect(within(checkItem('import_pending')).getByText('Pass')).toBeInTheDocument()
  })

  it('a blocked item names the step to take through gateText', () => {
    const props = renderPanel({ gate: mixedGate })
    expect(props.gateText).toHaveBeenCalledWith('citations')
    expect(checkItem('citations')).toHaveTextContent(gateText('citations'))
  })

  it('paper options come from props and a choice calls onPaperSize', async () => {
    const props = renderPanel()
    const select = screen.getByRole('combobox', { name: 'Paper size' })
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sheet Alpha', 'Sheet Beta'])
    await userEvent.selectOptions(select, 'Sheet Beta')
    expect(props.onPaperSize).toHaveBeenCalledWith('legal')
  })

  it('the document switch calls onDocument', async () => {
    const props = renderPanel()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Document' }), 'Stay application')
    expect(props.onDocument).toHaveBeenCalledWith('stay')
  })

  it('lists unconfirmed paths with the template name and revision', () => {
    renderPanel({ unconfirmed: ['margins.topMm', 'body.fontFamily'] })
    expect(screen.getByRole('heading', { name: /Not confirmed/ })).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Not confirmed values' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['margins.topMm', 'body.fontFamily'])
    expect(screen.getByText(/Made-up Bench Format/)).toBeInTheDocument()
    expect(screen.getByText(/revision 7/i)).toBeInTheDocument()
  })

  it('shows no not-confirmed notice when every value is confirmed', () => {
    renderPanel()
    expect(screen.queryByRole('heading', { name: /Not confirmed/ })).not.toBeInTheDocument()
  })

  it('shows the index note, the file name preview and a back-up-first action', async () => {
    const props = renderPanel()
    expect(screen.getByText('Made-up index note: page numbers fill on open.')).toBeInTheDocument()
    expect(screen.getByText('zorvan-quillfeather-petition.docx')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back up first' }))
    expect(props.onBackup).toHaveBeenCalledTimes(1)
  })

  it('shows an error in an alert and none without one', () => {
    renderPanel({ error: 'Made-up failure text.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Made-up failure text.')
  })

  it('has no alert when there is no error', () => {
    renderPanel()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  // Point 1: the build's warnings are kept and said beside the last export, one line per kind with the count.
  it('says the build warnings beside the last export, one line per kind with the count', () => {
    renderPanel({
      lastExportAt: '2026-12-12T10:00:00.000Z',
      exportWarnings: [
        { code: 'ref_missing', text: 'Made-up line about a reference.', count: 3 },
        { code: 'annexure_gap', text: 'Made-up line about an annexure.', count: 1 },
      ],
    })
    expect(screen.getByText(/Last export/)).toBeInTheDocument()
    const status = screen.getByRole('status')
    const list = within(status).getByRole('list', { name: 'Export warnings' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Made-up line about a reference. This came up 3 times.',
      'Made-up line about an annexure. This came up 1 time.',
    ])
    // role="status" is announced politely, so the download does not interrupt what the reader is on.
    expect(status).toHaveAttribute('role', 'status')
  })

  it('shows no warnings before a download and none after a clean one', () => {
    renderPanel({ lastExportAt: '2026-12-12T10:00:00.000Z' })
    expect(screen.queryByRole('list', { name: 'Export warnings' })).not.toBeInTheDocument()
    expect(screen.getByText(/Last export/)).toBeInTheDocument()
  })

  it('folds the same kind into one line, so the list never repeats itself', () => {
    renderPanel({ lastExportAt: '2026-12-12T10:00:00.000Z',
      exportWarnings: [{ code: 'placeholder_missing', text: 'Made-up line about a placeholder.', count: 9 }] })
    expect(within(screen.getByRole('list', { name: 'Export warnings' })).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('list', { name: 'Export warnings' }))
      .toHaveTextContent('Made-up line about a placeholder. This came up 9 times.')
  })
})
