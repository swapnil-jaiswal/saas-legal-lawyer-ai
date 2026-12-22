// P2-4 COVERAGE PANEL. Plan: docs/REFERENCE_PAPERS.md.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { translate } from '@arzi/core/i18n'
import { AT, entry, paper, print } from '@arzi/core/referencePapers/testPapers'
import type { CoveragePanelProps, TranslateFn2 } from '../../contractReferencePapers'
import { UnsavedEditsContext } from '../../app/unsavedEdits'
import type { UnsavedEntry } from '../../app/unsavedEdits'
import { CoveragePanel } from './CoveragePanel'

const t: TranslateFn2 = (key, params) => translate('en', key, params)
const hi: TranslateFn2 = (key, params) => translate('hi', key, params)
const one = paper()
const props = (over: Partial<CoveragePanelProps> = {}): CoveragePanelProps => ({ lang: 'en', t, entries: [entry(one)], now: () => AT,
  onDecide: vi.fn(() => ({ ok: true as const, paper: one })), onUndecide: vi.fn(), onUseSetAside: vi.fn(() => null), onDeleteSetAside: vi.fn(), ...over })

describe('CoveragePanel', () => {
  it('says which pages will be sent and which were not read', () => {
    render(<CoveragePanel {...props()} />)
    expect(screen.getByText('147 of 150 pages will be sent.')).toBeInTheDocument()
    expect(screen.getByText('Not read: 12, 13 and 88.')).toBeInTheDocument()
  })

  it('keeps typed words exactly and hands them over on Save', () => {
    const own = props()
    render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: ' Typed\nwords ' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(own.onDecide).toHaveBeenCalledWith(one.id, { kind: 'typed', n: 12, text: ' Typed\nwords ', at: AT })
  })

  it('keeps the words in the box when the save is refused', () => {
    render(<CoveragePanel {...props({ onDecide: vi.fn(() => ({ ok: false as const, reason: 'empty_text' as const })) })} />)
    const box = screen.getByLabelText('Page 12: type its text')
    fireEvent.change(box, { target: { value: '   ' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(box).toHaveValue('   ')
    expect(screen.getByText('Type the text first or mark it not needed.')).toBeInTheDocument()
  })

  it('marks a page not needed with one press', () => {
    const own = props()
    render(<CoveragePanel {...own} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 88: not needed' }))
    expect(own.onDecide).toHaveBeenCalledWith(one.id, { kind: 'not_needed', n: 88, at: AT })
  })

  it('shows the choices of a replaced file, to use again or delete', () => {
    const own = props({ entries: [entry(paper({ setAside: [{ kind: 'not_needed', n: 12, at: AT }] }))] })
    render(<CoveragePanel {...own} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: use this choice again' }))
    expect(own.onUseSetAside).toHaveBeenCalledWith(one.id, 0)
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: delete this choice' }))
    expect(own.onDeleteSetAside).toHaveBeenCalledWith(one.id, 0)
  })

  it('keeps typed words through a new render from the same props', () => {
    const own = props()
    const { rerender } = render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 13: type its text'), { target: { value: 'Still here' } })
    rerender(<CoveragePanel {...own} entries={[entry(one)]} />)
    expect(screen.getByLabelText('Page 13: type its text')).toHaveValue('Still here')
    expect(own.onDecide).not.toHaveBeenCalled()
  })

  it('reports typed words as unsaved, so leaving asks first as for other words', () => {
    const edits = { report: vi.fn(), pending: (): string[] => [] }
    render(
      <UnsavedEditsContext.Provider value={edits}>
        <CoveragePanel {...props()} />
      </UnsavedEditsContext.Provider>,
    )
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'Words' } })
    expect(edits.report).toHaveBeenLastCalledWith(`reference_paper:${one.id}:12`, expect.objectContaining({
      save: expect.any(Function), discard: expect.any(Function), label: 'Page 12',
    }))
  })

  it('reads its words in Hindi from the catalogue', () => {
    render(<CoveragePanel {...props({ lang: 'hi', t: hi })} />)
    expect(screen.getByText(translate('hi', 'reference_papers.before_page', { sent: 147, total: 150 }))).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: translate('hi', 'reference_papers.typed_save') })).toHaveLength(3)
    expect(screen.getByLabelText(translate('hi', 'reference_papers.type_in', { place: translate('hi', 'reading.place.page_one', { n: 12 }) }))).toBeInTheDocument()
  })
  it('keeps words typed for an earlier file on screen, marked with its page, until they are discarded', () => {
    const own = props()
    const { rerender } = render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'My words' } })
    rerender(<CoveragePanel {...own} entries={[entry(paper({ fingerprint: print('f'), name: 'better.pdf' }))]} />)
    expect(screen.getByLabelText('Page 12: type its text')).not.toHaveValue('My words')
    expect(screen.getByText('My words')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: delete this choice' }))
    expect(screen.getByText('My words')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: delete this choice' }))
    expect(screen.queryByText('My words')).not.toBeInTheDocument()
    expect(own.onDecide).not.toHaveBeenCalled()
  })

  it('never saves words of an earlier file onto the file that replaced it', () => {
    const report = vi.fn()
    const own = props()
    const { rerender } = render(
      <UnsavedEditsContext.Provider value={{ report, pending: (): string[] => [] }}>
        <CoveragePanel {...own} />
      </UnsavedEditsContext.Provider>,
    )
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'My words' } })
    rerender(
      <UnsavedEditsContext.Provider value={{ report, pending: (): string[] => [] }}>
        <CoveragePanel {...own} entries={[entry(paper({ fingerprint: print('f'), name: 'better.pdf' }))]} />
      </UnsavedEditsContext.Provider>,
    )
    const id = `reference_paper:${one.id}:${print('a')}:12`
    const calls = report.mock.calls.filter(([key]) => key === id)
    const held = calls[calls.length - 1]?.[1] as UnsavedEntry
    expect(held.save()).toBe(false)
    expect(own.onDecide).not.toHaveBeenCalled()
    act(() => { held.discard() })
    expect(screen.queryByText('My words')).not.toBeInTheDocument()
  })

  // After the switches are on again, an earlier-file or removed-paper refusal names its own reason and never repeats
  // the note that says reference papers are off.
  it('names the earlier-file reason, not the switches being off, when the file is replaced and the switches are on', () => {
    const report = vi.fn()
    const off = props({ onDecide: vi.fn(() => null) })
    const { rerender } = render(
      <UnsavedEditsContext.Provider value={{ report, pending: (): string[] => [] }}>
        <CoveragePanel {...off} />
      </UnsavedEditsContext.Provider>,
    )
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'My words' } })
    const id = `reference_paper:${one.id}:12`
    const before = report.mock.calls.filter(([key]) => key === id).at(-1)?.[1] as UnsavedEntry
    expect(before.save()).toBe(false)
    expect(before.refusedNote?.()).toBe(translate('en', 'reference_papers.typed_kept_off'))
    rerender(
      <UnsavedEditsContext.Provider value={{ report, pending: (): string[] => [] }}>
        <CoveragePanel {...props()} entries={[entry(paper({ fingerprint: print('f'), name: 'better.pdf' }))]} />
      </UnsavedEditsContext.Provider>,
    )
    const laterId = `reference_paper:${one.id}:${print('a')}:12`
    const later = report.mock.calls.filter(([key]) => key === laterId).at(-1)?.[1] as UnsavedEntry
    expect(later).toBeTruthy()
    expect(later.save()).toBe(false)
    expect(later.refusedNote?.()).toBe(translate('en', 'reference_papers.typed_earlier_file'))
  })

  it('names the removed-paper reason, not the switches being off, when the paper is gone', () => {
    const report = vi.fn()
    const off = props({ onDecide: vi.fn(() => null) })
    const { rerender } = render(
      <UnsavedEditsContext.Provider value={{ report, pending: (): string[] => [] }}>
        <CoveragePanel {...off} />
      </UnsavedEditsContext.Provider>,
    )
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'My words' } })
    const id = `reference_paper:${one.id}:12`
    const before = report.mock.calls.filter(([key]) => key === id).at(-1)?.[1] as UnsavedEntry
    expect(before.save()).toBe(false)
    expect(before.refusedNote?.()).toBe(translate('en', 'reference_papers.typed_kept_off'))
    rerender(
      <UnsavedEditsContext.Provider value={{ report, pending: (): string[] => [] }}>
        <CoveragePanel {...props()} entries={[]} />
      </UnsavedEditsContext.Provider>,
    )
    const laterId = `reference_paper:${one.id}:${print('a')}:12`
    const later = report.mock.calls.filter(([key]) => key === laterId).at(-1)?.[1] as UnsavedEntry
    expect(later).toBeTruthy()
    expect(later.save()).toBe(false)
    expect(later.refusedNote?.()).toBe(translate('en', 'reference_papers.typed_paper_removed'))
  })

  it('keeps the box open when its page gets a typed choice, and asks before saving over it', () => {
    const own = props()
    const { rerender } = render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'My words' } })
    rerender(<CoveragePanel {...own} entries={[entry(paper({ decisions: [{ kind: 'typed', n: 12, text: 'Old', at: AT }] }))]} />)
    expect(screen.queryByDisplayValue('My words')).not.toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(own.onDecide).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(own.onDecide).toHaveBeenCalledWith(one.id, { kind: 'typed', n: 12, text: 'My words', at: AT })
  })

  it('deleting a typed earlier choice asks first, and a second press deletes it', () => {
    const own = props({ entries: [entry(paper({ setAside: [{ kind: 'typed', n: 12, text: 'Old work', at: AT }] }))] })
    render(<CoveragePanel {...own} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: delete this choice' }))
    expect(own.onDeleteSetAside).not.toHaveBeenCalled()
    expect(screen.getByText('Take this back? The text you typed for Page 12 is deleted.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: delete this choice' }))
    expect(own.onDeleteSetAside).toHaveBeenCalledWith(one.id, 0)
  })

  it('keeps unsaved words when the list goes empty for a moment and comes back', () => {
    const own = props()
    const { rerender } = render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 13: type its text'), { target: { value: 'Still here' } })
    rerender(<CoveragePanel {...own} entries={[]} />)
    expect(screen.queryByLabelText('Page 13: type its text')).not.toBeInTheDocument()
    rerender(<CoveragePanel {...own} entries={[entry(one)]} />)
    expect(screen.getByLabelText('Page 13: type its text')).toHaveValue('Still here')
  })

  // M2: a refused decision is shown with the catalogue words for the reason, never dropped silently.
  it('shows the refusal reason as an alert when using an earlier choice is refused', () => {
    const own = props({
      entries: [entry(paper({ setAside: [{ kind: 'typed', n: 12, text: 'Old work', at: AT }] }))],
      onUseSetAside: vi.fn(() => ({ ok: false as const, reason: 'unit_was_read' as const })),
    })
    render(<CoveragePanel {...own} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: use this choice again' }))
    expect(screen.getByRole('alert')).toHaveTextContent(translate('en', 'reference_papers.refusal_unit_was_read'))
  })

  it('shows the refusal reason as an alert for not needed, left out and a refused save', () => {
    const refused = vi.fn(() => ({ ok: false as const, reason: 'already_decided' as const }))
    render(<CoveragePanel {...props({ onDecide: refused })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 88: not needed' }))
    expect(screen.getByRole('alert')).toHaveTextContent(translate('en', 'reference_papers.refusal_already_decided'))
    cleanup()
    const leftOut = paper({ unitCount: 3, unread: [] })
    const onDecide = vi.fn(() => ({ ok: false as const, reason: 'unit_not_read' as const }))
    render(<CoveragePanel {...props({ entries: [entry(leftOut)], onDecide })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 1: leave out' }))
    expect(screen.getByRole('alert')).toHaveTextContent(translate('en', 'reference_papers.refusal_unit_not_read'))
    cleanup()
    const saveRefused = vi.fn(() => ({ ok: false as const, reason: 'unit_was_read' as const }))
    render(<CoveragePanel {...props({ onDecide: saveRefused })} />)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'Words' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(screen.getByRole('alert')).toHaveTextContent(translate('en', 'reference_papers.refusal_unit_was_read'))
  })

  // L2: a reason that is there from the first render is plain text linked to the disabled button, not a live alert.
  it('disables the action when it cannot apply and links the plain reason to it', () => {
    const own = props({
      entries: [entry(paper({ setAside: [{ kind: 'not_needed', n: 5, at: AT }] }))],
    })
    render(<CoveragePanel {...own} />)
    const button = screen.getByRole('button', { name: 'Page 5: use this choice again' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(translate('en', 'reference_papers.refusal_unit_was_read'))
    expect(screen.getByText(translate('en', 'reference_papers.refusal_unit_was_read'))).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(button)
    expect(own.onUseSetAside).not.toHaveBeenCalled()
  })

  it('links the reason to a disabled leave out chip and to a disabled not needed button', () => {
    const stale = paper({ unitCount: 2, unread: [], decisions: [{ kind: 'not_needed', n: 1, at: AT }] })
    render(<CoveragePanel {...props({ entries: [entry(stale)] })} />)
    const chip = screen.getByRole('button', { name: 'Page 1: leave out' })
    expect(chip).toBeDisabled()
    expect(chip).toHaveAccessibleDescription(translate('en', 'reference_papers.refusal_already_decided'))
    expect(screen.queryByRole('alert')).toBeNull()
    cleanup()
    const typedOnUnread = paper({ decisions: [{ kind: 'typed', n: 12, text: 'Old', at: AT }] })
    const own = props()
    const r2 = render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'My words' } })
    r2.rerender(<CoveragePanel {...own} entries={[entry(typedOnUnread)]} />)
    const mark = screen.getByRole('button', { name: 'Page 12: not needed' })
    expect(mark).toBeDisabled()
    expect(mark).toHaveAccessibleDescription(translate('en', 'reference_papers.refusal_already_decided'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the refusal words in Hindi', () => {
    const own = props({
      lang: 'hi', t: hi,
      entries: [entry(paper({ setAside: [{ kind: 'typed', n: 12, text: 'Old work', at: AT }] }))],
      onUseSetAside: vi.fn(() => ({ ok: false as const, reason: 'unit_was_read' as const })),
    })
    render(<CoveragePanel {...own} />)
    fireEvent.click(screen.getByRole('button', { name: translate('hi', 'reference_papers.use_again', { place: translate('hi', 'reading.place.page_one', { n: 12 }) }) }))
    expect(screen.getByRole('alert')).toHaveTextContent(translate('hi', 'reference_papers.refusal_unit_was_read'))
  })
})
