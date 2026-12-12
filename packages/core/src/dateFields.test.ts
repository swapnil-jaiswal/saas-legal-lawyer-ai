// Piece N-6-date-fields (core half). Fails today: dateFieldsView is a stub.
import { describe, expect, it } from 'vitest'
import type { DateFieldDef } from './doctype'
import { dateFieldsView } from './dateFields'

const FIELDS: DateFieldDef[] = [
  { key: 'order_date', label: 'Date of the order', required: true },
  { key: 'notice_date', label: 'Date of the notice', required: false },
]
const TODAY = '2026-12-13'

describe('dateFieldsView', () => {
  it('lists every field in definition order with the trimmed value and its status', () => {
    expect(dateFieldsView(FIELDS, { order_date: ' 2026-12-01 ' }, TODAY, true)).toEqual({
      rows: [
        { key: 'order_date', label: 'Date of the order', required: true, value: '2026-12-01', status: 'ok' },
        { key: 'notice_date', label: 'Date of the notice', required: false, value: '', status: 'empty' },
      ],
      missingRequired: [],
      showLimitationNotice: true,
    })
  })

  it.each([
    ['2026-12-13', 'ok'], ['2026-12-14', 'after_today'], ['2027-01-01', 'after_today'], ['2026-02-29', 'not_a_date'],
    ['2028-02-29', 'after_today'], ['2024-02-29', 'ok'], ['13/12/2026', 'not_a_date'], ['2026-1-5', 'not_a_date'],
    ['   ', 'empty'], ['yesterday', 'not_a_date'],
  ])('%s is %s', (value, status) => {
    expect(dateFieldsView(FIELDS, { order_date: value }, TODAY, false).rows[0]!.status).toBe(status)
  })

  it('names a required field that is empty or not a date, never an optional one, never one after today', () => {
    expect(dateFieldsView(FIELDS, {}, TODAY, false).missingRequired).toEqual(['order_date'])
    expect(dateFieldsView(FIELDS, { order_date: '31-12-2026' }, TODAY, false).missingRequired).toEqual(['order_date'])
    expect(dateFieldsView(FIELDS, { order_date: '2026-12-31', notice_date: 'x' }, TODAY, false).missingRequired).toEqual([])
  })

  it('shows the limitation notice only when the definition asks, whatever the dates say', () => {
    expect(dateFieldsView(FIELDS, {}, TODAY, false).showLimitationNotice).toBe(false)
    expect(dateFieldsView([], {}, TODAY, true)).toEqual({ rows: [], missingRequired: [], showLimitationNotice: true })
  })

  it('ignores values for keys the definition does not have and does not change the values given', () => {
    const values = Object.freeze({ order_date: '2026-12-01', stray: '2026-01-01' })
    const view = dateFieldsView(FIELDS, values, TODAY, false)
    expect(view.rows.map((r) => r.key)).toEqual(['order_date', 'notice_date'])
    expect(values).toEqual({ order_date: '2026-12-01', stray: '2026-01-01' })
  })

  it('computes no period: the view holds no number of days, no last date and no field beyond the contract', () => {
    const view = dateFieldsView(FIELDS, { order_date: '2026-01-10', notice_date: '2026-02-10' }, TODAY, true)
    expect(Object.keys(view).sort()).toEqual(['missingRequired', 'rows', 'showLimitationNotice'])
    for (const row of view.rows) expect(Object.keys(row).sort()).toEqual(['key', 'label', 'required', 'status', 'value'])
    expect(JSON.stringify(view)).not.toMatch(/2026-0[3-9]|2026-1[0-2]|\b\d+ ?days?\b/)
  })
})
