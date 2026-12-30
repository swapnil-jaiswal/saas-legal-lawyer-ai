// The one repair of a stored draft's details. Every read and write of the device's store and every draft read from Drive
// goes through it, so one damaged detail never makes a whole backup unreadable and never stops a sync.
//
// The rules: words are never cut or dropped; a damaged mark never hides a draft; and the answer depends on the record
// alone (no clock, no random id), because the store compares save counts on repaired records and two devices must
// repair the same draft the same way.
//
// Left alone on purpose: a bad or missing date (clearBadDraftDates) and a missing paper size (normalizeDraftForRestore),
// which the export and restore screens repair and name to the advocate; and an over-long note, whose words are kept.
import type { DraftRecord } from './types'
import { isIsoDate, isIsoDateTime } from './drafts'
import { validateMarginOverride } from './margins'
import { isTemplateCourtValue } from './draftCourt'

/** The title of a draft whose own title was empty or not text. */
export const REPAIRED_TITLE = 'Untitled draft'

/** The save-count entry a draft gets when its own counts were damaged, so no other copy is read as ahead of it. */
export const REPAIRED_VERSION_KEY = 'repaired'

const EPOCH = '1970-01-01T00:00:00.000Z'
const STATUSES: readonly unknown[] = ['in_progress', 'ready', 'filed', 'archived']
const PAPER_SIZES: readonly unknown[] = ['A4', 'legal']
// A date, a time and a zone (Z or an offset). Only the shape is read here; the instant comes from Date.parse.
const STAMP = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

const hasKey = (object: object, key: string): boolean => Object.prototype.hasOwnProperty.call(object, key)

const isExactCount = (count: unknown): count is number => Number.isSafeInteger(count) && (count as number) >= 1

const isDamagedMargins = (value: unknown): boolean => validateMarginOverride(value).length > 0

// Fields the app fills in by itself, and the choices set beside them (the grounds numbering, the general
// application's sides): a string under one of these is not the advocate's typed words. The one list sync reads too,
// so a new app-set field is named here once and never counts as the lawyer's words anywhere.
const APP_FIELD = /^(kind|version|entryMode|status|source|role|docType|language|draftLanguage|draftNumerals|id|ids|groundsNumbering|applicationSides)$|(Id|Ids|At)$/
// Whole containers the app fills in itself: a paper's link back to its case and its register state, the settings a
// draft carries (page values, paper order and date style) and the "Before filing" ticks. Choices, never words.
const APP_TREE = /^(caseLink|caseRegister|links|link|pageSettings|paperChoices|filingChecks|stayFilingChecks)$/

/** True when the value holds any typed words apart from the app's own fields, the app-set choices included. */
export const bodyHasTypedWords = (value: unknown, field = ''): boolean => {
  if (APP_TREE.test(field)) return false
  if (typeof value === 'string') return !APP_FIELD.test(field) && value.trim() !== ''
  if (typeof value !== 'object' || value === null) return false
  return Object.entries(value).some(([key, inner]) =>
    // A Court or Bench the chosen court template filled in is an app setting, like the other app fields; a
    // court or bench the advocate typed is words.
    !(field === 'caseDetails' && (key === 'court' || key === 'bench') && typeof inner === 'string'
      && isTemplateCourtValue(key, inner))
    && bodyHasTypedWords(inner, Array.isArray(value) ? field : key))
}

/** The stamp as this app's own instant text, when it reads as one; else null. */
const readableStamp = (value: unknown): string | null => {
  if (isIsoDateTime(value)) return value
  if (typeof value !== 'string') return null
  const match = STAMP.exec(value)
  if (!match || !isIsoDate(match[1])) return null
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return null
  const text = new Date(time).toISOString()
  return isIsoDateTime(text) ? text : null
}

/** The stamp itself, else the other stamp, else a fixed instant that is the same on every device. */
const pickStamp = (own: unknown, other: unknown): string => readableStamp(own) ?? readableStamp(other) ?? EPOCH

/** The draft with its damaged details repaired, as a new record; the same record when nothing is damaged. */
export const repairDraft = (draft: DraftRecord): DraftRecord => {
  const input: unknown = draft
  if (!isPlainObject(input) || !isPlainObject(input.meta)) return draft
  // A version written as the text "1" is version 1, so it is repaired and returned as 1 like any other.
  if (typeof input.schemaVersion === 'string' && input.schemaVersion.trim() === '1') {
    return repairDraft({ ...input, schemaVersion: 1 } as unknown as DraftRecord)
  }
  if (input.schemaVersion !== 1) return draft
  const meta = input.meta
  if (typeof meta.id !== 'string' || meta.id.trim() === '') return draft

  const fixed: Record<string, unknown> = { ...meta }
  let changed = false
  const set = (key: string, value: unknown): void => {
    fixed[key] = value
    changed = true
  }
  const drop = (key: string): void => {
    delete fixed[key]
    changed = true
  }

  if (typeof meta.title !== 'string' || meta.title.trim() === '') set('title', REPAIRED_TITLE)
  if (!STATUSES.includes(meta.status)) set('status', 'in_progress')
  if (typeof meta.urgent !== 'boolean') set('urgent', false)
  if (typeof meta.deleted !== 'boolean') set('deleted', false)
  if (typeof meta.orderNote !== 'string') set('orderNote', '')
  if (hasKey(meta, 'paperSize') && !PAPER_SIZES.includes(meta.paperSize)) drop('paperSize')
  if (meta.margins !== undefined && isDamagedMargins(meta.margins)) drop('margins')

  if (meta.marginsByDoc !== undefined) {
    if (!isPlainObject(meta.marginsByDoc)) drop('marginsByDoc')
    else {
      const entries = Object.entries(meta.marginsByDoc)
      if (entries.some(([, entry]) => entry !== null && isDamagedMargins(entry))) {
        set('marginsByDoc', Object.fromEntries(entries.map(([doc, entry]) => [doc, entry !== null && isDamagedMargins(entry) ? null : entry])))
      }
    }
  }

  const createdAt = pickStamp(meta.createdAt, meta.updatedAt)
  const updatedAt = pickStamp(meta.updatedAt, meta.createdAt)
  if (createdAt !== meta.createdAt) set('createdAt', createdAt)
  if (updatedAt !== meta.updatedAt) set('updatedAt', updatedAt)

  // The counts are checked first; a sum that is not a safe integer is replaced by the repair mark alone.
  const entries = isPlainObject(meta.versions) ? Object.entries(meta.versions) : null
  const soundEntries = (entries ?? []).filter(([, count]) => isExactCount(count))
  const versionsDamaged = entries === null || soundEntries.length !== entries.length || (entries.length === 0 && meta.revision !== 0)
  let versions: Record<string, unknown> = versionsDamaged ? { ...Object.fromEntries(soundEntries), [REPAIRED_VERSION_KEY]: 1 } : (meta.versions as Record<string, unknown>)
  let total = Object.values(versions).reduce<number>((sum, count) => sum + (count as number), 0)
  if (!Number.isSafeInteger(total)) {
    versions = { [REPAIRED_VERSION_KEY]: 1 }
    total = 1
  }
  if (versions !== meta.versions) set('versions', versions)
  if (meta.revision !== total) set('revision', total)

  const bodyMissing = input.body === undefined || input.body === null
  let body = input.body
  let bodyChanged = false
  // A grounds choice set by the app is not words: on a body with no typed words it is dropped, so the flag never
  // makes an empty body hold content on its own (a fresh petition body with nothing in it stays empty).
  if (isPlainObject(body) && hasKey(body, 'groundsNumbering') && !bodyHasTypedWords(body)) {
    const { groundsNumbering: _dropped, ...rest } = body
    body = rest
    bodyChanged = true
  }
  if (!changed && !bodyMissing && !bodyChanged) return draft
  return { ...input, meta: fixed, body: bodyMissing ? {} : body } as unknown as DraftRecord
}
