// Piece FX5: one local day for the whole screen. The day the advocate sees is read from the clock the app was given
// and read again just after the next midnight in India, and again whenever the window is focused or shown once more
// after being away. A screen left open overnight then stops saying "This week" about the week that has gone. The
// timer and the listeners are taken away with the screen.
import { useEffect, useRef, useState } from 'react';
import type { IsoDate } from '@arzi/core/types';
import { nextIndiaMidnight } from '@arzi/core/indiaTime';

/** How long after Indian midnight the day is read: the clock is a little past it by then, never a moment before. */
const AFTER_MIDNIGHT_MS = 1_000;

/** How long from now until just after the next midnight in India; India keeps one offset all year. */
const untilNextMidnight = (nowMs: number): number =>
  nextIndiaMidnight(nowMs) - nowMs + AFTER_MIDNIGHT_MS;

/**
 * The local calendar day, kept current: read again at the next local midnight and on every return to the window.
 * `today` is the app's own reader of the local day (main.tsx passes one), so a test hands over its own clock.
 */
export const useLocalDay = (today: () => IsoDate): IsoDate => {
  const [day, setDay] = useState(today);
  // The reader is held in a ref: a screen may pass a new function on every render, and following that function with an
  // effect would take the midnight timer down and set it again on every keystroke.
  const readDay = useRef(today);
  readDay.current = today;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    const refresh = (): void => {
      const next = readDay.current();
      // The same day is no change: a focus every few minutes must not redraw the whole screen.
      setDay((current) => (current === next ? current : next));
    };

    // The timer is set again after every firing, so a screen left open for days keeps moving with the calendar.
    const atMidnight = (): void => {
      timer = setTimeout(() => {
        refresh();
        atMidnight();
      }, Math.max(untilNextMidnight(Date.now()), AFTER_MIDNIGHT_MS));
    };
    atMidnight();

    // A window left open overnight comes back either focused or shown again, and both mean the same here: read the day.
    const onFocus = (): void => refresh();
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return day;
};
