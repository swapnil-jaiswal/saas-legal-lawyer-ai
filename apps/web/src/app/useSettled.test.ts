import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { SETTLE_MS, useSettled } from './useSettled';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const start = (value: string, hold: boolean) =>
  renderHook((at: { value: string; hold: boolean }) => useSettled(at.value, at.hold), { initialProps: { value, hold } });

describe('useSettled', () => {
  it('hands the newest value back at once while nothing is held', () => {
    const { result, rerender } = start('a', false);
    rerender({ value: 'ab', hold: false });
    expect(result.current).toBe('ab');
  });
  it('keeps the value while letters come, and hands the last one back after a pause', () => {
    const { result, rerender } = start('a', true);
    for (const value of ['ab', 'abc', 'abcd']) {
      rerender({ value, hold: true });
      act(() => { vi.advanceTimersByTime(SETTLE_MS - 1); });
      expect(result.current).toBe('a');
    }
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe('abcd');
  });
  it('is up to date in the very render in which it is no longer held', () => {
    const { result, rerender } = start('a', true);
    rerender({ value: 'ab', hold: true });
    expect(result.current).toBe('a');
    rerender({ value: 'ab', hold: false });
    expect(result.current).toBe('ab');
  });
});
