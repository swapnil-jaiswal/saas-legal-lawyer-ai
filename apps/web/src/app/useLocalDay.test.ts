// Piece FX5, Part B finding 6: one local day, read again just after local midnight and whenever the window is focused
// or shown again after being hidden. The reviewer left the week open on Sunday 31 December 2023, moved the local date
// to Monday 1 January 2024 and fired both events: the screen kept yesterday's week. The timer and the two listeners
// belong to the screen and go with it. The day is read again at midnight in India, whatever zone the machine keeps.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, renderHook } from '@testing-library/react';
import type { IsoDate } from '@arzi/core/types';
import { indiaDay } from '@arzi/core/indiaTime';
import { useLocalDay } from './useLocalDay';

const clockDay = (): IsoDate => indiaDay(new Date());

const setVisibility = (state: 'visible' | 'hidden'): void => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
};

beforeEach(() => {
  setVisibility('visible');
});

afterEach(() => {
  vi.useRealTimers();
  setVisibility('visible');
});

describe('useLocalDay', () => {
  it('gives the Indian day, and reads it again just after midnight in India', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T18:29:30.000Z')); // 23:59:30 IST
    const { result } = renderHook(() => useLocalDay(clockDay));
    expect(result.current).toBe('2024-01-01');

    // Ten minutes past midnight: the clock has rolled over, and so has the day the screen shows.
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1_000);
    });
    expect(result.current).toBe('2024-01-02');

    // The timer is set again for the next midnight, not left behind after one firing.
    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60 * 1_000);
    });
    expect(result.current).toBe('2024-01-03');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('reads the day again when the window is focused', () => {
    let day: IsoDate = '2023-12-31';
    const today = vi.fn(() => day);
    const { result } = renderHook(() => useLocalDay(today));
    expect(result.current).toBe('2023-12-31');

    day = '2024-01-01';
    act(() => {
      fireEvent(window, new Event('focus'));
    });
    expect(result.current).toBe('2024-01-01');

    // The same day read again is no change at all.
    const reads = today.mock.calls.length;
    act(() => {
      fireEvent(window, new Event('focus'));
    });
    expect(today.mock.calls.length).toBe(reads + 1);
    expect(result.current).toBe('2024-01-01');
  });

  it('reads the day again when the window is shown again, and not while it stays hidden', () => {
    let day: IsoDate = '2023-12-31';
    const { result } = renderHook(() => useLocalDay(() => day));

    setVisibility('hidden');
    day = '2024-01-01';
    act(() => {
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(result.current).toBe('2023-12-31');

    setVisibility('visible');
    act(() => {
      fireEvent(document, new Event('visibilitychange'));
    });
    expect(result.current).toBe('2024-01-01');
  });

  it('reads the day again within an hour when the clock jumped past midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T10:00:00+05:30')); // 10:00 IST
    const { result } = renderHook(() => useLocalDay(clockDay));
    expect(result.current).toBe('2024-01-01');

    // The computer slept and woke just after midnight in India; the timer set at 10:00 was waiting for the old
    // midnight fourteen hours away, so no timer may be trusted for longer than an hour.
    vi.setSystemTime(new Date('2024-01-02T00:00:05+05:30'));
    act(() => {
      vi.advanceTimersByTime(60 * 60 * 1_000);
    });
    expect(result.current).toBe('2024-01-02');
  });

  it.each(['focus', 'visibility'] as const)('sets its timer again on %s, so a clock jumped over midnight is read', (kind) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T10:00:00+05:30')); // 10:00 IST
    const { result } = renderHook(() => useLocalDay(clockDay));
    act(() => {
      vi.advanceTimersByTime(30 * 60 * 1_000);
    });

    // The clock is put right at 23:50 IST: the old timer is still waiting for the wrong moment, but this window is
    // focused (or shown again) and must set its timer by the clock in front of it.
    vi.setSystemTime(new Date('2024-01-01T23:50:00+05:30'));
    act(() => {
      if (kind === 'focus') fireEvent(window, new Event('focus'));
      else fireEvent(document, new Event('visibilitychange'));
    });
    act(() => {
      vi.advanceTimersByTime(15 * 60 * 1_000);
    });
    expect(result.current).toBe('2024-01-02');
  });

  it('takes its timer and its listeners away with the screen', () => {
    vi.useFakeTimers();
    const today = vi.fn(clockDay);
    const { unmount } = renderHook(() => useLocalDay(today));
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);

    const reads = today.mock.calls.length;
    fireEvent(window, new Event('focus'));
    fireEvent(document, new Event('visibilitychange'));
    act(() => {
      vi.advanceTimersByTime(3 * 24 * 60 * 60 * 1_000);
    });
    expect(today.mock.calls.length).toBe(reads);
  });

  it('keeps one timer when the screen hands over a new reader on every render', () => {
    vi.useFakeTimers();
    const { rerender, result } = renderHook(() => useLocalDay(() => '2024-01-01'));
    rerender();
    rerender();
    expect(vi.getTimerCount()).toBe(1);
    expect(result.current).toBe('2024-01-01');
  });
});
