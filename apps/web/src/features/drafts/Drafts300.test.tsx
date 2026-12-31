// Three hundred drafts, forty of them with a date in the next month: the Drafts list, its search and filters, and
// the Due view. One typed letter is counted in renders (through the catalogue words only a row asks for) and in
// store reads, never in milliseconds. Also the keyboard order of the list and the search of a Hindi title and a
// party name typed in the other script. All data is invented.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { DraftRecord, DraftStatus } from '@arzi/core/types'
import { fakeStore, record } from '../../app/appFakes'
import { DraftsSearch } from './DraftsSearch'
import { DraftsList } from './DraftsList'
import { DueList } from './DueList'

const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived']
const TODAY = '2026-12-13'

// Calls of the catalogue are counted; the words only a row asks for count the row renders.
const rowKeys = (key: string): boolean => key.startsWith('doctype.short.') || key.startsWith('stagesix_home.edited.')
const makeT = () => {
  const calls: string[] = []
  const t = (key: string, params?: Readonly<Record<string, string | number>>): string => {
    calls.push(key)
    return params ? `${key}(${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')})` : `[${key}]`
  }
  return { t, calls, rowRenders: () => calls.filter(rowKeys).length }
}

const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: 'matter', version: 1, entryMode: 'interview', parties: [], caseDetails: {}, diary: [], ...over,
})

// 300 drafts: the first forty have a next date in January 2027 (the next month from 13 December 2026), the rest none.
const stamp = (n: number): string => `2026-11-${String(1 + (n % 27)).padStart(2, '0')}T10:00:00.000Z`
const drafts300 = (): DraftRecord[] => Array.from({ length: 300 }, (_, i) => {
  const n = i + 1
  const id = `d${String(n).padStart(3, '0')}`
  const nextDate = n <= 40 ? `2027-01-${String(1 + (n % 28)).padStart(2, '0')}` : null
  return record({
    id,
    title: `Invented matter ${String(n).padStart(3, '0')}`,
    docType: n % 2 === 0 ? 'petition' : 'stay',
    dueDate: null,
    nextDate,
    updatedAt: stamp(n),
    revision: n,
  }, body())
})

const titlesOf = (): string[] =>
  Array.from(document.querySelectorAll('li.draft-row > div > .draft-row__open'))
    .map((button) => button.getAttribute('aria-label') ?? '')

const rowCount = (): number => document.querySelectorAll('li.draft-row').length

const fake300 = () => fakeStore(drafts300())

describe('three hundred drafts', () => {
  it('lists every draft and counts them', async () => {
    const fake = fake300()
    const { t } = makeT()
    render(<DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today={TODAY} store={fake.store}
      onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={t} />)
    expect(rowCount()).toBe(300)
    expect(document.body.textContent).toContain('draft_search.count(shown=300,total=300)')
    // The store was read once for each draft at load.
    expect(fake.store.get).toHaveBeenCalledTimes(300)
  })

  it('keeps the type and next-month filters, and the store read once', async () => {
    const fake = fake300()
    const { t } = makeT()
    render(<DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today={TODAY} store={fake.store}
      onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={t} />)
    const filters = document.querySelector('button[aria-controls$="-filters-body"]') as HTMLButtonElement
    fireEvent.click(filters)
    const type = document.querySelector('select[id$="-type"]') as HTMLSelectElement
    fireEvent.change(type, { target: { value: 'stay' } })
    expect(rowCount()).toBe(150)
    expect(document.body.textContent).toContain('draft_search.count(shown=150,total=300)')
    // "This month" holds none of the forty January dates; with the type filter it leaves nothing.
    const next = document.querySelector('select[id$="-next"]') as HTMLSelectElement
    fireEvent.change(next, { target: { value: 'month' } })
    expect(document.body.textContent).toContain('[draft_search.none]')
    expect(rowCount()).toBe(0)
    // The store was not read again by the filters.
    expect(fake.store.get).toHaveBeenCalledTimes(300)
  })

  it('counts rows re-rendered and store reads for one typed letter', async () => {
    const fake = fake300()
    const { t, rowRenders } = makeT()
    render(<DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today={TODAY} store={fake.store}
      onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={t} />)
    expect(rowCount()).toBe(300)
    const readsBefore = fake.store.get.mock.calls.length
    const rendersBefore = rowRenders()
    // One letter every title holds: the same 300 rows stay shown.
    fireEvent.change(document.querySelector('input[type="search"]')!, { target: { value: 'I' } })
    expect(rowCount()).toBe(300)
    // No row was drawn again, and the store was not read again.
    expect(rowRenders() - rendersBefore).toBe(0)
    expect(fake.store.get.mock.calls.length - readsBefore).toBe(0)
  })

  it('keeps the list to one row in the tab order and moves with the arrow keys', () => {
    const rows = [...fake300().rows.values()].map((r) => r.meta)
    render(<DraftsList drafts={rows} today={TODAY} onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />)
    const list = document.querySelector('ul.row-list')!
    const tabbable = Array.from(list.querySelectorAll('button')).filter((b) => b.tabIndex >= 0)
    expect(tabbable.length).toBeLessThanOrEqual(2)
    const first = tabbable[0]!
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    const items = list.querySelectorAll('li.draft-row')
    const second = items[1]!.querySelector('button.draft-row__open')!
    expect(document.activeElement).toBe(second)
    expect((second as HTMLElement).tabIndex).toBe(0)
    expect(Array.from(list.querySelectorAll('button')).filter((b) => b.tabIndex >= 0).length).toBeLessThanOrEqual(2)
  })

  it('leaves the arrow keys inside an open Dates form to the form', () => {
    const rows = [...fake300().rows.values()].map((r) => r.meta)
    render(<DraftsList drafts={rows} today={TODAY} onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />)
    const firstRow = document.querySelector('li.draft-row')!
    fireEvent.click(firstRow.querySelector('button.draft-row__dates')!)
    const status = firstRow.querySelector('select') as HTMLSelectElement
    status.focus()
    // ArrowDown in the status select moves the select's own value: the list must leave the key to it and keep focus.
    expect(fireEvent.keyDown(status, { key: 'ArrowDown' })).toBe(true)
    expect(document.activeElement).toBe(status)
    const note = firstRow.querySelector('input') as HTMLInputElement
    note.focus()
    expect(fireEvent.keyDown(note, { key: 'Home' })).toBe(true)
    expect(document.activeElement).toBe(note)
    // The row's own buttons still walk the list.
    const second = document.querySelectorAll('li.draft-row')[1]!.querySelector('button.draft-row__open') as HTMLButtonElement
    firstRow.querySelector<HTMLButtonElement>('button.draft-row__open')!.focus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(second)
  })

  it('shows the forty next-month drafts of three hundred in the Due view', () => {
    const rows = [...fake300().rows.values()].map((r) => r.meta)
    render(<DueList items={rows} today={TODAY} onOpen={vi.fn()} statuses={statuses} onUpdateMeta={vi.fn()} />)
    const later = screen.getByRole('heading', { name: 'Later' }).closest('section')!
    expect(within(later).getAllByRole('listitem')).toHaveLength(40)
    const nodate = screen.getByRole('heading', { name: 'No date set' }).closest('section')!
    expect(within(nodate).getAllByRole('listitem')).toHaveLength(260)
  })

  it('finds a Hindi title and a Hindi party name typed in Latin letters', async () => {
    const hindiTitle = record({ id: 'h1', title: 'राम कुमार की याचिका', docType: 'petition', dueDate: null,
      updatedAt: '2026-12-01T10:00:00.000Z' },
    body({ parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'सीता देवी', aliases: [], description: '' }] }))
    const spares = [1, 2, 3, 4, 5, 6, 7].map((n) => record({ id: `s${n}`, title: `Invented spare ${n}`, dueDate: null }, body()))
    const fake = fakeStore([hindiTitle, ...spares])
    const { t } = makeT()
    render(<DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today={TODAY} store={fake.store}
      onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={t} />)
    await waitFor(() => expect(document.querySelectorAll('li.draft-row').length).toBe(8))
    const typed = (value: string): string[] => {
      fireEvent.change(screen.getByLabelText('[draft_search.label]'), { target: { value } })
      return titlesOf()
    }
    expect(typed('ram kumar')).toContain('राम कुमार की याचिका')
    expect(typed('sita')).toContain('राम कुमार की याचिका')
    expect(typed('ram')).toHaveLength(1)
  })

  it('finds a title and a party name stored in Latin letters typed in Devanagari', async () => {
    const latin = record({ id: 'l1', title: 'Sita Devi petition', docType: 'petition', dueDate: null,
      updatedAt: '2026-12-01T10:00:00.000Z' },
    body({ parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Sita Devi', aliases: [], description: '' }] }))
    const spares = [1, 2, 3, 4, 5, 6, 7].map((n) => record({ id: `s${n}`, title: `Invented spare ${n}`, dueDate: null }, body()))
    const fake = fakeStore([latin, ...spares])
    const { t } = makeT()
    render(<DraftsSearch drafts={[...fake.rows.values()].map((r) => r.meta)} today={TODAY} store={fake.store}
      onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} t={t} />)
    await waitFor(() => expect(document.querySelectorAll('li.draft-row').length).toBe(8))
    const typed = (value: string): string[] => {
      fireEvent.change(screen.getByLabelText('[draft_search.label]'), { target: { value } })
      return titlesOf()
    }
    expect(typed('सीता')).toContain('Sita Devi petition')
    expect(typed('सीता देवी')).toEqual(['Sita Devi petition'])
    expect(typed('sita')).toContain('Sita Devi petition')
  })
})
