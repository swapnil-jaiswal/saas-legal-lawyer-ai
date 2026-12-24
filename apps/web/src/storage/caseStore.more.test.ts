// C2b: extra rules of the case store that the contract test does not cover.
import { describe, expect, it } from 'vitest';
import { caseRecordOf } from '@arzi/core/caseFixtures';
import { openCaseStore } from './caseStore';

let count = 0;
const key = () => `invented-more-${Date.now()}-${count++}`;

describe('openCaseStore, further rules', () => {
  it('writes nothing when change returns null on a missing id, and answers null', async () => {
    const store = await openCaseStore(key());
    expect(await store.update('missing', () => null)).toBeNull();
    expect(await store.all()).toEqual([]);
    store.close();
  });

  it('stores nothing when change throws, and passes the error on', async () => {
    const account = key();
    const store = await openCaseStore(account);
    const record = caseRecordOf();
    await store.update('d1', () => record);
    await expect(store.update('d1', () => { throw new Error('invented refusal'); })).rejects.toThrow('invented refusal');
    expect(await store.get('d1')).toEqual(record);
    store.close();
  });

  it('refuses reads and writes after close, and lets a write already running end', async () => {
    const account = key();
    const store = await openCaseStore(account);
    const record = caseRecordOf({ id: 'd1' });
    const written = await store.update('d1', () => {
      store.close();
      return record;
    });
    expect(written).toEqual(record);
    await expect(store.get('d1')).rejects.toThrow();
    await expect(store.all()).rejects.toThrow();
    await expect(store.update('d1', () => record)).rejects.toThrow();
    const again = await openCaseStore(account);
    expect(await again.get('d1')).toEqual(record);
    again.close();
  });

  it('keeps records, deleted ones included, across close and reopen', async () => {
    const account = key();
    const first = await openCaseStore(account);
    const live = caseRecordOf({ id: 'd1' });
    const gone = caseRecordOf({ id: 'd2', deleted: true, name: { value: '', at: '2031-03-01T10:00:00.000Z', device: 'dev-a' } });
    await first.update('d1', () => live);
    await first.update('d2', () => gone);
    first.close();
    const second = await openCaseStore(account);
    expect(await second.get('d1')).toEqual(live);
    expect((await second.all()).map((one) => one.id).sort()).toEqual(['d1', 'd2']);
    second.close();
  });

  it('refuses a new write under a blank id even when the record names another id', async () => {
    const store = await openCaseStore(key());
    await expect(store.update('   ', () => caseRecordOf({ id: 'd1' }))).rejects.toThrow(TypeError);
    expect(await store.all()).toEqual([]);
    store.close();
  });

  it('stores the record under the id asked for, not the id named inside it', async () => {
    const store = await openCaseStore(key());
    const record = caseRecordOf({ id: 'other' });
    expect(await store.update('d1', () => record)).toEqual(record);
    expect(await store.get('d1')).toEqual(record);
    expect(await store.get('other')).toBeNull();
    store.close();
  });
});
