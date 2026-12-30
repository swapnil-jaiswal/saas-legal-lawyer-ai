// The receipt under the one Download (decision 6.9): the file name, that the download started and that the document
// was not filed in court. Every name here is made up for this test.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { DownloadReceipt } from './DownloadReceipt'

describe('the download receipt', () => {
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
    expect(englishLeft(container, ['zorvan-quillfeather-petition.docx', 'Downloads', 'Word', 'Ctrl+A', 'F9'])).toEqual([])
  })
})
