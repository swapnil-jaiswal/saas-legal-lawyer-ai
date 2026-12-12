// Keyboard rules of a tab list: Left/Right (and Up/Down) move by one, Home goes to the first tab and End to the
// last, wrapping at both ends. Every tab list in the web app uses this so the keys behave the same everywhere,
// and only the selected tab is in the tab order (one tab stop).
const FORWARD: readonly string[] = ['ArrowRight', 'ArrowDown'];
const BACKWARD: readonly string[] = ['ArrowLeft', 'ArrowUp'];

/** The index the key moves to, or null for a key this list does not handle. */
export const tabIndexOf = (key: string, index: number, count: number): number | null => {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (FORWARD.includes(key)) return (index + 1) % count;
  if (BACKWARD.includes(key)) return (index - 1 + count) % count;
  return null;
};

/** Only the selected tab is a tab stop. */
export const tabStop = (selected: boolean): number => (selected ? 0 : -1);
