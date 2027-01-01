// The Brief step a draft was last left on, kept on this device only: one value per draft under
// localStorage 'arzi.place.<draftId>', the step id only. Bad values, bad JSON and a blocked storage never throw and
// read as no stored place (the draft opens on the step it would have without one).
import { afterEach, describe, expect, it } from 'vitest';
import type { GuardedStorage } from '../auth/safeStorage';
import {
  LAST_PLACE_PREFIX, draftIdFromHash, lastPlaceKey, readLastPlace, saveLastPlace,
} from './lastPlace';

const memory = (): GuardedStorage & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
};

const refusing: GuardedStorage = {
  getItem: () => { throw new DOMException('blocked', 'SecurityError'); },
  setItem: () => { throw new DOMException('blocked', 'SecurityError'); },
  removeItem: () => { throw new DOMException('blocked', 'SecurityError'); },
};

afterEach(() => {
  window.history.replaceState(null, '', '/');
  window.localStorage.clear();
});

describe('the Brief step kept per draft on this device', () => {
  it('keeps the step id under arzi.place.<draftId> and reads it back', () => {
    const storage = memory();
    saveLastPlace('d1', 'facts', storage);
    expect(LAST_PLACE_PREFIX).toBe('arzi.place.');
    expect(lastPlaceKey('d1')).toBe('arzi.place.d1');
    expect(storage.map.get('arzi.place.d1')).toBe('facts');
    expect(readLastPlace('d1', storage)).toBe('facts');
    // Another draft keeps its own.
    expect(readLastPlace('d2', storage)).toBeNull();
  });

  it('writes the same value when the same choice is made twice', () => {
    const storage = memory();
    saveLastPlace('d1', 'parties', storage);
    saveLastPlace('d1', 'parties', storage);
    expect([...storage.map.entries()]).toEqual([['arzi.place.d1', 'parties']]);
  });

  it('reads a missing, unknown or broken stored value as no stored place', () => {
    const storage = memory();
    expect(readLastPlace('d1', storage)).toBeNull();
    for (const bad of ['{', 'not-json', '{"step":"facts"}', 'constructor', '__proto__', 'Facts', ' facts', '',
      '"facts', '[]', 'null', '123']) {
      storage.map.set('arzi.place.d1', bad);
      expect(readLastPlace('d1', storage)).toBeNull();
    }
    // A JSON-quoted step id is still that step id; a plain one counts as itself.
    storage.map.set('arzi.place.d1', '"facts"');
    expect(readLastPlace('d1', storage)).toBe('facts');
  });

  it('never writes a value that is not a step id', () => {
    const storage = memory();
    saveLastPlace('d1', 'not-a-step' as never, storage);
    expect(storage.map.size).toBe(0);
  });

  it('never throws when storage is blocked', () => {
    expect(() => saveLastPlace('d1', 'facts', refusing)).not.toThrow();
    expect(readLastPlace('d1', refusing)).toBeNull();
  });

  it('reads the draft id from the page address only', () => {
    expect(draftIdFromHash('#/draft/abc-123/brief')).toBe('abc-123');
    for (const bad of ['', '#/drafts', '#/draft/abc', '#/draft//brief', '#/draft/a b/brief', 'abc-123']) {
      expect(draftIdFromHash(bad)).toBeNull();
    }
  });
});
