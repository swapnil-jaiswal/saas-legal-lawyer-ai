// Expects apps/web/src/authorities/judgmentCache.ts to export createJudgmentCache: CreateJudgmentCache (contract.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreateJudgmentCache } from '../contract';
import * as cacheModule from './judgmentCache';

const createJudgmentCache: CreateJudgmentCache = cacheModule.createJudgmentCache;
const v = (n: number) => ({ meta: { docId: String(n) }, text: `Judgment text ${n}` });

afterEach(() => vi.restoreAllMocks());

describe('createJudgmentCache', () => {
  it('returns what was set and undefined for a missing id', () => {
    const c = createJudgmentCache({ maxEntries: 3 });
    c.set('1', v(1));
    expect(c.get('1')).toEqual(v(1));
    expect(c.get('2')).toBeUndefined();
  });

  it('evicts the oldest entry once past capacity', () => {
    const c = createJudgmentCache({ maxEntries: 2 });
    c.set('1', v(1)); c.set('2', v(2)); c.set('3', v(3));
    expect(c.get('1')).toBeUndefined();
    expect(c.get('2')).toEqual(v(2));
    expect(c.get('3')).toEqual(v(3));
  });

  it('a read makes an entry the newest (least recently used goes first)', () => {
    const c = createJudgmentCache({ maxEntries: 2 });
    c.set('1', v(1)); c.set('2', v(2));
    c.get('1');
    c.set('3', v(3));
    expect(c.get('1')).toEqual(v(1));
    expect(c.get('2')).toBeUndefined();
  });

  it('setting an existing id replaces it without evicting another', () => {
    const c = createJudgmentCache({ maxEntries: 2 });
    c.set('1', v(1)); c.set('2', v(2)); c.set('1', v(9));
    expect(c.get('1')).toEqual(v(9));
    expect(c.get('2')).toEqual(v(2));
  });

  it('clear empties the cache', () => {
    const c = createJudgmentCache({ maxEntries: 5 });
    c.set('1', v(1)); c.set('2', v(2));
    c.clear();
    expect(c.get('1')).toBeUndefined();
    expect(c.get('2')).toBeUndefined();
  });

  it('two caches never share entries (session memory only)', () => {
    const a = createJudgmentCache({ maxEntries: 5 });
    a.set('1', v(1));
    expect(createJudgmentCache({ maxEntries: 5 }).get('1')).toBeUndefined();
  });

  it('writes nothing to localStorage, sessionStorage or IndexedDB', () => {
    const ls = vi.spyOn(Storage.prototype, 'setItem');
    const idb = vi.spyOn(indexedDB, 'open');
    const c = createJudgmentCache({ maxEntries: 2 });
    c.set('1', v(1)); c.set('2', v(2)); c.set('3', v(3)); c.get('2'); c.clear();
    expect(ls).not.toHaveBeenCalled();
    expect(idb).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });
});
