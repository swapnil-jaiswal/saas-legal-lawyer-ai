// The second button under a blocked Download: it shows what stops the file, moves the focus to the first stop and
// says it aloud. The Download button itself stays exactly as it was, and the new button is absent when nothing stops.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { DownloadAction, ExportChecks } from './ExportChecks'

const STOP_IDS: readonly ExportGateItemId[] = ['annexures', 'party_role_missing', 'verification_numbers']
const gateText = (id: ExportGateItemId): string => `Invented stop for ${id}.`
const stopItem = (id: ExportGateItemId): ExportGateItem => ({ id, status: 'block', detail: [] })
const gateOf = (count: number): ExportGate => ({
  canExport: count === 0,
  items: STOP_IDS.slice(0, count).map(stopItem),
  blockedBy: [],
})
const normalized = (text: string | null): string => (text ?? '').replace(/\s+/g, ' ').trim()

const view = (canExport: boolean, busy: boolean, stops: number) => (
  <div role="tabpanel">
    {stops > 0 ? <ExportChecks gate={gateOf(stops)} gateText={gateText} /> : null}
    <DownloadAction canExport={canExport} busy={busy} onExport={() => undefined} />
  </div>
)

describe('the button that shows what stops the download', () => {
  const rows = [false, true].flatMap((canExport) =>
    [false, true].flatMap((busy) => [0, 1, 3].map((stops) => ({ canExport, busy, stops }))))

  for (const { canExport, busy, stops } of rows) {
    const shown = !canExport && !busy && stops > 0
    it(`canExport ${String(canExport)}, busy ${String(busy)}, stops ${stops}: button ${shown ? 'present' : 'absent'}`, () => {
      render(view(canExport, busy, stops))
      const button = screen.queryByRole('button', { name: 'Show what stops the download' })
      if (shown) expect(button).toBeInTheDocument()
      else expect(button).toBeNull()
      // The Download button keeps its words and its off state.
      const download = screen.getByRole('button', { name: 'Download Word file' })
      expect(download).toHaveProperty('disabled', !canExport || busy)
    })
  }

  it('marks each blocking stop item in the list ExportChecks draws', () => {
    render(view(false, false, 3))
    const stops = document.querySelectorAll('[data-export-stop]')
    expect(stops.length).toBeGreaterThanOrEqual(3)
    const first = screen.getByRole('list', { name: 'To fix before Download' }).querySelector('[data-export-stop]')
    expect(first).not.toBeNull()
  })

  it('a press scrolls the first stop into the centre, focuses it and says it in a polite live region', async () => {
    const scroll = vi.fn()
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = scroll
    try {
      const user = userEvent.setup()
      render(view(false, false, 3))
      const button = screen.getByRole('button', { name: 'Show what stops the download' })
      await user.click(button)
      const first = document.querySelector('[data-export-stop]') as HTMLElement
      expect(first).not.toBeNull()
      expect(document.activeElement).toBe(first)
      expect(first.getAttribute('tabindex')).toBe('-1')
      expect(scroll).toHaveBeenCalledWith({ block: 'center' })
      const live = document.querySelector('[aria-live="polite"]') as HTMLElement
      expect(live).not.toBeNull()
      expect(normalized(live.textContent)).toBe(`First stop: ${normalized(first.textContent)}`)
    } finally {
      HTMLElement.prototype.scrollIntoView = original
    }
  })

  it('works from the keyboard with Enter and with Space', async () => {
    const user = userEvent.setup()
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = vi.fn()
    try {
      render(view(false, false, 1))
      const button = screen.getByRole('button', { name: 'Show what stops the download' })
      button.focus()
      await user.keyboard('{Enter}')
      expect(document.activeElement).toBe(document.querySelector('[data-export-stop]'))
      ;(document.activeElement as HTMLElement | null)?.blur()
      const again = screen.getByRole('button', { name: 'Show what stops the download' })
      again.focus()
      await user.keyboard(' ')
      expect(document.activeElement).toBe(document.querySelector('[data-export-stop]'))
    } finally {
      HTMLElement.prototype.scrollIntoView = original
    }
  })

  it('skips a stop that stands inside [hidden] and takes the first stop that is shown', async () => {
    const user = userEvent.setup()
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = vi.fn()
    try {
      render(
        <div role="tabpanel">
          <ul hidden><li data-export-stop>Invented hidden stop.</li></ul>
          <ul><li data-export-stop>Invented shown stop.</li></ul>
          <DownloadAction canExport={false} busy={false} onExport={() => undefined} />
        </div>,
      )
      await user.click(screen.getByRole('button', { name: 'Show what stops the download' }))
      const shownStop = screen.getByText('Invented shown stop.')
      expect(document.activeElement).toBe(shownStop)
      const live = document.querySelector('[aria-live="polite"]') as HTMLElement
      expect(normalized(live.textContent)).toBe('First stop: Invented shown stop.')
    } finally {
      HTMLElement.prototype.scrollIntoView = original
    }
  })

  it('in Hindi the button and the announcement use the Hindi words with no English left', async () => {
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = vi.fn()
    const stopSentence = 'पहला रोकने वाला अंश।'
    try {
      const user = userEvent.setup()
      const { container } = renderHindi(
        <div role="tabpanel">
          <ExportChecks gate={gateOf(1)} gateText={() => stopSentence} />
          <DownloadAction canExport={false} busy={false} onExport={() => undefined} />
        </div>,
      )
      const button = screen.getByRole('button', { name: 'डाउनलोड क्या रोक रहा है, दिखाएँ' })
      expect(screen.queryByRole('button', { name: /Show what stops the download/ })).toBeNull()
      await user.click(button)
      const first = document.querySelector('[data-export-stop]') as HTMLElement
      expect(document.activeElement).toBe(first)
      const live = document.querySelector('[aria-live="polite"]') as HTMLElement
      expect(normalized(live.textContent)).toBe(`पहली रुकावट: ${normalized(first.textContent)}`)
      expect(englishLeft(container, ['Word'])).toEqual([])
    } finally {
      HTMLElement.prototype.scrollIntoView = original
    }
  })
})
