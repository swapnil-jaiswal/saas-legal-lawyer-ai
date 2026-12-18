// The sync time is shown in Indian time, whatever time zone the computer keeps.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { formatSyncTime, SyncStatus } from './SyncStatus';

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

const ZONES = ['UTC', 'America/New_York'];

describe.each(ZONES)('SyncStatus in machine zone %s', (zone) => {
  it('turns the Indian day at 18:30 UTC, not at 18:29:59 UTC', () => {
    inZone(zone, () => {
      expect(formatSyncTime('2026-12-14T18:29:59.000Z')).toBe('14-12-2026 23:59 IST');
      expect(formatSyncTime('2026-12-14T18:30:00.000Z')).toBe('15-12-2026 00:00 IST');
    });
  });

  it('reads 23:59 IST and 00:00 UTC in Indian time', () => {
    inZone(zone, () => {
      expect(formatSyncTime('2026-12-14T18:29:00.000Z')).toBe('14-12-2026 23:59 IST');
      expect(formatSyncTime('2026-12-15T00:00:00.000Z')).toBe('15-12-2026 05:30 IST');
    });
  });

  it('crosses month end, year end and February 29 2028 in India', () => {
    inZone(zone, () => {
      expect(formatSyncTime('2026-01-31T18:29:59.000Z')).toBe('31-01-2026 23:59 IST');
      expect(formatSyncTime('2026-01-31T18:30:00.000Z')).toBe('01-02-2026 00:00 IST');
      expect(formatSyncTime('2026-12-31T18:30:00.000Z')).toBe('01-01-2027 00:00 IST');
      expect(formatSyncTime('2028-02-28T18:30:00.000Z')).toBe('29-02-2028 00:00 IST');
      expect(formatSyncTime('2028-02-29T18:30:00.000Z')).toBe('01-03-2028 00:00 IST');
    });
  });

  it('keeps the same Indian offset in July as in January', () => {
    inZone(zone, () => {
      expect(formatSyncTime('2026-07-15T18:30:00.000Z')).toBe('16-07-2026 00:00 IST');
      expect(formatSyncTime('2026-07-15T18:29:59.000Z')).toBe('15-07-2026 23:59 IST');
    });
  });

  it('leaves an unreadable stamp as it was given', () => {
    inZone(zone, () => {
      expect(formatSyncTime('not-a-time')).toBe('not-a-time');
    });
  });

  it('shows the Indian time in the saved line', () => {
    inZone(zone, () => {
      render(
        <SyncStatus
          state="idle"
          lastSyncedAt="2026-12-14T18:30:00.000Z"
          onSyncNow={() => undefined}
          onConnect={() => undefined}
          line
        />,
      );
      expect(screen.getByRole('status')).toHaveTextContent('Saved to Drive 15-12-2026 00:00 IST');
    });
  });
});
