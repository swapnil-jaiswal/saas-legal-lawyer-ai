// Labels chosen for this test: textbox "Paste text" with button "Import pasted text" (onPaste); file picker drawn
// by ui/FileButton with the catalogue word "Choose a file" (onPick) whose accept attribute is accept.join(','); the last result shown as
// resultText(lastResult.messageKey); when pending, buttons "Keep imported text" and "Discard imported text"
// (onResolvePending(true / false)). An error has role alert.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ImportPanelProps } from '../../contract45'
import type { ImportResult } from '@arzi/core/export'
import { forgetPastedImport, ImportEmbeddedContext, ImportPanel } from './ImportPanel'

const resultText = (k: ImportResult['messageKey']) => `Made-up result ${k.replace(/_/g, ' ')}.`
const RESULT_KEYS = ['imported', 'pdf_attached_not_read'] as const
const pdfResult: ImportResult = { kind: 'pdf', text: '', paragraphCount: 0, annexure: { description: 'Made-up order', scanned: false },
  messageKey: RESULT_KEYS[1] }

const renderPanel = (over: Partial<ImportPanelProps> = {}) => {
  const props: ImportPanelProps = { accept: ['.made', '.up', 'text/x-made-up'], busy: false, error: null, lastResult: null,
    resultText: vi.fn(resultText), onPick: vi.fn(), onPaste: vi.fn(), pending: false, onResolvePending: vi.fn(), ...over }
  render(<ImportPanel {...props} />)
  return props
}

describe('ImportPanel', () => {
  it('the file picker takes its accept attribute from props and calls onPick', async () => {
    const props = renderPanel()
    const input = screen.getByLabelText('Choose a file')
    expect(input).toHaveAttribute('accept', '.made,.up,text/x-made-up')
    expect(input.closest('.file-button')).not.toBeNull()
    expect(document.querySelector('.file-button__label')?.textContent).toContain('Choose a file')
    const f = new File(['words'], 'Zorvan Quillfeather notes.made', { type: 'text/x-made-up' })
    await userEvent.upload(input, f)
    expect(props.onPick).toHaveBeenCalledWith(f)
    expect(screen.queryByText(/Quillfeather/)).not.toBeInTheDocument()
  })

  it('pasting text calls onPaste with it', async () => {
    const props = renderPanel()
    await userEvent.type(screen.getByRole('textbox', { name: 'Paste text' }), 'Mirel Tandakar filed it.')
    await userEvent.click(screen.getByRole('button', { name: 'Import pasted text' }))
    expect(props.onPaste).toHaveBeenCalledWith('Mirel Tandakar filed it.')
  })

  it('an empty or blank paste does nothing', async () => {
    const props = renderPanel()
    const button = screen.getByRole('button', { name: 'Import pasted text' })
    if (!(button as HTMLButtonElement).disabled) await userEvent.click(button)
    await userEvent.type(screen.getByRole('textbox', { name: 'Paste text' }), '   ')
    if (!(button as HTMLButtonElement).disabled) await userEvent.click(button)
    expect(props.onPaste).not.toHaveBeenCalled()
  })

  it('busy disables both the paste and the file controls', () => {
    renderPanel({ busy: true })
    expect(screen.getByRole('button', { name: 'Import pasted text' })).toBeDisabled()
    expect(screen.getByLabelText('Choose a file')).toBeDisabled()
  })

  it('shows the last result through resultText, including the PDF attached-not-read notice', () => {
    const props = renderPanel({ lastResult: pdfResult })
    expect(props.resultText).toHaveBeenCalledWith('pdf_attached_not_read')
    expect(screen.getByText(resultText('pdf_attached_not_read'))).toBeInTheDocument()
  })

  it('shows no result text before any import', () => {
    const props = renderPanel()
    expect(props.resultText).not.toHaveBeenCalled()
  })

  it('pending shows keep and discard and reports the choice', async () => {
    const props = renderPanel({ pending: true, lastResult: { ...pdfResult, kind: 'txt', annexure: null, messageKey: 'imported', text: 'x', paragraphCount: 1 } })
    await userEvent.click(screen.getByRole('button', { name: 'Keep imported text' }))
    expect(props.onResolvePending).toHaveBeenLastCalledWith(true)
    await userEvent.click(screen.getByRole('button', { name: 'Discard imported text' }))
    expect(props.onResolvePending).toHaveBeenLastCalledWith(false)
  })

  it('no keep or discard question when nothing is pending', () => {
    renderPanel()
    expect(screen.queryByRole('button', { name: 'Keep imported text' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Discard imported text' })).not.toBeInTheDocument()
  })

  // The app never stores a file, so a kept PDF is a line on the annexure list and nothing more. The advocate has to
  // read that before choosing Keep, not learn it when filing.
  const NOT_STORED = 'The app does not keep the PDF. It adds a line to the list of annexures; attach the file yourself when you file.'

  it('says before Keep that a PDF is only listed and has to be attached by hand', () => {
    renderPanel({ pending: true, lastResult: pdfResult })
    const keep = screen.getByRole('button', { name: 'Keep imported text' })
    const notice = screen.getByText(NOT_STORED)
    expect(notice).toBeInTheDocument()
    expect(keep.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  it('says that about a PDF only, not about text that is waiting', () => {
    renderPanel({ pending: true, lastResult: { ...pdfResult, kind: 'txt', annexure: null, messageKey: 'imported', text: 'x', paragraphCount: 1 } })
    expect(screen.queryByText(NOT_STORED)).not.toBeInTheDocument()
  })

  it('shows an error in an alert', () => {
    renderPanel({ error: 'Made-up failure text.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Made-up failure text.')
  })

  // Design stage 6, item 2: inside PasteEntry's "Choose a file" choice the panel keeps its controls and its words,
  // drops the nested card frame and its own heading, so nothing repeats the choice above it. On its own it is unchanged.
  it('drops its card frame and own heading when drawn inside the Choose a file choice, and keeps its controls', () => {
    const props: ImportPanelProps = { accept: ['.made'], busy: false, error: null, lastResult: null,
      resultText: vi.fn(resultText), onPick: vi.fn(), onPaste: vi.fn(), pending: false, onResolvePending: vi.fn() }
    const { container } = render(
      <ImportEmbeddedContext.Provider value={true}><ImportPanel {...props} /></ImportEmbeddedContext.Provider>,
    )
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(container.querySelector('.card')).toBeNull()
    expect(screen.getByRole('button', { name: 'Import pasted text' })).toBeInTheDocument()
    expect(screen.getByLabelText('Choose a file')).toBeInTheDocument()
  })

  it('keeps its own heading and card when rendered on its own', () => {
    renderPanel()
    const heading = screen.getByRole('heading', { name: 'Import text' })
    expect(heading).toBeInTheDocument()
    expect(heading.closest('.card')).not.toBeNull()
  })

  // Review 40b item 1: the pasted words stay in the browser by draft id, so a panel that mounts again for the same
  // draft (Back or Forward across drafts) finds them; Keep or Discard clears them.
  it('keeps the pasted words for the same draft across mounts, and clears them on Keep or Discard', async () => {
    window.history.replaceState(null, '', '#/draft/d-paste/entry')
    try {
      renderPanel()
      await userEvent.type(screen.getByRole('textbox', { name: 'Paste text' }), 'A long pasted order.')
      cleanup()
      renderPanel()
      expect(screen.getByRole('textbox', { name: 'Paste text' })).toHaveValue('A long pasted order.')
      cleanup()

      const props = renderPanel({ pending: true, lastResult: { ...pdfResult, kind: 'txt', annexure: null, messageKey: 'imported', text: 'x', paragraphCount: 1 } })
      await userEvent.click(screen.getByRole('button', { name: 'Keep imported text' }))
      expect(props.onResolvePending).toHaveBeenLastCalledWith(true)
      expect(screen.getByRole('textbox', { name: 'Paste text' })).toHaveValue('')
      cleanup()
      renderPanel()
      expect(screen.getByRole('textbox', { name: 'Paste text' })).toHaveValue('')
    } finally {
      forgetPastedImport('d-paste')
      window.history.replaceState(null, '', '/')
    }
  })
})
