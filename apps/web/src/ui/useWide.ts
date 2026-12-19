// True on a laptop-wide screen (1024 px and up): Entry shows its step rail and Sections its paper sheet with an
// outline. False on a phone and wherever matchMedia is missing (jsdom), so unit tests see every step stacked.
import { useCallback, useSyncExternalStore } from 'react';

export const WIDE_QUERY_6 = '(min-width: 1024px)';

const mediaOf = (query: string): MediaQueryList | null =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? null : window.matchMedia(query);

export function useWide(query: string = WIDE_QUERY_6): boolean {
  const subscribe = useCallback((onChange: () => void): (() => void) => {
    const media = mediaOf(query);
    if (media === null) return () => undefined;
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  const read = useCallback((): boolean => mediaOf(query)?.matches ?? false, [query]);
  return useSyncExternalStore(subscribe, read, () => false);
}
