// PLAN3 3b/3c: the reading estimate contract, identical in names and shapes to limits.ts on l2/admin-web-reading.
// POST /v1/reading/estimate asks what reading a document of `pages` pages is expected to cost; the answer carries
// the estimate and what is left of the allowance (null when no dollar limit applies).
// Parsers: null on anything damaged, never throw.

export const READING_ESTIMATE_PATH = '/v1/reading/estimate' as const

/** POST /v1/reading/estimate: what reading a document of `pages` pages is expected to cost. */
export interface ReadingEstimateRequest { pages: number; purpose: 'summary' | 'review' }
/** Its answer: the estimate and what is left of the allowance (null when no dollar limit applies). */
export interface ReadingEstimateResponse { aboutMicroUsd: number; leftMicroUsd: number | null }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const onlyKeys = (o: Obj, allowed: readonly string[]): boolean => Object.keys(o).every((k) => allowed.includes(k))
const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

export function parseReadingEstimateRequest(raw: unknown): ReadingEstimateRequest | null {
  if (!isObj(raw) || !onlyKeys(raw, ['pages', 'purpose'])) return null
  if (!isWhole(raw.pages) || raw.pages < 1) return null
  if (raw.purpose !== 'summary' && raw.purpose !== 'review') return null
  return { pages: raw.pages, purpose: raw.purpose }
}

export function parseReadingEstimateResponse(raw: unknown): ReadingEstimateResponse | null {
  if (!isObj(raw) || !onlyKeys(raw, ['aboutMicroUsd', 'leftMicroUsd'])) return null
  if (!isWhole(raw.aboutMicroUsd)) return null
  if (raw.leftMicroUsd !== null && !isWhole(raw.leftMicroUsd)) return null
  return { aboutMicroUsd: raw.aboutMicroUsd, leftMicroUsd: raw.leftMicroUsd }
}
