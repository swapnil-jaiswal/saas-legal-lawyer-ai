// S3A-4-RECORDS. Contract: annexureRuleFormat.ts. What the advocate recorded about each annexure, read and written
// tolerantly, and translation_missing, true_copy_missing and page_illegible built on it. Pure: no I/O, no clock.
//
// The details live in the body key ANNEXURE_RECORDS_KEY, never on the Annexure row: parseAnnexures rebuilds every row
// from its known keys, so a row field would be dropped on the next save (annexureRuleFormat.ts, decision 2). A field
// that no annexure records is ONE line for the draft, never one per annexure (decision 3).
import { ANNEXURE_RECORDS_KEY, ANNEXURE_RECORDS_KIND, EMPTY_ANNEXURE_RECORD } from './annexureRuleFormat'
import type {
  AnnexureContentWarningsFn, AnnexureLanguage, AnnexureRecord, AnnexureRuleId, AnnexureWarning,
  ReadAnnexureRecordsFn, WithAnnexureRecordFn,
} from './annexureRuleFormat'
import type * as M from './matter'

const RECORDS_VERSION = 1
const MIN_PAGE = 1
const MAX_PAGE = 9999

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** An own key only: an inherited name (including '__proto__' from Object.prototype) is not a stored record. */
const own = (obj: Record<string, unknown>, key: string): unknown =>
  Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined

/** An own key set on a plain object, even for a name that would otherwise reach the prototype. */
const put = (obj: Record<string, unknown>, key: string, value: unknown): void => {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true })
}

// ---------------------------------------------------------------------------------------------------------------
// One field, read on its own. Shared by the read and the write, so a written record reads back as it was written.

const readLanguage = (v: unknown): AnnexureLanguage | null => (v === 'en' || v === 'other' ? v : null)
const readFlag = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null)

const readPage = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= MIN_PAGE && v <= MAX_PAGE ? v : null

const readPages = (v: unknown): AnnexureRecord['pages'] => {
  if (!isObj(v)) return null
  const from = readPage(v.from)
  const to = readPage(v.to)
  if (from === null || to === null || from > to) return null
  return { from, to }
}

/** Whole page numbers in 1..9999, duplicates removed, ascending. A bad entry is dropped on its own. */
const readIllegible = (v: unknown): readonly number[] => {
  if (!Array.isArray(v)) return []
  const pages = new Set<number>()
  for (const entry of v) {
    const page = readPage(entry)
    if (page !== null) pages.add(page)
  }
  return [...pages].sort((a, b) => a - b)
}

const readRecord = (v: Record<string, unknown>): AnnexureRecord => ({
  language: readLanguage(v.language),
  translation: readFlag(v.translation),
  trueCopy: readFlag(v.trueCopy),
  pages: readPages(v.pages),
  illegiblePages: readIllegible(v.illegiblePages),
})

// ---------------------------------------------------------------------------------------------------------------
// The store. `m[ANNEXURE_RECORDS_KEY] = { kind, version, byId }`.

const rawStore = (m: M.MatterBodyV1): unknown => (m as unknown as Record<string, unknown>)[ANNEXURE_RECORDS_KEY]

/** The store's byId as stored, or null when the store cannot be read at all (a damaged store is replaced, not repaired). */
const storeOf = (m: M.MatterBodyV1): Record<string, unknown> | null => {
  const raw = rawStore(m)
  if (!isObj(raw)) return null
  if (raw.kind !== ANNEXURE_RECORDS_KIND || raw.version !== RECORDS_VERSION) return null
  return isObj(raw.byId) ? raw.byId : null
}

// One row of the list as these checks read it: an entry that is not an object, or holds no text id, is a damaged row
// and is dropped on its own (annexureRuleFormat.ts, decisions 2 and 7), never a throw.
const rowsOf = (m: M.MatterBodyV1): { readonly id: string; readonly label: string }[] => {
  if (!Array.isArray(m.annexures)) return []
  const rows: { readonly id: string; readonly label: string }[] = []
  for (const entry of m.annexures as readonly unknown[]) {
    if (entry === null || typeof entry !== 'object') continue
    const row = entry as { id?: unknown; label?: unknown }
    if (typeof row.id !== 'string') continue
    rows.push({ id: row.id, label: typeof row.label === 'string' ? row.label : '' })
  }
  return rows
}

export const annexureRecordsOf: ReadAnnexureRecordsFn = (m) => {
  const records = new Map<string, AnnexureRecord>()
  const byId = storeOf(m)
  if (byId === null) return records
  // A record of the wrong type is dropped on its own and the rest is kept (annexureRuleFormat.ts, decisions 2 and 7):
  // one damaged entry in a hand-edited backup or a partial sync must never read as "nothing recorded" for every
  // annexure of the draft. The loop below already reads only the rows on the list and only own, object-shaped entries.
  for (const row of rowsOf(m)) {
    if (typeof row.id !== 'string') continue
    const stored = own(byId, row.id)
    if (isObj(stored) && !records.has(row.id)) records.set(row.id, readRecord(stored))
  }
  return records
}

export const withAnnexureRecord: WithAnnexureRecordFn = (m, id, patch) => {
  // Every own record of the store is kept, the given id changed; a record of an id no longer on the list stays too.
  const byId: Record<string, unknown> = {}
  const stored = storeOf(m)
  if (stored !== null) {
    for (const [key, value] of Object.entries(stored)) {
      if (isObj(value)) put(byId, key, readRecord(value))
    }
  }
  const given: Record<string, unknown> = isObj(patch) ? patch : {}
  const before = isObj(own(byId, id)) ? (own(byId, id) as AnnexureRecord) : EMPTY_ANNEXURE_RECORD
  const has = (key: keyof AnnexureRecord): boolean => Object.prototype.hasOwnProperty.call(given, key)
  const next: AnnexureRecord = {
    language: has('language') ? readLanguage(given.language) : before.language,
    translation: has('translation') ? readFlag(given.translation) : before.translation,
    trueCopy: has('trueCopy') ? readFlag(given.trueCopy) : before.trueCopy,
    pages: has('pages') ? readPages(given.pages) : before.pages,
    illegiblePages: has('illegiblePages') ? readIllegible(given.illegiblePages) : before.illegiblePages,
  }
  put(byId, id, next)
  const nextBody: Record<string, unknown> = { ...(m as unknown as Record<string, unknown>) }
  put(nextBody, ANNEXURE_RECORDS_KEY, { kind: ANNEXURE_RECORDS_KIND, version: RECORDS_VERSION, byId })
  return nextBody as unknown as M.MatterBodyV1
}

// ---------------------------------------------------------------------------------------------------------------
// The three checks, in rule order.

const recordOf = (records: ReadonlyMap<string, AnnexureRecord>, id: string): AnnexureRecord => {
  const get = (records as { get?: unknown } | null | undefined)?.get
  if (typeof get !== 'function') return EMPTY_ANNEXURE_RECORD
  return records.get(id) ?? EMPTY_ANNEXURE_RECORD
}

type Row = { readonly id: string; readonly label: string; readonly record: AnnexureRecord }

const warning = (id: AnnexureRuleId, kind: AnnexureWarning['kind'], key: string, wordKey: string,
  params: Readonly<Record<string, string | number>>, annexureId: string | null): AnnexureWarning =>
  ({ id, kind, key, wordKey, params, annexureId })

export const annexureContentWarnings: AnnexureContentWarningsFn = (m, records) => {
  const found: AnnexureWarning[] = []
  const rows: Row[] = rowsOf(m).map((row) => ({ id: row.id, label: row.label, record: recordOf(records, row.id) }))
  if (rows.length === 0) return found

  // translation_missing: a single line while no annexure records its language, then one line per copy to translate.
  if (rows.every((row) => row.record.language === null)) {
    found.push(warning('translation_missing', 'not_recorded', 'translation_missing|-|',
      'annexure_rules.not_recorded.translation', {}, null))
  } else {
    for (const row of rows) {
      if (row.record.language !== 'other' || row.record.translation === true) continue
      found.push(warning('translation_missing', 'warn', `translation_missing|${row.id}|`,
        'annexure_rules.warn.translation_missing', { label: row.label }, row.id))
    }
  }

  // true_copy_missing: the same shape. A recorded "not marked" always warns; a silence warns once some row records
  // the marking (a row that says nothing next to a marked copy is a gap the advocate is asked about).
  const someMarked = rows.some((row) => row.record.trueCopy === true)
  if (rows.every((row) => row.record.trueCopy === null)) {
    found.push(warning('true_copy_missing', 'not_recorded', 'true_copy_missing|-|',
      'annexure_rules.not_recorded.true_copy', {}, null))
  } else {
    for (const row of rows) {
      if (row.record.trueCopy === true) continue
      if (row.record.trueCopy === null && !someMarked) continue
      found.push(warning('true_copy_missing', 'warn', `true_copy_missing|${row.id}|`,
        'annexure_rules.warn.true_copy_missing', { label: row.label }, row.id))
    }
  }

  // page_illegible: one line per page the advocate recorded. Nothing recorded is no line at all.
  for (const row of rows) {
    for (const page of row.record.illegiblePages) {
      found.push(warning('page_illegible', 'warn', `page_illegible|${row.id}|${page}`,
        'annexure_rules.warn.page_illegible', { label: row.label, page }, row.id))
    }
  }
  return found
}
