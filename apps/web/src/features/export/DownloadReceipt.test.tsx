// The receipt under the one Download (decision 6.9): the file name, that the download started and that the document
// was not filed in court. Every name here is made up for this test.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { DownloadReceipt } from './DownloadReceipt'

describe('the download receipt', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('says the file name, that it went to Downloads and that nothing was filed, as a status', () => {
    render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    const receipt = screen.getByRole('status')
    expect(receipt).toHaveClass('download-receipt')
    expect(receipt).toHaveTextContent('zorvan-quillfeather-petition.docx')
    expect(receipt).toHaveTextContent('Download started. Look in Downloads.')
    expect(receipt).toHaveTextContent('This document has not been filed in court.')
  })

  it('reads in Hindi with no English left but the file name and the folder name', () => {
    const { container } = renderHindi(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    expect(screen.getByRole('status')).toHaveTextContent('डाउनलोड शुरू हो गया है। फ़ाइल Downloads में देखें।')
    expect(screen.getByRole('status')).toHaveTextContent('यह दस्तावेज़ न्यायालय में दाख़िल नहीं हुआ है।')
    expect(screen.getByRole('status')).toHaveTextContent('इसे Word में खोलें, Ctrl+A और फिर F9 दबाएँ, और पूरा पढ़ें।')
    expect(englishLeft(container, ['zorvan-quillfeather-petition.docx', 'Downloads', 'Word', 'Ctrl+A', 'F9'])).toEqual([])
  })

  it('offers the Word steps and no tool links beside the download line', () => {
    render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    const receipt = screen.getByRole('status')
    expect(receipt).toHaveTextContent('Download started. Look in Downloads.')
    expect(receipt).toHaveTextContent('Open it in Word, press Ctrl+A and then F9, and read it through.')
    expect(within(receipt).queryByRole('button', { name: 'Hearing sheet' })).toBeNull()
    expect(within(receipt).queryByRole('button', { name: 'Questions for my client' })).toBeNull()
    expect(within(receipt).queryByRole('button', { name: 'Check my final Word file' })).toBeNull()
  })

  it('offers no Word check link on the receipt when its switch is on', () => {
    vi.stubEnv('VITE_FINAL_WORD_CHECK', 'on')
    render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    const receipt = screen.getByRole('status')
    expect(receipt).toHaveTextContent('Open it in Word, press Ctrl+A and then F9, and read it through.')
    expect(within(receipt).queryByRole('button', { name: 'Check my final Word file' })).toBeNull()
  })

  it('offers no tool button in the receipt when read in Hindi', () => {
    const { container } = renderHindi(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    const receipt = within(container).getByRole('status')
    expect(within(receipt).queryAllByRole('button')).toEqual([])
  })

  it('gives the Ctrl+A then F9 step once and asks to read the file through', () => {
    render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    const receipt = screen.getByRole('status')
    expect(receipt).toHaveTextContent('In Word, press Ctrl+A, then F9 to update the page numbers.')
    expect(receipt).not.toHaveTextContent('Open it in Word, press Ctrl+A and then F9, and read it through.')
    expect((receipt.textContent ?? '').split('Ctrl+A')).toHaveLength(2)
  })
})
