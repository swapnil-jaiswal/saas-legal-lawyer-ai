// India keeps one offset all year: five hours thirty minutes ahead of UTC, with no summer time. The app shows
// Indian dates and times whatever clock the machine keeps, so every UTC-to-IST conversion goes through here.
import type { IsoDate } from './types'

/** India's offset from UTC, in milliseconds: +05:30, the same on every day of the year. */
export const INDIA_OFFSET_MS = 330 * 60_000

const DAY_MS = 86_400_000

const pad2 = (value: number): string => String(value).padStart(2, '0')

/** The instant as India's clock reads it, in a Date whose UTC fields are the Indian fields. */
export const toIndiaTime = (at: Date | number): Date => {
  const ms = typeof at === 'number' ? at : at.getTime()
  return new Date(ms + INDIA_OFFSET_MS)
}

/** The Indian calendar day (YYYY-MM-DD) of an instant, or null when the instant is not a real time. */
export const indiaDayOf = (at: Date | number): IsoDate | null => {
  const ms = typeof at === 'number' ? at : at.getTime()
  if (!Number.isFinite(ms)) return null
  const india = toIndiaTime(ms)
  return `${String(india.getUTCFullYear()).padStart(4, '0')}-${pad2(india.getUTCMonth() + 1)}-${pad2(india.getUTCDate())}`
}

/** The Indian calendar day of a real instant; a damaged date is refused rather than written as NaN. */
export const indiaDay = (at: Date | number): IsoDate => {
  const day = indiaDayOf(at)
  if (day === null) throw new RangeError('invalid date')
  return day
}

/** The epoch milliseconds of the next midnight on India's clock, strictly after `nowMs`. */
export const nextIndiaMidnight = (nowMs: number): number => {
  const shifted = nowMs + INDIA_OFFSET_MS
  return Math.floor(shifted / DAY_MS) * DAY_MS + DAY_MS - INDIA_OFFSET_MS
}
