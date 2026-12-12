import type { RequestPersistentStorage } from '../contract';

/**
 * Asks the browser to mark this origin's storage as persistent, so draft data is
 * not evicted under pressure.
 *
 * Returns "unsupported" when the StorageManager or its persist() is absent (some
 * browsers, some private modes), and "unknown" when persist() itself fails: a
 * refusal versus an error are different answers for the backup panel.
 */
export const requestPersistentStorage: RequestPersistentStorage = async (nav) => {
  const target = nav ?? (typeof navigator === 'undefined' ? undefined : navigator);
  const storage = target?.storage;
  if (!storage || typeof storage.persist !== 'function') return 'unsupported';

  try {
    return (await storage.persist()) ? 'granted' : 'denied';
  } catch {
    return 'unknown';
  }
};
