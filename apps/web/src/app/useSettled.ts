// A value that waits for a pause. While `hold` is true, the value handed back stays as it was until no newer one has
// come for `waitMs`; while it is false, the newest value is handed back at once, in the same render.
//
// The workspace reads the checks of Check and download through it: a long draft takes some 50 ms to check, and doing
// that for every letter typed in the Brief, where none of the checks is on screen, made each letter wait.
import { useEffect, useRef, useState } from 'react';

export const SETTLE_MS = 400;

export const useSettled = <V,>(value: V, hold: boolean, waitMs: number = SETTLE_MS): V => {
  const held = useRef(value);
  const [, redraw] = useState(0);
  if (!hold) held.current = value;
  useEffect(() => {
    if (!hold || held.current === value) return undefined;
    const timer = setTimeout(() => {
      held.current = value;
      redraw((count) => count + 1);
    }, waitMs);
    return () => clearTimeout(timer);
  }, [value, hold, waitMs]);
  return held.current;
};
