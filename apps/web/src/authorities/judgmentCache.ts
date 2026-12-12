// Fetched judgments for the current session only: an LRU map held in memory.
// Judgment text must never reach IndexedDB, localStorage, Drive or a backup, so
// this module touches no storage at all and everything it holds dies with the tab.
import type { CreateJudgmentCache, JudgmentCache } from '../contract';

interface Entry {
  meta: unknown;
  text: string;
}

/** A capacity that is not a whole number of entries stores nothing. */
const capacityOf = (maxEntries: number): number => {
  if (!Number.isFinite(maxEntries)) return maxEntries === Infinity ? Infinity : 0;
  const whole = Math.floor(maxEntries);
  return whole > 0 ? whole : 0;
};

export const createJudgmentCache: CreateJudgmentCache = ({ maxEntries }) => {
  const capacity = capacityOf(maxEntries);
  // Map keeps insertion order, so the first key is the least recently used. A read
  // re-inserts its entry at the end, which makes get() a use as well.
  const entries = new Map<string, Entry>();

  const cache: JudgmentCache = {
    get(docId) {
      const entry = entries.get(docId);
      if (entry === undefined) return undefined;
      entries.delete(docId);
      entries.set(docId, entry);
      return entry;
    },
    set(docId, value) {
      if (capacity === 0) return;
      entries.delete(docId);
      entries.set(docId, { meta: value.meta, text: value.text });
      while (entries.size > capacity) {
        const oldest = entries.keys().next();
        if (oldest.done === true) break;
        entries.delete(oldest.value);
      }
    },
    clear() {
      entries.clear();
    },
  };

  return cache;
};
