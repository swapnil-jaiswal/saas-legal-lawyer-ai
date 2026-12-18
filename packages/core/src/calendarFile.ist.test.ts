// A calendar file keeps its stamp in UTC and its all-day dates in their own calendar day: the machine's zone and
// India's +05:30 never move either.
import { describe, expect, it } from 'vitest'
import { buildCalendar, type CalendarCase, type CalendarDateItem } from './calendarFile'

const inZone = <T,>(zone: string, run: () => T): T => {
  const before = process.env.TZ
  process.env.TZ = zone
  try {
    return run()
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
}

const CASE: CalendarCase = {
  id: 'case-1',
  reference: 'W.P. 1 of 2026',
  court: null,
  parties: [],
}

const linesOf = (ics: string): string[] => ics.split('\r\n').filter((line) => line !== '')

const build = (date: string, stamp: string): string[] =>
  linesOf(buildCalendar([CASE], [{ caseId: CASE.id, date, kind: 'hearing' } satisfies CalendarDateItem], 'case_reference', stamp))

describe.each(['UTC', 'America/New_York'])('calendarFile in machine zone %s', (zone) => {
  it('writes the UTC stamp at 18:29:59 and 18:30:00 UTC without an Indian shift', () => {
    inZone(zone, () => {
      expect(build('2026-12-14', '2026-12-14T18:29:59.000Z')).toContain('DTSTAMP:20261214T182959Z')
      expect(build('2026-12-14', '2026-12-14T18:30:00.000Z')).toContain('DTSTAMP:20261214T183000Z')
      expect(build('2026-12-14', '2026-12-14T18:29:00.000Z')).toContain('DTSTAMP:20261214T182900Z')
      expect(build('2026-12-14', '2026-12-15T00:00:00.000Z')).toContain('DTSTAMP:20261215T000000Z')
    })
  })

  it('keeps the all-day dates across month end, year end and February 29 2028', () => {
    inZone(zone, () => {
      const monthEnd = build('2026-01-31', '2026-01-31T18:30:00.000Z')
      expect(monthEnd).toContain('DTSTART;VALUE=DATE:20260131')
      expect(monthEnd).toContain('DTEND;VALUE=DATE:20260201')

      const yearEnd = build('2026-12-31', '2026-12-31T18:30:00.000Z')
      expect(yearEnd).toContain('DTSTART;VALUE=DATE:20261231')
      expect(yearEnd).toContain('DTEND;VALUE=DATE:20270101')
      expect(yearEnd).toContain('DTSTAMP:20261231T183000Z')

      const leap = build('2028-02-29', '2028-02-29T18:30:00.000Z')
      expect(leap).toContain('DTSTART;VALUE=DATE:20280229')
      expect(leap).toContain('DTEND;VALUE=DATE:20280301')
      expect(leap).toContain('DTSTAMP:20280229T183000Z')
    })
  })
})
