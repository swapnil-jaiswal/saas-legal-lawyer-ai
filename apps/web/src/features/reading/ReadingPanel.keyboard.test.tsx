// The keyboard does not fall to the page when "Summarise a document" opens or closes the panel, or when Confirm and send
// waits for the answer.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingPanelProps } from '../../contractReading'
import { ReadingPanel, ReadingToggleButton } from './ReadingPanel'

const t = (key: string) => key
const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Text of page one.' }] }
const props: Omit<ReadingPanelProps, 'open' | 'onToggle'> = { t, maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: async () => ({ ok: true as const, doc }),
  preview: () => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: 'Masked page.' }], unmaskedHits: [] }) }

const Panel = ({ outside, busyOnRun = false }: { outside?: boolean; busyOnRun?: boolean }) => {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const toggle = () => setOpen((was) => !was)
  return (
    <>
      {outside === true && !open ? <ReadingToggleButton t={t} onToggle={toggle} /> : null}
      <ReadingPanel {...props} open={open} onToggle={toggle} hideToggle={outside} busy={busy}
        onRun={() => { if (busyOnRun) setBusy(true) }} />
    </>
  )
}

describe('ReadingPanel: the focus', () => {
  it.each([false, true])('follows the panel open and shut (button drawn outside: %s)', async (outside) => {
    const user = userEvent.setup()
    render(<Panel outside={outside} />)
    screen.getByRole('button', { name: 'reading.open' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'reading.close' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'reading.open' })).toHaveFocus()
  })

  it('stays in the box the advocate types in when the panel opens by itself', async () => {
    const user = userEvent.setup()
    const at = (open: boolean) => <><textarea aria-label="facts" /><ReadingPanel {...props} open={open} onToggle={vi.fn()} /></>
    const view = render(at(false))
    await user.type(screen.getByLabelText('facts'), 'The tenant')
    view.rerender(at(true))
    await user.keyboard(' denied it')
    expect(screen.getByLabelText('facts')).toHaveValue('The tenant denied it')
  })

  it('stays on what was sent while the answer is awaited', async () => {
    const user = userEvent.setup()
    render(<Panel busyOnRun />)
    await user.click(screen.getByRole('button', { name: 'reading.open' }))
    await user.upload(screen.getByLabelText('reading.file'), new File(['x'], 'reply.pdf', { type: 'application/pdf' }))
    await user.click(await screen.findByRole('button', { name: 'reading.preview' }))
    await user.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(screen.getByRole('button', { name: 'reading.working' })).toBeDisabled()
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' })).toHaveFocus()
  })
})
