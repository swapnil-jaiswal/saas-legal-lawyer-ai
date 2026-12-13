// Piece PG5-WEB-DRAFT. Fails today: DraftPagePanel is a stub. Props: apps/web/src/contractPages.ts.
// The keys named here are fixed by this test; the piece writes their words in i18n-areas/pages_draft.ts.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { translate } from '@arzi/core/i18n'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { englishLeft, renderHindi } from '../../i18n/testing'
import type { DraftPageSettings, PageSetLibrary } from '@arzi/core/pageFormat'
import { DraftPagePanel } from './DraftPagePanel'

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? `[${key}]` : `[${key}|${Object.values(params).join(',')}]`
const T1 = '2026-12-01T10:00:00.000Z'
const lib: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: {}, sets: [
  { id: 'set-a', name: 'Invented Bench', values: { topMm: 30 }, updatedAt: T1 },
  { id: 'set-b', name: 'Invented Authority', values: { fontSizePt: 12 }, updatedAt: T1 },
] }
const fromA: DraftPageSettings = { kind: 'arzi-draft-page', version: 1, setId: 'set-a', setName: 'Invented Bench',
  fromSet: { topMm: 30 }, own: {} }
const base = { t, settings: null, library: lib, standard, paperSize: 'A4' as const, onChange: () => undefined }

describe('DraftPagePanel', () => {
  it('with no settings says the draft uses the standard values, and chooses a set as a copy', () => {
    const onChange = vi.fn()
    render(<DraftPagePanel {...base} onChange={onChange} />)
    expect(screen.getByText('[pages_draft.using_standard]')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('[pages_draft.set]'), { target: { value: 'set-b' } })
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'arzi-draft-page', version: 1, setId: 'set-b',
      setName: 'Invented Authority', fromSet: { fontSizePt: 12 }, own: {} })
  })

  it('names the set in use and says that approved text does not change', () => {
    render(<DraftPagePanel {...base} settings={fromA} />)
    expect(screen.getByText('[pages_draft.using_set|Invented Bench]')).toBeInTheDocument()
    expect(screen.getByText('[pages_draft.text_unchanged]')).toBeInTheDocument()
  })

  it("offers the set's new values only when the set was edited, and keeps own changes", () => {
    const onChange = vi.fn()
    const edited = { ...lib, sets: [{ ...lib.sets[0]!, values: { topMm: 20 } }, lib.sets[1]!] }
    render(<DraftPagePanel {...base} settings={{ ...fromA, own: { leftMm: 35 } }} library={edited} onChange={onChange} />)
    expect(screen.getByText('[pages_draft.set_changed|Invented Bench]')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '[pages_draft.take_new]' }))
    expect(onChange).toHaveBeenLastCalledWith({ ...fromA, fromSet: { topMm: 20 }, own: { leftMm: 35 } })
  })

  it('keeps printing with its copy when the set is not on this device', () => {
    render(<DraftPagePanel {...base} settings={fromA} library={{ ...lib, sets: [lib.sets[1]!] }} />)
    expect(screen.getByText('[pages_draft.set_missing|Invented Bench]')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '[pages_draft.take_new]' })).toBeNull()
  })

  it('changes one value for this draft only and goes back to the set or the standard', () => {
    const onChange = vi.fn()
    const { rerender } = render(<DraftPagePanel {...base} settings={fromA} onChange={onChange} />)
    const top = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
    expect(top.value).toBe('30')
    fireEvent.change(screen.getByLabelText('[pages_form.font_size]'), { target: { value: '13' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...fromA, own: { fontSizePt: 13 } })
    rerender(<DraftPagePanel {...base} settings={{ ...fromA, own: { fontSizePt: 13 } }} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: '[pages_draft.back_to_set]' }))
    expect(onChange).toHaveBeenLastCalledWith(fromA)
    fireEvent.click(screen.getByRole('button', { name: '[pages_form.reset]' }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('reads in Hindi with no English left but the data', () => {
    const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params)
    const { container } = renderHindi(<DraftPagePanel {...base} t={hi} settings={fromA} />)
    expect(englishLeft(container, ['Invented Bench', 'Invented Authority', 'A4', 'Legal', 'mm', 'pt',
      'Times New Roman', 'Arial', 'Cambria', 'Georgia', 'Book Antiqua', 'Bookman Old Style'])).toEqual([])
  })
})
