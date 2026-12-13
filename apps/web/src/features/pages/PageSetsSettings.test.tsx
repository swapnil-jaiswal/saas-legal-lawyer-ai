// Piece PG4-WEB-SETS. Fails today: PageSetsSettings and the store are stubs. Props: apps/web/src/contractPages.ts.
// The keys named here are fixed by this test; the piece writes their words in i18n-areas/pages_sets.ts.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { translate } from '@arzi/core/i18n'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { EMPTY_PAGE_SET_LIBRARY } from '@arzi/core/pageFormat'
import type { PageSetLibrary } from '@arzi/core/pageFormat'
import { PageSetsSettings } from './PageSetsSettings'
import { createPageSetStore } from '../../lib/pageSetStore'
import { PAGE_SETS_STORAGE_KEY } from '../../contractPages'

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? `[${key}]` : `[${key}|${Object.values(params).join(',')}]`
const T1 = '2026-12-01T10:00:00.000Z'
const lib: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: { petition: 'set-a' }, sets: [
  { id: 'set-a', name: 'Invented Bench', values: { topMm: 30 }, updatedAt: T1 },
  { id: 'set-b', name: 'Invented Authority', values: {}, updatedAt: T1 },
] }
const docTypes = [{ id: 'petition', title: 'Writ petition', confirmed: true, family: 'writ' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'writ' }]
const base = { t, library: lib, standard, paperSize: 'A4' as const, docTypes, onChange: () => undefined,
  newId: () => 'new-id', now: () => T1 }

describe('PageSetsSettings', () => {
  it('lists the sets by name', () => {
    render(<PageSetsSettings {...base} />)
    expect(screen.getByRole('heading', { name: 'Invented Bench' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Invented Authority' })).toBeInTheDocument()
  })

  it('makes a new set with a name, and refuses an empty or taken name in plain words', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const name = screen.getByLabelText('[pages_sets.new_name]')
    fireEvent.change(name, { target: { value: 'invented bench' } })
    fireEvent.click(screen.getByRole('button', { name: '[pages_sets.create]' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('[pages_sets.name_taken]')
    fireEvent.change(name, { target: { value: 'Invented Tribunal' } })
    fireEvent.click(screen.getByRole('button', { name: '[pages_sets.create]' }))
    const next = onChange.mock.calls[0]![0] as PageSetLibrary
    expect(next.sets.map((s) => s.name)).toEqual(['Invented Bench', 'Invented Authority', 'Invented Tribunal'])
    expect(next.sets[2]).toMatchObject({ id: 'new-id', values: {}, updatedAt: T1 })
  })

  it('copies a set under a new name from the catalogue', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const card = screen.getByRole('region', { name: 'Invented Bench' })
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.copy]' }))
    const next = onChange.mock.calls[0]![0] as PageSetLibrary
    expect(next.sets[2]).toMatchObject({ id: 'new-id', name: '[pages_sets.copy_name|Invented Bench]', values: { topMm: 30 } })
  })

  it('removes a set only after asking, and drafts are not touched', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const card = screen.getByRole('region', { name: 'Invented Bench' })
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.remove]' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(within(card).getByText('[pages_sets.remove_note]')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.remove_confirm]' }))
    const next = onChange.mock.calls[0]![0] as PageSetLibrary
    expect(next.sets.map((s) => s.id)).toEqual(['set-b'])
    expect(next.defaults).toEqual({})
  })

  it('edits the values of a set through the form', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const card = screen.getByRole('region', { name: 'Invented Authority' })
    fireEvent.click(within(card).getByRole('button', { name: '[pages_sets.edit]' }))
    fireEvent.change(within(card).getByLabelText('[pages_form.top]'), { target: { value: '20' } })
    const next = onChange.mock.calls.at(-1)![0] as PageSetLibrary
    expect(next.sets.find((s) => s.id === 'set-b')?.values).toEqual({ topMm: 20 })
  })

  it('chooses the default set of each document type', () => {
    const onChange = vi.fn()
    render(<PageSetsSettings {...base} onChange={onChange} />)
    const stay = screen.getByLabelText('[pages_sets.default_for|Stay application]') as HTMLSelectElement
    expect(stay.value).toBe('')
    fireEvent.change(stay, { target: { value: 'set-b' } })
    expect((onChange.mock.calls[0]![0] as PageSetLibrary).defaults).toEqual({ petition: 'set-a', stay: 'set-b' })
  })

  it('reads in Hindi with no English left but the data', () => {
    const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params)
    const { container } = renderHindi(<PageSetsSettings {...base} t={hi} library={EMPTY_PAGE_SET_LIBRARY} />)
    expect(englishLeft(container, ['Writ petition', 'Stay application'])).toEqual([])
  })
})

describe('the page set store', () => {
  const memory = (initial: string | null) => {
    let saved = initial
    return { getItem: vi.fn(() => saved), setItem: vi.fn((_k: string, v: string) => { saved = v }) }
  }

  it('keeps the library in this browser under its own key and reads it back', () => {
    const storage = memory(null)
    const store = createPageSetStore(storage)
    expect(store.load()).toEqual(EMPTY_PAGE_SET_LIBRARY)
    expect(store.save(lib)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledWith(PAGE_SETS_STORAGE_KEY, expect.any(String))
    expect(createPageSetStore(storage).load()).toEqual(lib)
  })

  it('never throws: no storage, denied storage or damaged text gives what can be read', () => {
    expect(createPageSetStore(null).load()).toEqual(EMPTY_PAGE_SET_LIBRARY)
    expect(createPageSetStore(null).save(lib)).toBe(false)
    const denied = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') } }
    expect(createPageSetStore(denied).load()).toEqual(EMPTY_PAGE_SET_LIBRARY)
    expect(createPageSetStore(denied).save(lib)).toBe(false)
    expect(createPageSetStore(memory('{not json')).load()).toEqual(EMPTY_PAGE_SET_LIBRARY)
  })
})
