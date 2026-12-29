// Piece PG5-WEB-DRAFT: the draft panel in Hindi, in every state the draft can stand to its set.
// Every word but the data (set names, fonts, A4, Legal, mm, pt) must come from the catalogue.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { translate } from '@arzi/core/i18n'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { englishLeft, renderHindi } from '../../i18n/testing'
import { SAFE_FONTS } from '@arzi/core/pageFormat'
import type { DraftPageSettings, PageSetLibrary } from '@arzi/core/pageFormat'
import { DraftPagePanel } from './DraftPagePanel'

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params)
const T1 = '2026-12-01T10:00:00.000Z'
const lib: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: {}, sets: [
  { id: 'set-a', name: 'Invented Bench', values: { topMm: 30 }, updatedAt: T1 },
  { id: 'set-b', name: 'Invented Authority', values: { fontSizePt: 12 }, updatedAt: T1 },
] }
const fromA: DraftPageSettings = { kind: 'arzi-draft-page', version: 1, setId: 'set-a', setName: 'Invented Bench',
  fromSet: { topMm: 30 }, own: {} }
const data = ['Invented Bench', 'Invented Authority', 'A4', 'Legal (F.S.)', 'mm', 'pt', ...SAFE_FONTS]
const base = { t: hi, settings: null, library: lib, standard, paperSize: 'A4' as const, onChange: () => undefined }

const panel = (props: Partial<Parameters<typeof DraftPagePanel>[0]>) =>
  renderHindi(<DraftPagePanel {...base} {...props} />)

describe('DraftPagePanel in Hindi', () => {
  it('says the draft uses the standard values, with nothing from the set', () => {
    const { container } = panel({})
    expect(screen.getByText(translate('hi', 'pages_draft.using_standard'))).toBeInTheDocument()
    expect(screen.getByLabelText(translate('hi', 'pages_draft.set'))).toHaveValue('')
    expect(screen.getByText(translate('hi', 'pages_draft.text_unchanged'))).toBeInTheDocument()
    expect(englishLeft(container, data)).toEqual([])
  })

  it('says the standard values only when every shown value is the standard one', () => {
    const { unmount } = panel({ settings: { kind: 'arzi-draft-page', version: 1, setId: null, setName: null,
      fromSet: { topMm: 30 }, own: {} } })
    expect(screen.queryByText(translate('hi', 'pages_draft.using_standard'))).toBeNull()
    expect(screen.getByText(translate('hi', 'pages_draft.own_values'))).toBeInTheDocument()
    unmount()
    panel({ settings: { kind: 'arzi-draft-page', version: 1, setId: null, setName: null, fromSet: {},
      own: { topMm: 30 } } })
    expect(screen.queryByText(translate('hi', 'pages_draft.using_standard'))).toBeNull()
  })

  it('names the set in use', () => {
    const { container } = panel({ settings: fromA })
    expect(screen.getByText(translate('hi', 'pages_draft.using_set', { name: 'Invented Bench' }))).toBeInTheDocument()
    expect(screen.getByLabelText(translate('hi', 'pages_draft.set'))).toHaveValue('set-a')
    expect(englishLeft(container, data)).toEqual([])
  })

  it('says the set was changed and offers its new values', () => {
    const edited = { ...lib, sets: [{ ...lib.sets[0]!, values: { topMm: 20 } }, lib.sets[1]!] }
    const { container } = panel({ settings: fromA, library: edited })
    expect(screen.getByText(translate('hi', 'pages_draft.set_changed', { name: 'Invented Bench' })))
      .toBeInTheDocument()
    expect(screen.getByRole('button', { name: translate('hi', 'pages_draft.take_new') })).toBeInTheDocument()
    expect(englishLeft(container, data)).toEqual([])
  })

  it('says the set is not on this device and offers no new values', () => {
    const { container } = panel({ settings: fromA, library: { ...lib, sets: [lib.sets[1]!] } })
    expect(screen.getByText(translate('hi', 'pages_draft.set_missing', { name: 'Invented Bench' })))
      .toBeInTheDocument()
    expect(screen.queryByRole('button', { name: translate('hi', 'pages_draft.take_new') })).toBeNull()
    expect(englishLeft(container, data)).toEqual([])
  })

  it('offers the way back to the set only when the draft has values of its own', () => {
    const own: DraftPageSettings = { ...fromA, own: { leftMm: 35 } }
    const back = translate('hi', 'pages_draft.back_to_set')
    const { container } = renderHindi(<DraftPagePanel {...base} settings={own} />)
    expect(screen.getByRole('button', { name: back })).toBeInTheDocument()
    expect(englishLeft(container, data)).toEqual([])
    container.remove()
    renderHindi(<DraftPagePanel {...base} settings={fromA} />)
    expect(screen.queryByRole('button', { name: back })).toBeNull()
  })

  it('says the draft uses the standard values and its own changes when it names no set', () => {
    const loose: DraftPageSettings = { kind: 'arzi-draft-page', version: 1, setId: null, setName: null,
      fromSet: {}, own: { topMm: 25 } }
    const { container } = panel({ settings: loose })
    expect(screen.getByText(translate('hi', 'pages_draft.own_values'))).toBeInTheDocument()
    expect(englishLeft(container, data)).toEqual([])
  })

  it('renders the set names as data, not translated', () => {
    panel({ settings: fromA })
    expect(screen.getByRole('option', { name: 'Invented Authority' })).toBeInTheDocument()
  })
})

// The panel takes every word through `t`, so a state that is missing a key shows the key itself.
describe('every state of DraftPagePanel has a Hindi sentence', () => {
  it('has no catalogue key left on screen in any state', () => {
    const edited = { ...lib, sets: [{ ...lib.sets[0]!, values: { topMm: 20 } }, lib.sets[1]!] }
    const states: Partial<Parameters<typeof DraftPagePanel>[0]>[] = [
      {}, { settings: fromA }, { settings: { ...fromA, own: { leftMm: 35 } } },
      { settings: fromA, library: edited }, { settings: fromA, library: { ...lib, sets: [lib.sets[1]!] } },
      { settings: { kind: 'arzi-draft-page', version: 1, setId: null, setName: null, fromSet: {}, own: { topMm: 25 } } },
    ]
    for (const props of states) {
      const view = render(<DraftPagePanel {...base} {...props} />)
      expect(view.container.textContent ?? '').not.toMatch(/pages_draft\./)
      const buttons = Array.from(view.container.querySelectorAll('button')).map((button) => button.textContent ?? '')
      for (const name of buttons) expect(name).not.toMatch(/pages_draft\./)
      view.unmount()
    }
  })
})
