import { describe, expect, it } from 'vitest';
import type { GuardedStorage } from '../auth/safeStorage';
import { createKeptInstructionStore, keptInstructionsKey } from './keptInstructions';

const memory = () => {
  const map = new Map<string, string>();
  const storage: GuardedStorage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
  };
  return { map, storage };
};

describe('kept instructions store', () => {
  it('stores the words of one draft under its account and reads them back', () => {
    const { map, storage } = memory();
    const store = createKeptInstructionStore('acct-1', storage);
    expect(store.save('d1', { grounds: 'Make it shorter', facts: '  ' })).toBe(true);
    expect(store.load('d1')).toEqual({ grounds: 'Make it shorter' });
    expect([...map.keys()]).toEqual([keptInstructionsKey('acct-1', 'd1')]);
    expect(createKeptInstructionStore('acct-2', storage).load('d1')).toEqual({});
    expect(store.load('d2')).toEqual({});
  });

  it('forgets a draft when nothing is left to keep', () => {
    const { map, storage } = memory();
    const store = createKeptInstructionStore('acct-1', storage);
    store.save('d1', { grounds: 'Make it shorter' });
    expect(store.save('d1', {})).toBe(true);
    expect(map.size).toBe(0);
  });

  it('answers false when the browser refuses or does not keep the words', () => {
    const throwing: GuardedStorage = {
      getItem: () => null,
      setItem: () => { throw new DOMException('full', 'QuotaExceededError'); },
      removeItem: () => undefined,
    };
    expect(createKeptInstructionStore('acct-1', throwing).save('d1', { grounds: 'Make it shorter' })).toBe(false);
    const dropping: GuardedStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
    expect(createKeptInstructionStore('acct-1', dropping).save('d1', { grounds: 'Make it shorter' })).toBe(false);
  });

  // Review 25: an imported draft id with a lone UTF-16 surrogate makes the key encoder throw; save answers false and
  // load answers nothing kept, as for a refusing browser, and neither throws.
  it('answers as a refusing browser for an id the key encoder refuses', () => {
    const { map, storage } = memory();
    const store = createKeptInstructionStore('acct-1', storage);
    expect(() => keptInstructionsKey('acct-1', 'd\uD800x')).toThrow(URIError);
    expect(store.save('d\uD800x', { grounds: 'Make it shorter' })).toBe(false);
    expect(store.save('d\uD800x', {})).toBe(false);
    expect(store.load('d\uD800x')).toEqual({});
    expect(map.size).toBe(0);
  });

  it('keeps a section key named __proto__', () => {
    const { storage } = memory();
    const store = createKeptInstructionStore('acct-1', storage);
    const words: Record<string, string> = {};
    Object.defineProperty(words, '__proto__', { value: 'Make it shorter', enumerable: true });
    expect(store.save('d1', words)).toBe(true);
    expect(store.load('d1')).toEqual({ ['__proto__']: 'Make it shorter' });
  });

  it('reads a broken or foreign value as nothing kept', () => {
    const { storage } = memory();
    const store = createKeptInstructionStore('acct-1', storage);
    for (const raw of ['{', '[]', 'null', '"text"', '{"grounds":3,"facts":"Keep"}']) {
      storage.setItem(keptInstructionsKey('acct-1', 'd1'), raw);
      expect(store.load('d1')).toEqual(raw.includes('Keep') ? { facts: 'Keep' } : {});
    }
    const blocked: GuardedStorage = {
      getItem: () => { throw new DOMException('blocked', 'SecurityError'); },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(createKeptInstructionStore('acct-1', blocked).load('d1')).toEqual({});
  });

  it('keeps no blank instruction, and reads a stored blank one as none', () => {
    const { map, storage } = memory();
    const store = createKeptInstructionStore('acct-1', storage);
    expect(store.save('d1', { grounds: '   ', facts: 'Keep' })).toBe(true);
    expect(JSON.parse(map.get(keptInstructionsKey('acct-1', 'd1'))!)).toEqual({ facts: 'Keep' });
    map.set(keptInstructionsKey('acct-1', 'd1'), JSON.stringify({ grounds: '  ' }));
    expect(store.load('d1')).toEqual({});
  });

  it('reads a stored array as nothing kept', () => {
    const { storage } = memory();
    const store = createKeptInstructionStore('acct-1', storage);
    storage.setItem(keptInstructionsKey('acct-1', 'd1'), JSON.stringify(['Make it shorter']));
    expect(store.load('d1')).toEqual({});
  });

  it('answers false when the browser leaves the words behind after forgetting them', () => {
    const key = keptInstructionsKey('acct-1', 'd1');
    const map = new Map<string, string>([[key, JSON.stringify({ grounds: 'Make it shorter' })]]);
    const storage: GuardedStorage = {
      getItem: (one) => map.get(one) ?? null,
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(createKeptInstructionStore('acct-1', storage).save('d1', {})).toBe(false);
  });

  it('keeps the words exactly as typed, with their spacing', () => {
    const { storage } = memory();
    const store = createKeptInstructionStore('acct-1', storage);
    expect(store.save('d1', { grounds: '  Make it shorter\n' })).toBe(true);
    expect(store.load('d1')).toEqual({ grounds: '  Make it shorter\n' });
  });
});
