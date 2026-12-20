// The phone query hook: true when the phone breakpoint (max-width: 639.98px) matches, false on a laptop screen
// or where matchMedia is missing; it follows the query when the screen changes.
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { PHONE_QUERY, usePhone } from './usePhone';

const mediaWith = (queryMatches: boolean, listeners: Set<() => void>): typeof window.matchMedia =>
  ((query: string): MediaQueryList => ({
    matches: query === PHONE_QUERY && queryMatches, media: query, onchange: null,
    addListener: () => undefined, removeListener: () => undefined,
    addEventListener: (_type: string, listener: () => void) => { listeners.add(listener); },
    removeEventListener: (_type: string, listener: () => void) => { listeners.delete(listener); },
    dispatchEvent: () => false,
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const withMedia = (media: typeof window.matchMedia | undefined, run: () => void): void => {
  const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  if (media === undefined) Reflect.deleteProperty(window, 'matchMedia');
  else Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: media });
  try {
    run();
  } finally {
    if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
    else Object.defineProperty(window, 'matchMedia', own);
  }
};

describe('usePhone', () => {
  it('asks the phone breakpoint of the stylesheets', () => {
    expect(PHONE_QUERY).toBe('(max-width: 639.98px)');
  });

  it('is true on a phone, false on a laptop, and false where matchMedia is missing', () => {
    const listeners = new Set<() => void>();
    withMedia(mediaWith(true, listeners), () => {
      expect(renderHook(() => usePhone()).result.current).toBe(true);
    });
    withMedia(mediaWith(false, listeners), () => {
      expect(renderHook(() => usePhone()).result.current).toBe(false);
    });
    withMedia(undefined, () => {
      expect(renderHook(() => usePhone()).result.current).toBe(false);
    });
  });

  it('follows the screen when it crosses the breakpoint (watching the phone query only)', () => {
    const listeners = new Set<() => void>();
    let phone = true;
    const media = ((query: string): MediaQueryList => ({
      get matches() { return query === PHONE_QUERY && phone; },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_type: string, listener: () => void) => { listeners.add(listener); },
      removeEventListener: (_type: string, listener: () => void) => { listeners.delete(listener); },
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
    withMedia(media, () => {
      const hook = renderHook(() => usePhone());
      expect(hook.result.current).toBe(true);
      phone = false;
      act(() => { for (const listener of [...listeners]) listener(); });
      expect(hook.result.current).toBe(false);
      phone = true;
      act(() => { for (const listener of [...listeners]) listener(); });
      expect(hook.result.current).toBe(true);
    });
  });
});
