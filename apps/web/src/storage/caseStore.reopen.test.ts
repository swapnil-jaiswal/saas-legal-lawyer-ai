// The case database, like the drafts database, opens itself again when the browser drops the connection.
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { IDBVersionChangeEvent } from 'fake-indexeddb';
import { caseRecordOf } from '@arzi/core/caseFixtures';
import { openCaseStore } from './caseStore';

let count = 0;
const key = () => `invented-reopen-${Date.now()}-${count++}`;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

type OpenSpy = MockInstance<IDBFactory['open']>;

const connectionsOf = (spy: OpenSpy, name: string): IDBDatabase[] =>
  spy.mock.calls
    .map((args, i) => ({ args, request: spy.mock.results[i]?.value as IDBOpenDBRequest }))
    .filter(({ args }) => args[0] === name)
    .map(({ request }) => request.result);

const fire = (conn: IDBDatabase, type: 'close' | 'versionchange') => conn.dispatchEvent(new IDBVersionChangeEvent(type));

describe('openCaseStore when the connection is lost', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('after the browser dropped the connection with no event, reads and writes work again', async () => {
    const account = key();
    const name = `arzi-cases-${account}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openCaseStore(account);
    const first = caseRecordOf({ id: 'd1' });
    await store.update('d1', () => first);
    connectionsOf(spy, name)[0]!.close();

    expect(await store.get('d1')).toEqual(first);
    expect((await store.all()).map((one) => one.id)).toEqual(['d1']);
    const added = caseRecordOf({ id: 'd1', entries: [{ id: 'e1', versions: [] }] });
    expect(await store.update('d1', () => added)).toEqual(added);
    expect(await store.get('d1')).toEqual(added);
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });

  it('after a versionchange (close) event, the next call opens the database again', async () => {
    const account = key();
    const name = `arzi-cases-${account}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openCaseStore(account);
    await store.update('d1', () => caseRecordOf({ id: 'd1' }));
    fire(connectionsOf(spy, name)[0]!, 'versionchange');
    await tick();

    expect((await store.get('d1'))?.id).toBe('d1');
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });

  it('calls made together after a dropped connection share one reopening', async () => {
    const account = key();
    const name = `arzi-cases-${account}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openCaseStore(account);
    await store.update('d1', () => caseRecordOf({ id: 'd1' }));
    connectionsOf(spy, name)[0]!.close();

    const [one, all, added] = await Promise.all([
      store.get('d1'),
      store.all(),
      store.update('d1', (stored) => ({ ...stored!, entries: [...stored!.entries, { id: 'e1', versions: [] }] })),
    ]);
    expect(one?.id).toBe('d1');
    expect(all).toHaveLength(1);
    expect(added?.entries.map((entry) => entry.id)).toEqual(['e1']);
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });
});
