// The receipt under the one Download (decision 6.9): the file name, that the download started and that the document
// was not filed in court. Every name here is made up for this test.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { registerDraftToolShortcut } from '../../app/draftToolShortcut'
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

  it('offers the Word check steps and the small tools beside the download line, with the Word check only switched on', () => {
    render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    const receipt = screen.getByRole('status')
    expect(receipt).toHaveTextContent('Download started. Look in Downloads.')
    expect(receipt).toHaveTextContent('Open it in Word, press Ctrl+A and then F9, and read it through.')
    expect(within(receipt).getByRole('button', { name: 'Hearing sheet' })).toBeInTheDocument()
    expect(within(receipt).getByRole('button', { name: 'Questions for my client' })).toBeInTheDocument()
    expect(within(receipt).queryByRole('button', { name: 'Check my final Word file' })).toBeNull()
  })

  it('shows the Word check link where its switch is on', () => {
    vi.stubEnv('VITE_FINAL_WORD_CHECK', 'on')
    render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    expect(within(screen.getByRole('status')).getByRole('button', { name: 'Check my final Word file' }))
      .toBeInTheDocument()
  })

  it('shows the hearing sheet and client question links when the workspace registered its tools with every switch off', () => {
    const open = vi.fn()
    const clear = registerDraftToolShortcut(open, [])
    try {
      render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
      const receipt = screen.getByRole('status')
      fireEvent.click(within(receipt).getByRole('button', { name: 'Hearing sheet' }))
      fireEvent.click(within(receipt).getByRole('button', { name: 'Questions for my client' }))
      expect(within(receipt).queryByRole('button', { name: 'Check my final Word file' })).toBeNull()
      expect(open).toHaveBeenNthCalledWith(1, 'hearing_sheet')
      expect(open).toHaveBeenNthCalledWith(2, 'client_questions')
    } finally {
      clear()
    }
  })

  it('follows the open workspace registration as it changes, without a render from above', () => {
    render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
    const receipt = () => screen.getByRole('status')
    expect(within(receipt()).queryByRole('button', { name: 'Check my final Word file' })).toBeNull()
    let clear = (): void => undefined
    act(() => { clear = registerDraftToolShortcut(vi.fn(), ['hearing_sheet', 'final_word']) })
    expect(within(receipt()).getByRole('button', { name: 'Check my final Word file' })).toBeInTheDocument()
    act(() => { clear() })
    expect(within(receipt()).queryByRole('button', { name: 'Check my final Word file' })).toBeNull()
  })

  it('opens a tool through the links the open workspace registered', () => {
    const open = vi.fn()
    const clear = registerDraftToolShortcut(open, ['hearing_sheet', 'final_word'])
    try {
      render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z" />)
      const receipt = screen.getByRole('status')
      expect(within(receipt).getByRole('button', { name: 'Hearing sheet' })).toBeInTheDocument()
      expect(within(receipt).getByRole('button', { name: 'Questions for my client' })).toBeInTheDocument()
      fireEvent.click(within(receipt).getByRole('button', { name: 'Check my final Word file' }))
      expect(open).toHaveBeenCalledWith('final_word')
    } finally {
      clear()
    }
  })
})
