// India's clock is UTC+05:30 all year: no summer time, so the same conversion holds in January and in July.
import { describe, expect, it } from 'vitest'
import type { IsoDate } from './types'
import { INDIA_OFFSET_MS, indiaDay, indiaDayOf, nextIndiaMidnight, toIndiaTime } from './indiaTime'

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

const ZONES = ['UTC', 'America/New_York']

describe('indiaTime', () => {
  it('keeps the fixed offset of five hours thirty minutes', () => {
    expect(INDIA_OFFSET_MS).toBe(330 * 60_000)
    expect(toIndiaTime(new Date('2026-01-15T00:00:00.000Z')).getUTCHours()).toBe(5)
    expect(toIndiaTime(new Date('2026-01-15T00:00:00.000Z')).getUTCMinutes()).toBe(30)
    // The same offset in July, when New York is on summer time and India is not.
    expect(toIndiaTime(new Date('2026-07-15T00:00:00.000Z')).getUTCHours()).toBe(5)
    expect(toIndiaTime(new Date('2026-07-15T00:00:00.000Z')).getUTCMinutes()).toBe(30)
  })

  describe.each(ZONES)('in machine zone %s', (zone) => {
    it('turns the Indian day at 18:30 UTC, not at 18:29:59 UTC', () => {
      inZone(zone, () => {
        expect(indiaDay(new Date('2026-12-14T18:29:59.000Z'))).toBe('2026-12-14')
        expect(indiaDay(new Date('2026-12-14T18:30:00.000Z'))).toBe('2026-12-15')
      })
    })

    it('reads 23:59 IST as the same day and 00:00 UTC as 05:30 IST the same day', () => {
      inZone(zone, () => {
        expect(indiaDay(new Date('2026-12-14T18:29:00.000Z'))).toBe('2026-12-14') // 23:59 IST
        expect(indiaDay(new Date('2026-12-15T00:00:00.000Z'))).toBe('2026-12-15') // 05:30 IST
      })
    })

    it('crosses a month end in India', () => {
      inZone(zone, () => {
        expect(indiaDay(new Date('2026-01-31T18:29:59.000Z'))).toBe('2026-01-31')
        expect(indiaDay(new Date('2026-01-31T18:30:00.000Z'))).toBe('2026-02-01')
        expect(indiaDay(new Date('2026-04-30T18:30:00.000Z'))).toBe('2026-05-01')
      })
    })

    it('crosses a year end in India', () => {
      inZone(zone, () => {
        expect(indiaDay(new Date('2026-12-31T18:29:59.000Z'))).toBe('2026-12-31')
        expect(indiaDay(new Date('2026-12-31T18:30:00.000Z'))).toBe('2027-01-01')
        expect(indiaDay(new Date('2027-01-01T00:00:00.000Z'))).toBe('2027-01-01')
      })
    })

    it('keeps 29 February 2028 as a real Indian day', () => {
      inZone(zone, () => {
        expect(indiaDay(new Date('2028-02-28T18:29:59.000Z'))).toBe('2028-02-28')
        expect(indiaDay(new Date('2028-02-28T18:30:00.000Z'))).toBe('2028-02-29')
        expect(indiaDay(new Date('2028-02-29T00:00:00.000Z'))).toBe('2028-02-29')
        expect(indiaDay(new Date('2028-02-29T18:30:00.000Z'))).toBe('2028-03-01')
      })
    })

    it('does not move for summer time in the machine zone', () => {
      inZone(zone, () => {
        expect(indiaDay(new Date('2026-07-15T18:30:00.000Z'))).toBe('2026-07-16')
        expect(indiaDay(new Date('2026-07-15T18:29:59.000Z'))).toBe('2026-07-15')
      })
    })

    it('finds the next Indian midnight in epoch milliseconds', () => {
      inZone(zone, () => {
        expect(new Date(nextIndiaMidnight(Date.parse('2026-12-14T18:29:59.000Z'))).toISOString())
          .toBe('2026-12-14T18:30:00.000Z')
        expect(new Date(nextIndiaMidnight(Date.parse('2026-12-14T18:30:00.000Z'))).toISOString())
          .toBe('2026-12-15T18:30:00.000Z')
        expect(new Date(nextIndiaMidnight(Date.parse('2026-12-15T00:00:00.000Z'))).toISOString())
          .toBe('2026-12-15T18:30:00.000Z')
        expect(new Date(nextIndiaMidnight(Date.parse('2028-02-28T18:30:00.000Z'))).toISOString())
          .toBe('2028-02-29T18:30:00.000Z')
        expect(new Date(nextIndiaMidnight(Date.parse('2026-12-31T18:30:00.000Z'))).toISOString())
          .toBe('2027-01-01T18:30:00.000Z')
      })
    })

    it('returns null for a damaged instant', () => {
      inZone(zone, () => {
        const bad: IsoDate | null = indiaDayOf(new Date('not a time'))
        expect(bad).toBeNull()
      })
    })
  })
})
