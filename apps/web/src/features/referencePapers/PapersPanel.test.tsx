// P1-5 LIST PANEL (docs/REFERENCE_PAPERS.md). All cases are plain `it` now that the piece is built; the cases after
// the first five cover adding files, the notices, replace and choose again, held names, reading, names and Hindi.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { translate } from '@arzi/core/i18n'
import { entry, paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
import type { ReferencePapersView, TranslateFn2 } from '../../contractReferencePapers'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { PapersPanel } from './PapersPanel'

const t: TranslateFn2 = (key, params) => translate('en', key, params)
const a = paper({ name: 'a.pdf' })
const b = paper({ id: uuid(2), name: 'b.pdf', fingerprint: print('b') })
const view = (over: Partial<ReferencePapersView> = {}): ReferencePapersView => ({
  entries: [entry(a), entry(b)], loaded: new Set([a.id, b.id]), reading: [], notices: [], add: vi.fn(async () => {}), remove: vi.fn(),
  move: vi.fn(), replace: vi.fn(async () => {}), chooseAgain: vi.fn(async () => {}), acceptNewReading: vi.fn(), change: vi.fn(() => null),
  clearNotices: vi.fn(), ...over })

describe('PapersPanel', () => {
  it('moves a paper, and offers no move past either end', () => {
    const one = view()
    render(<PapersPanel t={t} view={one} />)
    fireEvent.click(screen.getByRole('button', { name: 'Move b.pdf up' }))
    expect(one.move).toHaveBeenCalledWith(b.id, -1)
    expect(screen.getByRole('button', { name: 'Move a.pdf up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move b.pdf down' })).toBeDisabled()
  })

  it('asks before it removes', () => {
    const one = view()
    render(<PapersPanel t={t} view={one} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.pdf' }))
    expect(one.remove).not.toHaveBeenCalled()
    expect(screen.getByText(/The text you typed for it is deleted too/)).toBeInTheDocument()
  })

  it('says why a file was not added', () => {
    render(<PapersPanel t={t} view={view({ notices: [{ kind: 'same_file', name: 'copy.pdf', existing: 'a.pdf' }] })} />)
    expect(screen.getByText('copy.pdf was not added. The same file is already in this case as a.pdf.')).toBeInTheDocument()
  })

  it('shows a held entry, which can be removed but not replaced', () => {
    render(<PapersPanel t={t} view={view({ entries: [{ kind: 'held', key: 'held-0', reason: 'newer', name: 'later.pdf', raw: {} }] })} />)
    expect(screen.getByText(/later\.pdf was saved by a newer version of the app/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove later.pdf' })).toBeEnabled()
    expect(screen.queryByLabelText(/^Replace later\.pdf/)).toBeNull()
  })

  it('offers to choose the file again only when its text is not here', () => {
    render(<PapersPanel t={t} view={view({ loaded: new Set([b.id]) })} />)
    expect(screen.getByLabelText('Choose a.pdf again')).toBeInTheDocument()
    expect(screen.queryByLabelText('Choose b.pdf again')).toBeNull()
  })

  it('shows the heading, the add control and the line for a case without papers', () => {
    render(<PapersPanel t={t} view={view({ entries: [], loaded: new Set() })} />)
    expect(screen.getByRole('heading', { name: 'Reference papers' })).toBeInTheDocument()
    expect(screen.getByText(translate('en', 'reference_papers.intro'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add papers' })).toBeEnabled()
    expect(screen.getByLabelText('Add papers')).toBeInTheDocument()
    expect(screen.getByText('No reference papers in this case.')).toBeInTheDocument()
  })

  it('gives every control an accessible name', () => {
    const one = view({
      loaded: new Set([b.id]),
      notices: [{ kind: 'read_differently', name: 'b.pdf', key: b.id }],
    })
    const { container } = render(<PapersPanel t={t} view={one} />)
    const controls = Array.from(container.querySelectorAll('button, input'))
    expect(controls.length).toBeGreaterThan(0)
    for (const control of controls) {
      const name = (control.getAttribute('aria-label') ?? control.textContent ?? '').trim()
      expect(name, control.outerHTML).not.toBe('')
    }
  })

  it('reads the files chosen, in the order chosen, and clears old notices', () => {
    const one = view({ notices: [{ kind: 'other_file', name: 'a.pdf' }] })
    render(<PapersPanel t={t} view={one} />)
    const first = new File(['one'], 'c.pdf', { type: 'application/pdf' })
    const second = new File(['two'], 'd.txt', { type: 'text/plain' })
    fireEvent.change(screen.getByLabelText('Add papers'), { target: { files: [first, second] } })
    expect(one.clearNotices).toHaveBeenCalled()
    expect(one.add).toHaveBeenCalledWith([first, second])
  })

  it('says why a refused file was not added, in the words of the catalogue', () => {
    render(<PapersPanel t={t} view={view({ notices: [{ kind: 'refused', name: 'bad.pdf', reason: 'password' }] })} />)
    expect(screen.getByText(`bad.pdf was not added. ${translate('en', 'reading.error.password')}`))
      .toBeInTheDocument()
    render(<PapersPanel t={t} view={view({ notices: [{ kind: 'refused', name: 'empty.pdf', reason: 'no_pages' }] })} />)
    expect(screen.getByText('empty.pdf was not added. The file has no pages.')).toBeInTheDocument()
  })

  it('offers the new reading of the same file', () => {
    const one = view({ notices: [{ kind: 'read_differently', name: 'a.pdf', key: a.id }] })
    render(<PapersPanel t={t} view={one} />)
    expect(screen.getByText(translate('en', 'reference_papers.read_differently', { name: 'a.pdf' })))
      .toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use the new reading' }))
    expect(one.acceptNewReading).toHaveBeenCalledWith(a.id)
  })

  it('hands a better file to replace and the file chosen again to choose again', () => {
    const one = view({ loaded: new Set([b.id]) })
    render(<PapersPanel t={t} view={one} />)
    const better = new File(['better'], 'a2.pdf', { type: 'application/pdf' })
    const again = new File(['same'], 'a.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('Replace a.pdf with a better file'), { target: { files: [better] } })
    expect(one.replace).toHaveBeenCalledWith(a.id, better)
    fireEvent.change(screen.getByLabelText('Choose a.pdf again'), { target: { files: [again] } })
    expect(one.chooseAgain).toHaveBeenCalledWith(a.id, again)
  })

  it('removes only after the question is answered, and Cancel leaves the paper in the list', () => {
    const one = view()
    render(<PapersPanel t={t} view={one} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.pdf' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(one.remove).not.toHaveBeenCalled()
    expect(screen.queryByText(/The text you typed for it is deleted too/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.pdf' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.pdf' }))
    expect(one.remove).toHaveBeenCalledWith(a.id)
  })

  it('takes focus when asking to remove, closes on Escape and returns focus to Remove', () => {
    const one = view()
    render(<PapersPanel t={t} view={one} />)
    const removeButton = screen.getByRole('button', { name: 'Remove a.pdf' })
    removeButton.focus()
    fireEvent.click(removeButton)
    const confirm = screen.getAllByRole('button', { name: 'Remove a.pdf' }).find((one) => one.className === 'papers-panel__confirm')
    expect(confirm).toBeDefined()
    expect(document.activeElement).toBe(confirm)
    fireEvent.keyDown(confirm as HTMLElement, { key: 'Escape' })
    expect(screen.queryByText(/The text you typed for it is deleted too/)).toBeNull()
    expect(one.remove).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove a.pdf' }))
  })

  it('names a held entry without a name, and still lets it be removed', () => {
    const heldName = translate('en', 'reference_papers.no_name')
    render(<PapersPanel t={t} view={view({ entries: [{ kind: 'held', key: 'held-0', reason: 'damaged', name: null, raw: {} }] })} />)
    expect(screen.getByText(translate('en', 'reference_papers.held_damaged', { name: heldName }))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Remove ${heldName}` })).toBeEnabled()
  })

  it('says which paper is being read', () => {
    render(<PapersPanel t={t} view={view({ reading: ['c.pdf'] })} />)
    expect(screen.getByText('Reading c.pdf')).toBeInTheDocument()
  })

  it('shows no English when the screen is in Hindi', () => {
    const hi: TranslateFn2 = (key, params) => translate('hi', key, params)
    const one = view({
      loaded: new Set([b.id]),
      notices: [{ kind: 'same_file', name: 'copy.pdf', existing: 'a.pdf' }],
    })
    const { container } = renderHindi(<PapersPanel t={hi} view={one} />)
    expect(screen.getByRole('heading', { name: translate('hi', 'reference_papers.heading') })).toBeInTheDocument()
    expect(screen.getByText(translate('hi', 'reference_papers.same_file', { name: 'copy.pdf', existing: 'a.pdf' })))
      .toBeInTheDocument()
    expect(englishLeft(container, ['a.pdf', 'b.pdf', 'copy.pdf'])).toEqual([])
  })
})
