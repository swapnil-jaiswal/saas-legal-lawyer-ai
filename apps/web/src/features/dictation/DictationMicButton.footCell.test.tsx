// DM-1: on a phone the mic sits in the centre cell of the foot bar (dictation-mic--cell), raised 12 px above its
// top edge. It keeps its accessible name, the word under it, Undo insert, and the compact side mic when the
// keyboard is open.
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

const tree = (bar: DictationBar) => (
  <UiLangProvider value="en">
    <DictationBarContext.Provider value={bar}>
      <DictationToolbar force />
      <DictationReviewBar force />
    </DictationBarContext.Provider>
  </UiLangProvider>
)

const originalMatchMedia = window.matchMedia
const stubScreen = (phone: boolean): void => {
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('max-width: 639.98px')
        ? phone
        : query.includes('max-width: 1023')
          ? true
          : false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia
}

const addNavAtFoot = (): void => {
  const nav = document.createElement('nav')
  nav.className = 'app-layout__nav'
  nav.getBoundingClientRect = () => ({ top: 787, height: 57, bottom: 844, left: 0, right: 390, width: 390, x: 0, y: 787, toJSON: () => ({}) }) as DOMRect
  document.body.appendChild(nav)
}

describe('the foot mic in the phone foot bar cell (DM-1)', () => {
  const realViewport = window.visualViewport
  beforeEach(() => {
    document.body.dataset.draftFront = 'on'
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height: 844, offsetTop: 0, scale: 1, addEventListener: () => undefined, removeEventListener: () => undefined },
    })
    vi.useFakeTimers()
  })
  afterEach(() => {
    window.matchMedia = originalMatchMedia
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: realViewport })
    document.querySelectorAll('.app-layout__nav').forEach((n) => n.remove())
    delete document.body.dataset.draftFront
    delete document.body.dataset.dictationMic
    vi.useRealTimers()
  })

  it('puts the mic in the cell with its word and keeps its accessible name', () => {
    stubScreen(true)
    addNavAtFoot()
    const bar = makeBar()
    render(tree(bar))
    const mic = screen.getByRole('button', { name: 'Dictate' })
    expect(mic).toHaveClass('dictation-mic__button')
    const holder = document.querySelector('.dictation-mic') as HTMLElement
    expect(holder).toHaveClass('dictation-mic--cell')
    expect(holder.style.bottom).toBe('')
    expect(mic.querySelector('.dictation-mic__label')).toHaveTextContent('Dictate')
    expect(screen.getAllByRole('button', { name: 'Dictate' })).toHaveLength(1)
    fireEvent.click(mic)
    expect(bar.start).toHaveBeenCalledTimes(1)
  })

  it('still shows Undo insert for a few seconds and calls the provider undo', () => {
    stubScreen(true)
    addNavAtFoot()
    const undo = vi.fn()
    const view = render(tree(makeBar({ canUndo: false, undo })))
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()
    view.rerender(tree(makeBar({ canUndo: true, undoSerial: 1, undo, undoLabel: 'Paragraph 4' })))
    const foot = document.querySelector('.dictation-mic__undo') as HTMLButtonElement
    expect(foot).toBeInTheDocument()
    expect(foot).toHaveAccessibleName('Undo insert into Paragraph 4')
    expect(foot).toHaveTextContent('Undo insert')
    fireEvent.click(foot)
    expect(undo).toHaveBeenCalledTimes(1)

    view.rerender(tree(makeBar({ canUndo: true, undoSerial: 2, undo, undoLabel: 'Paragraph 4' })))
    expect(document.querySelector('.dictation-mic__undo')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(5100)
    })
    expect(document.querySelector('.dictation-mic__undo')).toBeNull()
    view.unmount()
  })

  it('goes compact at the side while the keyboard is open, not into the cell', () => {
    stubScreen(true)
    addNavAtFoot()
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height: 500, offsetTop: 0, scale: 1, addEventListener: () => undefined, removeEventListener: () => undefined },
    })
    render(tree(makeBar()))
    const holder = document.querySelector('.dictation-mic') as HTMLElement
    expect(holder).toHaveClass('dictation-mic--compact')
    expect(holder).not.toHaveClass('dictation-mic--cell')
    expect(holder.style.bottom).toBe('356px')
  })

  it('keeps the floating mic on a tablet width, not the cell', () => {
    stubScreen(false)
    addNavAtFoot()
    render(tree(makeBar()))
    const holder = document.querySelector('.dictation-mic') as HTMLElement
    expect(holder).not.toHaveClass('dictation-mic--cell')
    expect(holder.style.bottom).toBe('69px')
  })
})
