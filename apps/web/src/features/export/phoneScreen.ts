// Phone screen question for the check and download screen: true below 640 px, the phone rules of the design
// round. False on a laptop and wherever matchMedia is missing (jsdom), so the laptop layout is unchanged.
import { useSyncExternalStore } from 'react';

export const PHONE_QUERY = '(max-width: 639.98px)';

const mediaOf = (): MediaQueryList | null =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? null : window.matchMedia(PHONE_QUERY);

const subscribe = (onChange: () => void): (() => void) => {
  const media = mediaOf();
  if (media === null) return () => undefined;
  media.addEventListener('change', onChange);
  return () => {
    media.removeEventListener('change', onChange);
  };
};

const read = (): boolean => mediaOf()?.matches ?? false;

/** True below 640 px: the phone layout of the check and download screen. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
