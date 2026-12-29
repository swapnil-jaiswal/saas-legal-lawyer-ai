// The date fields of a document type (piece N-6-date-fields). Shows dates; never computes a period from them.
import type { DateFieldDef } from './doctype'
import { isIsoDate } from './drafts'
import type { DateFieldRow, DateFieldStatus, DateFieldsViewFn } from './signaturesNext'
import type { IsoDate } from './types'

// Trimmed text only. An empty string is nothing typed; a real YYYY-MM-DD date later than today is a typing check,
// not a remark about limitation. The comparison is between two ISO date strings, so no date arithmetic is done.
const statusOf = (value: string, today: IsoDate): DateFieldStatus => {
  if (value === '') return 'empty'
  if (!isIsoDate(value)) return 'not_a_date'
  return value > today ? 'after_today' : 'ok'
}

export const dateFieldsView: DateFieldsViewFn = (fields, values, today, limitationCheck) => {
  const rows: DateFieldRow[] = fields.map((field: DateFieldDef) => {
    const value = (values[field.key] ?? '').trim()
    return { key: field.key, label: field.label, required: field.required,
      ...(field.group === undefined ? {} : { group: field.group }), value, status: statusOf(value, today) }
  })
  // A required field is missing when nothing is typed or what is typed is not a date. A date after today is typed
  // and can be corrected by the advocate, so it is never missing.
  const missingRequired = rows
    .filter((row) => row.required && (row.status === 'empty' || row.status === 'not_a_date'))
    .map((row) => row.key)
  return { rows, missingRequired, showLimitationNotice: limitationCheck }
}
