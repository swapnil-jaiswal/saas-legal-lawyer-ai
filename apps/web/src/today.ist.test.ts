// Today, for the whole app, is the Indian calendar day whatever time zone the computer keeps.
import { describe, expect, it, vi } from 'vitest';
import { todayIso } from './today';

const inZone = <T,>(zone: string, run: () => T): T => {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
};

describe.each(['UTC', 'America/New_York'])('todayIso in machine zone %s', (zone) => {
  it('turns the Indian day at 18:30 UTC, not at 18:29:59 UTC', () => {
    inZone(zone, () => {
      expect(todayIso(new Date('2026-12-14T18:29:59.000Z'))).toBe('2026-12-14');
      expect(todayIso(new Date('2026-12-14T18:30:00.000Z'))).toBe('2026-12-15');
    });
  });

  it('reads 23:59 IST and 00:00 UTC on the Indian day', () => {
    inZone(zone, () => {
      expect(todayIso(new Date('2026-12-14T18:29:00.000Z'))).toBe('2026-12-14');
      expect(todayIso(new Date('2026-12-15T00:00:00.000Z'))).toBe('2026-12-15');
    });
  });

  it('crosses month end, year end and February 29 2028 in India', () => {
    inZone(zone, () => {
      expect(todayIso(new Date('2026-01-31T18:29:59.000Z'))).toBe('2026-01-31');
      expect(todayIso(new Date('2026-01-31T18:30:00.000Z'))).toBe('2026-02-01');
      expect(todayIso(new Date('2026-12-31T18:30:00.000Z'))).toBe('2027-01-01');
      expect(todayIso(new Date('2028-02-28T18:30:00.000Z'))).toBe('2028-02-29');
      expect(todayIso(new Date('2028-02-29T18:30:00.000Z'))).toBe('2028-03-01');
    });
  });

  it('reads the clock when given no instant', () => {
    inZone(zone, () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2026-12-14T18:30:00.000Z'));
        expect(todayIso()).toBe('2026-12-15');
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
