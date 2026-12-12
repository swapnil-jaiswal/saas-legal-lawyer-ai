// getDeviceId: one random id per browser and account, kept in storage under a key derived from the account key.
import { describe, expect, it, vi } from 'vitest';
import type { GetDeviceId } from '../contract';
import { getDeviceId as getDeviceIdImpl } from './deviceId';

const getDeviceId: GetDeviceId = getDeviceIdImpl;

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: vi.fn((k: string) => items.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => {
      items.set(k, v);
    }),
  };
};

describe('getDeviceId', () => {
  it('creates a random id once and keeps it for the account', () => {
    const storage = memoryStorage();
    const randomId = vi.fn().mockReturnValueOnce('rand-1').mockReturnValueOnce('rand-2');
    expect(getDeviceId(storage, 'sub-0001', randomId, false)).toBe('rand-1');
    expect(getDeviceId(storage, 'sub-0001', randomId, false)).toBe('rand-1');
    expect(randomId).toHaveBeenCalledTimes(1);
    expect([...storage.items.values()]).toEqual(['rand-1']);
  });

  it('gives another account on the same browser its own id', () => {
    const storage = memoryStorage();
    const randomId = vi.fn().mockReturnValueOnce('rand-1').mockReturnValueOnce('rand-2');
    expect(getDeviceId(storage, 'sub-0001', randomId, false)).toBe('rand-1');
    expect(getDeviceId(storage, 'sub-0002', randomId, false)).toBe('rand-2');
    expect(getDeviceId(storage, 'sub-0001', randomId, false)).toBe('rand-1');
  });

  it('keys the id by the account key and never stores or returns the email', () => {
    const storage = memoryStorage();
    const id = getDeviceId(storage, 'sub-0001', () => 'rand-1', false);
    expect(id).not.toContain('@');
    const keys = [...storage.items.keys()];
    expect(keys).toHaveLength(1);
    expect(keys[0]).toContain('sub-0001');
    expect(keys.join(' ') + [...storage.items.values()].join(' ')).not.toContain('advocate@example.com');
  });

  it('reuses an id already in storage', () => {
    const storage = memoryStorage();
    getDeviceId(storage, 'sub-0001', () => 'rand-1', false);
    const randomId = vi.fn(() => 'rand-9');
    expect(getDeviceId(storage, 'sub-0001', randomId, false)).toBe('rand-1');
    expect(randomId).not.toHaveBeenCalled();
  });

  it('creates a new id when the account store is empty, even when one is stored', () => {
    const storage = memoryStorage();
    getDeviceId(storage, 'sub-0001', () => 'rand-1', false);
    const randomId = vi.fn(() => 'rand-2');
    expect(getDeviceId(storage, 'sub-0001', randomId, true)).toBe('rand-2');
    expect(randomId).toHaveBeenCalledTimes(1);
    // The new id is stored and used from now on.
    expect([...storage.items.values()]).toEqual(['rand-2']);
    expect(getDeviceId(storage, 'sub-0001', () => 'rand-3', false)).toBe('rand-2');
  });

  it('creates an id with an empty store and nothing stored', () => {
    const storage = memoryStorage();
    expect(getDeviceId(storage, 'sub-0001', () => 'rand-1', true)).toBe('rand-1');
    expect(getDeviceId(storage, 'sub-0001', () => 'rand-2', false)).toBe('rand-1');
  });

  it('every call with an empty store gives a fresh id', () => {
    const storage = memoryStorage();
    const randomId = vi.fn().mockReturnValueOnce('rand-1').mockReturnValueOnce('rand-2').mockReturnValueOnce('rand-3');
    expect(getDeviceId(storage, 'sub-0001', randomId, true)).toBe('rand-1');
    expect(getDeviceId(storage, 'sub-0001', randomId, true)).toBe('rand-2');
    expect(getDeviceId(storage, 'sub-0001', randomId, false)).toBe('rand-2');
    expect(randomId).toHaveBeenCalledTimes(2);
  });

  it('a new id for an empty store of one account leaves the other account\'s id alone', () => {
    const storage = memoryStorage();
    getDeviceId(storage, 'sub-0001', () => 'rand-1', false);
    getDeviceId(storage, 'sub-0002', () => 'rand-2', false);
    expect(getDeviceId(storage, 'sub-0001', () => 'rand-3', true)).toBe('rand-3');
    expect(getDeviceId(storage, 'sub-0002', () => 'rand-4', false)).toBe('rand-2');
  });

  it('keeps the stored id when the store holds any record', () => {
    const storage = memoryStorage();
    getDeviceId(storage, 'sub-0001', () => 'rand-1', false);
    const randomId = vi.fn(() => 'rand-9');
    expect(getDeviceId(storage, 'sub-0001', randomId, false)).toBe('rand-1');
    expect(randomId).not.toHaveBeenCalled();
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });
});
