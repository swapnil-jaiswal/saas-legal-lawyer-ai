// P1-5 LIST PANEL. Every case is it.fails until the piece is built; the piece takes each `.fails` away (docs/REFERENCE_PAPERS.md).
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { translate } from '@arzi/core/i18n'
import { entry, paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
import type { ReferencePapersView, TranslateFn2 } from '../../contractReferencePapers'
import { PapersPanel } from './PapersPanel'

const t: TranslateFn2 = (key, params) => translate('en', key, params)
const a = paper({ name: 'a.pdf' })
const b = paper({ id: uuid(2), name: 'b.pdf', fingerprint: print('b') })
const view = (over: Partial<ReferencePapersView> = {}): ReferencePapersView => ({
  entries: [entry(a), entry(b)], loaded: new Set([a.id, b.id]), reading: [], notices: [], add: vi.fn(async () => {}), remove: vi.fn(),
  move: vi.fn(), replace: vi.fn(async () => {}), chooseAgain: vi.fn(async () => {}), acceptNewReading: vi.fn(), change: vi.fn(() => null),
  clearNotices: vi.fn(), ...over })

describe('PapersPanel', () => {
  it.fails('moves a paper, and offers no move past either end', () => {
    const one = view()
    render(<PapersPanel t={t} view={one} />)
    fireEvent.click(screen.getByRole('button', { name: 'Move b.pdf up' }))
    expect(one.move).toHaveBeenCalledWith(b.id, -1)
    expect(screen.getByRole('button', { name: 'Move a.pdf up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move b.pdf down' })).toBeDisabled()
  })

  it.fails('asks before it removes', () => {
    const one = view()
    render(<PapersPanel t={t} view={one} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.pdf' }))
    expect(one.remove).not.toHaveBeenCalled()
    expect(screen.getByText(/The text you typed for it is deleted too/)).toBeInTheDocument()
  })

  it.fails('says why a file was not added', () => {
    render(<PapersPanel t={t} view={view({ notices: [{ kind: 'same_file', name: 'copy.pdf', existing: 'a.pdf' }] })} />)
    expect(screen.getByText('copy.pdf was not added. The same file is already in this case as a.pdf.')).toBeInTheDocument()
  })

  it.fails('shows a held entry, which can be removed but not replaced', () => {
    render(<PapersPanel t={t} view={view({ entries: [{ kind: 'held', key: 'held-0', reason: 'newer', name: 'later.pdf', raw: {} }] })} />)
    expect(screen.getByText(/later\.pdf was saved by a newer version of the app/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove later.pdf' })).toBeEnabled()
    expect(screen.queryByLabelText(/^Replace later\.pdf/)).toBeNull()
  })

  it.fails('offers to choose the file again only when its text is not here', () => {
    render(<PapersPanel t={t} view={view({ loaded: new Set([b.id]) })} />)
    expect(screen.getByLabelText('Choose a.pdf again')).toBeInTheDocument()
    expect(screen.queryByLabelText('Choose b.pdf again')).toBeNull()
  })
})
