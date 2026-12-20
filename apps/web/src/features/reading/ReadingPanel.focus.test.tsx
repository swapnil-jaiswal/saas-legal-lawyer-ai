// P7 PANEL: the optional focus input before a summary, at most 300 characters, passed only for a summary.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadingPanelProps } from '../../contractReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import { MAX_FOCUS_CHARS } from '@arzi/core/reading/contract'
import { maskDocument, surnameWords } from '@arzi/core/reading/docMask'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Text of page one.' }] }
const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({ t, open: true, onToggle: vi.fn(),
  maxPages: 150, readFile: vi.fn(async () => ({ ok: true as const, doc })), busy: false, onRun: vi.fn(),
  preview: vi.fn(() => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: 'Masked page.' }], unmaskedHits: [] })),
  ...o })
const pick = async (p: ReadingPanelProps) => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'reply.pdf', { type: 'application/pdf' }))
}
const runSummary = async (p: ReadingPanelProps) => {
  await pick(p)
  await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
  await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
}

describe('ReadingPanel: the optional focus of a summary', () => {
  it('offers the focus input, capped at 300 characters, only under Summary', async () => {
    await pick(props())
    const input = (await screen.findByLabelText('reading.focus_label')) as HTMLTextAreaElement
    expect(input.maxLength).toBe(MAX_FOCUS_CHARS)
    expect(MAX_FOCUS_CHARS).toBe(300)
    await userEvent.click(screen.getByRole('button', { name: 'reading.task.review' }))
    expect(screen.queryByLabelText('reading.focus_label')).toBeNull()
  })

  it('leaves the focus out when it is blank', async () => {
    const p = props()
    await runSummary(p)
    expect(p.onRun).toHaveBeenCalledWith({ doc, docHidden: [], task: 'summary' })
  })

  it('passes the typed focus on Confirm', async () => {
    const q = props()
    await pick(q)
    await userEvent.type(await screen.findByLabelText('reading.focus_label'), '  eviction of a tenant  ')
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(q.onRun).toHaveBeenCalledWith({ doc, docHidden: [], task: 'summary', focus: 'eviction of a tenant' })
  })

  it('leaves out a focus made only of spaces and control characters', async () => {
    const q = props()
    await pick(q)
    const input = await screen.findByLabelText('reading.focus_label')
    fireEvent.change(input, { target: { value: ' \n\t  ' } })
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(q.onRun).toHaveBeenCalledWith({ doc, docHidden: [], task: 'summary' })
  })

  it('clears the focus on Cancel', async () => {
    const q = props()
    await pick(q)
    await userEvent.type(await screen.findByLabelText('reading.focus_label'), 'eviction of a tenant')
    await userEvent.click(screen.getByRole('button', { name: 'reading.cancel' }))
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'reply.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(q.onRun).toHaveBeenCalledWith({ doc, docHidden: [], task: 'summary' })
  })

  it('drops the preview and its tick when the focus is edited after Preview', async () => {
    const q = props()
    await pick(q)
    const input = await screen.findByLabelText('reading.focus_label')
    await userEvent.type(input, 'eviction')
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(false)
    await userEvent.type(input, ' of a tenant')
    expect(screen.queryByRole('region', { name: 'reading.what_is_sent' })).toBeNull()
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows the shared surname and both number warnings in the focus, waits for the tick, then sends the focus', async () => {
    const sharedDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Ram Kumar and Sita Kumar dispute the land.' }] }
    const sharedMap = buildMaskMap(['Ram Kumar', 'Sita Kumar'])
    const realPreview = (d: ReadDocument, hidden: string[]) => {
      const m = maskDocument(d, sharedMap, hidden)
      return { pages: m.pages, unmaskedHits: m.unmaskedHits, surnameWords: surnameWords(m.pages, m.map), maskMap: m.map }
    }
    const q = props({ readFile: vi.fn(async () => ({ ok: true as const, doc: sharedDoc })), preview: realPreview })
    await pick(q)
    const focus = ['The Kumar dispute between Ram Kumar and Sita Kumar.', ['Call', '98765', '43210,'].join(' '),
      'ID 2345 6789 0123.'].join(' ')
    fireEvent.change(await screen.findByLabelText('reading.focus_label'), { target: { value: focus } })
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    expect(region.textContent).toContain('[[PARTY_1]]')
    expect(region.textContent).toContain('[[PARTY_2]]')
    expect(region.textContent).toContain('Kumar')
    expect(region.textContent).toContain('reading.focus_warn.doubtful')
    expect(region.textContent).toContain('reading.focus_warn.visible')
    expect(region.textContent).toContain('reading.focus_warn.phone')
    expect(region.textContent).toContain('reading.focus_warn.aadhaar_like')
    const focusWarning = screen.getByRole('list', { name: 'masking.warnings_label' })
    expect(focusWarning.textContent).not.toContain('98765')
    expect(focusWarning.textContent).not.toContain('2345')
    const confirm = screen.getByRole('button', { name: 'reading.confirm' })
    expect((confirm as HTMLButtonElement).disabled).toBe(true)
    await userEvent.click(screen.getByRole('checkbox', { name: 'masking.checked' }))
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(q.onRun).toHaveBeenCalledWith({ doc: sharedDoc, docHidden: [], task: 'summary', focus })
  })

  it('refuses a focus whose masked text is over 300 characters before approval', async () => {
    const shortDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Notice to Ram Kumar was served.' }] }
    const shortMap = buildMaskMap(['Ram Kumar'])
    const realPreview = (d: ReadDocument, hidden: string[]) => {
      const m = maskDocument(d, shortMap, hidden)
      return { pages: m.pages, unmaskedHits: m.unmaskedHits, surnameWords: surnameWords(m.pages, m.map), maskMap: m.map }
    }
    const q = props({ readFile: vi.fn(async () => ({ ok: true as const, doc: shortDoc })), preview: realPreview })
    await pick(q)
    const focus = `Ram ${'f'.repeat(291)}`
    fireEvent.change(await screen.findByLabelText('reading.focus_label'), { target: { value: focus } })
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(screen.getByText('reading.error.focus_too_long')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)
    expect(q.onRun).not.toHaveBeenCalled()
  })
})
