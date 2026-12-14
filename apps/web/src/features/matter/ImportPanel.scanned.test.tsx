// S1-FIN: a scanned PDF in the import box says so in plain words, beside the paste box, and a PDF that gave its text
// does not. Invented names only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ImportResult } from '@arzi/core/export'
import { translate } from '@arzi/core/i18n'
import type { ImportPanelProps } from '../../contract45'
import { renderHindi } from '../../i18n/testing'
import { ImportPanel } from './ImportPanel'

const resultText = (k: ImportResult['messageKey']): string => `Made-up result ${k}.`
const scanned: ImportResult = { kind: 'pdf', text: '', paragraphCount: 0,
  annexure: { description: 'PDF attachment', scanned: true }, messageKey: 'pdf_attached_not_read' }

const props = (over: Partial<ImportPanelProps> = {}): ImportPanelProps => ({ accept: ['.pdf'], busy: false, error: null,
  lastResult: null, resultText: vi.fn(resultText), onPick: vi.fn(), onPaste: vi.fn(), pending: false,
  onResolvePending: vi.fn(), ...over })

const SENTENCE_EN = translate('en', 'annexures.import.pdf_scanned')
const SENTENCE_HI = translate('hi', 'annexures.import.pdf_scanned')

describe('a scanned PDF in the import box', () => {
  it('says it gave no text and offers the paste box, in plain words', () => {
    render(<ImportPanel {...props({ lastResult: scanned, pending: true })} />)
    expect(screen.getByText(SENTENCE_EN)).toBeInTheDocument()
    // The sentence names a scan and pasting, and the paste box is on the same panel.
    expect(SENTENCE_EN).toMatch(/scan/i)
    expect(SENTENCE_EN).toMatch(/paste/i)
    expect(screen.getByRole('textbox', { name: 'Paste text' })).toBeInTheDocument()
  })

  it('says nothing of the kind for a PDF whose text was read', () => {
    const read: ImportResult = { ...scanned, text: 'Mirel Tandakar filed it.', paragraphCount: 1,
      annexure: { description: 'PDF attachment', scanned: false }, messageKey: 'imported' }
    render(<ImportPanel {...props({ lastResult: read, pending: true })} />)
    expect(screen.queryByText(SENTENCE_EN)).not.toBeInTheDocument()
  })

  it('says nothing before a file is picked', () => {
    render(<ImportPanel {...props()} />)
    expect(screen.queryByText(SENTENCE_EN)).not.toBeInTheDocument()
  })

  it('says it in Hindi on a Hindi screen, and no English is left', () => {
    const { container } = renderHindi(<ImportPanel {...props({ lastResult: scanned, pending: true })} />)
    expect(screen.getByText(SENTENCE_HI)).toBeInTheDocument()
    expect(container.textContent ?? '').not.toContain(SENTENCE_EN)
  })
})
