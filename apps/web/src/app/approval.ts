// The relay's approval of an account, remembered on this device. One flag per account
// key (the session's sub): never an email address, and nothing about the account's
// drafts. The flag only saves a wait: the relay is asked again in the background.

const KEY_PREFIX = 'arzi-approved:';

/** A storage that can be written to; localStorage in the browser. */
export type ApprovalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ApprovalStore {
  /** True when the relay has approved this account on this device before. */
  isApproved(accountKey: string): boolean;
  remember(accountKey: string): void;
  forget(accountKey: string): void;
}

const keyFor = (accountKey: string): string => `${KEY_PREFIX}${accountKey}`;

/**
 * Approval flags over one storage. A storage that throws (private mode, a full quota)
 * answers as if nothing were approved, so the relay is asked instead of the screen
 * being blocked.
 */
export const createApprovalStore = (storage: ApprovalStorage): ApprovalStore => ({
  isApproved: (accountKey) => {
    try {
      return storage.getItem(keyFor(accountKey)) !== null;
    } catch {
      return false;
    }
  },
  remember: (accountKey) => {
    try {
      storage.setItem(keyFor(accountKey), '1');
    } catch {
      // The wait is saved only when storage works; the account stays usable either way.
    }
  },
  forget: (accountKey) => {
    try {
      storage.removeItem(keyFor(accountKey));
    } catch {
      // Nothing to do: a flag that cannot be removed cannot be read either.
    }
  },
});

/** An approval store for this browser, falling back to memory when localStorage is unusable. */
export const browserApprovalStore = (): ApprovalStore => {
  try {
    const storage = globalThis.localStorage;
    if (storage !== undefined && storage !== null) return createApprovalStore(storage);
  } catch {
    // Reading localStorage itself can throw when the browser blocks site data.
  }
  const memory = new Map<string, string>();
  return createApprovalStore({
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => void memory.set(key, value),
    removeItem: (key) => void memory.delete(key),
  });
};
