// The day, and the moment the screen reads it again, follow midnight in India whatever zone the computer keeps.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { indiaDay } from '@arzi/core/indiaTime';
import { useLocalDay } from './useLocalDay';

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

afterEach(() => {
  vi.useRealTimers();
});

describe.each(['UTC', 'America/New_York'])('useLocalDay in machine zone %s', (zone) => {
  it('reads the Indian day again just after midnight in India', () => {
    inZone(zone, () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-14T18:29:30.000Z')); // 23:59:30 IST
      const { result } = renderHook(() => useLocalDay(() => indiaDay(Date.now())));
      expect(result.current).toBe('2026-12-14');

      act(() => {
        vi.advanceTimersByTime(29 * 1_000);
      });
      expect(result.current).toBe('2026-12-14'); // 23:59:59 IST, still the same day

      act(() => {
        vi.advanceTimersByTime(2 * 1_000);
      });
      expect(result.current).toBe('2026-12-15'); // 00:00:01 IST
    });
  });

  it('turns the day at the year end and on 29 February 2028', () => {
    inZone(zone, () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-31T18:29:59.000Z'));
      const { result } = renderHook(() => useLocalDay(() => indiaDay(Date.now())));
      expect(result.current).toBe('2026-12-31');
      act(() => {
        vi.advanceTimersByTime(2 * 1_000);
      });
      expect(result.current).toBe('2027-01-01');
      vi.useRealTimers();

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2028-02-28T18:29:59.000Z'));
      const leap = renderHook(() => useLocalDay(() => indiaDay(Date.now())));
      expect(leap.result.current).toBe('2028-02-28');
      act(() => {
        vi.advanceTimersByTime(2 * 1_000);
      });
      expect(leap.result.current).toBe('2028-02-29');
    });
  });
});
