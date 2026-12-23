// An export that fails while its password is being typed leaves no earlier download offered. The earlier file was
// locked with a password that is no longer on the screen, and its sentence beside the error would read as this
// export's. Made-up data only; the password is assembled at runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BackupPanel } from './BackupPanel'

const PASSWORD = 'correct ' + 'horse 1'
const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  URL.createObjectURL = original.create
  URL.revokeObjectURL = original.revoke
})

const panel = () => render(<BackupPanel
  onExport={vi.fn(async () => new Blob(['{}'], { type: 'application/json' }))}
  onImport={vi.fn(async () => ({ imported: 0, conflictCopies: 0 }))}
  persistence="granted"
  onRequestPersistence={vi.fn()}
/>)

const exportWith = async (password: string, confirm: string) => {
  await userEvent.type(screen.getByLabelText('Password'), password)
  await userEvent.type(screen.getByLabelText('Confirm password'), confirm)
  await userEvent.click(screen.getByRole('button', { name: 'Export backup' }))
}

describe('BackupPanel after an export that fails its password check', () => {
  it('offers no earlier download link beside the error', async () => {
    panel()
    await exportWith(PASSWORD, PASSWORD)
    expect(await screen.findByRole('link', { name: 'Download backup' })).toBeInTheDocument()

    await exportWith('short', 'short')

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Download backup' })).toBeNull()
  })
})
