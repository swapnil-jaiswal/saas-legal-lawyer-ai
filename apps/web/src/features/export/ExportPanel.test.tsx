// Labels chosen for this test: combobox "Document" with options "Petition" and "Stay application"; combobox
// "Paper size" whose options are the paperOptions labels, with the draft's own size first when the file prints on one;
// a list "Export checks" holding the blocked rows and then the warnings, each showing the name of the check, the step
// to take, the places and the status as the text "Warning" or "Blocked", then a quiet button "N checks passed" that
// unfolds the rows that passed; when unconfirmed is not empty, a heading "Not confirmed", one sentence naming the
// layout and its revision, and a quiet button that unfolds the paths in a list "Not confirmed values"; the indexNote
// text; button "Back up first" (onBackup); the fileNamePreview text; button "Download" (onExport) with its reason
// under it while it is off. An error has role alert.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { ExportGate, ExportGateItemId } from '@arzi/core/export'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import type { DownloadNote } from '@arzi/core/notesBeforeDownload'
import { ExportPanel } from './ExportPanel'
import { NotesBeforeDownloadPanel } from './NotesBeforeDownloadPanel'

const ids: ExportGateItemId[] = ['citations', 'sworn_basis', 'annexures', 'details_missing', 'format_unconfirmed',
  'import_pending', 'registry_defects', 'template_invalid']
const passGate: ExportGate = { canExport: true, blockedBy: [], items: ids.map((id) => ({ id, status: 'pass', detail: [] })) }
const mixedGate: ExportGate = { canExport: false, blockedBy: ['citations'], items: ids.map((id) => ({ id,
  status: id === 'citations' ? 'block' : id === 'annexures' ? 'warn' : 'pass', detail: [] })) }
const gateText = (id: ExportGateItemId) => `Made-up step for ${id.replace(/_/g, ' ')}.`
const nameOf = (id: ExportGateItemId): string => UI_CATALOGUE[`export_panel.check.${id}`]?.en ?? ''

const renderPanel = (over: Partial<Parameters<typeof ExportPanel>[0]> = {}) => {
  const props: Parameters<typeof ExportPanel>[0] = {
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
/** The row a check stands in: a blocked or warning check, or one that passed after the quiet button was pressed. */
const rowOf = (id: ExportGateItemId): HTMLElement => {
  const row = screen.getAllByText(nameOf(id)).map((node) => node.closest('li'))
    .find((one) => one !== null) ?? null
  if (row === null) throw new Error(`no check row for ${id}`)
  return row as HTMLElement
}
/** Presses the quiet button that unfolds the rows that passed. */
const unfoldPassed = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: /^Show \d+ passed checks?$/ }))
}
/** Opens a fold of the shorter screen by the plain heading it shows, when it is closed. */
const openFold = async (name: string | RegExp): Promise<void> => {
  const button = screen.getByRole('button', { name })
  if (button.getAttribute('aria-expanded') === 'false') await userEvent.click(button)
}

describe('ExportPanel', () => {
  it('names the case details still to fill in, beside the warning, and never blocks the download', () => {
    const gate: ExportGate = { canExport: true, blockedBy: [], items: ids.map((id) => ({ id,
      status: id === 'details_missing' ? 'warn' : 'pass',
      detail: id === 'details_missing' ? ['court', 'bench', '2 parties whose role is not printed'] : [] })) }
    renderPanel({ gate })
    const item = rowOf('details_missing')
    expect(within(item).getByText(nameOf('details_missing'))).toBeInTheDocument()
    expect(within(item).getByText(gateText('details_missing'))).toBeInTheDocument()
    expect(within(item).getByText('court')).toBeInTheDocument()
    expect(within(item).getByText('bench')).toBeInTheDocument()
    expect(within(item).getByText('2 parties whose role is not printed')).toBeInTheDocument()
    expect(within(item).getByText('Warning')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeEnabled()
  })

  it('names the places a citation, a reference or a missing name stands at', () => {
    const gate: ExportGate = { canExport: false, blockedBy: ['token_unknown'], items: [
      { id: 'citations', status: 'block', detail: ['List of dates, row 3'] },
      { id: 'refs_missing', status: 'warn', detail: ['Grounds: 2 references'] },
      { id: 'token_unknown', status: 'block', detail: ['Grounds, paragraph 2'] }] }
    renderPanel({ gate })
    expect(within(rowOf('citations')).getByText('List of dates, row 3')).toBeInTheDocument()
    expect(within(rowOf('refs_missing')).getByText('Grounds: 2 references')).toBeInTheDocument()
    expect(within(rowOf('token_unknown')).getByText('Grounds, paragraph 2')).toBeInTheDocument()
    // A warning never stops the download; the blocking token does.
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeDisabled()
  })

  it('Download is enabled when the gate allows and calls onExport once', async () => {
    const props = renderPanel()
    const button = screen.getByRole('button', { name: 'Download Word file' })
    expect(button).toBeEnabled()
    await userEvent.click(button)
    expect(props.onExport).toHaveBeenCalledTimes(1)
  })

  it('Download is disabled when the gate blocks', async () => {
    const props = renderPanel({ gate: mixedGate })
    const button = screen.getByRole('button', { name: 'Download Word file' })
    expect(button).toBeDisabled()
    await userEvent.click(button)
    expect(props.onExport).not.toHaveBeenCalled()
  })

  it('Download is disabled while busy', () => {
    renderPanel({ busy: true })
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeDisabled()
  })

  // Point 3: Download is the one primary button, and while it is off the reason stands directly under it.
  it('puts the reason for a closed Download directly under it, in a line the button points at', () => {
    renderPanel({ gate: mixedGate })
    const button = screen.getByRole('button', { name: 'Download Word file' })
    expect(button).toHaveClass('btn-primary')
    const reason = screen.getByText('Download is off until the blocked points above are cleared.')
    expect(button.nextElementSibling).toBe(reason)
    expect(button).toHaveAttribute('aria-describedby', reason.id)
  })

  it('says the file is being made while it is busy, under the button', () => {
    renderPanel({ busy: true })
    const button = screen.getByRole('button', { name: 'Download Word file' })
    const reason = screen.getByText('The file is being made. Download is off until it is ready.')
    expect(button).toHaveAttribute('aria-describedby', reason.id)
  })

  it('says nothing under Download when it is on', () => {
    renderPanel()
    expect(screen.getByRole('button', { name: 'Download Word file' })).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByText(/Download is off/)).not.toBeInTheDocument()
  })

  // Point 4: the size the draft's own page values print on is the one the paper select shows.
  it('shows the draft own paper size as the chosen one, and a named size still calls back', async () => {
    const props = renderPanel({ customPaper: { widthMm: 203, heightMm: 330 } })
    await openFold('More checks and settings')
    const select = screen.getByRole('combobox', { name: 'Paper size' }) as HTMLSelectElement
    expect(within(select).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['Own size: 203 x 330 mm', 'Sheet Alpha', 'Sheet Beta'])
    expect(select.selectedOptions[0]?.textContent).toBe('Own size: 203 x 330 mm')
    await userEvent.selectOptions(select, 'Sheet Beta')
    expect(props.onPaperSize).toHaveBeenCalledWith('legal')
  })

  it('shows no own size when the draft prints on a named one', async () => {
    renderPanel({ customPaper: null })
    await openFold('More checks and settings')
    const select = screen.getByRole('combobox', { name: 'Paper size' })
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Sheet Alpha', 'Sheet Beta'])
  })

  it('names the blocker once with its link, then the warnings and how many checks passed, each with a status word', async () => {
    renderPanel({ gate: mixedGate, onRepair: vi.fn() })
    const blocker = rowOf('citations')
    expect(within(blocker).getByText('Blocked')).toBeInTheDocument()
    expect(within(blocker).getByRole('button', { name: 'Repair in Authorities' })).toBeInTheDocument()
    await openFold('More checks and settings')
    const rows = [...screen.getByRole('list', { name: 'Export checks' }).children].map((row) => row.textContent ?? '')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toContain('Annexures')
    expect(within(rowOf('annexures')).getByText('Warning')).toBeInTheDocument()
    // Every other check passed, and none of them takes a row of its own until the quiet button is pressed.
    const passed = ids.length - 2
    expect(screen.getByText(nameOf('import_pending'))).not.toBeVisible()
    await unfoldPassed()
    expect(within(rowOf('import_pending')).getByText('Pass')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Show ${String(passed)} passed checks` })).toBeInTheDocument()
  })

  it('a blocked item names the step to take through gateText', () => {
    const props = renderPanel({ gate: mixedGate })
    expect(props.gateText).toHaveBeenCalledWith('citations')
    expect(rowOf('citations')).toHaveTextContent(gateText('citations'))
  })

  it('paper options come from props and a choice calls onPaperSize', async () => {
    const props = renderPanel()
    await openFold('More checks and settings')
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

  // Point 2: one sentence names the layout and its revision, and the settings it came with are folded behind a quiet
  // button, so no internal setting name is in sight until the advocate asks for it.
  it('says the layout is not confirmed in one sentence and folds its settings', async () => {
    renderPanel({ unconfirmed: ['margins.topMm', 'body.fontFamily'] })
    await openFold('More checks and settings')
    expect(screen.getByRole('heading', { name: /Not confirmed/ })).toBeInTheDocument()
    expect(screen.getByText(/The layout "Made-up Bench Format" \(revision 7\) has not been confirmed by an advocate yet\./))
      .toBeInTheDocument()
    expect(screen.getByText(/Check the printed file against your court's format\./)).toBeInTheDocument()
    // Not one internal setting name before the button is pressed.
    expect(screen.queryByText('margins.topMm')).not.toBeInTheDocument()
    expect(screen.queryByText('body.fontFamily')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Not confirmed values' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show the 2 layout settings' }))
    const list = screen.getByRole('list', { name: 'Not confirmed values' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['margins.topMm', 'body.fontFamily'])
  })

  it('folds the settings again on Hide the layout settings, and counts them in the button', async () => {
    renderPanel({ unconfirmed: ['margins.topMm'] })
    await openFold('More checks and settings')
    expect(screen.getByRole('button', { name: 'Show the 1 layout settings' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show the 1 layout settings' }))
    await userEvent.click(screen.getByRole('button', { name: 'Hide the layout settings' }))
    expect(screen.queryByText('margins.topMm')).not.toBeInTheDocument()
  })

  it('shows no not-confirmed notice when every value is confirmed', () => {
    renderPanel()
    expect(screen.queryByRole('heading', { name: /Not confirmed/ })).not.toBeInTheDocument()
  })

  it('shows the index note, the file name preview and a backup action', async () => {
    const props = renderPanel()
    await openFold('More checks and settings')
    expect(screen.getByText('Made-up index note: page numbers fill on open.')).toBeInTheDocument()
    expect(screen.getAllByText('zorvan-quillfeather-petition.docx').length).toBeGreaterThanOrEqual(1)
    await userEvent.click(screen.getByRole('button', { name: 'Back up' }))
    expect(props.onBackup).toHaveBeenCalledTimes(1)
  })

  it('says where drafts are saved once in the quiet line, and the button alone says Back up', () => {
    renderPanel()
    const line = screen.getByText('Saved in this browser only')
    expect(line).toHaveClass('backup-line')
    expect(line).not.toHaveTextContent('· Back up')
    expect(screen.queryByText(/· Back up/)).not.toBeInTheDocument()
    expect(within(line).getByRole('button', { name: 'Back up' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Back up' })).toHaveLength(1)
  })

  // The Drive grant alone is no proof this draft reached Drive (offline, a failed sync): the line never says it did.
  it('never claims a Drive save from the sign-in grant alone, and says how Drive copies come about', () => {
    window.localStorage.setItem('arzi.signin', JSON.stringify({ sub: 'acct-1', drive: true }))
    try {
      renderPanel()
      const line = screen.getByText('Saved in this browser. Drive copies are kept when Arzi syncs.')
      expect(line).toHaveClass('backup-line')
      expect(screen.queryByText(/Saved to Google Drive/)).not.toBeInTheDocument()
      expect(document.body).not.toHaveTextContent(/saved to (Google )?Drive/i)
      expect(screen.queryByText('Saved in this browser only')).not.toBeInTheDocument()
      expect(screen.queryByText(/· Back up/)).not.toBeInTheDocument()
    } finally {
      window.localStorage.removeItem('arzi.signin')
    }
  })

  it('says the same neutral words when the shell hands the Drive grant in', () => {
    renderPanel({ driveSynced: true })
    expect(screen.getByText('Saved in this browser. Drive copies are kept when Arzi syncs.')).toHaveClass('backup-line')
    expect(screen.queryByText(/Saved to Google Drive/)).not.toBeInTheDocument()
  })

  // The verdict used to be a fragment link, which overwrote the draft's address (#/draft/<id>/check) and added a
  // history entry. It is a button now: it opens the checks fold and lands on its own button, leaving the address and
  // the history alone.
  it('takes a blocked verdict to the checks fold, opens it, and lands on its button without changing the address', async () => {
    window.history.replaceState(null, '', '/#/drafts')
    window.history.pushState(null, '', '/#/draft/d1/check')
    const before = window.history.length
    try {
      renderPanel({ gate: mixedGate })
      expect(screen.queryByRole('link', { name: '1 thing to fix before download' })).not.toBeInTheDocument()
      const go = screen.getByRole('button', { name: '1 thing to fix before download' })
      const fold = screen.getByRole('button', { name: 'More checks and settings' })
      expect(fold).toHaveAttribute('aria-expanded', 'false')
      await userEvent.click(go)
      expect(fold).toHaveAttribute('aria-expanded', 'true')
      expect(fold).toHaveFocus()
      expect(screen.getByRole('heading', { name: 'Before the file is written' })).toBeVisible()
      expect(window.location.hash).toBe('#/draft/d1/check')
      expect(window.history.length).toBe(before)
      // Back leaves the check screen for the page before it, as it would have without the click.
      const popped = new Promise<void>((resolve) => window.addEventListener('popstate', () => resolve(), { once: true }))
      window.history.back()
      await popped
      expect(window.location.hash).toBe('#/drafts')
    } finally {
      window.history.replaceState(null, '', '/')
    }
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
  it('says the build warnings beside the last export, one line per kind with the count', async () => {
    renderPanel({
      lastExportAt: '2026-12-12T10:00:00.000Z',
      exportWarnings: [
        { code: 'ref_missing', text: 'Made-up line about a reference.', count: 3 },
        { code: 'annexure_gap', text: 'Made-up line about an annexure.', count: 1 },
      ],
    })
    expect(screen.getByText(/Last export/)).toBeInTheDocument()
    await openFold('2 warnings')
    const status = screen.getByRole('status')
    const list = within(status).getByRole('list', { name: 'Export warnings' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Made-up line about a reference. This came up 3 times.',
      'Made-up line about an annexure. This came up 1 time.',
    ])
    // role="status" is announced politely, so the download does not interrupt what the reader is on.
    expect(status).toHaveAttribute('role', 'status')
  })

  it('writes the last export date in words rather than in the American order', () => {
    renderPanel({ lastExportAt: '2026-12-14T10:00:00.000Z' })
    expect(screen.getByText('Last export: 14 December 2026')).toBeInTheDocument()
    expect(screen.queryByText(/12\/14\/2026/)).not.toBeInTheDocument()
  })

  it('shows no warnings before a download and none after a clean one', () => {
    renderPanel({ lastExportAt: '2026-12-12T10:00:00.000Z' })
    expect(screen.queryByRole('list', { name: 'Export warnings' })).not.toBeInTheDocument()
    expect(screen.getByText(/Last export/)).toBeInTheDocument()
  })

  it('folds the same kind into one line, so the list never repeats itself', async () => {
    renderPanel({ lastExportAt: '2026-12-12T10:00:00.000Z',
      exportWarnings: [{ code: 'placeholder_missing', text: 'Made-up line about a placeholder.', count: 9 }] })
    await openFold('1 warning')
    expect(within(screen.getByRole('list', { name: 'Export warnings' })).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('list', { name: 'Export warnings' }))
      .toHaveTextContent('Made-up line about a placeholder. This came up 9 times.')
  })

  it('draws the verdict, then Download, then the picker, and one closed fold after everything that is the next step', async () => {
    renderPanel({ checklist: <section aria-label="Before filing">Made-up checklist body.</section> })
    const verdict = screen.getByText('Ready to download.')
    const download = screen.getByRole('button', { name: 'Download Word file' })
    const picker = screen.getByRole('combobox', { name: 'Document' })
    const more = screen.getByRole('button', { name: 'More checks and settings' })
    const before = (first: HTMLElement, second: HTMLElement): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    // The shorter screen: the verdict, then the one next step, then the document it writes; everything else folded.
    expect(before(verdict, download)).toBe(true)
    expect(before(download, picker)).toBe(true)
    expect(before(picker, more)).toBe(true)
    // One fold, closed at first; the checks, settings, checklist and index live inside it.
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Page settings' })).toBeNull()
    expect(screen.queryByRole('button', { name: '8 checks' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'File name and index' })).toBeNull()
    await openFold('More checks and settings')
    const checklist = screen.getByRole('region', { name: 'Before filing' })
    expect(before(more, checklist)).toBe(true)
  })

  it('keeps the notes and warnings before Download as the items to review, and folds the file links inside the one fold', async () => {
    renderPanel({
      notesCount: 2,
      notes: <section aria-label="Notes handed in">Made-up notes.</section>,
      fileTools: <div aria-label="File links">Made-up links.</div>,
    })
    expect(screen.getByText('Ready to download. 2 things to look at first.')).toBeInTheDocument()
    const verdict = screen.getByText('Ready to download. 2 things to look at first.')
    const notesFold = screen.getByRole('button', { name: '2 notes' })
    const download = screen.getByRole('button', { name: 'Download Word file' })
    const backup = screen.getByText('Saved in this browser only')
    const before = (first: HTMLElement, second: HTMLElement): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    expect(before(verdict, notesFold)).toBe(true)
    expect(before(notesFold, download)).toBe(true)
    expect(notesFold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('region', { name: 'Notes handed in', hidden: true })).not.toBeVisible()
    expect(before(download, backup)).toBe(true)
    // The file links sit inside the one closed fold after Download.
    expect(screen.getByLabelText('File links', { hidden: true } as never)).not.toBeVisible()
    await openFold('More checks and settings')
    expect(screen.getByLabelText('File links')).toBeVisible()
    await userEvent.click(notesFold)
    const notes = screen.getByRole('region', { name: 'Notes handed in' })
    expect(notes).toBeVisible()
    expect(before(notesFold, notes)).toBe(true)
  })

  it('hands a repair link from a blocked check back to the screen that passed onRepair', async () => {
    const onRepair = vi.fn()
    renderPanel({ gate: mixedGate, onRepair })
    // The blocked check stands at the top, once, with its link; nothing in a closed fold stops the download.
    await userEvent.click(within(rowOf('citations')).getByRole('button', { name: 'Repair in Authorities' }))
    expect(onRepair).toHaveBeenCalledTimes(1)
    expect(onRepair).toHaveBeenCalledWith('authorities')
  })
})

describe('the check and download layout (decision 6.9)', () => {
  const PANEL: Parameters<typeof ExportPanel>[0] = {
    documentId: 'petition', onDocument: vi.fn(),
    paperOptions: [{ value: 'A4', label: 'Sheet Alpha' }, { value: 'legal', label: 'Sheet Beta' }],
    paperSize: 'A4', onPaperSize: vi.fn(), gate: passGate, gateText: vi.fn(gateText), unconfirmed: [],
    templateName: 'Made-up Bench Format', templateRevision: 7, indexNote: 'Made-up index note.',
    fileNamePreview: 'zorvan-quillfeather-petition.docx', busy: false, error: null, lastExportAt: null,
    exportWarnings: [], onExport: vi.fn(), onBackup: vi.fn(),
  }

  it('puts one 720 px form-pane column with the verdict first and the one filled primary button, then the foot', () => {
    const view = render(<ExportPanel {...PANEL} />)
    const button = screen.getByRole('button', { name: 'Download Word file' })
    expect(button).toHaveClass('btn-primary')
    // The one filled button of the panel.
    expect(view.container.querySelectorAll('button.btn-primary')).toHaveLength(1)
    const pane = view.container.querySelector('.form-pane')
    expect(pane).not.toBeNull()
    // The pane is the named region of the screen, with the name hidden from sight above the verdict.
    expect(pane).toBe(screen.getByRole('region', { name: 'Export' }))
    expect(pane).toContainElement(button)
    expect(view.container.querySelector('.check-foot')).toContainElement(button)
    // The verdict is said before the button is reached, and before anything else the reader sees (Fable 2).
    const verdict = screen.getByText('Ready to download.')
    expect(verdict).toHaveClass('check-verdict', 'callout--ok')
    expect(verdict.previousElementSibling).toHaveClass('visually-hidden')
    expect((verdict.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true)
  })

  it('marks the pane as the export stage and keeps its card gap there, not in every form-pane', async () => {
    const view = render(<ExportPanel {...PANEL} unconfirmed={['margins.topMm']} />)
    expect(view.container.querySelector('.form-pane')).toHaveClass('export-pane')
    const cards = Array.from(view.container.querySelectorAll('.export-pane .card'))
      .filter((card) => !card.classList.contains('fold'))
    expect(cards.length).toBeGreaterThan(0)
    for (const card of cards) expect((card as HTMLElement).style.marginBottom).toBe('16px')
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as { readFileSync(path: string): Uint8Array }
    const css = new TextDecoder('utf-8').decode(fs.readFileSync(`${process.cwd()}/apps/web/src/features/export/checkDownload.css`))
    expect(css).toMatch(/\.export-pane \.card\s*\{\s*margin-block:\s*16px;/)
    expect(css).not.toMatch(/\.form-pane \.card/)
    expect(css).not.toMatch(/margin-block:\s*16px\s*!important/)
  })

  it('heads the notes as optional items while anything blocks, and with the review heading once download is open', async () => {
    // Final design check, item 3: the notes card under the red panel says "optional items" while the panel blocks,
    // never "You can still download" beside a closed Download.
    const note: DownloadNote = {
      key: 'n1', kind: 'part_missing', place: 'Verification', sectionId: 'verification', itemId: null,
      detail: 'verification', fingerprint: '0123'.repeat(4), document: 'petition',
    }
    const notesView = <NotesBeforeDownloadPanel notes={[note]} left={[]} onOpen={vi.fn()} onLeave={vi.fn()}
      onRestore={vi.fn()} />
    const view = render(<ExportPanel {...PANEL} gate={mixedGate} notesCount={1} notes={notesView} />)
    await openFold('1 note')
    expect(screen.getByRole('heading', { name: '1 optional item' })).toBeInTheDocument()
    expect(screen.queryByText(/items? to review/)).toBeNull()
    view.rerender(<ExportPanel {...PANEL} gate={passGate} notesCount={1} notes={notesView} />)
    expect(screen.getByRole('heading', { name: '1 item to review · You can still download' })).toBeInTheDocument()
  })

  // Review 24, Sol 2: on a laptop, while anything blocks, a card holding only the notes left behind takes no
  // heading of its own and never says "You can still download" beside a closed Download.
  it('never heads a blocked laptop card "You can still download" when only the notes left behind remain', () => {
    const left: DownloadNote = {
      key: 'left-one', kind: 'part_missing', place: 'Verification', sectionId: 'verification', itemId: null,
      detail: 'verification', fingerprint: '0123'.repeat(4), document: 'petition',
    }
    const notesView = <NotesBeforeDownloadPanel notes={[]} left={[left]} onOpen={vi.fn()} onLeave={vi.fn()}
      onRestore={vi.fn()} />
    render(<ExportPanel {...PANEL} gate={mixedGate} notesCount={0} notes={notesView} />)
    const card = screen.getByRole('region', { name: 'Notes you left' })
    expect(within(card).queryByRole('heading')).toBeNull()
    expect(screen.queryByText(/You can still download/)).toBeNull()
    expect(screen.queryByText(/items? to review/)).toBeNull()
  })

  it('shows the receipt after a download, with the file name, and not before', () => {
    const view = render(<ExportPanel {...PANEL} />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    view.rerender(<ExportPanel {...PANEL} lastExportAt="2026-12-12T10:00:00.000Z" />)
    const receipt = screen.getByRole('status')
    expect(receipt).toHaveClass('download-receipt')
    expect(receipt).toHaveTextContent('zorvan-quillfeather-petition.docx')
    expect(receipt).toHaveTextContent('Download started. Look in Downloads.')
    expect(receipt).toHaveTextContent('This document has not been filed in court.')
  })

  it('shows no receipt for a download made in an earlier visit', () => {
    render(<ExportPanel {...PANEL} lastExportAt="2026-12-12T10:00:00.000Z" />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByText(/Last export/)).toBeInTheDocument()
  })

  it('takes the earlier download started line away when the next download fails', async () => {
    let presses = 0
    const Screen = () => {
      const [state, setState] = useState<{ lastExportAt: string | null; error: string | null }>({ lastExportAt: null, error: null })
      return <ExportPanel {...PANEL} {...state} onExport={() => {
        presses += 1
        setState((was) => presses === 1 ? { lastExportAt: '2026-12-12T10:00:00.000Z', error: null }
          : { ...was, error: 'Made-up reason: the file was not made.' })
      }} />
    }
    render(<Screen />)
    const download = screen.getByRole('button', { name: 'Download Word file' })
    await userEvent.click(download)
    expect(screen.getByRole('status')).toHaveTextContent('Download started.')
    await userEvent.click(download)
    expect(screen.getByRole('alert')).toHaveTextContent('the file was not made')
    expect(screen.queryByText(/Download started/)).not.toBeInTheDocument()
    // The date of the file that was made still stands.
    expect(screen.getByText(/Last export/)).toBeInTheDocument()
  })

  it('does not carry a margin half typed for one document into the boxes of the other', async () => {
    const sides = { topIn: 1.5, bottomIn: 1.5, leftIn: 1.5, rightIn: 1 }
    const Screen = () => {
      const [documentId, setDocumentId] = useState<'petition' | 'stay'>('petition')
      return <ExportPanel {...PANEL} documentId={documentId} onDocument={(next) => { setDocumentId(next as 'petition' | 'stay') }}
        margins={null} marginDefaults={sides} onMargins={vi.fn()} />
    }
    render(<Screen />)
    await openFold('More checks and settings')
    const top = (): HTMLInputElement => screen.getByRole('textbox', { name: /top/i })
    await userEvent.clear(top())
    await userEvent.type(top(), '9')
    expect(top()).toHaveValue('9')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Document' }), 'stay')
    expect(top()).toHaveValue('1.5')
    expect(top()).toHaveAttribute('aria-invalid', 'false')
  })
})
