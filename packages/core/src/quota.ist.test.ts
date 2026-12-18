// The quota month is UTC, so it turns at 00:00 UTC (05:30 IST) and never follows the machine's zone.
import { describe, expect, it } from 'vitest'
import { monthKey } from './quota'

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

describe.each(['UTC', 'America/New_York'])('monthKey in machine zone %s', (zone) => {
  it('turns at 18:29:59 and 18:30:00 UTC without moving the UTC month', () => {
    inZone(zone, () => {
      expect(monthKey(new Date('2026-12-14T18:29:59.000Z'))).toBe('2026-12')
      expect(monthKey(new Date('2026-12-14T18:30:00.000Z'))).toBe('2026-12')
      // 23:59 IST is still the same UTC month; 00:00 UTC too.
      expect(monthKey(new Date('2026-12-14T18:29:00.000Z'))).toBe('2026-12')
      expect(monthKey(new Date('2026-12-15T00:00:00.000Z'))).toBe('2026-12')
    })
  })

  it('turns at the UTC month and year end', () => {
    inZone(zone, () => {
      expect(monthKey(new Date('2026-01-31T23:59:59.999Z'))).toBe('2026-01')
      expect(monthKey(new Date('2026-02-01T00:00:00.000Z'))).toBe('2026-02')
      expect(monthKey(new Date('2026-12-31T18:30:00.000Z'))).toBe('2026-12')
      expect(monthKey(new Date('2026-12-31T23:59:59.999Z'))).toBe('2026-12')
      expect(monthKey(new Date('2027-01-01T00:00:00.000Z'))).toBe('2027-01')
    })
  })

  it('keeps 29 February 2028 in its UTC month', () => {
    inZone(zone, () => {
      expect(monthKey(new Date('2028-02-28T23:59:59.999Z'))).toBe('2028-02')
      expect(monthKey(new Date('2028-02-29T00:00:00.000Z'))).toBe('2028-02')
      expect(monthKey(new Date('2028-02-29T18:30:00.000Z'))).toBe('2028-02')
      expect(monthKey(new Date('2028-02-29T23:59:59.999Z'))).toBe('2028-02')
      expect(monthKey(new Date('2028-03-01T00:00:00.000Z'))).toBe('2028-03')
    })
  })
})
