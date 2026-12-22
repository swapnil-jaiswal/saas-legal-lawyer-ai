// P2-4 COVERAGE PANEL. Every case is it.fails until the piece is built; the piece takes each `.fails` away
// (docs/REFERENCE_PAPERS.md).
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { translate } from '@arzi/core/i18n'
import { AT, entry, paper } from '@arzi/core/referencePapers/testPapers'
import type { CoveragePanelProps, TranslateFn2 } from '../../contractReferencePapers'
import { CoveragePanel } from './CoveragePanel'

const t: TranslateFn2 = (key, params) => translate('en', key, params)
const one = paper()
const props = (over: Partial<CoveragePanelProps> = {}): CoveragePanelProps => ({ lang: 'en', t, entries: [entry(one)], now: () => AT,
  onDecide: vi.fn(() => ({ ok: true as const, paper: one })), onUndecide: vi.fn(), onUseSetAside: vi.fn(() => null), onDeleteSetAside: vi.fn(), ...over })

describe('CoveragePanel', () => {
  it.fails('says which pages will be sent and which were not read', () => {
    render(<CoveragePanel {...props()} />)
    expect(screen.getByText('147 of 150 pages will be sent.')).toBeInTheDocument()
    expect(screen.getByText('Not read: 12, 13 and 88.')).toBeInTheDocument()
  })

  it.fails('keeps typed words exactly and hands them over on Save', () => {
    const own = props()
    render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: ' Typed\nwords ' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(own.onDecide).toHaveBeenCalledWith(one.id, { kind: 'typed', n: 12, text: ' Typed\nwords ', at: AT })
  })

  it.fails('keeps the words in the box when the save is refused', () => {
    render(<CoveragePanel {...props({ onDecide: vi.fn(() => ({ ok: false as const, reason: 'empty_text' as const })) })} />)
    const box = screen.getByLabelText('Page 12: type its text')
    fireEvent.change(box, { target: { value: '   ' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(box).toHaveValue('   ')
    expect(screen.getByText('Type the text first or mark it not needed.')).toBeInTheDocument()
  })

  it.fails('marks a page not needed with one press', () => {
    const own = props()
    render(<CoveragePanel {...own} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 88: not needed' }))
    expect(own.onDecide).toHaveBeenCalledWith(one.id, { kind: 'not_needed', n: 88, at: AT })
  })

  it.fails('shows the choices of a replaced file, to use again or delete', () => {
    const own = props({ entries: [entry(paper({ setAside: [{ kind: 'not_needed', n: 12, at: AT }] }))] })
    render(<CoveragePanel {...own} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: use this choice again' }))
    expect(own.onUseSetAside).toHaveBeenCalledWith(one.id, 0)
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: delete this choice' }))
    expect(own.onDeleteSetAside).toHaveBeenCalledWith(one.id, 0)
  })
})
