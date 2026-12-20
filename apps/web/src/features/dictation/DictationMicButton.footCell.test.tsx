// DM-1/DM-2: on a phone the mic sits in the centre cell of the foot bar (dictation-mic--cell), raised 12 px above
// the bar's measured top edge and portalled into the nav slot so focus order and the navigation landmark match the
// screen. Its word is at the phone type floor in the slot's flow. It keeps its accessible name, the word under it,
// Undo insert (which hides the nudge), and the compact side mic when the keyboard is open.
import fs from 'node:fs'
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

const rect = (top: number, height: number, bottom: number): DOMRect =>
  ({ top, height, bottom, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => ({}) }) as DOMRect

const addNavAtFoot = (height = 57, withSlot = false): HTMLElement => {
  const nav = document.createElement('nav')
  nav.className = 'app-layout__nav'
  const top = 844 - height
  nav.getBoundingClientRect = () => rect(top, height, 844)
  if (withSlot) {
    for (const label of ['Due', 'Drafts']) {
      const button = document.createElement('button')
      button.textContent = label
      nav.appendChild(button)
    }
    const slot = document.createElement('span')
    slot.className = 'app-layout__nav-slot'
    slot.setAttribute('data-dictate-cell', 'true')
    nav.appendChild(slot)
    for (const label of ['Backup', 'Settings']) {
      const button = document.createElement('button')
      button.textContent = label
      nav.appendChild(button)
    }
  }
  document.body.appendChild(nav)
  return nav
}

const css = fs.readFileSync(`${process.cwd()}/apps/web/src/features/dictation/dictationBar.css`, 'utf8')
const ruleOf = (selector: string): string => {
  const start = css.lastIndexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

describe('the foot mic in the phone foot bar cell (DM-1/DM-2)', () => {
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
    delete document.body.dataset.dictateCell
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
    // DM-2: the circle's top stands 12 px above the bar's top: bottom = foot.px - 44 = 57 - 44.
    expect(holder.style.bottom).toBe('13px')
    expect(mic.querySelector('.dictation-mic__label')).toHaveTextContent('Dictate')
    expect(screen.getAllByRole('button', { name: 'Dictate' })).toHaveLength(1)
    fireEvent.click(mic)
    expect(bar.start).toHaveBeenCalledTimes(1)
  })

  it('portals the mic into the navigation slot between Drafts and Backup, with the visible cell word in flow', () => {
    stubScreen(true)
    const nav = addNavAtFoot(57, true)
    render(tree(makeBar()))
    const slot = nav.querySelector('.app-layout__nav-slot') as HTMLElement
    const mic = screen.getByRole('button', { name: 'Dictate' })
    expect(slot.contains(mic)).toBe(true)
    expect(slot.contains(document.querySelector('.dictation-mic'))).toBe(true)
    // The visible word stands in the slot's flow (not absolutely positioned under the circle) and is hidden from
    // screen readers because the button already carries the name.
    const word = slot.querySelector('.dictation-mic__cell-word') as HTMLElement
    expect(word).toHaveTextContent('Dictate')
    expect(word).toHaveAttribute('aria-hidden', 'true')
    expect(Array.from(nav.querySelectorAll('button')).map((button) => button.textContent)).toEqual([
      'Due', 'Drafts', 'Dictate', 'Backup', 'Settings',
    ])
    // The slot is not aria-hidden: the navigation landmark announces the Dictate button.
    expect(slot.getAttribute('aria-hidden')).toBeNull()
  })

  it('keeps the 12 px raise with a taller bar measured from foot.px (large text)', () => {
    stubScreen(true)
    addNavAtFoot(90, true)
    render(tree(makeBar()))
    const holder = document.querySelector('.dictation-mic') as HTMLElement
    // bottom = 90 - 44 = 46 px: the circle's top is nav.top - 12 = 754 - 12 = 742 = 844 - (46 + 56).
    expect(holder.style.bottom).toBe('46px')
    expect(844 - (Number.parseInt(holder.style.bottom, 10) + 56)).toBe(844 - 90 - 12)
  })

  it('gives the cell word the phone type floor, nav-word weight and colour, and lets it wrap', () => {
    const word = ruleOf('.dictation-mic__cell-word')
    expect(word).toMatch(/font-size:\s*var\(--small-text,\s*13px\);/)
    expect(word).toMatch(/line-height:\s*1\.4;/)
    expect(word).toMatch(/font-weight:\s*400;/)
    expect(word).toMatch(/color:\s*var\(--ink-soft\);/)
    expect(word).toMatch(/overflow-wrap:\s*anywhere;/)
    expect(word).not.toMatch(/white-space:\s*nowrap/)
    // The old 11 px label rule is gone.
    expect(css).not.toMatch(/font-size:\s*0\.6875rem/)
  })

  it('gives the nudge its full sentence width (max-content), not a one-word column', () => {
    const nudge = ruleOf('.dictation-mic--cell .dictation-mic__nudge')
    expect(nudge).toMatch(/width:\s*max-content;/)
    // The base max-width still caps it.
    expect(css).toMatch(/\.dictation-mic__nudge\s*\{[^}]*max-width:\s*min\(320px,\s*calc\(100vw - 32px\)\);/)
  })

  it('hides the nudge while Undo insert is shown, keeping the live region text', () => {
    stubScreen(true)
    addNavAtFoot(57, true)
    const bar = makeBar({ target: null, canUndo: true, undoSerial: 1, undoLabel: 'Paragraph 4' })
    render(tree(bar))
    expect(document.querySelector('.dictation-mic__undo')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(document.querySelector('.dictation-mic__nudge')).toBeNull()
    expect(document.querySelector('.dictation-mic [role="status"]')).not.toHaveTextContent('')
  })

  it('marks the body only while the mic is in the cell', () => {
    stubScreen(true)
    addNavAtFoot(57, true)
    const view = render(tree(makeBar()))
    expect(document.body.dataset.dictateCell).toBe('on')
    view.rerender(tree(makeBar({ target: { boxKey: 'para-4', label: 'Paragraph 4', visible: true }, canUndo: false })))
    // Keyboard open: cell off, mark gone.
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height: 500, offsetTop: 0, scale: 1, addEventListener: () => undefined, removeEventListener: () => undefined },
    })
    act(() => {
      window.dispatchEvent(new Event('resize'))
      vi.advanceTimersByTime(20)
    })
    expect(document.querySelector('.dictation-mic')).toHaveClass('dictation-mic--compact')
    expect(document.body.dataset.dictateCell).toBeUndefined()
  })

  it('still shows Undo insert for a few seconds and calls the provider undo', () => {
    stubScreen(true)
    addNavAtFoot(57, true)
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
