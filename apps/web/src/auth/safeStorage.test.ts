import { afterEach, describe, expect, it } from 'vitest';
import { safeStorage } from './safeStorage';

const original = new Map<string, PropertyDescriptor | undefined>();

const replaceStorage = (name: 'localStorage' | 'sessionStorage', descriptor: PropertyDescriptor) => {
  if (!original.has(name)) original.set(name, Object.getOwnPropertyDescriptor(window, name));
  Object.defineProperty(window, name, { configurable: true, ...descriptor });
};

afterEach(() => {
  for (const [name, descriptor] of original) {
    if (descriptor) Object.defineProperty(window, name, descriptor);
    else delete (window as unknown as Record<string, unknown>)[name];
  }
  original.clear();
});

describe('safeStorage', () => {
  it('hands out the real storage when the browser allows it', () => {
    const store = safeStorage('local');
    store.setItem('arzi.test-key', '1');
    expect(store.getItem('arzi.test-key')).toBe('1');
    store.removeItem('arzi.test-key');
    expect(store.getItem('arzi.test-key')).toBeNull();
  });

  it('hands out an object whose methods throw when reading the storage property throws', () => {
    replaceStorage('localStorage', {
      get() {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
    replaceStorage('sessionStorage', {
      get() {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
    for (const kind of ['local', 'session'] as const) {
      const store = safeStorage(kind);
      expect(() => store.getItem('k')).toThrow();
      expect(() => store.setItem('k', 'v')).toThrow();
      expect(() => store.removeItem('k')).toThrow();
    }
  });
});
