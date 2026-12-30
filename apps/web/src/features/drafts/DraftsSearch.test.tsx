// The search and the filters of the drafts list (piece N6): one field over the title, the party names, the case
// number, the court, the type and the diary notes, plus the three filters. The store is faked; the bodies are real
// Record bodies of the shape the workspace saves.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { DraftMeta, DraftRecord, DraftStatus } from '@arzi/core/types'
import type { DraftStore } from '../../contract'
import { fakeStore, record } from '../../app/appFakes'
import { DraftsSearch } from './DraftsSearch'

const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived']
const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params ? `${key}(${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')})` : `[${key}]`

const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: 'matter', version: 1, entryMode: 'interview', parties: [], caseDetails: {}, diary: [], ...over,
})

// Two drafts whose bodies hold what only the store knows: a party name, a case number and a diary note.
const draftA = record(
  { id: 'a', title: 'Invented writ A', docType: 'petition', court: 'Invented High Court', nextDate: '2026-12-13' },
  body({
    parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    caseDetails: { caseNumber: '१०२४/२०२३' },
    diary: [{ id: 'e1', hearingDate: '2026-12-01', orderNote: 'मामला स्थगित', nextDate: null, courtOrJudge: '',
      toDo: '', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', removedAt: null }],
  }),
)
const draftB = record(
  { id: 'b', title: 'Invented stay application', docType: 'stay', nextDate: '2026-11-30', orderNote: 'bring the order' },
  body({ parties: [{ id: 'p2', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' }] }),
)
const draftC = record({ id: 'c', title: 'Invented filed appeal', status: 'filed', docType: 'first_appeal' }, body())

// Fable 12: the search and the filters come only from 8 drafts, so five spare drafts that no search here finds stand
// beside the three above.
const spares = [1, 2, 3, 4, 5].map((n) =>
  record({ id: `s${n}`, title: `Spare matter ${n}`, docType: 'rejoinder', nextDate: '2027-06-01' }, body()))
const stored = (): { store: DraftStore; rows: Map<string, DraftRecord> } => fakeStore([draftA, draftB, draftC, ...spares])

const renderList = (over: { store?: DraftStore | null; drafts?: DraftMeta[]; today?: string } = {}) => {
  const fake = stored()
  const store = over.store === undefined ? fake.store : over.store
  const drafts = over.drafts ?? [...fake.rows.values()].map((r) => r.meta)
  render(
    <DraftsSearch
      drafts={drafts}
      today={over.today ?? '2026-12-13'}
      store={store}
      onOpen={vi.fn()}
      onUpdateMeta={vi.fn()}
      statuses={statuses}
      t={t}
    />,
  )
  return fake
}

// Decision F-D: a row is opened by one button covering it, named with the draft's title. So the title a row is read
// by is that button's name, the first button of the row (the Edit dates fold follows it).
const titles = (): string[] =>
  screen.queryAllByRole('listitem').map((row) => within(row).getAllByRole('button')[0]?.getAttribute('aria-label') ?? '')

const search = (text: string): void => {
  fireEvent.change(screen.getByLabelText('[draft_search.label]'), { target: { value: text } })
}

const filtersButton = (count: number): HTMLElement =>
  screen.getByRole('button', { name: t('design_e.filters', { count }) })

const openFilters = (count = 0): void => {
  fireEvent.click(filtersButton(count))
}

describe('DraftsSearch', () => {
  it('keeps the search field in sight and folds the other filters behind their count', async () => {
    renderList()
    // The search field is always in sight.
    expect(screen.getByLabelText('[draft_search.label]')).toBeInTheDocument()
    // The other filters start folded behind "Filters (0)", and the fold is closed.
    expect(screen.getByLabelText('[draft_search.type]')).not.toBeVisible()
    expect(screen.getByLabelText('[draft_search.next_date]')).not.toBeVisible()
    expect(screen.getByLabelText('[draft_search.state]')).not.toBeVisible()
    expect(filtersButton(0)).toHaveAttribute('aria-expanded', 'false')
    // Opening the fold shows the three filters beside the list.
    openFilters()
    expect(filtersButton(0)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('[draft_search.type]')).toBeVisible()
    expect(screen.getByLabelText('[draft_search.next_date]')).toBeVisible()
    expect(screen.getByLabelText('[draft_search.state]')).toBeVisible()
    // Every draft of the account is shown until a word is typed.
    await waitFor(() => expect(titles()).toHaveLength(8))
    expect(screen.getByText('draft_search.count(shown=8,total=8)')).toBeInTheDocument()
  })

  it('counts the filters that are not at their default, and not the words in the search field', async () => {
    renderList()
    await waitFor(() => expect(titles()).toHaveLength(8))
    openFilters(0)
    search('writ')
    expect(filtersButton(0)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('[draft_search.type]'), { target: { value: 'stay' } })
    expect(filtersButton(1)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('[draft_search.next_date]'), { target: { value: 'week' } })
    expect(filtersButton(2)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '[draft_search.clear]' }))
    expect(filtersButton(0)).toBeInTheDocument()
  })

  it('finds an old draft by the court in its body when its meta has no court', async () => {
    const old = record({ id: 'old', title: 'Invented old petition', docType: 'petition' },
      body({ caseDetails: { court: 'Invented Waqf Tribunal' } }))
    const fake = fakeStore([old, draftA, draftB, draftC, ...spares])
    render(
      <DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today="2026-12-13" store={fake.store}
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={t} />,
    )
    await waitFor(() => expect(titles()).toHaveLength(9))
    search('waqf tribunal')
    expect(titles()).toEqual(['Invented old petition'])
    // A meta court is still found, and the body court does not hide it.
    search('high court')
    expect(titles()).toEqual(['Invented writ A'])
  })

  it('finds a draft by a party name, a case number and a diary note, which only its stored body holds', async () => {
    renderList()
    await waitFor(() => expect(titles()).toHaveLength(8))

    search('quillfeather')
    expect(titles()).toEqual(['Invented writ A'])

    // The case number is stored in Devanagari digits and typed in Latin ones.
    search('1024')
    expect(titles()).toEqual(['Invented writ A'])
    search('१०२४/२०२३')
    expect(titles()).toEqual(['Invented writ A'])

    // A diary note in Hindi.
    search('स्थगित')
    expect(titles()).toEqual(['Invented writ A'])

    // A word of the list row's own note.
    search('BRING ORDER')
    expect(titles()).toEqual(['Invented stay application'])
  })

  it('asks every word of the query to be found and says so when none is', async () => {
    renderList()
    await waitFor(() => expect(titles()).toHaveLength(8))
    search('zorvan mirel')
    expect(titles()).toEqual([])
    expect(screen.getByText('[draft_search.none]')).toBeInTheDocument()
    expect(screen.queryByText('[draft_search.empty]')).not.toBeInTheDocument()
  })

  it('finds a draft by its title, its court and its type of document without reading a body', async () => {
    // No store at all: the list of the account is all that is read, exactly as version 1 saved it.
    renderList({ store: null })
    search('writ')
    expect(titles()).toEqual(['Invented writ A'])
    search('high court')
    expect(titles()).toEqual(['Invented writ A'])
    search('stay application')
    expect(titles()).toEqual(['Invented stay application'])
    // A body-only word is not found without the store.
    search('quillfeather')
    expect(titles()).toEqual([])
  })

  it('narrows by type, by the next date and by finished or not, and clears them all at once', async () => {
    renderList()
    await waitFor(() => expect(titles()).toHaveLength(8))
    openFilters(0)

    fireEvent.change(screen.getByLabelText('[draft_search.type]'), { target: { value: 'stay' } })
    expect(titles()).toEqual(['Invented stay application'])
    fireEvent.change(screen.getByLabelText('[draft_search.type]'), { target: { value: '' } })

    // Today is Sunday 2026-12-13: the sooner date is today, the earlier one is past.
    fireEvent.change(screen.getByLabelText('[draft_search.next_date]'), { target: { value: 'week' } })
    expect(titles()).toEqual(['Invented writ A'])
    fireEvent.change(screen.getByLabelText('[draft_search.next_date]'), { target: { value: 'past' } })
    expect(titles()).toEqual(['Invented stay application'])
    fireEvent.change(screen.getByLabelText('[draft_search.next_date]'), { target: { value: 'none' } })
    expect(titles()).toEqual(['Invented filed appeal'])
    fireEvent.change(screen.getByLabelText('[draft_search.next_date]'), { target: { value: '' } })

    fireEvent.change(screen.getByLabelText('[draft_search.state]'), { target: { value: 'finished' } })
    expect(titles()).toEqual(['Invented filed appeal'])
    fireEvent.change(screen.getByLabelText('[draft_search.state]'), { target: { value: 'open' } })
    // The five spare drafts are open too.
    expect([...titles()].sort()).toEqual(['Invented stay application', 'Invented writ A',
      ...spares.map((spare) => spare.meta.title)].sort())

    // The one clear control empties the field and every filter.
    search('zorvan')
    expect(titles()).toEqual(['Invented writ A'])
    fireEvent.click(screen.getByRole('button', { name: '[draft_search.clear]' }))
    expect(screen.getByLabelText('[draft_search.label]')).toHaveValue('')
    expect(screen.getByLabelText('[draft_search.state]')).toHaveValue('')
    await waitFor(() => expect(titles()).toHaveLength(8))
  })

  it('reads a store that cannot be read as no bodies, and never hides the list for it', async () => {
    const broken = { ...stored().store, get: async () => { throw new Error('the store is busy') } } as DraftStore
    const drafts = [draftA.meta, draftB.meta, draftC.meta, ...spares.map((spare) => spare.meta)]
    render(
      <DraftsSearch drafts={drafts} today="2026-12-13" store={broken} onOpen={vi.fn()} onUpdateMeta={vi.fn()}
        statuses={statuses} t={t} />,
    )
    // The list still works from the meta: a title is found and a body-only name is not.
    search('invented writ')
    expect(titles()).toEqual(['Invented writ A'])
    search('quillfeather')
    expect(titles()).toEqual([])
  })

  it('reads a damaged body as nothing to search, so the list still answers', async () => {
    const damaged = fakeStore([
      record({ id: 'a', title: 'Invented writ A' }, { parties: 'not a list', caseDetails: 9, diary: 'not a list' }),
      record({ id: 'b', title: 'Invented stay application' }, null as unknown as Record<string, unknown>),
      ...spares,
      record({ id: 's6', title: 'Spare matter 6', docType: 'rejoinder', nextDate: '2027-06-01' }, body()),
    ])
    render(
      <DraftsSearch drafts={[...damaged.rows.values()].map((r) => r.meta)} today="2026-12-13" store={damaged.store}
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={t} />,
    )
    await waitFor(() => expect(titles()).toHaveLength(8))
    search('invented')
    expect(titles()).toHaveLength(2)
  })

  it('says every word in Hindi when the catalogue is bound to Hindi', () => {
    const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params)
    const fake = stored()
    render(
      <DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today="2026-12-13" store={fake.store}
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={hi} />,
    )
    expect(screen.getByLabelText(translate('hi', 'draft_search.label'))).toBeInTheDocument()
    // The filters are folded behind the Hindi heading, which says how many are set.
    fireEvent.click(screen.getByRole('button', { name: translate('hi', 'design_e.filters', { count: 0 }) }))
    const type = screen.getByLabelText(translate('hi', 'draft_search.type'))
    expect(within(type).getByRole('option', { name: translate('hi', 'draft_search.any') })).toBeInTheDocument()
    const next = screen.getByLabelText(translate('hi', 'draft_search.next_date'))
    for (const key of ['draft_search.next.week', 'draft_search.next.month', 'draft_search.next.past',
      'draft_search.next.none']) {
      expect(within(next).getByRole('option', { name: translate('hi', key) })).toBeInTheDocument()
    }
    // Clear stands beside the search only while something is narrowed: absent at first, then in Hindi once typed.
    expect(screen.queryByRole('button', { name: translate('hi', 'draft_search.clear') })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(translate('hi', 'draft_search.label')), { target: { value: 'invented' } })
    expect(screen.getByRole('button', { name: translate('hi', 'draft_search.clear') })).toBeInTheDocument()
  })

  it('keeps the search words on this device only: nothing is written to the store', async () => {
    const fake = renderList()
    await waitFor(() => expect(titles()).toHaveLength(8))
    search('quillfeather')
    expect(titles()).toEqual(['Invented writ A'])
    expect(fake.store.replaceIf).not.toHaveBeenCalled()
    expect(fake.store.put).not.toHaveBeenCalled()
    expect(fake.store.remove).not.toHaveBeenCalled()
    // Nothing of the search reached the browser's own storage either.
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.length).toBe(0)
  })

  it('shows every live draft once the count drops from 8 to 7, and starts afresh when it climbs back', async () => {
    const fake = stored()
    const all = [...fake.rows.values()].map((r) => r.meta)
    const props = { today: '2026-12-13', store: fake.store, onOpen: vi.fn(), onUpdateMeta: vi.fn(), statuses, t }
    const view = render(<DraftsSearch drafts={all} {...props} />)
    await waitFor(() => expect(titles()).toHaveLength(8))
    search('zorvan')
    openFilters(0)
    fireEvent.change(screen.getByLabelText('[draft_search.state]'), { target: { value: 'open' } })
    expect(titles()).toEqual(['Invented writ A'])

    // One spare draft is deleted elsewhere (a sync, another tab): seven are left and the tools stand aside.
    const seven = all.map((meta) => (meta.id === 's5' ? { ...meta, deleted: true } : meta))
    view.rerender(<DraftsSearch drafts={seven} {...props} />)
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
    // No hidden word or filter narrows the list: all seven live drafts show, the filed one included.
    expect([...titles()].sort()).toEqual(seven.filter((meta) => !meta.deleted).map((meta) => meta.title).sort())
    expect(titles()).toHaveLength(7)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Back at eight, the tools return empty, not with the old words and filters.
    view.rerender(<DraftsSearch drafts={all} {...props} />)
    expect(screen.getByLabelText('[draft_search.label]')).toHaveValue('')
    expect(filtersButton(0)).toBeInTheDocument()
    await waitFor(() => expect(titles()).toHaveLength(8))
  })
})
