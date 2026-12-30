// Piece N-8-tracker-web. Fails today: TrackerFilters, TrackerTable and WeekView are stubs.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { TrackedMeta, TrackerRow, WeekView as Week } from '@arzi/core/signaturesNext'
import { TrackerFilters } from './TrackerFilters'
import { TrackerTable } from './TrackerTable'
import { WeekView } from './WeekView'

const DOC_TYPE_TITLES: Readonly<Record<string, string>> = {
  'doctype.title.petition': 'Writ petition',
  'doctype.title.stay': 'Stay application',
}
const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params ? `[${key} ${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(' ')}]`
    : DOC_TYPE_TITLES[key] ?? `[${key}]`
const meta = (id: string, over: Partial<TrackedMeta> = {}): TrackedMeta => ({
  id, title: `Draft ${id}`, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
  paperSize: 'A4', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  versions: { d1: 1 }, revision: 1, deleted: false, ...over,
})
const row = (m: TrackedMeta, over: Partial<TrackerRow> = {}): TrackerRow =>
  ({ meta: m, docType: m.docType ?? 'petition', court: m.court ?? null, due: m.dueDate, overdue: false, ...over })

describe('TrackerFilters', () => {
  const options = { docTypes: ['petition', 'stay'], courts: ['Court A'] }
  const statuses = ['in_progress', 'ready', 'filed', 'archived'] as const

  it('offers a labelled select for type, court and status, with an "any" first choice', () => {
    render(<TrackerFilters t={t} value={{}} options={options} statuses={[...statuses]} onChange={() => undefined} />)
    // No filter is set, so the filters start folded behind "Filters (0)".
    expect(screen.getByLabelText('[tracker.filter.doc_type]')).not.toBeVisible()
    const toggle = screen.getByRole('button', { name: t('design_e.filters', { count: 0 }) })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const type = screen.getByLabelText('[tracker.filter.doc_type]')
    expect(type).toBeVisible()
    // A type is shown by its definition's title, as everywhere else; the value behind it stays the id.
    expect(within(type).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['[tracker.filter.any]', 'Writ petition', 'Stay application'])
    const status = screen.getByLabelText('[tracker.filter.status]')
    expect(within(status).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['[tracker.filter.any]', '[status.in_progress]', '[status.ready]', '[status.filed]', '[status.archived]'])
    expect(screen.getByLabelText('[tracker.filter.court]')).toBeInTheDocument()
  })

  it('counts every filter not at its default and starts open when one is already set', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <TrackerFilters t={t} value={{}} options={options} statuses={[...statuses]} onChange={onChange} />,
    )
    const toggle = (): HTMLElement => screen.getByRole('button', { name: t('design_e.filters', { count: 2 }) })
    expect(screen.getByRole('button', { name: t('design_e.filters', { count: 0 }) })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('design_e.filters', { count: 0 }) }))
    rerender(<TrackerFilters t={t} value={{ court: 'Court A', urgentOnly: true }} options={options}
      statuses={[...statuses]} onChange={onChange} />)
    expect(screen.getByRole('button', { name: t('design_e.filters', { count: 2 }) })).toBeInTheDocument()
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    // A fresh filter row whose value already holds a filter opens at its first render.
    screen.getByRole('button', { name: t('design_e.filters', { count: 2 }) })
    const fresh = render(
      <TrackerFilters t={t} value={{ dueFrom: '2026-12-14' }} options={options} statuses={[...statuses]} onChange={onChange} />,
    )
    const opened = within(fresh.container).getByRole('button', { name: t('design_e.filters', { count: 1 }) })
    expect(opened).toHaveAttribute('aria-expanded', 'true')
    expect(within(fresh.container).getByLabelText('[tracker.filter.due_from]')).toBeInTheDocument()
    // Clearing every filter brings the count back to zero.
    fireEvent.click(within(fresh.container).getByRole('button', { name: '[tracker.filter.clear]' }))
    expect(onChange).toHaveBeenLastCalledWith({})
  })

  it('sends the whole next filter on each change, and drops a field set back to any', () => {
    const onChange = vi.fn()
    const { rerender } = render(<TrackerFilters t={t} value={{ urgentOnly: true }} options={options} statuses={[...statuses]} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('[tracker.filter.doc_type]'), { target: { value: 'stay' } })
    expect(onChange).toHaveBeenLastCalledWith({ urgentOnly: true, docType: 'stay' })
    rerender(<TrackerFilters t={t} value={{ docType: 'stay' }} options={options} statuses={[...statuses]} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('[tracker.filter.doc_type]'), { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith({})
  })

  it('shows each type by its title and keeps the id as the value, and names an unknown one by its id', () => {
    render(<TrackerFilters t={t} value={{ docType: 'retired_type' }}
      options={{ docTypes: ['retired_type', 'stay'], courts: [] }} statuses={[...statuses]} onChange={() => undefined} />)
    const type = screen.getByLabelText('[tracker.filter.doc_type]') as HTMLSelectElement
    expect(within(type).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['[tracker.filter.any]', 'retired_type', 'Stay application'])
    // The filter travels as the stored id, so a draft keeps being found by it.
    expect([...type.options].map((o) => o.value)).toEqual(['', 'retired_type', 'stay'])
  })

  it('has an urgent-only checkbox, two date inputs and a clear button that empties the filter', () => {
    const onChange = vi.fn()
    render(<TrackerFilters t={t} value={{ court: 'Court A' }} options={options} statuses={[...statuses]} onChange={onChange} />)
    fireEvent.click(screen.getByLabelText('[tracker.filter.urgent_only]'))
    expect(onChange).toHaveBeenLastCalledWith({ court: 'Court A', urgentOnly: true })
    fireEvent.change(screen.getByLabelText('[tracker.filter.due_from]'), { target: { value: '2026-12-14' } })
    expect(onChange).toHaveBeenLastCalledWith({ court: 'Court A', dueFrom: '2026-12-14' })
    expect(screen.getByLabelText('[tracker.filter.due_to]')).toHaveAttribute('type', 'date')
    fireEvent.click(screen.getByRole('button', { name: '[tracker.filter.clear]' }))
    expect(onChange).toHaveBeenLastCalledWith({})
  })
})

describe('TrackerTable', () => {
  it('shows one row per tracker row in the order given, with the columns named through t', () => {
    const rows = [
      row(meta('a', { urgent: true, nextDate: '2026-12-15', orderNote: 'Listed for orders', court: 'Court A', docType: 'stay' })),
      row(meta('b', { dueDate: '2026-12-01' }), { overdue: true }),
    ]
    render(<TrackerTable t={t} rows={rows} today="2026-12-16" onOpen={() => undefined} />)
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['[tracker.col.title]', '[tracker.col.doc_type]', '[tracker.col.court]', '[tracker.col.status]',
      '[tracker.col.due]', '[tracker.col.next_date]', '[tracker.col.order_note]'])
    const body = screen.getAllByRole('row').slice(1)
    expect(body).toHaveLength(2)
    expect(body[0]).toHaveTextContent('Draft a')
    expect(body[0]).toHaveTextContent('[tracker.urgent]')
    expect(body[0]).toHaveTextContent('15 [screen_date.month.dec] 2026')
    expect(body[0]).toHaveTextContent('Listed for orders')
    expect(body[0]).toHaveTextContent('Court A')
    expect(body[1]).toHaveTextContent('[tracker.overdue]')
    expect(body[1]).not.toHaveTextContent('[tracker.urgent]')
  })

  it('shows the draft due date and the next date each in its own column', () => {
    const m = meta('a', { dueDate: '2027-02-12', nextDate: '2027-02-10' });
    render(<TrackerTable t={t} rows={[row(m, { due: '2027-02-10' })]} today="2027-02-05" onOpen={() => undefined} />);
    const cells = [...screen.getAllByRole('row')[1]!.querySelectorAll('td')];
    expect(cells[4]!).toHaveTextContent('12 [screen_date.month.feb] 2027');
    expect(cells[4]!).not.toHaveTextContent('10 [screen_date.month.feb] 2027');
    expect(cells[5]!).toHaveTextContent('10 [screen_date.month.feb] 2027');
  });

  it('opens a draft from its title button with its id', () => {
    const onOpen = vi.fn()
    render(<TrackerTable t={t} rows={[row(meta('a'))]} today="2026-12-16" onOpen={onOpen} />)
    const button = screen.getByRole('button', { name: 'Draft a' })
    fireEvent.click(button)
    // The clicked button is passed as the opener: a pointer click does not focus it in every browser.
    expect(onOpen).toHaveBeenCalledWith('a', button)
  })

  it('shows a type by the title of its definition, and one this build does not know by its id', () => {
    const rows = [row(meta('a', { docType: 'stay' })), row(meta('b', { docType: 'retired_type' }))]
    render(<TrackerTable t={t} rows={rows} today="2026-12-16" onOpen={() => undefined} />)
    const body = screen.getAllByRole('row').slice(1)
    expect(body[0]).toHaveTextContent('Stay application')
    expect(body[0]).not.toHaveTextContent('stay')
    expect(body[1]).toHaveTextContent('retired_type')
  })

  it('says there is nothing to show when there are no rows', () => {
    const { container } = render(<TrackerTable t={t} rows={[]} today="2026-12-16" onOpen={() => undefined} />);
    expect(screen.getByText('[tracker.no_drafts]')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    // The shared empty state is used, inside the tracker-table wrapper the print styles look for.
    expect(container.querySelector('.empty-state')).not.toBeNull();
    expect(container.querySelector('.tracker-table')).not.toBeNull();
  });

  it('carries the tracker-table class on its table', () => {
    const { container } = render(<TrackerTable t={t} rows={[row(meta('a'))]} today="2026-12-16" onOpen={() => undefined} />);
    expect(container.querySelector('table.tracker-table')).not.toBeNull();
  });

  it('shows a document type on a Hindi screen with the English term in brackets', () => {
    const hi = (key: string) => translate('hi', key)
    const rows = [row(meta('a', { docType: 'petition' })), row(meta('b', { docType: 'stay' }))]
    render(<TrackerTable t={hi} rows={rows} today="2026-12-16" onOpen={() => undefined} />)
    const body = screen.getAllByRole('row').slice(1)
    expect(body[0]).toHaveTextContent('रिट याचिका (Writ petition)')
    expect(body[1]).toHaveTextContent('स्थगन आवेदन (Stay application)')
    render(<TrackerFilters t={hi} value={{}} options={{ docTypes: ['petition', 'stay'], courts: [] }}
      statuses={['in_progress', 'ready', 'filed', 'archived']} onChange={() => undefined} />)
    fireEvent.click(screen.getAllByRole('button', { name: hi('design_e.filters') })[0]!)
    const type = screen.getByLabelText('दस्तावेज़ का प्रकार')
    expect(within(type).getAllByRole('option').map((o) => o.textContent))
      .toContain('रिट याचिका (Writ petition)')
  })

  it('gives each cell its column label so a phone can stack the row as a card', () => {
    render(<TrackerTable t={t} rows={[row(meta('a', { court: 'Court A' }))]} today="2026-12-16" onOpen={() => undefined} />)
    const cells = [...screen.getAllByRole('row')[1]!.querySelectorAll('td')]
    expect(cells.map((cell) => cell.getAttribute('data-label'))).toEqual([
      '[tracker.col.title]', '[tracker.col.doc_type]', '[tracker.col.court]', '[tracker.col.status]',
      '[tracker.col.due]', '[tracker.col.next_date]', '[tracker.col.order_note]',
    ])
  })
})

describe('WeekView', () => {
  const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']
  const week: Week = { monday: '2026-12-14', sunday: '2026-12-20',
    overdue: [row(meta('late', { dueDate: '2026-12-01' }), { overdue: true })],
    days: days.map((date) => ({ date, rows: date === '2026-12-16' ? [row(meta('wed', { dueDate: date }))] : [] })) }

  it('heads the view with the week and lists overdue drafts first', () => {
    render(<WeekView t={t} week={week} onOpen={() => undefined} />)
    expect(screen.getByRole('heading', { name: '[tracker.week_of monday=14 [screen_date.month.dec] 2026 sunday=20 [screen_date.month.dec] 2026]' })).toBeInTheDocument()
    const sections = screen.getAllByRole('region')
    expect(sections).toHaveLength(8)
    expect(sections[0]).toHaveAccessibleName('[tracker.overdue_heading]')
    expect(within(sections[0]!).getByRole('button', { name: 'Draft late' })).toBeInTheDocument()
  })

  it('gives each day a region named by its weekday and date, Monday first, with an empty note on a free day', () => {
    render(<WeekView t={t} week={week} onOpen={() => undefined} />)
    const sections = screen.getAllByRole('region').slice(1)
    expect(sections[0]).toHaveAccessibleName('[tracker.weekday.mon] 14 [screen_date.month.dec] 2026')
    expect(sections[6]).toHaveAccessibleName('[tracker.weekday.sun] 20 [screen_date.month.dec] 2026')
    expect(within(sections[0]!).getByText('[tracker.nothing_this_day]')).toBeInTheDocument()
    expect(within(sections[2]!).getByRole('button', { name: 'Draft wed' })).toBeInTheDocument()
  })

  it('leaves out the overdue region when nothing is overdue, and opens a draft by id', () => {
    const onOpen = vi.fn()
    render(<WeekView t={t} week={{ ...week, overdue: [] }} onOpen={onOpen} />)
    expect(screen.getAllByRole('region')).toHaveLength(7)
    const button = screen.getByRole('button', { name: 'Draft wed' })
    fireEvent.click(button)
    // The clicked button is passed as the opener: a pointer click does not focus it in every browser.
    expect(onOpen).toHaveBeenCalledWith('wed', button)
  })

  it('carries the week-view class and shows the shared empty state when no day has a draft', () => {
    const emptyWeek: Week = {
      monday: '2026-12-14', sunday: '2026-12-20', overdue: [],
      days: days.map((date) => ({ date, rows: [] })),
    }
    const { container } = render(<WeekView t={t} week={emptyWeek} onOpen={() => undefined} />)
    expect(container.querySelector('.week-view')).not.toBeNull()
    expect(screen.getByText('[design_e.week_empty]')).toBeInTheDocument()
    expect(container.querySelector('.empty-state')).not.toBeNull()
    expect(screen.queryByRole('region')).toBeNull()
  })
});
