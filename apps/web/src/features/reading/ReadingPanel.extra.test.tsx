// S1-9 PANEL: my own tests beside the planner's, for the cases the planner's file does not reach.
// The words are read from the real catalogue, so the English a browser test greps for is checked here.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadDocument, ReadFailure } from '@arzi/core/reading/contract'
import { readingWords } from '@arzi/core/i18n-areas/reading'
import type { ReadingPanelProps } from '../../contractReading'
import type { T } from '../../contractNext'
import { ReadingPanel } from './ReadingPanel'

const fill = (text: string, params?: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (whole: string, name: string) =>
    params !== undefined && Object.hasOwn(params, name) ? String(params[name]) : whole,
  )

/** The real English words, so a sentence the screen shows is the sentence the browser test looks for. */
const tEn: T = (key, params) => {
  const entry = readingWords[key]
  return entry === undefined ? key : fill(entry.en, params)
}
const tKey: T = (key) => key

const page = (n: number, status: 'read' | 'scanned' | 'unreadable' = 'read', text = `Text of page ${n}.`) =>
  ({ ref: { kind: 'page' as const, n }, status, text: status === 'read' ? text : '' })

const twoUnread: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [page(1), page(2, 'scanned'), page(9, 'unreadable')] }
const allRead: ReadDocument = { name: 'note.txt', source: 'text', pages: [page(1), page(2)] }

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t: tEn,
  open: true,
  onToggle: vi.fn(),
  maxPages: 150,
  readFile: vi.fn(async () => ({ ok: true as const, doc: twoUnread })),
  preview: vi.fn(() => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: 'Masked [[PARTY_1]] page.' }], unmaskedHits: [] })),
  onRun: vi.fn(),
  busy: false,
  ...o,
})

const pick = async (p: ReadingPanelProps): Promise<void> => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
}

const confirmButton = (): HTMLButtonElement =>
  screen.getByRole('button', { name: new RegExp(`${tEn('reading.confirm')}|${tEn('reading.working')}`) }) as HTMLButtonElement

describe('ReadingPanel, words a reader and a browser test see', () => {
  it('says one page was not read in the words a browser test greps for', async () => {
    await pick(props({ readFile: vi.fn(async () => ({ ok: true as const, doc: { ...twoUnread, pages: [page(1), page(2, 'scanned')] } })) }))
    expect(await screen.findByText(/page 2 was not read/i)).toBeTruthy()
  })

  it('names every page not read, in order', async () => {
    await pick(props())
    expect(await screen.findByText('Pages 2 and 9 were not read')).toBeTruthy()
  })

  it('names every paragraph not read, in order', async () => {
    const paras: ReadDocument = { name: 'reply.docx', source: 'docx', pages: [
      { ref: { kind: 'para', n: 3 }, status: 'scanned', text: '' },
      { ref: { kind: 'para', n: 4 }, status: 'read', text: 'Kept.' },
      { ref: { kind: 'para', n: 12 }, status: 'scanned', text: '' }] }
    await pick(props({ readFile: vi.fn(async () => ({ ok: true as const, doc: paras })) }))
    expect(await screen.findByText('Paras 3 and 12 were not read')).toBeTruthy()
  })

  it('names the pages not read in page order when the pages arrive out of order', async () => {
    const shuffled: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [page(5, 'scanned'), page(1), page(4, 'unreadable')] }
    await pick(props({ readFile: vi.fn(async () => ({ ok: true as const, doc: shuffled })) }))
    expect(await screen.findByText('Pages 4 and 5 were not read')).toBeTruthy()
  })

  it('names the pages of the second paper not read in page order too', async () => {
    const refShuffled: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [page(7, 'scanned'), page(2), page(3, 'unreadable')] }
    const p = props({
      readFile: vi.fn(async (file: File) => ({ ok: true as const, doc: file.name === 'plaint.pdf' ? refShuffled : twoUnread })),
    })
    render(<ReadingPanel {...p} />)
    await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.task.review') }))
    await userEvent.upload(await screen.findByLabelText(tEn('reading.reference_label')), new File(['y'], 'plaint.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText('Pages 3 and 7 were not read')).toBeTruthy()
  })

  it('names the pages of the second paper whose damaged Hindi part was left out', async () => {
    const refLeft: ReadDocument['pages'] = [
      { ref: { kind: 'page', n: 4 }, status: 'read', text: 'Text of page 4.', leftOut: 'hindi' },
      page(5),
    ]
    const refDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: refLeft }
    const p = props({
      readFile: vi.fn(async (file: File) => ({ ok: true as const, doc: file.name === 'plaint.pdf' ? refDoc : twoUnread })),
    })
    render(<ReadingPanel {...p} />)
    await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.task.review') }))
    await userEvent.upload(await screen.findByLabelText(tEn('reading.reference_label')), new File(['y'], 'plaint.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText(/Page 4 of the second paper, a damaged Hindi part was left out/)).toBeTruthy()
  })

  it('says nothing about pages not read when every page was read', async () => {
    await pick(props({ readFile: vi.fn(async () => ({ ok: true as const, doc: allRead })) }))
    expect(await screen.findByRole('button', { name: tEn('reading.task.summary') })).toBeTruthy()
    expect(screen.queryByText(/not read/i)).toBeNull()
  })
})

describe('ReadingPanel, what may be sent', () => {
  it('sends only after the preview, and asks for a new preview once the hidden words change', async () => {
    const p = props()
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.task.summary') }))
    // Confirm is off before anything has been seen.
    expect(confirmButton().disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.preview') }))
    expect(confirmButton().disabled).toBe(false)
    await userEvent.type(screen.getByLabelText(tEn('reading.hide_word')), 'Qutubpur')
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.hide_it') }))
    // The pages on screen no longer match what would be sent.
    expect(confirmButton().disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.preview') }))
    expect(p.preview).toHaveBeenLastCalledWith(twoUnread, ['Qutubpur'], undefined, undefined, expect.any(Function))
    expect(confirmButton().disabled).toBe(false)
    await userEvent.click(confirmButton())
    expect(p.onRun).toHaveBeenCalledWith({ doc: twoUnread, docHidden: ['Qutubpur'], task: 'summary' })
  })

  it('does not send when the preview shows nothing', async () => {
    const p = props({ preview: vi.fn(() => ({ pages: [], unmaskedHits: [] })) })
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
    expect(screen.getByText(tEn('reading.preview_empty'))).toBeTruthy()
    expect(confirmButton().disabled).toBe(true)
    await userEvent.click(confirmButton())
    expect(p.onRun).not.toHaveBeenCalled()
  })

  it('does not send a document with more pages than the limit, and says how many', async () => {
    const p = props({ maxPages: 1 })
    await pick(p)
    expect(await screen.findByText('This document has 3 pages and the limit is 1. Nothing is sent.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.preview') }))
    expect(confirmButton().disabled).toBe(true)
    await userEvent.click(confirmButton())
    expect(p.onRun).not.toHaveBeenCalled()
  })

  it('keeps confirm off and says it is working while a send is under way', async () => {
    const p = props()
    const { rerender } = render(<ReadingPanel {...p} />)
    await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
    expect(screen.getByRole('button', { name: tEn('reading.confirm') })).toBeTruthy()
    rerender(<ReadingPanel {...p} busy={true} />)
    // The one button says it is working, and nothing can be changed or sent a second time.
    const working = screen.getByRole('button', { name: tEn('reading.working') }) as HTMLButtonElement
    expect(working.disabled).toBe(true)
    expect(screen.queryByRole('button', { name: tEn('reading.confirm') })).toBeNull()
    expect((screen.getByLabelText(tEn('reading.file')) as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: tEn('reading.preview') }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: tEn('reading.cancel') }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('ReadingPanel, the words hidden for this document', () => {
  it('trims a word, ignores a blank one and never hides the same word twice', async () => {
    const p = props()
    await pick(p)
    const field = await screen.findByLabelText(tEn('reading.hide_word'))
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.hide_it') }))
    await userEvent.type(field, '   ')
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.hide_it') }))
    expect(p.preview).not.toHaveBeenCalled()
    await userEvent.type(field, '  Qutubpur  {Enter}')
    await userEvent.type(field, 'Qutubpur{Enter}')
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.preview') }))
    expect(p.preview).toHaveBeenLastCalledWith(twoUnread, ['Qutubpur'], undefined, undefined, expect.any(Function))
  })

  it('lets a hidden word be shown again, which asks for a new preview', async () => {
    const p = props()
    await pick(p)
    await userEvent.type(await screen.findByLabelText(tEn('reading.hide_word')), 'Qutubpur')
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.hide_it') }))
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.preview') }))
    expect(confirmButton().disabled).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: `${tEn('reading.hide_remove')} Qutubpur` }))
    expect(confirmButton().disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.preview') }))
    expect(p.preview).toHaveBeenLastCalledWith(twoUnread, [], undefined, undefined, expect.any(Function))
  })
})

describe('ReadingPanel, a file that cannot be read', () => {
  it('shows one plain sentence for every reason, and no file name', async () => {
    const reasons: readonly [ReadFailure, string][] = [
      ['password', tEn('reading.error.password')],
      ['damaged', tEn('reading.error.damaged')],
      ['reader_missing', tEn('reading.error.reader_missing')],
      ['too_large', tEn('reading.error.too_large', { size: 25 })],
      // No page count came back, so the sentence names no number.
      ['too_many_pages', tEn('reading.error.too_many_pages_no_count')],
      ['unsupported', tEn('reading.error.unsupported')],
      ['empty', tEn('reading.error.empty')],
      ['nothing_readable', tEn('reading.error.nothing_readable')],
    ]
    for (const [reason, sentence] of reasons) {
      const { unmount } = render(<ReadingPanel {...props({ readFile: vi.fn(async () => ({ ok: false as const, reason })) })} />)
      await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
      const alert = await screen.findByRole('alert')
      expect(alert.textContent).toBe(sentence)
      expect(alert.textContent).not.toContain('order.pdf')
      // An error leaves nothing to send and no stale document from an earlier pick.
      expect(screen.queryByRole('button', { name: tEn('reading.task.summary') })).toBeNull()
      unmount()
    }
  })

  it('reads a reader that throws as a damaged file, not as a broken panel', async () => {
    render(<ReadingPanel {...props({ readFile: vi.fn(async () => { throw new Error('x') }) })} />)
    await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
    expect((await screen.findByRole('alert')).textContent).toBe(tEn('reading.error.damaged'))
  })

  it('takes any reason it does not know as a damaged file', async () => {
    const readFile = vi.fn(async () => ({ ok: false as const, reason: 'strange' as ReadFailure }))
    render(<ReadingPanel {...props({ readFile })} />)
    await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
    expect((await screen.findByRole('alert')).textContent).toBe(tEn('reading.error.damaged'))
  })
})

describe('ReadingPanel, keyboard and a narrow screen', () => {
  it('moves focus to the preview region when it opens', async () => {
    await pick(props())
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
    const region = screen.getByRole('region', { name: tEn('reading.what_is_sent') })
    expect(document.activeElement).toBe(region)
  })

  it('reaches every control with Tab alone, and confirms with Enter', async () => {
    const p = props()
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.task.review') }))
    const order: HTMLElement[] = []
    for (let i = 0; i < 12; i += 1) {
      await userEvent.tab()
      if (document.activeElement instanceof HTMLElement) order.push(document.activeElement)
    }
    const reached = order.map((one) => one.getAttribute('aria-label') ?? one.textContent ?? '')
    expect(reached).toContain(tEn('reading.close'))
    expect(reached).toContain(tEn('reading.task.summary'))
    expect(reached).toContain(tEn('reading.task.review'))
    expect(reached).toContain(tEn('reading.preview'))
    screen.getByRole('button', { name: tEn('reading.confirm') }).focus()
    await userEvent.keyboard('{Enter}')
    // Confirm stays off until the pages have been seen, so Enter alone sends nothing.
    expect(p.onRun).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.preview') }))
    screen.getByRole('button', { name: tEn('reading.confirm') }).focus()
    await userEvent.keyboard('{Enter}')
    expect(p.onRun).toHaveBeenCalledWith({ doc: twoUnread, docHidden: [], task: 'review' })
  })

  it('keeps long masked text inside the panel: it wraps and keeps its line breaks', async () => {
    const long = `${'[[PARTY_1]] '.repeat(40)}was not paid.`
    render(<ReadingPanel {...props({ preview: vi.fn(() => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: long }], unmaskedHits: [] })) })} />)
    await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
    const region = screen.getByRole('region', { name: tEn('reading.what_is_sent') })
    const text = region.querySelector('p:last-of-type') as HTMLElement
    expect(text.textContent).toBe(long)
    expect(text.style.whiteSpace).toBe('pre-wrap')
    expect(text.style.overflowWrap).toBe('anywhere')
    expect(region.style.maxWidth).toBe('100%')
  })
})

describe('ReadingPanel, the panel itself', () => {
  it('hides the whole panel, not just its controls, when it is closed', () => {
    const onToggle = vi.fn()
    render(<ReadingPanel {...props({ open: false, onToggle })} />)
    expect(screen.queryByRole('region', { name: tEn('reading.heading') })).toBeNull()
    expect(screen.queryByLabelText(tEn('reading.file'))).toBeNull()
    expect(screen.getByRole('button', { name: tEn('reading.open') })).toBeTruthy()
  })

  it('clears the chosen file with Cancel, so nothing of it is left behind or sent', async () => {
    const p = props()
    await pick(p)
    await userEvent.type(await screen.findByLabelText(tEn('reading.hide_word')), 'Qutubpur')
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.hide_it') }))
    await userEvent.click(screen.getByRole('button', { name: tEn('reading.cancel') }))
    expect(screen.queryByLabelText(tEn('reading.hide_word'))).toBeNull()
    expect(screen.queryByRole('region', { name: tEn('reading.what_is_sent') })).toBeNull()
    expect(p.onRun).not.toHaveBeenCalled()
  })

  it('shows the masked pages exactly, and the paragraph label of a Word file', async () => {
    const preview = vi.fn(() => ({ pages: [
      { ref: { kind: 'para' as const, n: 2 }, text: '[[PARTY_1]] replied  on 4 May.' },
      { ref: { kind: 'para' as const, n: 5 }, text: 'The rest is kept.' }], unmaskedHits: [] }))
    render(<ReadingPanel {...props({ preview })} />)
    await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'reply.docx'))
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
    const region = screen.getByRole('region', { name: tEn('reading.what_is_sent') })
    expect(region.textContent).toContain('[[PARTY_1]] replied  on 4 May.')
    expect(region.textContent).toContain('Para 2')
    expect(region.textContent).toContain('Para 5')
  })

  it('names the words still in the text and keeps them out of the run', async () => {
    const p = props({ preview: vi.fn(() => ({ pages: [], unmaskedHits: ['Tolwalkar', 'Qutubpur'] })) })
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
    expect(screen.getByText(/Tolwalkar, Qutubpur/)).toBeTruthy()
    expect(confirmButton().disabled).toBe(true)
    await userEvent.click(confirmButton())
    expect(p.onRun).not.toHaveBeenCalled()
  })

  it('reads a key it does not know aloud as the key itself and never crashes', () => {
    render(<ReadingPanel {...props({ t: tKey, open: false })} />)
    expect(screen.getByRole('button', { name: 'reading.open' })).toBeTruthy()
  })
})
