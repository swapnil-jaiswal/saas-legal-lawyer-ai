// A reading result that has just arrived is brought into view and its heading takes the focus. A result already on the
// draft, a re-render of it, and a result that arrives while the advocate is typing somewhere else leave the view and
// the focus alone. Invented text only.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`
const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [] }
const answer: ReadingResult = { ...summary, task: 'followup', question: 'What did the order say about rent?' }
const OLD_TIME = '2026-01-02T03:04:05.000Z'
let made = 0
const nextId = (): string => `1a1a1a1a-2222-4333-8444-${String(++made).padStart(12, '0')}`
const record = (o: Partial<ReadingRecord> = {}): ReadingRecord => ({
  id: nextId(), name: 'order.pdf', createdAt: new Date().toISOString(), docHidden: [],
  followUps: { used: 0, limit: 15 }, results: [summary], ...o,
})
const props = (r: ReadingRecord, o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({
  t, record: r, warnAt: 3, busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o,
})
const heading = (): HTMLElement =>
  screen.getByRole('heading', { level: 2, name: 'reading_result.heading', hidden: true })

const scrolled: Element[] = []
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) { scrolled.push(this) }) as unknown as
    Element['scrollIntoView']
})
beforeEach(() => { scrolled.length = 0 })
afterEach(() => { cleanup() })

describe('ReadingResultView: a new reading result is brought into view', () => {
  it('scrolls to and focuses the heading of a result that just arrived', () => {
    render(<ReadingResultView {...props(record())} />)
    const h = heading()
    expect(document.activeElement).toBe(h)
    expect(scrolled).toContain(h)
    expect(h.tabIndex).toBe(-1)
  })

  it('leaves the focus and the view alone while an input has focus', () => {
    render(<input aria-label="other field" />)
    const field = screen.getByLabelText('other field')
    field.focus()
    render(<ReadingResultView {...props(record())} />)
    expect(document.activeElement).toBe(field)
    expect(scrolled).toEqual([])
  })

  it('leaves the focus and the view alone while a textarea has focus', () => {
    render(<textarea aria-label="other box" />)
    const box = screen.getByLabelText('other box')
    box.focus()
    render(<ReadingResultView {...props(record())} />)
    expect(document.activeElement).toBe(box)
    expect(scrolled).toEqual([])
  })

  it('leaves the focus and the view alone while an editable box has focus', () => {
    render(<div contentEditable aria-label="other note" />)
    const note = screen.getByLabelText('other note')
    note.focus()
    render(<ReadingResultView {...props(record())} />)
    expect(document.activeElement).toBe(note)
    expect(scrolled).toEqual([])
  })

  it('does not move for a result that was already on the draft', () => {
    render(<ReadingResultView {...props(record({ createdAt: OLD_TIME }))} />)
    expect(document.activeElement).not.toBe(heading())
    expect(scrolled).toEqual([])
  })

  it('brings a follow-up answer into view on a record made long before', () => {
    const r = record({ createdAt: OLD_TIME, results: [summary] })
    const { rerender } = render(<ReadingResultView {...props(r)} />)
    expect(scrolled).toEqual([])
    rerender(<ReadingResultView {...props({ ...r, results: [summary, answer] })} />)
    expect(scrolled).toHaveLength(1)
    expect(document.activeElement?.tagName).toBe('H2')
  })

  it('does not move again when the same result renders again', () => {
    const r = record()
    const { rerender, unmount } = render(<ReadingResultView {...props(r)} />)
    expect(document.activeElement).toBe(heading())
    expect(scrolled).toHaveLength(1)
    heading().blur()
    rerender(<ReadingResultView {...props(r, { busy: true })} />)
    expect(scrolled).toHaveLength(1)
    expect(document.activeElement).not.toBe(heading())
    unmount()
    render(<ReadingResultView {...props({ ...r })} />)
    expect(scrolled).toHaveLength(1)
    expect(document.activeElement).not.toBe(heading())
  })

  it('moves to a result that arrives while its step pane is hidden once the pane is shown', async () => {
    const r = record()
    const { rerender } = render(<div hidden><ReadingResultView {...props(r)} /></div>)
    expect(scrolled).toEqual([])
    expect(document.activeElement).not.toBe(heading())
    rerender(<div><ReadingResultView {...props(r)} /></div>)
    await waitFor(() => expect(scrolled).toContain(heading()))
    expect(document.activeElement).toBe(heading())
  })

  it('does not move when a follow-up answer arrives while the reader types a follow-up', async () => {
    const r = record()
    const { rerender } = render(<ReadingResultView {...props(r)} />)
    scrolled.length = 0
    const box = screen.getByLabelText('reading_result.question')
    box.focus()
    rerender(<ReadingResultView {...props({ ...r, results: [summary, answer] })} />)
    expect(document.activeElement).toBe(box)
    expect(scrolled).toEqual([])
  })

  const pane = (r: ReadingRecord, mode: 'field' | 'hidden' | 'shown') => (
    <>
      <input aria-label="party field" />
      {mode === 'field' ? null : (
        <div {...(mode === 'hidden' ? { hidden: true } : {})}><ReadingResultView {...props(r)} /></div>
      )}
    </>
  )

  it('moves to a result once the input has focus and is then left', async () => {
    render(<input aria-label="other field" />)
    const field = screen.getByLabelText('other field')
    field.focus()
    render(<ReadingResultView {...props(record())} />)
    expect(document.activeElement).toBe(field)
    expect(scrolled).toEqual([])
    field.blur()
    await waitFor(() => expect(scrolled).toContain(heading()))
    expect(document.activeElement).toBe(heading())
  })

  it('moves to a hidden pane result shown while an input has focus once the input is left', async () => {
    const r = record()
    const { rerender } = render(pane(r, 'field'))
    const field = screen.getByLabelText('party field')
    field.focus()
    rerender(pane(r, 'hidden'))
    rerender(pane(r, 'shown'))
    expect(scrolled).toEqual([])
    expect(document.activeElement).toBe(field)
    field.blur()
    await waitFor(() => expect(scrolled).toContain(heading()))
    expect(document.activeElement).toBe(heading())
  })

  it('does not move for a result whose createdAt is in the future', () => {
    render(<ReadingResultView {...props(record({
      createdAt: new Date(Date.now() + 86_400_000).toISOString(),
    }))} />)
    expect(scrolled).toEqual([])
    expect(document.activeElement).not.toBe(heading())
  })

  it('does not move once the arrival window has passed while the move waited', async () => {
    const t0 = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(t0)
    try {
      render(<input aria-label="field" />)
      const field = screen.getByLabelText('field')
      field.focus()
      render(<ReadingResultView {...props(record({ createdAt: new Date(t0).toISOString() }))} />)
      expect(scrolled).toEqual([])
      clock.mockReturnValue(t0 + 60_000)
      field.blur()
      document.documentElement.className = 'changed'
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(scrolled).toEqual([])
      expect(document.activeElement).not.toBe(heading())
    } finally {
      document.documentElement.className = ''
      clock.mockRestore()
    }
  })

  it('moves to a result that arrives in a hidden pane while an input elsewhere has focus once the pane is shown', async () => {
    const r = record()
    const { rerender } = render(pane(r, 'field'))
    const field = screen.getByLabelText('party field')
    field.focus()
    rerender(pane(r, 'hidden'))
    expect(scrolled).toEqual([])
    expect(document.activeElement).toBe(field)
    field.blur()
    rerender(pane(r, 'shown'))
    await waitFor(() => expect(scrolled).toContain(heading()))
    expect(document.activeElement).toBe(heading())
  })

  it('keeps waiting for a hidden result when a change elsewhere lands while an input has focus', async () => {
    const r = record()
    const { rerender } = render(pane(r, 'hidden'))
    const field = screen.getByLabelText('party field')
    field.focus()
    // An unrelated class change anywhere in the document wakes the observer while the field has focus.
    document.documentElement.className = 'changed'
    await Promise.resolve()
    expect(scrolled).toEqual([])
    field.blur()
    rerender(pane(r, 'shown'))
    await waitFor(() => expect(scrolled).toContain(heading()))
    expect(document.activeElement).toBe(heading())
  })

  it('moves to a result that replaces a stopped result under the same record id', () => {
    const r = record({ createdAt: new Date(Date.now() - 5000).toISOString() })
    const { rerender } = render(<ReadingResultView {...props(r)} />)
    scrolled.length = 0
    rerender(<ReadingResultView {...props({ ...r, createdAt: new Date().toISOString(),
      results: [{ ...summary, task: 'summary' }] })} />)
    expect(scrolled).toContain(heading())
    expect(document.activeElement).toBe(heading())
  })

  it('moves to a follow-up answer that arrives while no input has focus', () => {
    const r = record()
    const { rerender } = render(<ReadingResultView {...props(r)} />)
    scrolled.length = 0
    rerender(<ReadingResultView {...props({ ...r, results: [summary, answer] })} />)
    expect(scrolled).toContain(heading())
    expect(document.activeElement).toBe(heading())
  })

  it('does not move again for a remembered result after many other results have arrived', () => {
    const first = record()
    const view = render(<ReadingResultView {...props(first)} />)
    view.unmount()
    for (let i = 0; i < 64; i++) {
      const later = render(<ReadingResultView {...props(record())} />)
      later.unmount()
    }
    scrolled.length = 0
    render(<ReadingResultView {...props(first)} />)
    expect(scrolled).not.toContain(heading())
  })
})
