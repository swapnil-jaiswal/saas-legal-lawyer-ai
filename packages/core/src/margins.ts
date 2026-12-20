// Per-document margin override, entered in inches and laid over the court template's margins (stored in mm).
// Pure: no I/O, no clock, no DOM. With no override every function leaves the template untouched, so a document
// without an override exports byte for byte as it did before this feature.
import type { CourtTemplateV1, ProvenanceEntry } from './courtFormat'

export const MM_PER_INCH = 25.4
export const MARGIN_MIN_IN = 0.25
export const MARGIN_MAX_IN = 3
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

/** Every fault of a stored override, naming paths only, never values. Empty when usable. */
export const validateMarginOverride = (raw: unknown): string[] => {
  if (!isObj(raw)) return ['margins is not an object']
  const errors: string[] = []
  for (const key of MARGIN_OVERRIDE_KEYS) {
    const problem = marginRangeProblem(raw[key])
    if (problem !== null) errors.push(`margins.${key} ${problem}`)
  }
  return errors
}

/** Tolerant read: a valid override or null. Never throws. Absent or damaged reads as no override. */
export const readMarginOverride = (raw: unknown): MarginOverride | null => {
  if (!isObj(raw)) return null
  const out: Record<string, number> = {}
  for (const key of MARGIN_OVERRIDE_KEYS) {
    const value = raw[key]
    if (marginRangeProblem(value) !== null) return null
    out[key] = value as number
  }
  return out as unknown as MarginOverride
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
 */
export function applyMarginOverride<T extends CourtTemplateV1>(template: T, override: MarginOverride | null | undefined): T {
  if (override === null || override === undefined) return template
  const mm = overrideToMm(override)
  const copy = structuredClone(template)
  copy.margins = { ...copy.margins, ...mm }
  const provenance: Record<string, ProvenanceEntry> = { ...copy.provenance }
  for (const key of MARGIN_OVERRIDE_KEYS) {
    provenance[`margins.${SIDE_MM[key]}`] = chosenByAdvocate()
  }
  copy.provenance = provenance
  return copy
}
