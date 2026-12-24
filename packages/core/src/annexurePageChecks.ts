// S3A-3-PAGES. Contract: annexureRuleFormat.ts. pages_missing, pages_overlap and pages_index_step: the page numbers the
// advocate recorded against the index order of the list. A warning, never a stop. Pure: no I/O, no clock.
//
// The rows are the order the index prints (listedAnnexures: `m.annexures` order, but an appeal's ticked impugned
// order or decree stands first). A range counts only when it is whole pages from 1 up
// to 9999 and from is not after to; anything else reads as "no pages recorded" for that row, exactly as a missing range.
// The step rule compares a row's start page with the greatest start page seen before it (not with the greatest end page:
// the pinned case 1..3 then 2..8 says pages_overlap alone, and 1..3 then 3..5 is a shared page, not a step). `before`
// is that greatest start page, so the line stays true as written.
import type { AnnexureRecord, AnnexurePageWarningsFn, AnnexureWarning } from './annexureRuleFormat'
import type * as M from './matter'
import { listedAnnexures } from './pdfJoinPlan'

interface PagesRange {
  readonly from: number
  readonly to: number
}

/** One warning, field by field, so the dismissal key and the words key are passed, never written beside a colon. */
const makeWarning = (id: AnnexureWarning['id'], kind: AnnexureWarning['kind'], dismissal: string, words: string,
  params: Readonly<Record<string, string | number>>, annexureId: string | null): AnnexureWarning =>
  ({ id, kind, key: dismissal, wordKey: words, params, annexureId })

/** A recorded range, or null when the recorded value is not a range of whole pages. */
const rangeOf = (record: AnnexureRecord | undefined): PagesRange | null => {
  const pages = record?.pages
  if (pages === null || pages === undefined) return null
  const { from, to } = pages
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null
  if (from < 1 || from > to || to > 9999) return null
  return { from, to }
}

/** One row of the list as these checks read it: an entry that is not an object or holds no text id is a damaged row and
 *  is dropped on its own (annexureRuleFormat.ts, decisions 2 and 7), never a throw. */
const readRows = (m: M.MatterBodyV1): { readonly id: string; readonly label: string; readonly impugned: boolean }[] => {
  if (!Array.isArray(m.annexures)) return []
  const rows: { readonly id: string; readonly label: string; readonly impugned: boolean }[] = []
  for (const entry of m.annexures as readonly unknown[]) {
    if (entry === null || typeof entry !== 'object') continue
    const row = entry as { id?: unknown; label?: unknown; impugned?: unknown }
    if (typeof row.id !== 'string') continue
    rows.push({ id: row.id, label: typeof row.label === 'string' ? row.label : '', impugned: row.impugned === true })
  }
  return rows
}

/** What the caller recorded for one row, or nothing when the caller handed in no readable records at all. */
const recordFor = (records: ReadonlyMap<string, AnnexureRecord>, id: string): AnnexureRecord | undefined => {
  const get = (records as { get?: unknown } | null | undefined)?.get
  return typeof get === 'function' ? records.get(id) : undefined
}

export const annexurePageWarnings: AnnexurePageWarningsFn = (m, records) => {
  const warnings: AnnexureWarning[] = []
  // A body handed in without a list of annexures (a caller that skips parseMatterBody) is a draft with no rows, never
  // a throw: the number checks guard the same way.
  const rows = listedAnnexures(m.docTypeId ?? 'petition', readRows(m))
    .map((row) => ({ row, range: rangeOf(recordFor(records, row.id)) }))
  if (rows.length === 0) return warnings

  // pages_missing: one line for the draft while no row records a range, otherwise one line per row that records none.
  const placed = rows.filter((entry) => entry.range !== null)
  if (placed.length === 0) {
    warnings.push(makeWarning('pages_missing', 'not_recorded', 'pages_missing|-|',
      'annexure_rules.not_recorded.pages', {}, null))
  } else {
    for (const { row, range } of rows) {
      if (range !== null) continue
      warnings.push(makeWarning('pages_missing', 'warn', `pages_missing|${row.id}|`,
        'annexure_rules.warn.pages_missing', { label: row.label }, row.id))
    }
  }

  // pages_overlap: one line against the later row of each pair that shares a page, naming the smallest shared page.
  const seenKeys = new Set<string>()
  for (let later = 0; later < rows.length; later += 1) {
    const laterRow = rows[later]
    if (laterRow === undefined || laterRow.range === null) continue
    for (let earlier = 0; earlier < later; earlier += 1) {
      const earlierRow = rows[earlier]
      if (earlierRow === undefined || earlierRow.range === null) continue
      const page = Math.max(earlierRow.range.from, laterRow.range.from)
      if (page > Math.min(earlierRow.range.to, laterRow.range.to)) continue
      const key = `pages_overlap|${laterRow.row.id}|${page}`
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      warnings.push(makeWarning('pages_overlap', 'warn', key, 'annexure_rules.warn.pages_overlap',
        { label: laterRow.row.label, other: earlierRow.row.label, page }, laterRow.row.id))
    }
  }

  // pages_index_step: the start page must rise with the list against the greatest start page seen before the row.
  let highestFrom: number | null = null
  let highestLabel = ''
  for (const { row, range } of rows) {
    if (range === null) continue
    if (highestFrom !== null && range.from <= highestFrom) {
      warnings.push(makeWarning('pages_index_step', 'warn', `pages_index_step|${row.id}|${range.from}`,
        'annexure_rules.warn.pages_index_step',
        { label: row.label, other: highestLabel, page: range.from, before: highestFrom }, row.id))
    }
    if (highestFrom === null || range.from > highestFrom) {
      highestFrom = range.from
      highestLabel = row.label
    }
  }

  return warnings
}
