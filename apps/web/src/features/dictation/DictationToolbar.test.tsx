// Tests for the draft header: one Dictate button, the target line, the minutes line, the fixed shortcut and the
// document shortcut. Every test gives its own mocked DictationBarContext value; nothing here touches speech.
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UiLangProvider } from '../../i18n/language'
import {
  DICTATION_BAR_ON,
  DICTATION_SHORTCUT_LABEL,
  DictationBarContext,
} from './dictationBar'
import type { DictationBar, DictationBarPhase } from './dictationBar'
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

const renderToolbar = (bar: DictationBar | null, props: { force?: boolean } = {}) =>
  render(
    <DictationBarContext.Provider value={bar}>
      <DictationToolbar {...props} />
    </DictationBarContext.Provider>,
  )

describe('DictationToolbar', () => {
  it('renders nothing without a provider or when disabled, and with the switch on renders without force', () => {
    const empty = render(
      <DictationBarContext.Provider value={null}>
        <DictationToolbar force />
      </DictationBarContext.Provider>,
    )
    expect(empty.container.firstChild).toBeNull()
    empty.unmount()

    const disabled = renderToolbar(makeBar({ enabled: false }), { force: true })
    expect(disabled.container.firstChild).toBeNull()
    disabled.unmount()

    // The single Dictate bar is switched on (DICTATION_BAR_ON true), so the header button renders without force.
    expect(DICTATION_BAR_ON).toBe(true)
    const live = renderToolbar(makeBar())
    expect(live.container.firstChild).not.toBeNull()
    live.unmount()

    const forced = renderToolbar(makeBar(), { force: true })
    expect(forced.container.firstChild).not.toBeNull()
  })

  it('shows Dictate, the target line, the minutes line, the shortcut label and aria-keyshortcuts', () => {
    const bar = makeBar()
    renderToolbar(bar, { force: true })
    const button = screen.getByRole('button', { name: 'Dictate' })
    expect(button).toHaveAttribute('aria-keyshortcuts', 'Control+Shift+Y')
    expect(screen.getByText('Dictate into Paragraph 4')).toBeInTheDocument()
    expect(screen.getByText('Dictation: 10 min left today')).toBeInTheDocument()
    expect(screen.getByText(DICTATION_SHORTCUT_LABEL.other)).toBeInTheDocument()
    expect(screen.queryByText('Stop')).not.toBeInTheDocument()
  })

  it('truncates a long label in the header and keeps the full label in title and aria-label', () => {
    const label = 'Paragraph 4 of the application under Section 151 of the Code'
    renderToolbar(makeBar({ target: { boxKey: 'p4', label, visible: true } }), { force: true })
    const line = screen.getByText(`Dictate into ${label}`)
    expect(line).toHaveAttribute('title', `Dictate into ${label}`)
    expect(line).toHaveAttribute('aria-label', `Dictate into ${label}`)
  })

  it('falls back to this box when the target label is empty', () => {
    // DS L5: an empty label must not leave "Dictate into " or "Show " with nothing after it.
    const shown = renderToolbar(makeBar({ target: { boxKey: 'p4', label: '', visible: true } }), { force: true })
    expect(screen.getByText('Dictate into this box')).toBeInTheDocument()
    shown.unmount()

    const hidden = renderToolbar(makeBar({ target: { boxKey: 'p4', label: '', visible: false } }), { force: true })
    expect(screen.getByRole('button', { name: 'Show this box' })).toBeInTheDocument()
    hidden.unmount()

    render(
      <UiLangProvider value="hi">
        <DictationBarContext.Provider value={makeBar({ target: { boxKey: 'p4', label: '', visible: true } })}>
          <DictationToolbar force />
        </DictationBarContext.Provider>
      </UiLangProvider>,
    )
    expect(screen.getByText('इस बॉक्स में बोलकर लिखें')).toBeInTheDocument()
  })

  it('says where to click when there is no target', () => {
    renderToolbar(makeBar({ target: null }), { force: true })
    expect(screen.getByText('Click where you want the words to go.')).toBeInTheDocument()
    expect(screen.queryByText(/Dictate into/)).not.toBeInTheDocument()
  })

  it('offers Show {label} as a button when the target is hidden', () => {
    const bar = makeBar({ target: { boxKey: 'p4', label: 'Paragraph 4', visible: false } })
    renderToolbar(bar, { force: true })
    const show = screen.getByRole('button', { name: 'Show Paragraph 4' })
    expect(show).toHaveAttribute('title', 'Show Paragraph 4')
    fireEvent.click(show)
    expect(bar.showTarget).toHaveBeenCalledTimes(1)
  })

  it('shows Undo insert beside the target line while canUndo is true and calls undo', () => {
    const bar = makeBar({ canUndo: true })
    const view = renderToolbar(bar, { force: true })
    const undo = screen.getByRole('button', { name: 'Undo insert' })
    // Keeps focus and the caret in the advocate's box, like the Dictate button.
    const down = createEvent.mouseDown(undo)
    fireEvent(undo, down)
    expect(down.defaultPrevented).toBe(true)
    fireEvent.click(undo)
    expect(bar.undo).toHaveBeenCalledTimes(1)
    view.unmount()

    // Without an insert to undo the toolbar has no Undo insert; DS L8 removed the bar's duplicate.
    renderToolbar(makeBar({ canUndo: false }), { force: true })
    expect(screen.queryByRole('button', { name: 'Undo insert' })).not.toBeInTheDocument()
  })

  it('keeps focus in the box on mousedown, calls start when idle and stop while listening', () => {
    const idle = makeBar()
    const view = renderToolbar(idle, { force: true })
    const dictate = screen.getByRole('button', { name: 'Dictate' })
    const down = createEvent.mouseDown(dictate)
    fireEvent(dictate, down)
    expect(down.defaultPrevented).toBe(true)
    fireEvent.click(dictate)
    expect(idle.start).toHaveBeenCalledTimes(1)
    expect(idle.stop).not.toHaveBeenCalled()
    view.unmount()

    const listening = makeBar({ phase: 'listening' })
    renderToolbar(listening, { force: true })
    const stop = screen.getByRole('button', { name: 'Stop' })
    expect(stop).toHaveAttribute('aria-pressed', 'true')
    const stopDown = createEvent.mouseDown(stop)
    fireEvent(stop, stopDown)
    expect(stopDown.defaultPrevented).toBe(true)
    fireEvent.click(stop)
    expect(listening.stop).toHaveBeenCalledTimes(1)
  })

  it('starts and stops from Ctrl+Shift+Y and Cmd+Shift+Y, never from Escape', () => {
    const idle = makeBar()
    const view = renderToolbar(idle, { force: true })
    fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
    expect(idle.start).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Y', metaKey: true, shiftKey: true })
    expect(idle.start).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(document, { key: 'y', ctrlKey: true })
    fireEvent.keyDown(document, { key: 'y', shiftKey: true })
    fireEvent.keyDown(document, { key: 'y' })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(idle.start).toHaveBeenCalledTimes(2)
    expect(idle.stop).not.toHaveBeenCalled()
    view.unmount()

    const listening = makeBar({ phase: 'listening' })
    renderToolbar(listening, { force: true })
    fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
    expect(listening.stop).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(listening.stop).toHaveBeenCalledTimes(1)
  })

  it('does not react to the shortcut while it renders nothing', () => {
    const bar = makeBar({ enabled: false })
    renderToolbar(bar)
    fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
    expect(bar.start).not.toHaveBeenCalled()
  })

  it('says one minute in the singular and under a minute in words', () => {
    const one = renderToolbar(makeBar({ secondsLeftToday: 60 }), { force: true })
    expect(screen.getByText('Dictation: 1 min left today')).toBeInTheDocument()
    one.unmount()
    const under = renderToolbar(makeBar({ secondsLeftToday: 59 }), { force: true })
    const line = screen.getByText('Dictation: less than a minute left today')
    expect(line.textContent).not.toMatch(/\d/)
    under.unmount()
  })

  it('speaks Hindi through the interface language', () => {
    render(
      <UiLangProvider value="hi">
        <DictationBarContext.Provider value={makeBar()}>
          <DictationToolbar force />
        </DictationBarContext.Provider>
      </UiLangProvider>,
    )
    expect(screen.getByRole('button', { name: 'बोलकर लिखें' })).toBeInTheDocument()
    expect(screen.getByText('Paragraph 4 में बोलकर लिखें')).toBeInTheDocument()
    expect(screen.getByText('बोलकर लिखना: आज 10 मिनट शेष')).toBeInTheDocument()
  })

  it('shows Stop with Hindi words while listening and shows no target text with no target in Hindi', () => {
    const view = render(
      <UiLangProvider value="hi">
        <DictationBarContext.Provider value={makeBar({ phase: 'listening' as DictationBarPhase })}>
          <DictationToolbar force />
        </DictationBarContext.Provider>
      </UiLangProvider>,
    )
    expect(screen.getByRole('button', { name: 'रोकें' })).toBeInTheDocument()
    view.unmount()
    render(
      <UiLangProvider value="hi">
        <DictationBarContext.Provider value={makeBar({ target: null })}>
          <DictationToolbar force />
        </DictationBarContext.Provider>
      </UiLangProvider>,
    )
    expect(screen.getByText('जहाँ आप शब्द रखना चाहते हैं, वहाँ क्लिक करें।')).toBeInTheDocument()
  })

  it('keeps the target line while switched off, hides Dictate and the shortcut and shows the switched-off line', () => {
    // R3 NEW-1 + OP M3: with enabled false in review, only the target line, Undo and the notice remain.
    const bar = makeBar({ enabled: false, phase: 'review', canInsert: true, canUndo: true })
    renderToolbar(bar, { force: true })
    expect(screen.getByText('Dictate into Paragraph 4')).toBeInTheDocument()
    expect(screen.getByText('Dictation is switched off.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dictate' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
    expect(screen.queryByText(DICTATION_SHORTCUT_LABEL.other)).not.toBeInTheDocument()
    // Undo insert is local, so it stays offered.
    fireEvent.click(screen.getByRole('button', { name: 'Undo insert' }))
    expect(bar.undo).toHaveBeenCalledTimes(1)
    // The fixed shortcut does nothing while dictation is off.
    fireEvent.keyDown(document, { key: 'y', ctrlKey: true, shiftKey: true })
    expect(bar.start).not.toHaveBeenCalled()
    expect(bar.stop).not.toHaveBeenCalled()
  })

  it('speaks the switched-off line in Hindi', () => {
    render(
      <UiLangProvider value="hi">
        <DictationBarContext.Provider value={makeBar({ enabled: false, phase: 'review' })}>
          <DictationToolbar force />
        </DictationBarContext.Provider>
      </UiLangProvider>,
    )
    expect(screen.getByText('बोलकर लिखना बंद है।')).toBeInTheDocument()
    expect(screen.getByText('Paragraph 4 में बोलकर लिखें')).toBeInTheDocument()
  })
})
