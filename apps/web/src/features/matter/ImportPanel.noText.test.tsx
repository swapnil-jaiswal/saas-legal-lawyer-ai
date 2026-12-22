// F2: a partly read PDF names the pages that gave no readable text before "Keep imported text", in English and
// Hindi, with one, two and many pages. The notice never says "scan", and it stays while the text waits across a
// panel close and open. Invented names only.
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ImportResult } from '@arzi/core/export'
import type { ImportPanelProps } from '../../contract45'
import type { ImportOptions } from '../../app/useImport'
import { forgetWaitingImport, useImport } from '../../app/useImport'
import { renderHindi } from '../../i18n/testing'
import { ImportPanel } from './ImportPanel'

const resultText = (k: ImportResult['messageKey']): string => `Made-up result ${k}.`
const partial = (noTextPages?: readonly number[]): ImportResult => ({
  kind: 'pdf', text: 'Zorvan Quillfeather filed the invented petition.', paragraphCount: 1,
  annexure: { description: 'PDF attachment', scanned: false }, messageKey: 'imported',
  ...(noTextPages === undefined ? {} : { noTextPages }),
})
const props = (over: Partial<ImportPanelProps> = {}): ImportPanelProps => ({ accept: ['.pdf'], busy: false, error: null,
  lastResult: null, resultText: vi.fn(resultText), onPick: vi.fn(), onPaste: vi.fn(), pending: false,
  onResolvePending: vi.fn(), ...over })

const ONE_EN = 'Page 3 had no readable text. Type or paste it.'
const TWO_EN = 'Pages 3 and 5 had no readable text. Type or paste them.'
const MANY_EN = 'Pages 1, 3, 5 and 7 had no readable text. Type or paste them.'
const TWO_HI = 'पृष्ठ 3 और 5 में पढ़ने योग्य पाठ नहीं मिला। इन्हें टाइप करें या चिपकाएँ।'
const ONE_HI = 'पृष्ठ 3 में पढ़ने योग्य पाठ नहीं मिला। इसे टाइप करें या चिपकाएँ।'

describe('the pages with no readable text in the import panel', () => {
  it('says nothing for typed text, a Word file or a PDF whose every page gave text', () => {
    for (const lastResult of [partial(), { ...partial(), kind: 'txt' as const, annexure: null }]) {
      render(<ImportPanel {...props({ lastResult, pending: true })} />)
      expect(screen.queryByText(/no readable text/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/had no readable text/)).not.toBeInTheDocument()
      cleanup()
    }
  })

  it('names one page', () => {
    render(<ImportPanel {...props({ lastResult: partial([3]), pending: true })} />)
    expect(screen.getByText(ONE_EN)).toBeInTheDocument()
  })

  it('names two pages and stands before "Keep imported text"', () => {
    render(<ImportPanel {...props({ lastResult: partial([3, 5]), pending: true })} />)
    const notice = screen.getByText(TWO_EN)
    const keep = screen.getByRole('button', { name: 'Keep imported text' })
    expect(notice).toBeInTheDocument()
    expect(keep.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    // The words never say "scan": a blank page looks the same as a picture of one.
    expect(notice.textContent ?? '').not.toMatch(/scan/i)
  })

  it('names many pages in a list', () => {
    render(<ImportPanel {...props({ lastResult: partial([1, 3, 5, 7]), pending: true })} />)
    expect(screen.getByText(MANY_EN)).toBeInTheDocument()
  })

  it('reads in Hindi for one page and for two pages, with no English left', () => {
    const one = renderHindi(<ImportPanel {...props({ lastResult: partial([3]), pending: true })} />)
    expect(screen.getByText(ONE_HI)).toBeInTheDocument()
    expect(one.container.textContent ?? '').not.toContain(ONE_EN)
    cleanup()

    const two = renderHindi(<ImportPanel {...props({ lastResult: partial([3, 5]), pending: true })} />)
    expect(screen.getByText(TWO_HI)).toBeInTheDocument()
    expect(two.container.textContent ?? '').not.toContain(TWO_EN)
    expect(two.container.textContent ?? '').not.toMatch(/scan/i)
  })
})

// The notice is part of the waiting result, held per draft in useImport, so closing and reopening the panel while
// the imported text waits finds it again.
const reader: NonNullable<ImportOptions['read']> = {
  file: async () => ({ fileName: null, mime: null, bytes: new Uint8Array(1), pasted: null }),
  text: async () => partial([3, 5]),
}
const onKeep = vi.fn()
const Harness = ({ draftId }: { draftId: string }) => {
  const importer = useImport({ onKeep, read: reader, draftId })
  return (
    <ImportPanel
      accept={importer.accept}
      busy={importer.busy}
      error={importer.error}
      lastResult={importer.lastResult}
      resultText={importer.resultText}
      onPick={importer.onPick}
      onPaste={importer.onPaste}
      pending={importer.pending}
      onResolvePending={importer.onResolvePending}
    />
  )
}

afterEach(() => {
  cleanup()
  forgetWaitingImport('d-no-text')
  onKeep.mockClear()
})

describe('the no-text notice while the text waits', () => {
  it('survives closing and reopening the panel for the same draft', async () => {
    render(<Harness draftId="d-no-text" />)
    await userEvent.type(screen.getByRole('textbox', { name: 'Paste text' }), 'Zorvan Quillfeather filed it.')
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Import pasted text' }))
    })
    expect(screen.getByText(TWO_EN)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep imported text' })).toBeInTheDocument()

    cleanup()
    render(<Harness draftId="d-no-text" />)
    expect(screen.getByRole('button', { name: 'Keep imported text' })).toBeInTheDocument()
    expect(screen.getByText(TWO_EN)).toBeInTheDocument()
  })
})
