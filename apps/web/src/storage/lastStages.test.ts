// The stage a draft was last on is kept per device, under the account and the draft id, and read back as one of the
// four stage ids only.
import { describe, expect, it } from 'vitest';
import { createLastStageStore, lastStageKey, readStoredStage } from './lastStages';
import type { GuardedStorage } from '../auth/safeStorage';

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

describe('the stage kept per device', () => {
  it('keeps a stage under the account and the draft id, and reads it back', () => {
    const storage = memory();
    const store = createLastStageStore('sub-a', storage);
    store.save('d1', 'authorities');
    expect(storage.map.get(lastStageKey('sub-a', 'd1'))).toBe('authorities');
    expect(store.load('d1')).toBe('authorities');
    // Another account or another draft keeps its own.
    expect(createLastStageStore('sub-b', storage).load('d1')).toBe('brief');
    expect(store.load('d2')).toBe('brief');
  });

  it('keeps nothing for Brief', () => {
    const storage = memory();
    const store = createLastStageStore('sub-a', storage);
    store.save('d1', 'check');
    store.save('d1', 'brief');
    expect(storage.map.size).toBe(0);
    expect(store.load('d1')).toBe('brief');
  });

  it('reads a missing or invalid stored value as Brief: only the four stage ids count', () => {
    const storage = memory();
    const store = createLastStageStore('sub-a', storage);
    for (const bad of ['sections', 'export', 'preview', 'entry', 'questions', 'constructor', 'toString', '__proto__',
      'hasOwnProperty', 'Draft', ' draft', '']) {
      storage.map.set(lastStageKey('sub-a', 'd1'), bad);
      expect(store.load('d1')).toBe('brief');
    }
    for (const good of ['brief', 'draft', 'authorities', 'check'] as const) {
      storage.map.set(lastStageKey('sub-a', 'd1'), good);
      expect(store.load('d1')).toBe(good);
    }
    expect(readStoredStage(undefined)).toBe('brief');
    expect(readStoredStage(null)).toBe('brief');
    expect(readStoredStage(3)).toBe('brief');
  });

  it('opens on Brief and never throws when the browser blocks site data', () => {
    const store = createLastStageStore('sub-a', refusing);
    expect(() => store.save('d1', 'draft')).not.toThrow();
    expect(store.load('d1')).toBe('brief');
  });

  // Review 25 (major 2): an imported id with a lone UTF-16 surrogate makes the key encoder throw; every call answers as
  // a refusing browser would, never throws, and keeps nothing.
  it('never throws for an id or account the key encoder refuses', () => {
    const storage = memory();
    for (const [account, id] of [['sub-a', 'd\uD800x'], ['sub-\uDC00', 'd1']] as const) {
      expect(() => lastStageKey(account, id)).toThrow(URIError);
      const store = createLastStageStore(account, storage);
      expect(() => store.save(id, 'draft')).not.toThrow();
      expect(() => store.save(id, 'brief')).not.toThrow();
      expect(store.load(id)).toBe('brief');
      expect(() => store.forget(id)).not.toThrow();
    }
    expect(storage.map.size).toBe(0);
  });

  // Review 23 (minor): a deleted draft keeps nothing behind.
  it('forgets one draft\'s stage, leaving other drafts and accounts as they were', () => {
    const storage = memory();
    const store = createLastStageStore('sub-a', storage);
    store.save('d1', 'check');
    store.save('d2', 'draft');
    createLastStageStore('sub-b', storage).save('d1', 'authorities');
    store.forget('d1');
    expect(storage.map.has(lastStageKey('sub-a', 'd1'))).toBe(false);
    expect(store.load('d1')).toBe('brief');
    expect(store.load('d2')).toBe('draft');
    expect(createLastStageStore('sub-b', storage).load('d1')).toBe('authorities');
    expect(() => createLastStageStore('sub-a', refusing).forget('d1')).not.toThrow();
  });
});
