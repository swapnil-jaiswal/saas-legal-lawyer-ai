// The last export date is the Indian calendar day, whatever time zone the computer keeps.
import { describe, expect, it } from 'vitest';
import { exportTimeText } from './exportTimeText';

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

describe.each(['UTC', 'America/New_York'])('exportTimeText in machine zone %s', (zone) => {
  it('turns the Indian day at 18:30 UTC, not at 18:29:59 UTC', () => {
    inZone(zone, () => {
      expect(exportTimeText('2026-12-14T18:29:59.000Z', 'en')).toBe('14 December 2026');
      expect(exportTimeText('2026-12-14T18:30:00.000Z', 'en')).toBe('15 December 2026');
    });
  });

  it('reads 23:59 IST and 00:00 UTC on the Indian day', () => {
    inZone(zone, () => {
      expect(exportTimeText('2026-12-14T18:29:00.000Z', 'en')).toBe('14 December 2026');
      expect(exportTimeText('2026-12-15T00:00:00.000Z', 'en')).toBe('15 December 2026');
    });
  });

  it('crosses month end, year end and February 29 2028 in India', () => {
    inZone(zone, () => {
      expect(exportTimeText('2026-01-31T18:29:59.000Z', 'en')).toBe('31 January 2026');
      expect(exportTimeText('2026-01-31T18:30:00.000Z', 'en')).toBe('1 February 2026');
      expect(exportTimeText('2026-12-31T18:30:00.000Z', 'en')).toBe('1 January 2027');
      expect(exportTimeText('2028-02-28T18:30:00.000Z', 'en')).toBe('29 February 2028');
      expect(exportTimeText('2028-02-29T18:30:00.000Z', 'en')).toBe('1 March 2028');
    });
  });

  it('keeps the same Indian offset in July', () => {
    inZone(zone, () => {
      expect(exportTimeText('2026-07-15T18:30:00.000Z', 'en')).toBe('16 July 2026');
      expect(exportTimeText('2026-07-15T18:29:59.000Z', 'en')).toBe('15 July 2026');
    });
  });

  it('returns an unreadable value unchanged', () => {
    inZone(zone, () => {
      expect(exportTimeText('not-a-time', 'en')).toBe('not-a-time');
    });
  });
});
