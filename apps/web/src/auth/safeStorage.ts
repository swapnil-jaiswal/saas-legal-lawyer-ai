// A browser that blocks site data throws when `window.localStorage` or `window.sessionStorage` is read, before any
// method is called. Reading the property inside a try and handing out a stand-in whose methods throw keeps the app
// starting (and its address cleaned) in such a browser.

export type GuardedStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const refused = (): never => {
  throw new DOMException('Storage is not available', 'SecurityError');
};

const blocked: GuardedStorage = {
  getItem: refused,
  setItem: refused,
  removeItem: refused,
};

export type StorageKind = 'local' | 'session';

/** The real storage when the browser allows it, else a stand-in whose methods throw, as the browser would. */
export const safeStorage = (kind: StorageKind): GuardedStorage => {
  try {
    const store = kind === 'local' ? window.localStorage : window.sessionStorage;
    return store ?? blocked;
  } catch {
    return blocked;
  }
};
