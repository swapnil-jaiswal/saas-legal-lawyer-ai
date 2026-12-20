// True on a phone: the width below 640 px that theme.css and layout.css call the phone layout. The query is the
// phone one (max-width), the same breakpoint the phone rules in entry.css use. Where matchMedia is missing or answers
// the query false (jsdom, to which every query is false), the layout stays the wider one the older tests were
// written for; the phone rules are tested with this query stubbed true and end to end at 390 px.
import { useCallback, useSyncExternalStore } from 'react';

export const PHONE_QUERY = '(max-width: 639.98px)';

const mediaOf = (query: string): MediaQueryList | null =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? null : window.matchMedia(query);

export function usePhone(query: string = PHONE_QUERY): boolean {
  const subscribe = useCallback((onChange: () => void): (() => void) => {
    const media = mediaOf(query);
    if (media === null) return () => undefined;
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  const read = useCallback((): boolean => mediaOf(query)?.matches ?? false, [query]);
  return useSyncExternalStore(subscribe, read, () => false);
}
