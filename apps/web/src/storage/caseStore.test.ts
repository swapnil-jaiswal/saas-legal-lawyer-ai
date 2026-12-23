// C2b: the case records of one account, apart from the drafts.
import { describe, expect, it } from 'vitest';
import { caseRecordOf, paperOf } from '@arzi/core/caseFixtures';
import { openCaseStore } from './caseStore';
import { openDraftStore } from './draftStore';

let count = 0;
const key = () => `invented-account-${Date.now()}-${count++}`;

describe('openCaseStore', () => {
  it('keeps a record exactly and leaves the drafts database at its version', async () => {
    const account = key();
    const drafts = await openDraftStore(account);
    await drafts.put(paperOf('d1'));
    const store = await openCaseStore(account);
    const record = caseRecordOf({ entries: [{ id: 'e1', versions: [{ odd: true }] }] });
    expect(await store.update('d1', () => record)).toEqual(record);
    expect(await store.get('d1')).toEqual(record);
    expect(await (await openDraftStore(account)).get('d1')).toEqual(paperOf('d1'));
    const names = await indexedDB.databases();
    expect(names).toContainEqual({ name: `arzi-${account}`, version: 1 });
    expect(names).toContainEqual({ name: `arzi-cases-${account}`, version: 1 });
  });
  it('shows no other account its case', async () => {
    const first = await openCaseStore(key());
    await first.update('d1', () => caseRecordOf());
    const second = await openCaseStore(key());
    expect(await second.all()).toEqual([]);
    expect(await second.get('d1')).toBeNull();
    await expect(openCaseStore(' ')).rejects.toThrow(TypeError);
  });
  it('loses no change when two tabs write at once, and writes nothing for null', async () => {
    const account = key();
    const [a, b] = [await openCaseStore(account), await openCaseStore(account)];
    await a.update('d1', () => caseRecordOf());
    const add = (id: string) => (stored: ReturnType<typeof caseRecordOf> | null) => ({ ...stored!, entries: [...stored!.entries, { id, versions: [] }] });
    await Promise.all([a.update('d1', add('e1')), b.update('d1', add('e2'))]);
    expect((await a.get('d1'))?.entries.map((one) => one.id).sort()).toEqual(['e1', 'e2']);
    expect((await a.update('d1', () => null))?.entries).toHaveLength(2);
  });
  it('refuses a new write with an empty or whitespace id, and still reads a record an earlier build stored with one', async () => {
    // Decision (rev-a6-3 M1): only a new write needs a non-empty id; data already stored opens as it is.
    const account = key();
    const store = await openCaseStore(account);
    await expect(store.update('   ', () => caseRecordOf({ id: '   ' }))).rejects.toThrow(TypeError);
    await expect(store.update('', () => caseRecordOf({ id: '' }))).rejects.toThrow(TypeError);
    await expect(store.update('d1', () => caseRecordOf({ id: '   ' }))).rejects.toThrow(TypeError);
    expect(await store.all()).toEqual([]);
    const old = caseRecordOf({ id: '   ' });
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(`arzi-cases-${account}`, 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('cases', 'readwrite');
      tx.objectStore('cases').put(old, '   ');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    expect(await store.get('   ')).toEqual(old);
    expect((await store.all()).map((one) => one.id)).toEqual(['   ']);
    // Keeping the old record unchanged writes nothing, so it is not refused.
    expect(await store.update('   ', () => null)).toEqual(old);
  });
});
