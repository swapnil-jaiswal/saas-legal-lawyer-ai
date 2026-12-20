// Announcement end date helpers (CF-2): the end of an IST calendar day and the allowed window (today through 366
// days ahead), plus the English/Hindi words of the new admin field.
import { describe, expect, it } from 'vitest'
import {
  ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD,
  announcementUntilAllowed,
  announcementUntilOfDay,
} from './apiAdminLater'
import { translate } from './i18n'

const IST_OFFSET_MS = 330 * 60_000
const DAY_MS = 86_400_000
const NOW = Date.UTC(2030, 0, 15, 6, 30) // 2030-01-15 12:00 IST
const endOf = (year: number, month: number, day: number): number =>
  Date.UTC(year, month - 1, day) + DAY_MS - IST_OFFSET_MS - 1
const dayAhead = (days: number): number => endOf(2030, 1, 15 + days)

describe('announcementUntilOfDay', () => {
  it('is 23:59:59.999 on India clock for that calendar day', () => {
    const until = announcementUntilOfDay('2030-01-15')
    expect(until).toBe(endOf(2030, 1, 15))
    // 23:59:59.999 IST = 18:29:59.999 UTC on the same date.
    expect(new Date(until as number).toISOString()).toBe('2030-01-15T18:29:59.999Z')
  })

  it('refuses anything that is not a real YYYY-MM-DD day', () => {
    for (const bad of ['2030-02-30', '2030-13-01', '2030-00-10', '2030-1-5', '15-01-2030', '', '2030-01-15T00:00', 'x']) {
      expect(announcementUntilOfDay(bad), bad).toBeNull()
    }
    expect(announcementUntilOfDay('2032-02-29')).not.toBeNull()
    expect(announcementUntilOfDay('2030-02-29')).toBeNull()
  })
})

describe('announcementUntilAllowed', () => {
  it('allows today and up to 366 days ahead', () => {
    expect(announcementUntilAllowed(endOf(2030, 1, 15), NOW)).toBe(true)
    expect(announcementUntilAllowed(dayAhead(1), NOW)).toBe(true)
    expect(announcementUntilAllowed(dayAhead(ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD), NOW)).toBe(true)
  })

  it('refuses yesterday, more than 366 days ahead, and any instant that is not the end of an IST day', () => {
    expect(announcementUntilAllowed(endOf(2030, 1, 14), NOW)).toBe(false)
    expect(announcementUntilAllowed(dayAhead(ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD + 1), NOW)).toBe(false)
    expect(announcementUntilAllowed(endOf(2030, 1, 16) - 1, NOW)).toBe(false)
    expect(announcementUntilAllowed(endOf(2030, 1, 16) + 1, NOW)).toBe(false)
    expect(announcementUntilAllowed(NOW, NOW)).toBe(false)
    expect(announcementUntilAllowed(0, NOW)).toBe(false)
    expect(announcementUntilAllowed(-1, NOW)).toBe(false)
    expect(announcementUntilAllowed(Number.NaN, NOW)).toBe(false)
    expect(announcementUntilAllowed(1.5, NOW)).toBe(false)
  })
})

describe('admin announcement words', () => {
  it('names the new field and the no-end-date line in English and Hindi', () => {
    expect(translate('en', 'admin.announcement.show_until')).toBe('Show until')
    expect(translate('hi', 'admin.announcement.show_until')).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', 'admin.announcement.no_end_date')).toBe('No end date')
    expect(translate('hi', 'admin.announcement.no_end_date')).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', 'admin.announcement.shown_until', { date: '16 Jan 2030' }))
      .toBe('Shown until 16 Jan 2030')
    expect(translate('hi', 'admin.announcement.shown_until', { date: '16 Jan 2030' }))
      .toMatch(/[\u0900-\u097F]/)
  })

  it('holds the date and override messages in English and Hindi', () => {
    expect(translate('en', 'admin.announcement.invalid_date')).toBe('Enter a real date, or leave Show until empty.')
    expect(translate('hi', 'admin.announcement.invalid_date')).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', 'admin.announcement.until_out_of_range', { days: 366 }))
      .toBe('Choose a date from today up to 366 days ahead.')
    expect(translate('hi', 'admin.announcement.until_out_of_range', { days: 366 })).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', 'admin.override.cap_reached'))
      .toBe('That value is above the cap, or the list of advocates who may hold an override is full.')
    expect(translate('hi', 'admin.override.cap_reached')).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', 'admin.override.limits_line', { factor: 4, max: 25 }))
      .toBe('Overrides may be up to 4× the base limit; at most 25 accounts can hold one.')
    expect(translate('hi', 'admin.override.limits_line', { factor: 4, max: 25 })).toMatch(/[\u0900-\u097F]/)
  })
})
