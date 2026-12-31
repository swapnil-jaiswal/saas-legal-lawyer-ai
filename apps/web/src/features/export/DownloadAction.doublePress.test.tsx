// One press, one file. The real hook makes the file and frees the button before the second click of a double press
// arrives, so the button itself must drop that click; a later press downloads again.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, type FC, type ReactNode } from 'react'
import { emptyMatter } from '@arzi/core/matterOps'
import type { CaseDocument } from '@arzi/core/document'
import { useExport } from '../../app/useExport'
import type { RunExport } from '../../contract45'
import { DownloadAction } from './ExportChecks'

const save = vi.fn()
const steps: Parameters<RunExport>[1] = {
  gate: () => ({ canExport: true, blockedBy: [], items: [] }),
  buildDocument: () => ({ kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument),
  parts: () => new Map(),
  write: () => new Uint8Array([1]),
  save,
}

const Screen: FC = () => {
  const exporter = useExport({
    matter: emptyMatter(), title: 'Invented notice', labels: new Map(), documentId: 'petition',
    onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
    now: () => '2026-12-28T10:00:00.000Z', newId: () => 'n1', onBackup: () => undefined, steps,
  })
  return <DownloadAction canExport={exporter.gate.canExport} busy={exporter.busy} onExport={exporter.onExport} />
}

const mount = (): HTMLElement => {
  cleanup()
  save.mockClear()
  render(<Screen />)
  return screen.getByRole('button')
}

describe('Download pressed twice', () => {
  it('saves one file for a double click, and another for a later press', async () => {
    const user = userEvent.setup()
    const button = mount()
    await user.dblClick(button)
    await waitFor(() => { expect(button).toHaveProperty('disabled', false) })
    expect(save).toHaveBeenCalledTimes(1)
    fireEvent.click(button, { detail: 1 })
    await waitFor(() => { expect(save).toHaveBeenCalledTimes(2) })
  })

  it('saves one file while Enter is held down, and another for a second Enter', async () => {
    const user = userEvent.setup()
    const button = mount()
    button.focus()
    await user.keyboard('{Enter>4/}')
    expect(save).toHaveBeenCalledTimes(1)
    // The file is done: the button is on again and still holds the keyboard, however long the file took.
    await waitFor(() => { expect(button).toHaveProperty('disabled', false); expect(document.activeElement).toBe(button) })
    await user.keyboard('{Enter}')
    await waitFor(() => { expect(save).toHaveBeenCalledTimes(2) })
  })

  it('gives the keyboard back to the button after the file is made, and never takes it from another control', () => {
    const view = (busy: boolean) => <><DownloadAction canExport busy={busy} onExport={() => undefined} /><input aria-label="Other" /></>
    cleanup()
    const { rerender } = render(view(false))
    const button = screen.getByRole('button')
    const press = (): void => { button.focus(); fireEvent.click(button, { detail: 0 }); rerender(view(true)); button.blur() }
    press()
    expect(document.activeElement).toBe(document.body)
    rerender(view(false))
    expect(document.activeElement).toBe(button)
    press()
    screen.getByLabelText('Other').focus()
    rerender(view(false))
    expect(document.activeElement).toBe(screen.getByLabelText('Other'))
  })

  it('does not take the keyboard when the advocate focused another control in between and then left it', () => {
    const view = (busy: boolean) => <><DownloadAction canExport busy={busy} onExport={() => undefined} /><input aria-label="Other" /></>
    cleanup()
    const { rerender } = render(view(false))
    const button = screen.getByRole('button')
    const other = screen.getByLabelText('Other')
    button.focus()
    fireEvent.click(button, { detail: 0 })
    rerender(view(true))
    button.blur()
    other.focus()
    other.blur()
    expect(document.activeElement).toBe(document.body)
    rerender(view(false))
    expect(document.activeElement).toBe(document.body)
  })

  // The Check stage keeps the element of the last time it was shown while it is away, so the file can finish while
  // the stage is hidden and the button's own props only catch up when the stage comes back.
  const Stage: FC<{ shown: boolean; busy: boolean }> = ({ shown, busy }) => {
    const kept = useRef<ReactNode>(null)
    const children = <DownloadAction canExport busy={busy} onExport={() => undefined} />
    if (shown) kept.current = children
    return <div hidden={!shown}>{kept.current}</div>
  }

  it('does not take the keyboard when the Check stage was hidden while the file was made', async () => {
    cleanup()
    const { rerender } = render(<Stage shown busy={false} />)
    const button = screen.getByRole('button')
    button.focus()
    fireEvent.click(button, { detail: 0 })
    rerender(<Stage shown busy />)
    button.blur()
    expect(document.activeElement).toBe(document.body)
    rerender(<Stage shown={false} busy />)
    await Promise.resolve()
    rerender(<Stage shown={false} busy={false} />)
    rerender(<Stage shown busy={false} />)
    expect(document.activeElement).toBe(document.body)
  })
})
