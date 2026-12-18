// The backup file name carries the Indian date, whatever time zone the computer keeps.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BackupPanelProps } from '../../contract';
import { BackupPanel, dateStamp } from './BackupPanel';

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

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
  vi.useRealTimers();
});

describe.each(['UTC', 'America/New_York'])('backup date in machine zone %s', (zone) => {
  it('turns the Indian day at 18:30 UTC, not at 18:29:59 UTC', () => {
    inZone(zone, () => {
      expect(dateStamp(new Date('2026-12-14T18:29:59.000Z'))).toBe('2026-12-14');
      expect(dateStamp(new Date('2026-12-14T18:30:00.000Z'))).toBe('2026-12-15');
      expect(dateStamp(new Date('2026-12-14T18:29:00.000Z'))).toBe('2026-12-14');
      expect(dateStamp(new Date('2026-12-15T00:00:00.000Z'))).toBe('2026-12-15');
    });
  });

  it('crosses month end, year end and February 29 2028 in India', () => {
    inZone(zone, () => {
      expect(dateStamp(new Date('2026-01-31T18:30:00.000Z'))).toBe('2026-02-01');
      expect(dateStamp(new Date('2026-12-31T18:30:00.000Z'))).toBe('2027-01-01');
      expect(dateStamp(new Date('2028-02-28T18:30:00.000Z'))).toBe('2028-02-29');
      expect(dateStamp(new Date('2028-02-29T18:30:00.000Z'))).toBe('2028-03-01');
    });
  });

  it('names the downloaded backup with the Indian date', async () => {
    await inZone(zone, async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date('2026-12-14T18:30:00.000Z'));
      const props: BackupPanelProps = {
        onExport: vi.fn(async () => new Blob(['{}'], { type: 'application/json' })),
        onImport: vi.fn(async () => ({ imported: 0, conflictCopies: 0 })),
        persistence: 'granted',
        onRequestPersistence: vi.fn(),
      };
      render(<BackupPanel {...props} />);
      await userEvent.type(screen.getByLabelText('Password'), 'correct horse 1');
      await userEvent.type(screen.getByLabelText('Confirm password'), 'correct horse 1');
      await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
      const link = await screen.findByRole('link', { name: 'Download backup' });
      expect(link.getAttribute('download')).toBe('arzi-backup-2026-12-15.arzi.json');
    });
  });
});
