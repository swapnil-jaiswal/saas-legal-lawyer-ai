// Tests for the review bar at the bottom of the draft: playback state, the one editable text, gaps, insert and
// discard, the live region, the phone viewport and the Hindi words. The context value is mocked in every test.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UiLangProvider } from '../../i18n/language'
import { englishLeft } from '../../i18n/testing'
import { DictationBarContext } from './dictationBar'
import type { DictationBar } from './dictationBar'
import { DictationReviewBar } from './DictationReviewBar'
import { readFootOffset } from './dictationScreen'

const makeBar = (overrides: Partial<DictationBar> = {}): DictationBar => ({
  enabled: true,
  phase: 'listening',
  target: { boxKey: 'para-4', label: 'Paragraph 4', visible: true },
  elapsedMs: 12_000,
  level: 0.5,
  secondsLeftToday: 240,
  text: '',
  newest: null,
  gaps: [],
  canInsert: false,
  canUndo: false,
  language: 'en',
  errorText: null,
  start: vi.fn(),
  stop: vi.fn(),
  insert: vi.fn(),
  discard: vi.fn(),
  undo: vi.fn(),
  retry: vi.fn(),
  dropGap: vi.fn(),
  showTarget: vi.fn(),
  setText: vi.fn(),
  setLanguage: vi.fn(),
  ...overrides,
})

const renderBar = (bar: DictationBar | null, props: { force?: boolean } = {}) =>
  render(
    <DictationBarContext.Provider value={bar}>
      <DictationReviewBar {...props} />
    </DictationBarContext.Provider>,
  )

describe('DictationReviewBar', () => {
  it('renders nothing without a provider, when disabled, for idle and asking, and shows without force', () => {
    const none = render(
      <DictationBarContext.Provider value={null}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(none.container.firstChild).toBeNull()
    none.unmount()

    const disabled = renderBar(makeBar({ enabled: false }), { force: true })
    expect(disabled.container.firstChild).toBeNull()
    disabled.unmount()

    // Idle and asking show no visual bar, only the empty polite live region kept mounted for the first message.
    for (const bar of [makeBar({ phase: 'idle' }), makeBar({ phase: 'asking' })]) {
      const view = renderBar(bar, { force: true })
      expect(view.container.querySelector('.dictation-bar')).toBeNull()
      expect(screen.queryByRole('region', { name: 'Dictate' })).toBeNull()
      expect(screen.getByRole('status')).toHaveTextContent('')
      view.unmount()
    }

    // The review bar renders without force; force is still accepted for older test call sites.
    const live = renderBar(makeBar())
    expect(live.container.firstChild).not.toBeNull()
    live.unmount()

    const forced = renderBar(makeBar(), { force: true })
    expect(forced.container.firstChild).not.toBeNull()
  })

  it.each(['writing', 'review', 'paused', 'error'] as const)('shows the bar in %s', (phase) => {
    renderBar(makeBar({ phase }), { force: true })
    expect(screen.getByRole('textbox', { name: 'Dictated text to check' })).toBeInTheDocument()
  })

  it('keeps no empty box while listening, and shows the box with the first words', () => {
    const view = renderBar(makeBar({ phase: 'listening', text: '' }), { force: true })
    expect(screen.getByRole('region', { name: 'Dictate' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Dictated text to check' })).toBeNull()
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'listening', text: 'The plaintiff' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(screen.getByRole('textbox', { name: 'Dictated text to check' })).toHaveValue('The plaintiff')
  })

  it('keeps the words\' box once shown in a listening run, even when the advocate clears it', () => {
    const bar = makeBar({ phase: 'listening', text: 'The' })
    const view = renderBar(bar, { force: true })
    const box = screen.getByRole('textbox', { name: 'Dictated text to check' })
    box.focus()
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'listening', text: '' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(screen.getByRole('textbox', { name: 'Dictated text to check' })).toHaveFocus()
    expect(box.closest('[hidden]')).toBeNull()
  })

  it('shows five sound bars that sit down at level 0 and Listening with a hidden timer', () => {
    const view = renderBar(makeBar({ level: 0 }), { force: true })
    const container = view.container.querySelector('.dictation-bar__bars')
    expect(container).not.toBeNull()
    expect(container).toHaveAttribute('data-level', '0')
    const bars = view.container.querySelectorAll('.dictation-bar__bar')
    expect(bars).toHaveLength(5)
    for (const bar of bars) expect((bar as HTMLElement).style.height).toBe('0%')
    const timer = view.container.querySelector('.dictation-bar__timer')
    expect(timer).toHaveAttribute('aria-hidden', 'true')
    expect(timer).toHaveTextContent('0:12')
    expect(screen.getByText('Listening…')).toBeInTheDocument()
    view.unmount()

    const moving = renderBar(makeBar({ level: 1 }), { force: true })
    const up = moving.container.querySelectorAll('.dictation-bar__bar')
    for (const bar of up) expect((bar as HTMLElement).style.height).not.toBe('0%')
  })

  it('says Starting the microphone, with no timer, until recording really begins, then Listening', () => {
    const view = renderBar(makeBar({ elapsedMs: 0, micStarting: true }), { force: true })
    const status = view.container.querySelector('.dictation-bar__listening')
    expect(status).toHaveTextContent('Starting the microphone…')
    expect(screen.queryByText('Listening…')).toBeNull()
    expect(view.container.querySelector('.dictation-bar__timer')).toBeNull()
    // Screen readers hear the same starting line, not Listening.
    expect(screen.getByRole('status')).toHaveTextContent('Starting the microphone…')

    view.rerender(
      <DictationBarContext.Provider value={makeBar({ elapsedMs: 0, micStarting: false })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(screen.getByText('Listening…')).toBeInTheDocument()
    expect(view.container.querySelector('.dictation-bar__timer')).toHaveTextContent('0:00')
    expect(screen.getByRole('status')).toHaveTextContent('Listening')
  })

  it('hides the sound bars after Stop, keeps the frozen timer and shows Writing outside the textarea', () => {
    const view = renderBar(makeBar({ phase: 'writing', elapsedMs: 19_000 }), { force: true })
    expect(view.container.querySelector('.dictation-bar__bars')).toBeNull()
    expect(view.container.querySelector('.dictation-bar__timer')).toHaveTextContent('0:19')
    // OP L5: the live region also says Writing, so pick the visible paragraph outside the textarea.
    const writing = view.container.querySelector('.dictation-bar__writing') as HTMLElement
    expect(writing.tagName).toBe('P')
    expect(writing).toHaveTextContent('Writing what you said…')
    const textarea = screen.getByRole('textbox', { name: 'Dictated text to check' })
    expect(textarea).not.toContainElement(writing)
  })

  it('keeps one empty live region mounted while idle and writes the first message into it after mount', async () => {
    const view = renderBar(makeBar({ phase: 'idle' }), { force: true })
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('')
    expect(status).toHaveAttribute('aria-live', 'polite')

    // The same node goes from empty to the first message, written after it was mounted.
    const records: MutationRecord[] = []
    const observer = new MutationObserver((list) => {
      records.push(...list)
    })
    observer.observe(status, { characterData: true, childList: true, subtree: true, characterDataOldValue: true })
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'listening', micStarting: true })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    await act(async () => {
      await Promise.resolve()
    })
    observer.disconnect()
    expect(screen.getByRole('status')).toBe(status)
    expect(status).toHaveTextContent('Starting the microphone…')
    expect(records.some((record) =>
      Array.from(record.addedNodes).some((node) => node.textContent === 'Starting the microphone…') ||
      record.oldValue === '',
    )).toBe(true)

    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'listening', micStarting: false })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(screen.getByRole('status')).toBe(status)
    expect(status).toHaveTextContent('Listening')

    // Back to idle the same node stays, empty again for the next run.
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'idle' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(screen.getByRole('status')).toBe(status)
    expect(status).toHaveTextContent('')
  })

  it('announces only Listening, failures and Ready to review in a polite live region, never timer ticks', () => {
    const view = renderBar(makeBar({ phase: 'listening', elapsedMs: 12_000 }), { force: true })
    let live = screen.getByRole('status')
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(live).toHaveTextContent('Listening')
    expect(live).not.toHaveTextContent('0:12')
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'review' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    live = screen.getByRole('status')
    expect(live).toHaveTextContent('Ready to review')
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'error', errorText: 'No microphone was found on this device.' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('No microphone was found on this device.')
    // OP L5: writing is announced once when it starts, not left silent.
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'writing' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Writing what you said…')
  })

  it('binds the one editable textarea to text/setText', () => {
    const bar = makeBar({ phase: 'review', text: 'pehla hissa' })
    renderBar(bar, { force: true })
    const box = screen.getByRole('textbox', { name: 'Dictated text to check' })
    expect(box).toHaveValue('pehla hissa')
    fireEvent.change(box, { target: { value: 'pehla hissa, edited' } })
    expect(bar.setText).toHaveBeenCalledWith('pehla hissa, edited', 'pehla hissa, edited'.length)
  })

  it('passes the caret after the edit to setText so a piece placed at the edit stays after the typed text', () => {
    const bar = makeBar({ phase: 'review', text: 'one three' })
    renderBar(bar, { force: true })
    const box = screen.getByRole('textbox', { name: 'Dictated text to check' }) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'one two three', selectionStart: 7, selectionEnd: 7 } })
    expect(bar.setText).toHaveBeenCalledWith('one two three', 7)
  })

  it('holds the composition locally during IME and does not push arriving props into the textarea', () => {
    const actions = {
      start: vi.fn(),
      stop: vi.fn(),
      insert: vi.fn(),
      discard: vi.fn(),
      undo: vi.fn(),
      retry: vi.fn(),
      dropGap: vi.fn(),
      showTarget: vi.fn(),
      setText: vi.fn(),
      setLanguage: vi.fn(),
    }
    const first = { ...makeBar({ phase: 'listening', text: 'first' }), ...actions }
    const view = render(
      <DictationBarContext.Provider value={first}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    const box = screen.getByRole('textbox', { name: 'Dictated text to check' })
    fireEvent.compositionStart(box)
    fireEvent.change(box, { target: { value: 'first नमस्ते' } })
    expect(actions.setText).not.toHaveBeenCalled()

    // A phrase arrives while composing: it waits, the textarea keeps the composition.
    const withArrival = { ...makeBar({ phase: 'listening', text: 'first second' }), ...actions }
    view.rerender(
      <DictationBarContext.Provider value={withArrival}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(box).toHaveValue('first नमस्ते')
    expect(actions.setText).not.toHaveBeenCalled()

    // DS H1 + OP M1: the text that arrived during the composition survives compositionend.
    fireEvent.compositionEnd(box, { target: { value: 'first नमस्ते' } })
    expect(actions.setText).toHaveBeenCalledWith('first नमस्ते second', 'first नमस्ते'.length)
  })

  it('tints the newest range in a hidden mirror and fades it with CSS', () => {
    const view = renderBar(
      makeBar({ phase: 'listening', text: 'hello newest words', newest: { start: 6, end: 12 } }),
      { force: true },
    )
    const mirror = view.container.querySelector('.dictation-bar__mirror')
    expect(mirror).toHaveAttribute('aria-hidden', 'true')
    const mark = view.container.querySelector('mark.dictation-bar__newest')
    expect(mark).toHaveTextContent('newest')
  })

  it('scrolls to the newest phrase only while the advocate is at the end', () => {
    const view = renderBar(makeBar({ phase: 'listening', text: 'one', newest: { start: 0, end: 3 } }), {
      force: true,
    })
    const box = screen.getByRole('textbox', { name: 'Dictated text to check' }) as HTMLTextAreaElement
    Object.defineProperty(box, 'scrollHeight', { value: 300, configurable: true })
    Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true })
    view.rerender(
      <DictationBarContext.Provider
        value={makeBar({ phase: 'listening', text: 'one two', newest: { start: 4, end: 7 } })}
      >
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(box.scrollTop).toBe(300)
    expect(screen.queryByRole('button', { name: 'Jump to latest' })).not.toBeInTheDocument()
  })

  it('offers Jump to latest when scrolled or when the caret has moved, and jumps on click', () => {
    const view = renderBar(makeBar({ phase: 'listening', text: 'one two' }), { force: true })
    const box = screen.getByRole('textbox', { name: 'Dictated text to check' }) as HTMLTextAreaElement
    Object.defineProperty(box, 'scrollHeight', { value: 300, configurable: true })
    Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true })
    box.scrollTop = 0
    fireEvent.scroll(box)
    const jump = screen.getByRole('button', { name: 'Jump to latest' })
    fireEvent.click(jump)
    expect(box.scrollTop).toBe(300)
    expect(box.selectionStart).toBe('one two'.length)
    expect(screen.queryByRole('button', { name: 'Jump to latest' })).not.toBeInTheDocument()
    view.unmount()

    const caret = renderBar(makeBar({ phase: 'listening', text: 'one two' }), { force: true })
    const other = screen.getByRole('textbox', { name: 'Dictated text to check' }) as HTMLTextAreaElement
    other.setSelectionRange(0, 0)
    fireEvent.click(other)
    expect(screen.getByRole('button', { name: 'Jump to latest' })).toBeInTheDocument()
    caret.unmount()
  })

  it('shows the language select and disables it while listening', () => {
    const bar = makeBar({ phase: 'listening', language: 'hi' })
    const view = renderBar(bar, { force: true })
    const select = screen.getByRole('combobox', { name: 'Language' })
    expect(select).toHaveValue('hi')
    expect(select).toBeDisabled()
    view.unmount()

    const review = makeBar({ phase: 'review', language: 'en' })
    renderBar(review, { force: true })
    const open = screen.getByRole('combobox', { name: 'Language' })
    expect(open).toBeEnabled()
    fireEvent.change(open, { target: { value: 'mixed' } })
    expect(review.setLanguage).toHaveBeenCalledWith('mixed')
  })

  it('renders gaps as 0:12–0:19 missing with Retry that counts again and Type instead, disabled while listening', () => {
    const listening = makeBar({
      phase: 'listening',
      gaps: [{ id: 7, startMs: 12_000, endMs: 19_000, retryable: true }],
    })
    const view = renderBar(listening, { force: true })
    expect(screen.getByText('0:12–0:19 missing')).toBeInTheDocument()
    const retry = screen.getByRole('button', { name: /counts again/i })
    const type = screen.getByRole('button', { name: 'Type instead' })
    expect(retry).toBeDisabled()
    expect(type).toBeDisabled()
    view.unmount()

    // DS L2: Retry and Type instead are disabled while writing too.
    const writing = makeBar({
      phase: 'writing',
      gaps: [{ id: 7, startMs: 12_000, endMs: 19_000, retryable: true }],
    })
    const writingView = renderBar(writing, { force: true })
    expect(screen.getByRole('button', { name: /counts again/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Type instead' })).toBeDisabled()
    writingView.unmount()

    const review = makeBar({
      phase: 'review',
      gaps: [{ id: 7, startMs: 12_000, endMs: 19_000, retryable: true }],
    })
    renderBar(review, { force: true })
    const box = screen.getByRole('textbox', { name: 'Dictated text to check' })
    fireEvent.click(screen.getByRole('button', { name: /counts again/i }))
    expect(review.retry).toHaveBeenCalledWith(7)
    fireEvent.click(screen.getByRole('button', { name: 'Type instead' }))
    expect(review.dropGap).toHaveBeenCalledWith(7)
    expect(document.activeElement).toBe(box)
  })

  it('hides Retry for a gap that cannot be retried and keeps Type instead', () => {
    renderBar(
      makeBar({ phase: 'review', gaps: [{ id: 3, startMs: 4_000, endMs: 5_000, retryable: false }] }),
      { force: true },
    )
    expect(screen.getByText('0:04–0:05 missing')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /counts again/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Type instead' })).toBeInTheDocument()
  })

  it('enables Insert from canInsert, Discard calls discard and carries no Undo insert', () => {
    const review = makeBar({ phase: 'review', canInsert: true, canUndo: false })
    const view = renderBar(review, { force: true })
    const insert = screen.getByRole('button', { name: 'Insert into Paragraph 4' })
    expect(insert).toBeEnabled()
    fireEvent.click(insert)
    expect(review.insert).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(review.discard).toHaveBeenCalledTimes(1)
    // DS L8: the bar no longer duplicates Undo insert; the header button owns it.
    expect(screen.queryByRole('button', { name: 'Undo insert' })).not.toBeInTheDocument()
    view.unmount()

    const undoable = makeBar({ phase: 'review', canInsert: false, canUndo: true })
    renderBar(undoable, { force: true })
    expect(screen.getByRole('button', { name: 'Insert into Paragraph 4' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Undo insert' })).not.toBeInTheDocument()
  })

  it('falls back to this box when the target label is empty', () => {
    const en = renderBar(
      makeBar({ phase: 'review', canInsert: true, target: { boxKey: 'p4', label: '', visible: true } }),
      { force: true },
    )
    // DS L5: an empty label must not leave "Insert into " with nothing after it.
    expect(screen.getByRole('button', { name: 'Insert into this box' })).toBeInTheDocument()
    en.unmount()

    render(
      <UiLangProvider value="hi">
        <DictationBarContext.Provider
          value={makeBar({ phase: 'review', canInsert: true, target: { boxKey: 'p4', label: '', visible: true } })}
        >
          <DictationReviewBar force />
        </DictationBarContext.Provider>
      </UiLangProvider>,
    )
    expect(screen.getByRole('button', { name: 'इस बॉक्स में जोड़ें' })).toBeInTheDocument()
  })

  it('marks the body while shown so the phone layout hides the bottom nav, and clears it on hide or unmount', () => {
    // OP M6 + DS L6: the bar replaces the bottom nav under 639px through a body attribute.
    const view = renderBar(makeBar(), { force: true })
    expect(document.body.dataset.dictationBar).toBe('open')
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'idle' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(document.body.dataset.dictationBar).toBeUndefined()
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'listening' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(document.body.dataset.dictationBar).toBe('open')
    view.unmount()
    expect(document.body.dataset.dictationBar).toBeUndefined()
  })

  it('shows the error text in error and paused states', () => {
    const view = renderBar(
      makeBar({ phase: 'error', errorText: 'No microphone was found on this device.' }),
      { force: true },
    )
    expect(view.container.querySelector('.dictation-bar__error')).toHaveTextContent(
      'No microphone was found on this device.',
    )
    view.unmount()

    const paused = renderBar(makeBar({ phase: 'paused', errorText: null }), { force: true })
    expect(paused.container.querySelector('.dictation-bar__error')).toHaveTextContent(
      'Your time for dictation today is used up. Come back tomorrow.',
    )
  })

  it('keeps the focus order in reading order, with no positive tabIndex', () => {
    const view = renderBar(
      makeBar({
        phase: 'review',
        gaps: [{ id: 1, startMs: 0, endMs: 2_000, retryable: true }],
        canInsert: true,
        canUndo: true,
      }),
      { force: true },
    )
    const select = screen.getByRole('combobox', { name: 'Language' })
    const box = screen.getByRole('textbox', { name: 'Dictated text to check' })
    const retry = screen.getByRole('button', { name: /counts again/i })
    const type = screen.getByRole('button', { name: 'Type instead' })
    const insert = screen.getByRole('button', { name: 'Insert into Paragraph 4' })
    const discard = screen.getByRole('button', { name: 'Discard' })
    // DS L8: the bar carries no Undo insert; only the header does.
    const ordered = [select, box, retry, type, insert, discard]
    for (let i = 0; i < ordered.length - 1; i += 1) {
      const before = ordered[i] as HTMLElement
      const after = ordered[i + 1] as HTMLElement
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    for (const element of ordered) {
      const tabIndex = element.getAttribute('tabindex')
      expect(tabIndex === null || Number(tabIndex) <= 0).toBe(true)
    }
    expect(view.container.querySelectorAll('.dictation-bar__sr')).toHaveLength(1)
  })

  it('positions the bar from visualViewport so it sits above the keyboard on a phone', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    const listeners: Record<string, () => void> = {}
    const viewport = {
      height: 400,
      offsetTop: 0,
      addEventListener: (type: string, cb: () => void) => {
        listeners[type] = cb
      },
      removeEventListener: vi.fn(),
    }
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
    const originalHeight = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true })
    const view = renderBar(makeBar(), { force: true })
    const bar = view.container.querySelector('.dictation-bar') as HTMLElement
    expect(bar.style.getPropertyValue('--dictation-bar-bottom')).toBe('368px')
    viewport.height = 500
    act(() => {
      listeners.resize?.()
    })
    expect(bar.style.getPropertyValue('--dictation-bar-bottom')).toBe('268px')

    view.unmount()
    if (original === undefined) {
      delete (window as unknown as { visualViewport?: unknown }).visualViewport
    } else {
      Object.defineProperty(window, 'visualViewport', original)
    }
    Object.defineProperty(window, 'innerHeight', { value: originalHeight, configurable: true })
  })

  it('says Starting the microphone in Hindi', () => {
    render(
      <UiLangProvider value="hi">
        <DictationBarContext.Provider value={makeBar({ elapsedMs: 0, micStarting: true })}>
          <DictationReviewBar force />
        </DictationBarContext.Provider>
      </UiLangProvider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('माइक्रोफ़ोन चालू हो रहा है…')
    expect(screen.queryByText(/Starting the microphone/)).toBeNull()
  })

  it('speaks Hindi through the interface language with no English left on the bar', () => {
    const view = render(
      <UiLangProvider value="hi">
        <DictationBarContext.Provider
          value={makeBar({
            phase: 'review',
            text: 'पहला भाग',
            newest: { start: 0, end: 5 },
            gaps: [{ id: 2, startMs: 12_000, endMs: 19_000, retryable: true }],
            canInsert: true,
            canUndo: true,
            errorText: null,
          })}
        >
          <DictationReviewBar force />
        </DictationBarContext.Provider>
      </UiLangProvider>,
    )
    expect(screen.getByRole('textbox', { name: 'जाँचने के लिए बोलकर लिखा पाठ' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'भाषा' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Paragraph 4 में जोड़ें' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'छोड़ दें' })).toBeInTheDocument()
    // DS L8: Undo insert lives in the header, not in the bar.
    expect(screen.queryByRole('button', { name: 'जोड़ना वापस लें' })).not.toBeInTheDocument()
    expect(screen.getByText('0:12–0:19 छूटा हुआ')).toBeInTheDocument()
    expect(screen.getByText('जाँच के लिए तैयार')).toBeInTheDocument()
    expect(englishLeft(view.container, ['Paragraph 4'])).toEqual([])
  })

  it('stays visible in review after dictation is switched off, hides Retry and keeps Discard and Insert', () => {
    // R3 NEW-1 + OP M3: with enabled false the bar holds what was said for Insert or Discard.
    const off = makeBar({
      enabled: false,
      phase: 'review',
      text: 'kept words',
      gaps: [{ id: 7, startMs: 12_000, endMs: 19_000, retryable: true }],
      canInsert: true,
      errorText: 'Dictation is switched off.',
    })
    renderBar(off, { force: true })
    expect(screen.getByRole('textbox', { name: 'Dictated text to check' })).toHaveValue('kept words')
    // The error line and the polite status announcement both carry the switched-off line.
    expect(screen.getAllByText('Dictation is switched off.')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /counts again/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Type instead' })).toBeInTheDocument()
    const insert = screen.getByRole('button', { name: 'Insert into Paragraph 4' })
    expect(insert).toBeEnabled()
    fireEvent.click(insert)
    expect(off.insert).toHaveBeenCalledTimes(1)
    const discard = screen.getByRole('button', { name: 'Discard' })
    expect(discard).toBeEnabled()
    fireEvent.click(discard)
    expect(off.discard).toHaveBeenCalledTimes(1)
  })

  it('still hides the bar when disabled outside review', () => {
    for (const phase of ['idle', 'listening', 'writing', 'paused', 'error'] as const) {
      const view = renderBar(makeBar({ enabled: false, phase }), { force: true })
      expect(view.container.firstChild).toBeNull()
      view.unmount()
    }
  })
})

describe('DictationReviewBar over a stuck step footer', () => {
  const realViewport = window.visualViewport
  const realHeight = window.innerHeight
  const listeners: Record<string, () => void> = {}
  const setViewport = (height: number, scale = 1): void => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {
        height,
        offsetTop: 0,
        scale,
        addEventListener: (type: string, cb: () => void) => {
          listeners[type] = cb
        },
        removeEventListener: vi.fn(),
      },
    })
  }
  const addNav = (top: number, height: number): HTMLElement => {
    const nav = document.createElement('nav')
    nav.className = 'app-layout__nav'
    nav.getBoundingClientRect = () =>
      ({ top, height, bottom: top + height, left: 0, right: 1024, width: 1024, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    document.body.appendChild(nav)
    return nav
  }
  const addFoot = (top: number, height: number): HTMLElement => {
    const foot = document.createElement('div')
    foot.className = 'entry-steps__foot'
    foot.style.position = 'sticky'
    foot.getBoundingClientRect = () =>
      ({ top, height, bottom: top + height, left: 0, right: 820, width: 820, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    document.body.appendChild(foot)
    return foot
  }
  const bottomOf = (container: HTMLElement): string =>
    (container.querySelector('.dictation-bar') as HTMLElement).style.getPropertyValue('--dictation-bar-bottom')

  beforeEach(() => {
    for (const key of Object.keys(listeners)) delete listeners[key]
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    setViewport(844)
  })
  afterEach(() => {
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: realViewport })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: realHeight })
    document.querySelectorAll('.app-layout__nav, .entry-steps__foot, .app-layout__main').forEach((n) => n.remove())
    delete document.body.dataset.dictationBar
    vi.unstubAllGlobals()
  })

  it('stands above a sticky step footer stuck to the foot of a wide touch screen', () => {
    addNav(60, 56)
    addFoot(780, 64)
    const view = renderBar(makeBar(), { force: true })
    expect(bottomOf(view.container)).toBe('64px')
  })

  it('takes the larger of the foot offset and the keyboard gap, and measures again on viewport change', () => {
    addFoot(780, 64)
    const view = renderBar(makeBar(), { force: true })
    expect(bottomOf(view.container)).toBe('64px')
    // The keyboard opens: its gap is larger than the footer, so the bar stands over the keyboard.
    setViewport(500)
    act(() => {
      listeners.resize?.()
    })
    expect(bottomOf(view.container)).toBe('344px')
    // The keyboard closes: back over the stuck footer.
    setViewport(844)
    act(() => {
      listeners.resize?.()
    })
    expect(bottomOf(view.container)).toBe('64px')
  })

  it('counts only the foot bars visible now when asked, ignoring the nav hidden under the bar', () => {
    addNav(0, 0)
    document.body.dataset.dictationBar = 'open'
    expect(readFootOffset({ px: 56, keyboard: false }, { keepHiddenNav: false })).toEqual({
      px: 0,
      keyboard: false,
    })
    // A stuck step footer still counts while the nav is hidden under the bar.
    addFoot(780, 64)
    expect(readFootOffset({ px: 56, keyboard: false }, { keepHiddenNav: false })).toEqual({
      px: 64,
      keyboard: false,
    })
  })

  it('sits flush at the foot of a phone once the bar hides the bottom navigation', async () => {
    const visible = { top: 788, height: 56, bottom: 844, left: 0, right: 390, width: 390, x: 0, y: 788 }
    const hidden = { top: 0, height: 0, bottom: 0, left: 0, right: 0, width: 0, x: 0, y: 0 }
    const nav = document.createElement('nav')
    nav.className = 'app-layout__nav'
    nav.getBoundingClientRect = () =>
      ({
        ...(document.body.dataset.dictationBar === 'open' ? hidden : visible),
        toJSON: () => ({}),
      }) as DOMRect
    document.body.appendChild(nav)
    // The bar mounts while idle with the navigation still showing at the foot.
    const view = renderBar(makeBar({ phase: 'idle' }), { force: true })
    await act(async () => {
      await Promise.resolve()
    })
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'review', text: 'the words' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(document.body.dataset.dictationBar).toBe('open')
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(bottomOf(view.container)).toBe('0px')
  })

  it('stands above a stuck step footer even while the bar hides the bottom navigation', async () => {
    const visible = { top: 788, height: 56, bottom: 844, left: 0, right: 390, width: 390, x: 0, y: 788 }
    const hidden = { top: 0, height: 0, bottom: 0, left: 0, right: 0, width: 0, x: 0, y: 0 }
    const nav = document.createElement('nav')
    nav.className = 'app-layout__nav'
    nav.getBoundingClientRect = () =>
      ({
        ...(document.body.dataset.dictationBar === 'open' ? hidden : visible),
        toJSON: () => ({}),
      }) as DOMRect
    document.body.appendChild(nav)
    const view = renderBar(makeBar({ phase: 'idle' }), { force: true })
    await act(async () => {
      await Promise.resolve()
    })
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'review', text: 'the words' })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    // A step footer now sticks to the foot while the bar is open and the nav is hidden.
    addFoot(780, 64)
    act(() => {
      listeners.resize?.()
    })
    expect(bottomOf(view.container)).toBe('64px')
  })

  it('keeps the laptop layout: no Into line, the full Insert into label and no phone row', () => {
    renderBar(makeBar({ phase: 'review', text: 'Words', canInsert: true }), { force: true })
    expect(screen.queryByText('Into Paragraph 4')).toBeNull()
    expect(screen.getByRole('button', { name: 'Insert into Paragraph 4' })).toHaveTextContent('Insert into Paragraph 4')
    expect(document.querySelector('.dictation-bar__actions--phone')).toBeNull()
  })

  it('measures again when the page grows and the footer starts sticking, with no scroll', async () => {
    const callbacks: { cb: () => void; targets: Element[] }[] = []
    const RealRO = (globalThis as { ResizeObserver?: unknown }).ResizeObserver
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      private entry: { cb: () => void; targets: Element[] }
      constructor(cb: () => void) {
        this.entry = { cb, targets: [] }
        callbacks.push(this.entry)
      }
      observe(el: Element) {
        this.entry.targets.push(el)
      }
      disconnect() {
        this.entry.targets = []
      }
    }
    const main = document.createElement('main')
    main.className = 'app-layout__main'
    document.body.appendChild(main)
    try {
      const view = renderBar(makeBar(), { force: true })
      expect(bottomOf(view.container)).toBe('0px')
      main.appendChild(addFoot(780, 64))
      const watcher = callbacks.find((c) => c.targets.includes(main))
      expect(watcher, 'the page column is watched').toBeDefined()
      await act(async () => {
        watcher!.cb()
      })
      expect(bottomOf(view.container)).toBe('64px')
    } finally {
      ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = RealRO
    }
  })
})

describe('DictationReviewBar on a phone', () => {
  const narrowMatchMedia = ((query: string) =>
    ({
      matches: query.includes('max-width: 1023.98px'),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia
  let before: typeof window.matchMedia
  beforeEach(() => {
    before = window.matchMedia
    window.matchMedia = narrowMatchMedia
  })
  afterEach(() => {
    window.matchMedia = before
    vi.useRealTimers()
  })

  it('shows one line Into <label>, a short navy Insert (named for the box) and Dictate more in one row', () => {
    const bar = makeBar({ phase: 'review', text: 'Words', canInsert: true })
    const view = renderBar(bar, { force: true })
    expect(screen.getByText('Into Paragraph 4')).toBeInTheDocument()
    const insert = screen.getByRole('button', { name: 'Insert into Paragraph 4' })
    expect(insert).toHaveTextContent('Insert')
    expect(insert).toHaveClass('dictation-bar__btn--primary')
    expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument()
    const more = screen.getByRole('button', { name: 'Dictate more' })
    expect(more).toHaveClass('dictation-bar__dictate')
    const row = view.container.querySelector('.dictation-bar__actions--phone')
    expect(row).not.toBeNull()
    expect(row).toContainElement(insert)
    expect(row).toContainElement(more)
    expect(view.container.querySelector('.dictation-bar__into')).toHaveTextContent('Into Paragraph 4')
  })

  it('shows Undo at the foot after Insert and calls the provider undo', () => {
    vi.useFakeTimers()
    const inserted = makeBar({ phase: 'review', text: 'Words', canInsert: true, canUndo: false })
    const undoSpy = vi.fn()
    const view = renderBar(inserted, { force: true })
    fireEvent.click(screen.getByRole('button', { name: 'Insert into Paragraph 4' }))
    expect(inserted.insert).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    // The provider's insert leaves an undo record and returns to idle.
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'idle', canUndo: true, undo: undoSpy })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    const undo = screen.getByRole('button', { name: 'Undo' })
    fireEvent.click(undo)
    expect(undoSpy).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('hides Undo at the foot after a few seconds', () => {
    vi.useFakeTimers()
    const inserted = makeBar({ phase: 'review', text: 'Words', canInsert: true })
    const view = renderBar(inserted, { force: true })
    fireEvent.click(screen.getByRole('button', { name: 'Insert into Paragraph 4' }))
    view.rerender(
      <DictationBarContext.Provider value={makeBar({ phase: 'idle', canUndo: true })}>
        <DictationReviewBar force />
      </DictationBarContext.Provider>,
    )
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(5100)
    })
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})
