// The phone and tablet layout of dictation (owner, 19 Dec 2026): below the laptop width the header's Dictate button
// gives way to a mic at the foot of the screen, Stop stands in the listening bar, and a press with no box chosen
// says what to do. matchMedia is stubbed per test; jsdom has none of its own (test-setup answers false).
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UiLangProvider } from '../../i18n/language'
import { DictationBarContext } from './dictationBar'
import type { DictationBar } from './dictationBar'
import { DictationReviewBar } from './DictationReviewBar'
import { DictationToolbar } from './DictationToolbar'

const makeBar = (overrides: Partial<DictationBar> = {}): DictationBar => ({
  enabled: true,
  phase: 'idle',
  target: { boxKey: 'para-4', label: 'Paragraph 4', visible: true },
  elapsedMs: 0,
  level: 0,
  secondsLeftToday: 600,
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

const tree = (bar: DictationBar, lang: 'en' | 'hi' = 'en') => (
  <UiLangProvider value={lang}>
    <DictationBarContext.Provider value={bar}>
      <DictationToolbar force />
      <DictationReviewBar force />
    </DictationBarContext.Provider>
  </UiLangProvider>
)

const stubScreen = (narrow: boolean, touch: boolean): void => {
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('max-width: 1023') ? narrow : query.includes('pointer: coarse') ? touch : false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia
}

describe('dictation below the laptop width', () => {
  let before: typeof window.matchMedia
  beforeEach(() => {
    before = window.matchMedia
    vi.useFakeTimers()
  })
  afterEach(() => {
    window.matchMedia = before
    vi.useRealTimers()
    delete document.body.dataset.dictationMic
  })

  it('puts the mic at the foot of the screen in place of the header button, and a tap starts', () => {
    stubScreen(true, true)
    const bar = makeBar()
    const view = render(tree(bar))
    const buttons = screen.getAllByRole('button', { name: 'Dictate' })
    expect(buttons).toHaveLength(1)
    const mic = buttons[0]!
    expect(mic).toHaveClass('dictation-mic__button')
    // Drawn into <body>, outside the toolbar, so it stays at the foot of the screen as the page scrolls.
    expect(view.container.contains(mic)).toBe(false)
    expect(document.body.dataset.dictationMic).toBe('on')
    expect(fireEvent.mouseDown(mic)).toBe(false)
    fireEvent.click(mic)
    expect(bar.start).toHaveBeenCalledTimes(1)
    view.unmount()
    expect(document.body.dataset.dictationMic).toBeUndefined()
  })

  it('says to tap a box first when none is chosen, and does not start', () => {
    stubScreen(true, true)
    const bar = makeBar({ target: null })
    const view = render(tree(bar))
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(bar.start).not.toHaveBeenCalled()
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('Tap a box in the draft first, then tap the mic.')
    act(() => {
      vi.advanceTimersByTime(4100)
    })
    expect(screen.queryByText('Tap a box in the draft first, then tap the mic.')).toBeNull()
    view.unmount()
  })

  it('says it in Hindi', () => {
    stubScreen(true, true)
    render(tree(makeBar({ target: null }), 'hi'))
    fireEvent.click(screen.getByRole('button', { name: 'बोलकर लिखें' }))
    expect(screen.getByText('पहले ड्राफ़्ट के किसी बॉक्स पर टैप करें, फिर माइक पर टैप करें।')).toBeInTheDocument()
  })

  it('stands Stop in the listening bar where the mic was, and hides the mic and the header Stop', () => {
    stubScreen(true, true)
    const bar = makeBar({ phase: 'listening', elapsedMs: 3000 })
    render(tree(bar))
    const stops = screen.getAllByRole('button', { name: 'Stop' })
    expect(stops).toHaveLength(1)
    expect(stops[0]).toHaveClass('dictation-bar__stop')
    // Insert and Discard wait for the words; while listening only Stop is offered here.
    expect(screen.queryByRole('button', { name: /Insert/ })).toBeNull()
    fireEvent.click(stops[0]!)
    expect(bar.stop).toHaveBeenCalledTimes(1)
  })

  it('keeps the laptop layout at laptop width: header Dictate, no foot mic, Insert in the bar', () => {
    stubScreen(false, false)
    const bar = makeBar({ phase: 'review', text: 'Words', canInsert: true })
    render(tree(bar))
    expect(document.querySelector('.dictation-mic')).toBeNull()
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveClass('dictation-toolbar__button--dictate')
    expect(screen.getByRole('button', { name: 'Insert into Paragraph 4' })).toBeEnabled()
  })

  it('on a laptop a press with no box chosen highlights the hint and says why', () => {
    stubScreen(false, false)
    const bar = makeBar({ target: null })
    render(tree(bar))
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(bar.start).not.toHaveBeenCalled()
    expect(document.querySelector('.dictation-toolbar__target--nudge')).not.toBeNull()
    expect(screen.getByText('Click in a box in the draft first, then press Dictate.')).toBeInTheDocument()
  })
})
