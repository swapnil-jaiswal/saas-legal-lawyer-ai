// A typed PDF in an old Hindi font, or a PDF that could not be opened, gives no text either: the import box must not
// tell the advocate it is probably a scan and nothing else, and a reader that never loaded marks no file as scanned.
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import type * as E from '@arzi/core/export'
import { readImportText } from '../../app/exportDeps'
import { ImportPanel } from './ImportPanel'

const input: E.ImportInput = { fileName: 'order.pdf', mime: 'application/pdf',
  bytes: new TextEncoder().encode('%PDF-1.7 invented'), pasted: null }
const OLD_FONT = 'vkosnd us U;k;ky; esa vkosnu fd;k ¼vuqyXud&1½ rFkk ;g dgk fd'
const line = { str: OLD_FONT, transform: [10, 0, 0, 10, 50, 700], width: 400, height: 10 }
const oldFontPdf = { loadPdfjs: async (): Promise<unknown> => ({ getDocument: () => ({ promise: Promise.resolve({
  numPages: 1, destroy: async () => undefined,
  getPage: async () => ({ getTextContent: async () => ({ items: [line] }) }) }) }) }) }

const shown = (result: E.ImportResult): string => render(<ImportPanel accept={['.pdf']} busy={false} error={null}
  lastResult={result} resultText={() => ''} onPick={() => {}} onPaste={() => {}} pending
  onResolvePending={() => {}} />).container.textContent ?? ''

describe('a PDF that gave no text', () => {
  it('typed in an old Hindi font: the box names that too, not only a scan', async () => {
    const result = await readImportText(input, oldFontPdf)
    expect(result.text).toBe('')
    expect(shown(result)).toContain('old Hindi font')
  })

  it('the PDF reader did not load: the file is not called a scan', async () => {
    const result = await readImportText(input, { loadPdfjs: async () => { throw new Error('chunk missing') } })
    expect(result.annexure).toEqual({ description: 'PDF attachment', scanned: false })
    expect(shown(result)).not.toMatch(/scan/i)
  })

  it('each reading is a result of its own, so discarding one file never silences the next', async () => {
    const first = await readImportText(input, oldFontPdf)
    const second = await readImportText(input, oldFontPdf)
    expect(second).toEqual(first)
    expect(second).not.toBe(first)
  })
})
