// Piece FX5, Part B finding 6: one local day, read again just after local midnight and whenever the window is focused
// or shown again after being hidden. The reviewer left the week open on Sunday 31 December 2023, moved the local date
// to Monday 1 January 2024 and fired both events: the screen kept yesterday's week. The timer and the two listeners
// belong to the screen and go with it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, renderHook } from '@testing-library/react';
import type { IsoDate } from '@arzi/core/types';
import { useLocalDay } from './useLocalDay';

const pad = (value: number): string => String(value).padStart(2, '0');

/** The local calendar day of a moment, written the way main.tsx writes it. */
const localDay = (at: Date): IsoDate => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

const clockDay = (): IsoDate => localDay(new Date());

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
  it('gives the local day, and reads it again just after local midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2024, 0, 1, 23, 59, 30));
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
