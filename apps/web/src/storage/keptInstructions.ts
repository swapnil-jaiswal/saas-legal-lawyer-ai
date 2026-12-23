// Revision instructions the advocate kept through "Save changes" in the unsaved choice (decision 6.6), stored with the
// draft in this browser only: under the account key and the draft id, in localStorage. They are never synced, backed
// up or sent: a request carries an instruction only when the advocate asks for that revision, and the request code is
// handed the words of the box, never this store.
import type { GuardedStorage } from '../auth/safeStorage';

/** The words kept for one draft, by section id. */
export type KeptWords = Readonly<Record<string, string>>;

export interface KeptInstructionStore {
  /** The words kept for this draft; an empty object when none are kept or the stored value cannot be read. */
  load(draftId: string): KeptWords;
  /**
   * Stores exactly these words for the draft (none: forgets them). True only once the words are stored and read back
   * the same; false when the browser refused, so the caller never says they were saved when they were not.
   */
  save(draftId: string, words: KeptWords): boolean;
}

/** Every kept instruction lives under this prefix, then the account key and the draft id. */
export const KEPT_INSTRUCTIONS_PREFIX = 'arzi.keptInstructions.';

export const keptInstructionsKey = (accountKey: string, draftId: string): string =>
  `${KEPT_INSTRUCTIONS_PREFIX}${encodeURIComponent(accountKey)}.${encodeURIComponent(draftId)}`;

const wordsOf = (raw: string | null): KeptWords => {
  if (raw === null) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const words: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim() !== '') {
        Object.defineProperty(words, key, { value, enumerable: true, configurable: true, writable: true });
      }
    }
    return words;
  } catch {
    return {};
  }
};

/** The kept instructions of one account in the given storage (localStorage in the browser). */
export const createKeptInstructionStore = (accountKey: string, storage: GuardedStorage): KeptInstructionStore => ({
  load: (draftId) => {
    try {
      return wordsOf(storage.getItem(keptInstructionsKey(accountKey, draftId)));
    } catch {
      return {};
    }
  },
  save: (draftId, words) => {
    const kept: Record<string, string> = {};
    for (const [sectionId, text] of Object.entries(words)) {
      if (text.trim() !== '') {
        Object.defineProperty(kept, sectionId, { value: text, enumerable: true, configurable: true, writable: true });
      }
    }
    try {
      // The key is made inside the try, as load does: an id the encoder refuses (a lone UTF-16 surrogate throws
      // URIError) answers false, as a refusing browser does, instead of throwing (review 25).
      const key = keptInstructionsKey(accountKey, draftId);
      if (Object.keys(kept).length === 0) {
        storage.removeItem(key);
        return storage.getItem(key) === null;
      }
      const json = JSON.stringify(kept);
      storage.setItem(key, json);
      return storage.getItem(key) === json;
    } catch {
      return false;
    }
  },
});
