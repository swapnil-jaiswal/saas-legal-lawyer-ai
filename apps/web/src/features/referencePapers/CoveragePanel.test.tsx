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
    // The question says these words belong to the earlier file, so it offers no Save for them.
    expect(held.blocked).toBe(translate('en', 'reference_papers.refusal_earlier_file'))
    expect(held.save()).toBe(false)
    expect(own.onDecide).not.toHaveBeenCalled()
    act(() => { held.discard() })
    expect(screen.queryByText('My words')).not.toBeInTheDocument()
  })

  it('keeps the box open when its page gets a typed choice, and asks before saving over it', () => {
    const own = props()
    const { rerender } = render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'My words' } })
    rerender(<CoveragePanel {...own} entries={[entry(paper({ decisions: [{ kind: 'typed', n: 12, text: 'Old', at: AT }] }))]} />)
    expect(screen.queryByDisplayValue('My words')).not.toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(own.onDecide).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Replace the text you typed for Page 12 with these words?')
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

  it('describes a disabled action with plain text, and reserves role=alert for a click', () => {
    const own = props({
      entries: [entry(paper({ setAside: [{ kind: 'not_needed', n: 5, at: AT }] }))],
    })
    render(<CoveragePanel {...own} />)
    const button = screen.getByRole('button', { name: 'Page 5: use this choice again' })
    expect(button).toBeDisabled()
    // Decision: a static reason for a disabled control is not an alert; it is plain text described by the button.
    expect(screen.queryByRole('alert')).toBeNull()
    const reason = translate('en', 'reference_papers.refusal_unit_was_read')
    expect(screen.getByText(reason)).toBeInTheDocument()
    const describedBy = button.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    expect(document.getElementById(describedBy!)).toHaveTextContent(reason)
    fireEvent.click(button)
    expect(own.onUseSetAside).not.toHaveBeenCalled()
  })

  it('describes a blocked not-needed button in plain text without announcing it before a click', () => {
    const open = paper({ unread: [{ n: 12, status: 'scanned' }] })
    const own = props({ entries: [entry(open)] })
    const { rerender } = render(<CoveragePanel {...own} />)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'Held' } })
    // A decision arrives from elsewhere (a kept draft or sync) while the box holds unsaved words.
    const decided = paper({ unread: [{ n: 12, status: 'scanned' }], decisions: [{ kind: 'typed', n: 12, text: 'Old', at: AT }] })
    rerender(<CoveragePanel {...own} entries={[entry(decided)]} />)
    const button = screen.getByRole('button', { name: 'Page 12: not needed' })
    expect(button).toBeDisabled()
    expect(screen.queryByRole('alert')).toBeNull()
    const reason = translate('en', 'reference_papers.refusal_already_decided')
    const describedBy = button.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    expect(document.getElementById(describedBy!)).toHaveTextContent(reason)
  })

  it('clears the card refusal when the choices change elsewhere, such as taking a choice back', () => {
    const refused = vi.fn(() => ({ ok: false as const, reason: 'already_decided' as const }))
    const own = props({ onDecide: refused })
    const { rerender } = render(<CoveragePanel {...own} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page 88: not needed' }))
    expect(screen.getByRole('alert')).toHaveTextContent(translate('en', 'reference_papers.refusal_already_decided'))
    rerender(<CoveragePanel {...own} entries={[entry(paper({ decisions: [{ kind: 'not_needed', n: 88, at: AT }] }))]} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  // M1 repair: while the switch is off the words are still reported, so the question asks before they are dropped;
  // the entry says save is blocked, so the question offers no Save and shows the switched-off reason.
  it('still reports typed words while the switch is off, with the switched-off reason', () => {
    const edits = { report: vi.fn(), pending: (): string[] => [] }
    const own = props()
    const ui = <UnsavedEditsContext.Provider value={edits}><CoveragePanel {...own} off /></UnsavedEditsContext.Provider>
    const { rerender } = render(ui)
    fireEvent.change(screen.getByLabelText('Page 12: type its text'), { target: { value: 'Words' } })
    rerender(<UnsavedEditsContext.Provider value={edits}><CoveragePanel {...own} off /></UnsavedEditsContext.Provider>)
    expect(edits.report).toHaveBeenLastCalledWith(`reference_paper:${one.id}:12`, expect.objectContaining({
      label: 'Page 12',
      blocked: translate('en', 'reference_papers.refusal_switched_off'),
    }))
    expect(edits.report.mock.calls.filter(([, held]) => held === null)).toHaveLength(0)
  })

  // MEDIUM: a save with no outcome is never silent: it shows why and keeps the words.
  it('shows why and keeps the words when save gets no outcome', () => {
    render(<CoveragePanel {...props({ onDecide: vi.fn(() => null) })} />)
    const box = screen.getByLabelText('Page 12: type its text')
    fireEvent.change(box, { target: { value: 'Held words' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Save the typed text' })[0]!)
    expect(box).toHaveValue('Held words')
    expect(screen.getByRole('alert')).toHaveTextContent(translate('en', 'reference_papers.refusal_switched_off'))
  })

  // M2 repair (opus): two typed set-aside choices for one page share kind, n and at. After one is deleted the other
  // is a fresh row, so one press only asks instead of deleting the second text at once.
  it('gives two typed set-aside choices for one page separate rows, so deleting one leaves the other asking once', () => {
    const first = { kind: 'typed' as const, n: 12, text: 'First words', at: AT }
    const second = { kind: 'typed' as const, n: 12, text: 'Second words', at: AT }
    const own = props({ entries: [entry(paper({ setAside: [first, second] }))], onDeleteSetAside: vi.fn() })
    const { rerender } = render(<CoveragePanel {...own} />)
    const deleteButtons = () => screen.getAllByRole('button', { name: 'Page 12: delete this choice' })
    fireEvent.click(deleteButtons()[0]!)
    expect(own.onDeleteSetAside).not.toHaveBeenCalled()
    fireEvent.click(deleteButtons()[0]!)
    expect(own.onDeleteSetAside).toHaveBeenCalledWith(one.id, 0)
    rerender(<CoveragePanel {...own} entries={[entry(paper({ setAside: [second] }))]} />)
    expect(screen.getByText('Second words')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Page 12: delete this choice' }))
    expect(own.onDeleteSetAside).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Take this back? The text you typed for Page 12 is deleted.')).toBeInTheDocument()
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
