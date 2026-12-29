// After "Discard imported text" the panel must not go on saying that the text was imported.
import { describe, expect, it } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'
import { ImportPanel } from '../features/matter/ImportPanel'
import { useImport } from './useImport'

const kept: string[] = []
function Box() {
  const importer = useImport({ onKeep: (result) => { kept.push(result.text) } })
  return <ImportPanel {...importer} />
}

const importPasted = async (text: string): Promise<void> => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Paste text' }), { target: { value: text } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Import pasted text' })) })
}

describe('the words after Keep or Discard', () => {
  it('says nothing was imported once the text is discarded', async () => {
    render(<Box />)
    await importPasted('An invented order line.')
    expect(screen.getByRole('status').textContent).toContain('imported')
    fireEvent.click(screen.getByRole('button', { name: 'Discard imported text' }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('keeps the words after Keep', async () => {
    render(<Box />)
    await importPasted('An invented order line.')
    fireEvent.click(screen.getByRole('button', { name: 'Keep imported text' }))
    expect(screen.getByRole('status').textContent).toContain('imported')
  })
})
