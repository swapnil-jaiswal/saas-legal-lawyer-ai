// One press on "Yes, download anyway" is one file: the second click of a double press carries detail 2 and is dropped,
// as it is on the plain Download button.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DownloadAction } from './ExportChecks'

describe('Yes, download anyway pressed twice', () => {
  it('drops the second click of a double press and downloads on a plain press', () => {
    cleanup()
    const onExport = vi.fn()
    render(<DownloadAction canExport busy={false} onExport={onExport} points={['One open point.']} />)
    fireEvent.click(screen.getByRole('button', { name: 'Download anyway' }))
    const yes = screen.getByRole('button', { name: 'Yes, download anyway' })
    fireEvent.click(yes, { detail: 2 })
    expect(onExport).not.toHaveBeenCalled()
    fireEvent.click(yes, { detail: 1 })
    expect(onExport).toHaveBeenCalledTimes(1)
  })
})
