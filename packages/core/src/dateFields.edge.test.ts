// Piece N-6-date-fields: the hard edges the given test does not reach (surrounding spaces, a frozen values object,
// unknown keys, leap days). No date arithmetic is expected anywhere in the result.
import { describe, expect, it } from 'vitest'
import type { DateFieldDef } from './doctype'
import { dateFieldsView } from './dateFields'

const FIELDS: DateFieldDef[] = [
  { key: 'order_date', label: 'Date of the order', required: true },
  { key: 'notice_date', label: 'Date of the notice', required: false },
]
const TODAY = '2026-12-13'

describe('dateFieldsView, hard edges', () => {
  it('trims before it decides anything', () => {
    expect(dateFieldsView(FIELDS, { order_date: '\t 2024-02-29 \n' }, TODAY, false).rows[0]).toEqual({
      key: 'order_date', label: 'Date of the order', required: true, value: '2024-02-29', status: 'ok',
    })
    expect(dateFieldsView(FIELDS, { order_date: ' 31/12/2026 ' }, TODAY, false).rows[0]!.status).toBe('not_a_date')
    expect(dateFieldsView(FIELDS, { order_date: '   ' }, TODAY, false).rows[0]!.status).toBe('empty')
  })

  it('reads a frozen values object without touching it', () => {
    const values = Object.freeze({ order_date: ' 2026-12-01 ', notice_date: 'x', stray: '2026-01-01' })
    const view = dateFieldsView(FIELDS, values, TODAY, false)
    expect(view.rows.map((row) => [row.key, row.value, row.status])).toEqual([
      ['order_date', '2026-12-01', 'ok'],
      ['notice_date', 'x', 'not_a_date'],
    ])
    expect(view.missingRequired).toEqual([])
    expect(values).toEqual({ order_date: ' 2026-12-01 ', notice_date: 'x', stray: '2026-01-01' })
  })

  it.each([
    ['2024-02-29', 'ok'],
    ['2026-02-29', 'not_a_date'],
    ['2028-02-29', 'after_today'],
    ['2026-12-13', 'ok'],
    ['2026-12-12', 'ok'],
  ])('%s is %s against today 2026-12-13', (value, status) => {
    expect(dateFieldsView(FIELDS, { order_date: value }, TODAY, false).rows[0]!.status).toBe(status)
  })

  it('never calls a required field missing once a real date is typed, even a later one', () => {
    expect(dateFieldsView(FIELDS, { order_date: '2028-02-29' }, TODAY, false).missingRequired).toEqual([])
    expect(dateFieldsView(FIELDS, { order_date: '2026-02-29' }, TODAY, false).missingRequired).toEqual(['order_date'])
  })

  it('holds no period, last day or count of days for any pair of dates', () => {
    const view = dateFieldsView(FIELDS, { order_date: '2024-02-29', notice_date: '2026-12-13' }, TODAY, true)
    expect(JSON.stringify(view)).not.toMatch(/2024-03|2024-04|\b\d+ ?days?\b/)
    for (const row of view.rows) expect(Object.keys(row).sort()).toEqual(['key', 'label', 'required', 'status', 'value'])
  })

  it('keeps definition order whatever order the values arrive in', () => {
    const view = dateFieldsView(FIELDS, { notice_date: '2026-12-01', order_date: '2026-12-02' }, TODAY, false)
    expect(view.rows.map((row) => row.key)).toEqual(['order_date', 'notice_date'])
  })
})
