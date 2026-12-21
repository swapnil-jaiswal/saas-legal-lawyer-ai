// Per-document margin override, entered in inches and laid over the court template's margins (stored in mm).
// Pure: no I/O, no clock, no DOM. With no override every function leaves the template untouched, so a document
// without an override exports byte for byte as it did before this feature.
import type { CourtTemplateV1, ProvenanceEntry } from './courtFormat'
import type { PaperSize } from './types'
import { MIN_TEXT_HEIGHT_MM, MIN_TEXT_WIDTH_MM } from './pageFormat'

export const MM_PER_INCH = 25.4
// Decision (review n21): a margin the advocate enters, or a draft stores, is 0.25 to 3 inches a side (one rule for
// both). The earlier range of 0 to 3.15 inches (the page-settings range of 0 to 80 mm) let two 3.15 inch sides leave
// no text room. A stored value outside the range is never dropped silently: the settings say so (storedMarginsOutOfRange).
export const MARGIN_MIN_IN = 0.25
export const MARGIN_MAX_IN = 3
const STORED_MIN_IN = 0
const STORED_MAX_IN = 3.15
export const MARGIN_SOURCE = 'Margins chosen by the advocate' as const

export interface MarginOverride {
  topIn: number
  bottomIn: number
  leftIn: number
  rightIn: number
}
export interface MarginMm {
  topMm: number
  bottomMm: number
  leftMm: number
  rightMm: number
}
export const MARGIN_OVERRIDE_KEYS = ['topIn', 'bottomIn', 'leftIn', 'rightIn'] as const
export type MarginOverrideKey = (typeof MARGIN_OVERRIDE_KEYS)[number]

const SIDE_MM: Readonly<Record<MarginOverrideKey, keyof MarginMm>> = {
  topIn: 'topMm', bottomIn: 'bottomMm', leftIn: 'leftMm', rightIn: 'rightMm',
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** A millimetre value to inches, rounded to a thousandth so 38.1 mm reads as 1.5 and not 1.4999999. */
export const mmToInches = (mm: number): number => Math.round((mm / MM_PER_INCH) * 1000) / 1000

/** Inches to millimetres, rounded to two decimals (a hundredth of a millimetre is far below a twip). */
export const inchesToMm = (inches: number): number => Math.round(inches * MM_PER_INCH * 100) / 100

/** The four sides in inches as the shipped court template sets them. */
export const defaultMarginInches = (template: Pick<CourtTemplateV1, 'margins'>): MarginOverride => ({
  topIn: mmToInches(template.margins.topMm),
  bottomIn: mmToInches(template.margins.bottomMm),
  leftIn: mmToInches(template.margins.leftMm),
  rightIn: mmToInches(template.margins.rightMm),
})

/** null when the value is usable, else the problem code. Range is 0.25 to 3 inches inclusive. */
export const marginRangeProblem = (value: unknown): 'not_a_number' | 'too_small' | 'too_large' | null => {
  if (!isNum(value)) return 'not_a_number'
  if (value < MARGIN_MIN_IN) return 'too_small'
  if (value > MARGIN_MAX_IN) return 'too_large'
  return null
}

/**
 * Text typed in a margin field to inches, or null when it is not a plain decimal. A comma is a decimal separator,
 * so "1,5" is 1.5; one separator at most, digits only, no sign, exponent or unit. The range is not checked here.
 */
export const parseMarginText = (text: string): number | null => {
  const trimmed = text.trim()
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return null
  const n = Number(trimmed.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/**
 * Every fault of a stored override, naming paths only, never values. Empty when usable. A stored draft may hold the
 * earlier range of 0 to 3.15 inches so it still opens (a fault here would refuse the draft); readMarginOverride reads
 * such a value as no override, and the settings name it (storedMarginsOutOfRange).
 */
export const validateMarginOverride = (raw: unknown): string[] => {
  if (!isObj(raw)) return ['margins is not an object']
  const errors: string[] = []
  for (const key of MARGIN_OVERRIDE_KEYS) {
    const value = raw[key]
    const problem = !isNum(value) ? 'not_a_number' : value < STORED_MIN_IN ? 'too_small' : value > STORED_MAX_IN ? 'too_large' : null
    if (problem !== null) errors.push(`margins.${key} ${problem}`)
  }
  return errors
}

/** Tolerant read: a valid override or null. Never throws. Absent or damaged reads as no override. */
export const readMarginOverride = (raw: unknown): MarginOverride | null => {
  if (!isObj(raw)) return null
  try {
    const out: Record<string, number> = {}
    for (const key of MARGIN_OVERRIDE_KEYS) {
      const value = raw[key]
      if (marginRangeProblem(value) !== null) return null
      out[key] = value as number
    }
    return out as unknown as MarginOverride
  } catch {
    // A hostile object whose side getters throw must still read as no override, never crash the draft.
    return null
  }
}

/**
 * The text room left after an override on the paper the file prints on: null when it holds at least the minimum room
 * across and down, else the direction that is too small. Same minimums as applyPageValues, re-run because an
 * override is laid over the template after the page values have been checked.
 */
export const marginRoomProblem = (template: Pick<CourtTemplateV1, 'margins' | 'paper'>,
  override: MarginOverride, paperSize: PaperSize): 'text_too_narrow' | 'text_too_short' | null => {
  const option = template.paper.options.find((o) => o.size === paperSize)
  if (option === undefined) return null
  const mm = overrideToMm(override)
  const round2 = (n: number): number => Math.round(n * 100) / 100
  if (round2(option.widthMm - mm.leftMm - mm.rightMm) < MIN_TEXT_WIDTH_MM) return 'text_too_narrow'
  if (round2(option.heightMm - mm.topMm - mm.bottomMm) < MIN_TEXT_HEIGHT_MM) return 'text_too_short'
  return null
}

/** The override in millimetres for the document model and the Word writer. */
export const overrideToMm = (override: MarginOverride): MarginMm => ({
  topMm: inchesToMm(override.topIn),
  bottomMm: inchesToMm(override.bottomIn),
  leftMm: inchesToMm(override.leftIn),
  rightMm: inchesToMm(override.rightIn),
})

const chosenByAdvocate = (): ProvenanceEntry => ({
  origin: 'lawyer', source: MARGIN_SOURCE, checkedOn: null, confirmed: true, note: null,
})

/**
 * The template with the four body margins replaced, on a copy, with provenance marked chosen by the advocate on
 * each exact path. With no override the template given is returned as it is (same reference), so nothing changes.
 * When `defaults` is given, a side whose override equals the default shown in inches keeps the template's exact
 * millimetre margin, so keeping an unedited side never shifts it by the display rounding.
 */
export function applyMarginOverride<T extends CourtTemplateV1>(template: T, override: MarginOverride | null | undefined,
  defaults?: MarginOverride | null): T {
  if (override === null || override === undefined) return template
  const mm = overrideToMm(override)
  if (defaults !== null && defaults !== undefined) {
    for (const key of MARGIN_OVERRIDE_KEYS) {
      if (override[key] === defaults[key]) mm[SIDE_MM[key]] = template.margins[SIDE_MM[key]]
    }
  }
  const copy = structuredClone(template)
  copy.margins = { ...copy.margins, ...mm }
  const provenance: Record<string, ProvenanceEntry> = { ...copy.provenance }
  for (const key of MARGIN_OVERRIDE_KEYS) {
    provenance[`margins.${SIDE_MM[key]}`] = chosenByAdvocate()
  }
  copy.provenance = provenance
  return copy
}

/**
 * Where a draft keeps its margins. `margins` is the one value shared by both papers, written by builds before each
 * document had its own; `marginsByDoc` holds one entry per document id (petition, stay, ...). An entry of null means
 * "this document uses the court default", which hides the shared value for that document alone.
 */
export interface MarginStore {
  margins?: MarginOverride
  marginsByDoc?: Record<string, MarginOverride | null>
}

const has = (o: object, key: string): boolean => Object.prototype.hasOwnProperty.call(o, key)

/** The accepted override of one document: its own entry if it has one, else the old shared value, else null. */
export const marginsForDocument = (store: MarginStore, documentId: string): MarginOverride | null => {
  const byDoc = store.marginsByDoc
  if (isObj(byDoc) && has(byDoc, documentId)) return readMarginOverride(byDoc[documentId])
  return readMarginOverride(store.margins)
}

/**
 * The sides of the value that applies to one document (the same one marginsForDocument reads) that hold a number
 * outside 0.25 to 3 inches. readMarginOverride drops such a value, so the settings use this list to say why.
 */
export const storedMarginsOutOfRange = (store: MarginStore, documentId: string): { key: MarginOverrideKey; inches: number }[] => {
  const byDoc = store.marginsByDoc
  const raw: unknown = isObj(byDoc) && has(byDoc, documentId) ? byDoc[documentId] : store.margins
  if (!isObj(raw)) return []
  const out: { key: MarginOverrideKey; inches: number }[] = []
  for (const key of MARGIN_OVERRIDE_KEYS) {
    const value = raw[key]
    if (isNum(value) && marginRangeProblem(value) !== null) out.push({ key, inches: value })
  }
  return out
}

/**
 * The store after one document's margins change, as a new object. The other documents read exactly what they read
 * before, including an old shared value, which is left where it is. null resets this document to the court default.
 */
export const withDocumentMargins = (store: MarginStore, documentId: string, next: MarginOverride | null): MarginStore => {
  const entries: [string, MarginOverride | null][] = isObj(store.marginsByDoc)
    ? Object.entries(store.marginsByDoc).filter(([key]) => key !== documentId) as [string, MarginOverride | null][]
    : []
  // A reset only needs an entry when the shared value would otherwise come back for this document.
  if (next !== null) entries.push([documentId, { ...next }])
  else if (store.margins !== undefined) entries.push([documentId, null])
  const out: MarginStore = {}
  if (store.margins !== undefined) out.margins = store.margins
  if (entries.length > 0) out.marginsByDoc = Object.fromEntries(entries)
  return out
}
