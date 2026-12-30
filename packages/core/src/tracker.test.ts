// Piece N-7-tracker-core. Fails today: every function is a stub.
// Dates: 2026-12-13 is a Sunday, 2026-12-16 a Wednesday, 2026-12-31 a Thursday.
import { describe, expect, it } from 'vitest'
import type { TrackedMeta } from './signaturesNext'
import { trackerOptions, trackerRows, weekView } from './tracker'

const meta = (id: string, over: Partial<TrackedMeta> = {}): TrackedMeta => ({
  id, title: `Draft ${id}`, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
  paperSize: 'A4', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  versions: { d1: 1 }, revision: 1, deleted: false, ...over,
})
const ids = (rows: { meta: { id: string } }[]): string[] => rows.map((r) => r.meta.id)

describe('the sample is in no tracker row, week view or option', () => {
  const sample = meta('sample1', { sample: true, status: 'in_progress', nextDate: '2031-03-05' })
  const ordinary = meta('ordinary', { nextDate: '2031-03-05' })

  it('leaves the sample out of the week view', () => {
    const w = weekView([sample, ordinary], '2031-03-03')
    const weekIds = w.days.flatMap((day) => day.rows.map((row) => row.meta.id))
    expect(weekIds).toEqual(['ordinary'])
    expect(w.overdue.map((row) => row.meta.id)).toEqual([])
  })

  it('leaves the sample out of rows with any filter and out of options', () => {
    expect(ids(trackerRows([sample, ordinary], {}, '2031-03-03'))).toEqual(['ordinary'])
    expect(ids(trackerRows([sample], { status: 'in_progress' }, '2031-03-03'))).toEqual([])
    expect(trackerOptions([sample, ordinary]).courts).toEqual([])
    expect(trackerOptions([sample]).docTypes).toEqual([])
  })
})

describe('trackerRows', () => {
  const drafts = [
    meta('a', { dueDate: '2026-12-20', docType: 'misc_application', court: 'High Court at Testpur' }),
    meta('b', { nextDate: '2026-12-15', urgent: true }),
    meta('c', { dueDate: '2026-12-10', nextDate: '2026-12-30', court: ' high court at testpur ' }),
    meta('d'),
    meta('e', { status: 'filed', dueDate: '2026-12-14' }),
    meta('f', { deleted: true, dueDate: '2026-12-14' }),
    meta('g', { status: 'archived' }),
    meta('h', { status: 'ready', dueDate: '2026-12-20', title: 'Alpha' }),
  ]

  it('lists open drafts: urgent first, then due date, no date last, then title; v1 drafts are petitions', () => {
    const rows = trackerRows(drafts, {}, '2026-12-16')
    expect(ids(rows)).toEqual(['b', 'c', 'h', 'a', 'd'])
    expect(rows[1]).toEqual({ meta: drafts[2], docType: 'petition', court: 'high court at testpur', due: '2026-12-10', overdue: true })
    expect(rows[0]!.due).toBe('2026-12-15')
    expect(rows.find((r) => r.meta.id === 'a')).toMatchObject({ docType: 'misc_application', court: 'High Court at Testpur', overdue: false })
    expect(rows.find((r) => r.meta.id === 'd')).toMatchObject({ due: null, overdue: false, court: null })
  })

  it('shows filed or archived drafts only when that status is asked for, and deleted ones never', () => {
    expect(ids(trackerRows(drafts, { status: 'filed' }, '2026-12-16'))).toEqual(['e'])
    expect(ids(trackerRows(drafts, { status: 'archived' }, '2026-12-16'))).toEqual(['g'])
    expect(ids(trackerRows(drafts, { status: 'ready' }, '2026-12-16'))).toEqual(['h'])
  })

  it('filters by type, by court ignoring case and spaces, and by urgency', () => {
    expect(ids(trackerRows(drafts, { docType: 'petition' }, '2026-12-16'))).toEqual(['b', 'c', 'h', 'd'])
    expect(ids(trackerRows(drafts, { docType: 'misc_application' }, '2026-12-16'))).toEqual(['a'])
    expect(ids(trackerRows(drafts, { court: 'HIGH COURT AT TESTPUR' }, '2026-12-16'))).toEqual(['c', 'a'])
    expect(ids(trackerRows(drafts, { urgentOnly: true }, '2026-12-16'))).toEqual(['b'])
    expect(ids(trackerRows(drafts, { urgentOnly: false }, '2026-12-16'))).toEqual(['b', 'c', 'h', 'a', 'd'])
  })

  it('filters by due date, both ends inclusive; a draft with no due date drops out of any date filter', () => {
    expect(ids(trackerRows(drafts, { dueFrom: '2026-12-15', dueTo: '2026-12-20' }, '2026-12-16'))).toEqual(['b', 'h', 'a'])
    expect(ids(trackerRows(drafts, { dueTo: '2026-12-10' }, '2026-12-16'))).toEqual(['c'])
    expect(ids(trackerRows(drafts, { dueFrom: '2026-12-21' }, '2026-12-16'))).toEqual([])
  })

  it('ignores a due or next date that is not a real date', () => {
    const rows = trackerRows([meta('x', { dueDate: '2026-02-30', nextDate: '2026-12-18' })], {}, '2026-12-16')
    expect(rows[0]!.due).toBe('2026-12-18')
  })

  it('does not reorder or change the list it is given', () => {
    const input = Object.freeze([...drafts])
    trackerRows(input, {}, '2026-12-16')
    expect(input.map((d) => d.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
  })
})

describe('weekView', () => {
  it('runs Monday to Sunday around a Wednesday, places each draft on its due day and lists overdue ones', () => {
    const drafts = [
      meta('mon', { dueDate: '2026-12-14' }), meta('sun', { nextDate: '2026-12-20' }), meta('late', { dueDate: '2026-12-01' }),
      meta('next', { dueDate: '2026-12-21' }), meta('none'), meta('filed', { status: 'filed', dueDate: '2026-12-15' }),
      meta('urgentMon', { dueDate: '2026-12-14', urgent: true }),
    ]
    const w = weekView(drafts, '2026-12-16')
    expect([w.monday, w.sunday]).toEqual(['2026-12-14', '2026-12-20'])
    expect(w.days.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18',
      '2026-12-19', '2026-12-20'])
    expect(w.days.map((d) => ids(d.rows))).toEqual([['urgentMon', 'mon'], [], [], [], [], [], ['sun']])
    expect(ids(w.overdue)).toEqual(['late'])
    expect(w.overdue[0]!.overdue).toBe(true)
  })

  it('a draft due earlier this week, before today, sits on its day and is marked overdue', () => {
    const w = weekView([meta('mon', { dueDate: '2026-12-14' })], '2026-12-16')
    expect(w.days[0]!.rows[0]!.overdue).toBe(true)
    expect(w.overdue).toEqual([])
  })

  it('a Sunday belongs to the week that started the Monday before', () => {
    const w = weekView([], '2026-12-13')
    expect([w.monday, w.sunday]).toEqual(['2026-12-07', '2026-12-13'])
  })

  it('a Monday starts its own week', () => {
    expect(weekView([], '2026-12-14').monday).toBe('2026-12-14')
  })

  it('crosses the year end', () => {
    const w = weekView([meta('ny', { dueDate: '2027-01-01' })], '2026-12-31')
    expect([w.monday, w.sunday]).toEqual(['2026-12-28', '2027-01-03'])
    expect(w.days[4]).toEqual({ date: '2027-01-01', rows: [expect.objectContaining({ due: '2027-01-01', overdue: false })] })
  })

  it('always has seven days', () => {
    expect(weekView([], '2028-02-29').days).toHaveLength(7)
    expect(weekView([], '2028-02-29').monday).toBe('2028-02-28')
  })

  it('places no draft on a blank day when today is no real date', () => {
    const w = weekView([meta('x', { dueDate: '', nextDate: '2027-01-01' })], '2026-02-30')
    expect(w.days.flatMap((day) => day.rows)).toEqual([])
  })
})

describe('a today that is not a real date', () => {
  const drafts = [meta('late', { dueDate: '2026-12-01' }), meta('soon', { nextDate: '2026-12-20' }), meta('none')]
  const unreal = ['not-a-date', '2026-02-30', '']

  // The chosen rule: an unreal today is no date at all, so nothing is overdue and no date is worked out from it.
  it.each(unreal)('marks nothing overdue when today is %j', (today) => {
    const rows = trackerRows(drafts, {}, today)
    expect(rows.map((r) => r.meta.id)).toEqual(['late', 'soon', 'none'])
    expect(rows.map((r) => r.due)).toEqual(['2026-12-01', '2026-12-20', null])
    expect(rows.every((r) => r.overdue === false)).toBe(true)
  })

  it.each(unreal)('returns no NaN date from weekView when today is %j', (today) => {
    const week = weekView(drafts, today)
    expect(JSON.stringify(week)).not.toContain('NaN')
    expect([week.monday, week.sunday]).toEqual(['', ''])
    expect(week.days).toHaveLength(7)
    expect(week.days.every((day) => day.date === '' && day.rows.length === 0)).toBe(true)
    expect(week.overdue).toEqual([])
  })

  it('leaves a real today working as before', () => {
    const week = weekView(drafts, '2026-12-16')
    expect([week.monday, week.sunday]).toEqual(['2026-12-14', '2026-12-20'])
    expect(ids(week.overdue)).toEqual(['late'])
    expect(week.overdue[0]!.overdue).toBe(true)
  })
})

describe('a stored docType that is not a document type', () => {
  const drafts = [
    meta('space', { docType: 'Not A Type' }), meta('long', { docType: 'a'.repeat(41) }),
    meta('proto', { docType: '__proto__' }), meta('ctor', { docType: 'constructor' }), meta('v1'),
  ]

  it('is one unknown value, never the version 1 petition', () => {
    expect(trackerRows(drafts, {}, '2026-12-16').map((r) => [r.meta.id, r.docType])).toEqual([
      ['ctor', 'unknown'], ['long', 'unknown'], ['proto', 'unknown'], ['space', 'unknown'], ['v1', 'petition'],
    ])
  })

  it('is not offered as a filter option', () => {
    expect(trackerOptions(drafts)).toEqual({ docTypes: ['petition'], courts: [] })
  })

  it('does no harm as a prototype key', () => {
    trackerRows(drafts, { docType: '__proto__' }, '2026-12-16')
    trackerOptions(drafts)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.getPrototypeOf({})).toBe(Object.prototype)
    expect(Object.keys(Object.prototype)).toEqual([])
  })
})

describe('trackerOptions', () => {
  it('lists the types and courts of live drafts, sorted, courts trimmed and told apart without case', () => {
    const drafts = [
      meta('a', { docType: 'stay', court: ' Court B ' }), meta('b', { court: 'court b' }), meta('c', { court: 'Court A' }),
      meta('d', { court: '   ' }), meta('e', { deleted: true, docType: 'fafo', court: 'Court Z' }),
    ]
    expect(trackerOptions(drafts)).toEqual({ docTypes: ['petition', 'stay'], courts: ['Court A', 'Court B'] })
    expect(trackerOptions([])).toEqual({ docTypes: [], courts: [] })
  })
})
