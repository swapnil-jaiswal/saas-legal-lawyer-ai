// When the page should find out that a new version of the app is ready. Off without the page's own main script
// (dev server, tests). It looks when the page becomes visible and when the connection returns, and every 30 minutes
// while visible, never more than once in 10 minutes (except the second look a first sighting needs a minute later),
// never hidden or offline. One look at a time; everything stops on unmount, and once a new version is found.
import { useEffect, useState } from 'react';
import { createNewVersionWatch, ownScript } from './newVersion';

export const NEW_VERSION_MIN_GAP_MS = 10 * 60_000;
export const NEW_VERSION_EVERY_MS = 30 * 60_000;
export const NEW_VERSION_SECOND_MS = 60_000;

export function useNewVersion(): boolean {
  const [found, setFound] = useState(false);
  useEffect(() => {
    if (ownScript(document) === null) return undefined;
    const watch = createNewVersionWatch({
      doc: document,
      fetchImpl: (input, init) => fetch(input, init),
      now: () => Date.now(),
      isVisible: () => document.visibilityState === 'visible',
      isOnline: () => navigator.onLine !== false,
    });
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let inFlight = false;
    let lastLook: number | null = null;
    // When a first sighting is due its second look: waking the page in between (a switch of tabs) must keep it.
    let secondAt: number | null = null;
    const shown = (): boolean => document.visibilityState === 'visible' && navigator.onLine !== false;
    const clear = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const plan = (ms: number, force: boolean): void => {
      clear();
      timer = setTimeout(() => {
        timer = null;
        void run(force);
      }, ms);
    };
    const run = async (force: boolean): Promise<void> => {
      if (stopped || inFlight) return;
      if (!shown()) {
        clear();
        return;
      }
      const at = Date.now();
      if (!force) {
        if (secondAt !== null) {
          // A first sighting waits for its second look a minute later: a wake keeps that minute, never the 10-minute gap.
          if (at < secondAt) {
            plan(secondAt - at, true);
            return;
          }
        } else if (lastLook !== null && at - lastLook < NEW_VERSION_MIN_GAP_MS) {
          plan(lastLook + NEW_VERSION_MIN_GAP_MS - at, false);
          return;
        }
      }
      inFlight = true;
      lastLook = at;
      let result: 'same' | 'seen' | 'new';
      try {
        result = await watch.look();
      } catch {
        result = 'same';
      } finally {
        inFlight = false;
      }
      if (stopped) return;
      if (result === 'new') {
        stopped = true;
        clear();
        secondAt = null;
        setFound(true);
        return;
      }
      if (result === 'seen') {
        secondAt = at + NEW_VERSION_SECOND_MS;
        plan(NEW_VERSION_SECOND_MS, true);
      } else {
        secondAt = null;
        plan(NEW_VERSION_EVERY_MS, false);
      }
    };
    const wake = (): void => {
      if (!shown()) {
        clear();
        return;
      }
      void run(false);
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', wake);
    wake();
    return () => {
      stopped = true;
      clear();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', wake);
    };
  }, []);
  return found;
}
