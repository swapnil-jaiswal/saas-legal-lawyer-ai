// The phone and tablet layout of dictation (owner, 19 Dec 2026): below the laptop width the header's Dictate button
// gives way to a mic at the foot of the screen, Stop stands in the listening bar, and a press with no box chosen
// says what to do. matchMedia is stubbed per test; jsdom has none of its own (test-setup answers false).
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UiLangProvider } from '../../i18n/language'
import { DictationBarContext } from './dictationBar'
import type { DictationBar } from './dictationBar'
import { DictationReviewBar } from './DictationReviewBar'
import { DictationToolbar } from './DictationToolbar'
import { dictationBoxes } from './dictationBoxes'
import { readFootOffset } from './dictationScreen'

/** The mic's own live region: always there, filled only by a nudge. */
const micStatus = (): HTMLElement => document.querySelector('.dictation-mic [role="status"]') as HTMLElement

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
    document.body.dataset.draftFront = 'on'
    vi.useFakeTimers()
  })
  afterEach(() => {
    window.matchMedia = before
    vi.useRealTimers()
    delete document.body.dataset.dictationMic
    delete document.body.dataset.draftFront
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
    // The live region is there, empty, before the nudge (screen readers miss regions that arrive with their text).
    expect(micStatus()).toHaveTextContent('')
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(bar.start).not.toHaveBeenCalled()
    expect(micStatus()).toHaveTextContent('Tap a box in the draft first, then tap Dictate.')
    // The visible bubble is not read a second time.
    expect(document.querySelector('.dictation-mic__nudge')).toHaveAttribute('aria-hidden', 'true')
    act(() => {
      vi.advanceTimersByTime(4100)
    })
    expect(micStatus()).toHaveTextContent('')
    expect(document.querySelector('.dictation-mic__nudge')).toBeNull()
    view.unmount()
  })

  it('says plainly that Dictate does not write in a focused box it cannot use, and does not start', () => {
    stubScreen(true, true)
    const bar = makeBar({ target: null })
    const view = render(tree(bar))
    const other = document.createElement('input')
    other.type = 'text'
    document.body.appendChild(other)
    other.focus()
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(bar.start).not.toHaveBeenCalled()
    expect(micStatus()).toHaveTextContent('Dictate does not write in this box. Use it in a box for words, such as Bare facts.')
    other.remove()
    view.unmount()
  })

  it('does not start into an earlier box while the focus is in a field Dictate does not write in', () => {
    stubScreen(true, true)
    const bar = makeBar()
    const view = render(tree(bar))
    const other = document.createElement('input')
    other.type = 'text'
    document.body.appendChild(other)
    other.focus()
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(bar.start).not.toHaveBeenCalled()
    expect(micStatus()).toHaveTextContent('Dictate does not write in this box.')
    dictationBoxes.add(other)
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(bar.start).toHaveBeenCalledTimes(1)
    other.remove()
    view.unmount()
  })

  it('stands Undo insert beside the mic for a few seconds after an Insert, and it calls the provider undo', () => {
    stubScreen(true, true)
    const undo = vi.fn()
    const view = render(tree(makeBar({ canUndo: false, undo })))
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()
    view.rerender(tree(makeBar({ canUndo: true, undoSerial: 1, undo })))
    fireEvent.click(document.querySelector('.dictation-mic__undo')!)
    expect(undo).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()

    view.rerender(tree(makeBar({ canUndo: true, undoSerial: 2, undo })))
    expect(document.querySelector('.dictation-mic__undo')!).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(5100)
    })
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()
    // AJ M1: a second Insert in a row keeps canUndo true; the new record still brings Undo back.
    view.rerender(tree(makeBar({ canUndo: true, undoSerial: 3, undo })))
    expect(document.querySelector('.dictation-mic__undo')).not.toBeNull()
    view.unmount()
  })

  it('names the foot Undo for the box it undoes, so a phone has no two controls with the same name', () => {
    stubScreen(true, true)
    render(tree(makeBar({ canUndo: true, undoSerial: 1, undoLabel: 'Paragraph 4' })))
    const foot = document.querySelector('.dictation-mic__undo')!
    expect(foot).toHaveAccessibleName('Undo insert into Paragraph 4')
    // Visible text stays short; the header keeps the plain name and is the only control with it.
    expect(foot).toHaveTextContent('Undo insert')
    expect(screen.getAllByRole('button', { name: 'Undo insert' })).toHaveLength(1)
  })

  it('moves focus to the mic when the foot Undo goes away while it has keyboard focus', () => {
    stubScreen(true, true)
    const undo = vi.fn()
    const view = render(tree(makeBar({ canUndo: true, undoSerial: 1, undo })))
    const foot = document.querySelector('.dictation-mic__undo') as HTMLButtonElement
    foot.focus()
    expect(foot).toHaveFocus()
    act(() => {
      vi.advanceTimersByTime(5100)
    })
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveFocus()

    // A keyboard press (click while focused) hands focus to the mic too, never to <body>.
    view.rerender(tree(makeBar({ canUndo: true, undoSerial: 2, undo })))
    const again = document.querySelector('.dictation-mic__undo') as HTMLButtonElement
    again.focus()
    fireEvent.click(again)
    expect(undo).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveFocus()
    view.unmount()
  })

  it('draws no foot Undo when the undo record box is no longer on the page', () => {
    stubScreen(true, true)
    render(tree(makeBar({ canUndo: true, undoSerial: 1, undoLabel: 'Paragraph 4', undoBoxConnected: false })))
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()
  })

  it('says it in Hindi', () => {
    stubScreen(true, true)
    render(tree(makeBar({ target: null }), 'hi'))
    fireEvent.click(screen.getByRole('button', { name: 'बोलकर लिखें' }))
    expect(micStatus()).toHaveTextContent('पहले ड्राफ़्ट के किसी बॉक्स पर टैप करें, फिर “बोलकर लिखें” पर टैप करें।')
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

  it('on a laptop the header Dictate refuses to start into an earlier box while focus is in a field it cannot write in', () => {
    stubScreen(false, false)
    const bar = makeBar()
    const view = render(tree(bar))
    const other = document.createElement('input')
    other.type = 'text'
    view.container.appendChild(other)
    other.focus()
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(bar.start).not.toHaveBeenCalled()
    expect(document.querySelector('.dictation-toolbar [role="status"]')).toHaveTextContent(
      'Dictate does not write in this box.',
    )
    expect(document.querySelector('.dictation-toolbar__target--nudge')).not.toBeNull()
    // The fixed shortcut says the same and starts nothing.
    fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
    expect(bar.start).not.toHaveBeenCalled()
    // A field Dictate can write in starts as usual.
    dictationBoxes.add(other)
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(bar.start).toHaveBeenCalledTimes(1)
    other.remove()
    view.unmount()
  })

  it('on a laptop the shortcut with no box chosen nudges too, and starts nothing', () => {
    stubScreen(false, false)
    const bar = makeBar({ target: null })
    render(tree(bar))
    fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
    expect(bar.start).not.toHaveBeenCalled()
    expect(screen.getByText('Click in a box in the draft first, then press Dictate.')).toBeInTheDocument()
  })

  it('on a wide touch screen Stop stands in the bar while listening, and Dictate again in review', () => {
    stubScreen(false, true)
    const view = render(tree(makeBar({ phase: 'listening' })))
    const stops = screen.getAllByRole('button', { name: 'Stop' })
    expect(stops).toHaveLength(1)
    expect(stops[0]).toHaveClass('dictation-bar__stop')
    view.rerender(tree(makeBar({ phase: 'review', text: 'Words' })))
    const again = within(screen.getByRole('region', { name: 'Dictate' })).getByRole('button', { name: 'Dictate more' })
    expect(again).toHaveClass('dictation-bar__dictate')
  })

  it('puts the mic at the foot of a wide touch screen too (an iPad on its side)', () => {
    stubScreen(false, true)
    const bar = makeBar()
    render(tree(bar))
    const buttons = screen.getAllByRole('button', { name: 'Dictate' })
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toHaveClass('dictation-mic__button')
    fireEvent.click(buttons[0]!)
    expect(bar.start).toHaveBeenCalledTimes(1)
  })

  it('names the chosen box as the mic\'s description', () => {
    stubScreen(true, true)
    render(tree(makeBar()))
    const mic = screen.getByRole('button', { name: 'Dictate' })
    expect(mic).toHaveAccessibleDescription('Dictate into Paragraph 4')
  })

  it('offers Dictate again in the bar once the words are back, so a phone can say more before Insert', () => {
    stubScreen(true, true)
    const bar = makeBar({ phase: 'review', text: 'Words', canInsert: true })
    render(tree(bar))
    // In a browser the foot mic is hidden while the bar is open (CSS); jsdom keeps it, so look inside the bar.
    const again = within(screen.getByRole('region', { name: 'Dictate' })).getByRole('button', { name: 'Dictate more' })
    expect(again).toHaveClass('dictation-bar__dictate')
    expect(fireEvent.mouseDown(again)).toBe(false)
    fireEvent.click(again)
    expect(bar.start).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Insert into Paragraph 4' })).toBeEnabled()
  })

  it.each([
    ['phone', true],
    ['wide touch tablet', false],
  ])('moves focus to the foot mic when Stop cancels a pending request on a %s', (_name, narrow) => {
    stubScreen(narrow, true)
    const view = render(tree(makeBar({ phase: 'listening', micStarting: true })))
    const stop = screen.getByRole('button', { name: 'Stop' })
    stop.focus()
    fireEvent.click(stop)
    view.rerender(tree(makeBar({ phase: 'idle' })))
    const mic = screen.getByRole('button', { name: 'Dictate' })
    expect(mic).toHaveClass('dictation-mic__button')
    expect(document.activeElement).toBe(mic)
  })

  it('keeps the caret where it is when Stop is pressed, and moves focus from the mic to Stop and on to the box', () => {
    stubScreen(true, true)
    const idle = makeBar()
    const view = render(tree(idle))
    screen.getByRole('button', { name: 'Dictate' }).focus()
    view.rerender(tree(makeBar({ phase: 'listening' })))
    const stop = screen.getByRole('button', { name: 'Stop' })
    expect(stop).toHaveFocus()
    expect(fireEvent.mouseDown(stop)).toBe(false)
    fireEvent.click(stop)
    view.rerender(tree(makeBar({ phase: 'review', text: 'Words' })))
    expect(screen.getByRole('textbox', { name: 'Dictated text to check' })).toHaveFocus()
  })
})

describe('the foot mic while the draft is in front', () => {
  let before: typeof window.matchMedia
  beforeEach(() => {
    before = window.matchMedia
    stubScreen(true, true)
  })
  afterEach(() => {
    window.matchMedia = before
    delete document.body.dataset.draftFront
    delete document.body.dataset.dictationMic
  })

  it('keeps the mic when the page sets no draft mark at all', () => {
    delete document.body.dataset.draftFront
    render(tree(makeBar()))
    expect(document.querySelector('.dictation-mic__button')).not.toBeNull()
  })

  it('draws nothing while the draft is folded, and follows the body attribute', async () => {
    document.body.dataset.draftFront = 'off'
    const bar = makeBar()
    render(tree(bar))
    expect(screen.queryByRole('button', { name: 'Dictate' })).toBeNull()
    expect(document.querySelector('.dictation-mic')).toBeNull()
    expect(document.body.dataset.dictationMic).toBeUndefined()
    act(() => {
      document.body.dataset.draftFront = 'on'
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(document.querySelector('.dictation-mic__button')).not.toBeNull()
    expect(document.body.dataset.dictationMic).toBe('on')
    act(() => {
      document.body.dataset.draftFront = 'off'
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(document.querySelector('.dictation-mic')).toBeNull()
    expect(document.body.dataset.dictationMic).toBeUndefined()
  })
})

describe('focus from the bar\'s Dictate', () => {
  let before: typeof window.matchMedia
  beforeEach(() => {
    before = window.matchMedia
  })
  afterEach(() => {
    window.matchMedia = before
  })

  it('moves to Stop when the bar\'s Dictate is pressed from the keyboard', () => {
    stubScreen(true, false)
    const view = render(tree(makeBar({ phase: 'review', text: 'Words' })))
    const again = within(screen.getByRole('region', { name: 'Dictate' })).getByRole('button', { name: 'Dictate more' })
    again.focus()
    fireEvent.click(again)
    view.rerender(tree(makeBar({ phase: 'listening', text: 'Words' })))
    expect(screen.getByRole('button', { name: 'Stop' })).toHaveFocus()
  })
})

describe('where the mic stands', () => {
  const realViewport = window.visualViewport
  const setViewport = (height: number, scale = 1): void => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height, offsetTop: 0, scale, addEventListener: () => undefined, removeEventListener: () => undefined },
    })
  }
  const addNav = (top: number, height: number): HTMLElement => {
    const nav = document.createElement('nav')
    nav.className = 'app-layout__nav'
    nav.getBoundingClientRect = () => ({ top, height, bottom: top + height, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    document.body.appendChild(nav)
    return nav
  }
  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    document.body.dataset.draftFront = 'on'
  })
  afterEach(() => {
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: realViewport })
    document.querySelectorAll('.app-layout__nav, .entry-steps__foot, .app-layout__main').forEach((n) => n.remove())
    delete document.body.dataset.dictationBar
    delete document.body.dataset.draftFront
    delete document.body.dataset.dictationMic
  })

  it('stands over a navigation stuck to the foot', () => {
    setViewport(844)
    addNav(788, 56)
    expect(readFootOffset()).toEqual({ px: 56, keyboard: false })
  })

  it('stands over the keyboard when it is open, and goes compact', () => {
    setViewport(500)
    addNav(788, 56)
    expect(readFootOffset()).toEqual({ px: 344, keyboard: true })
  })

  it('does not take a pinch-zoom for the keyboard', () => {
    setViewport(400, 2)
    addNav(788, 56)
    expect(readFootOffset()).toEqual({ px: 56, keyboard: false })
  })

  it('stands at the foot when the navigation is at the top (a tablet)', () => {
    setViewport(844)
    addNav(60, 56)
    expect(readFootOffset()).toEqual({ px: 0, keyboard: false })
  })

  it('stands over a draft\'s step footer stuck to the foot of a wide screen', () => {
    setViewport(844)
    addNav(60, 56)
    const foot = document.createElement('div')
    foot.className = 'entry-steps__foot'
    foot.style.position = 'sticky'
    foot.getBoundingClientRect = () => ({ top: 780, height: 64, bottom: 844, left: 0, right: 820, width: 820, x: 0, y: 780, toJSON: () => ({}) }) as DOMRect
    document.body.appendChild(foot)
    expect(readFootOffset()).toEqual({ px: 64, keyboard: false })
    // The same footer further down the page, not yet at the window's foot, does not lift the mic.
    foot.getBoundingClientRect = () => ({ top: 900, height: 64, bottom: 964, left: 0, right: 820, width: 820, x: 0, y: 900, toJSON: () => ({}) }) as DOMRect
    expect(readFootOffset()).toEqual({ px: 0, keyboard: false })
    // A footer in the page flow (a phone) does not count even where it reaches the foot.
    foot.style.position = 'static'
    foot.getBoundingClientRect = () => ({ top: 780, height: 64, bottom: 844, left: 0, right: 820, width: 820, x: 0, y: 780, toJSON: () => ({}) }) as DOMRect
    expect(readFootOffset()).toEqual({ px: 0, keyboard: false })
    foot.remove()
  })

  it('measures again when the page grows and a step footer starts sticking, with no scroll', async () => {
    setViewport(844)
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
    // jsdom's frames do not run here; a frame runs as soon as the test yields.
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      queueMicrotask(() => cb(0))
      return 1
    })
    const main = document.createElement('main')
    main.className = 'app-layout__main'
    document.body.appendChild(main)
    stubScreen(false, true)
    render(tree(makeBar()))
    const mic = document.querySelector('.dictation-mic') as HTMLElement
    expect(mic.style.bottom).toContain('12px')
    const foot = document.createElement('div')
    foot.className = 'entry-steps__foot'
    foot.style.position = 'sticky'
    foot.getBoundingClientRect = () => ({ top: 780, height: 64, bottom: 844, left: 0, right: 820, width: 820, x: 0, y: 780, toJSON: () => ({}) }) as DOMRect
    main.appendChild(foot)
    try {
      expect(readFootOffset(), 'the stuck footer is seen').toEqual({ px: 64, keyboard: false })
      const watcher = callbacks.find((c) => c.targets.includes(main))
      expect(watcher, 'the page column is watched').toBeDefined()
      await act(async () => {
        watcher!.cb()
        await new Promise((resolve) => setTimeout(resolve, 50))
      })
      expect(mic.style.bottom).toBe('76px')
    } finally {
      ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = RealRO
      vi.unstubAllGlobals()
    }
  })

  it('keeps its place while the listening bar hides the navigation', () => {
    setViewport(844)
    addNav(0, 0)
    document.body.dataset.dictationBar = 'open'
    expect(readFootOffset({ px: 56, keyboard: false })).toEqual({ px: 56, keyboard: false })
    delete document.body.dataset.dictationBar
    expect(readFootOffset({ px: 56, keyboard: false })).toEqual({ px: 0, keyboard: false })
  })
})
