import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { IDBVersionChangeEvent } from 'fake-indexeddb';
import { wrap } from 'idb';
import type { DraftRecord } from '@arzi/core/types';
import type { OpenDraftStore } from '../contract';
import { openDraftStore as openDraftStoreImpl } from './draftStore';

const openDraftStore: OpenDraftStore = openDraftStoreImpl;

// fake-indexeddb is installed by test-setup.ts. Each test uses its own account key.
let keyCounter = 0;
const freshKey = () => `reopen-account-${Date.now()}-${keyCounter++}`;

const record = (id: string, title = 'Invented petition', versions: Record<string, number> = { devA: 1 }): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title,
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    versions,
    revision: Object.values(versions).reduce((a, b) => a + b, 0),
    deleted: false,
  },
  body: {},
});

const NOW = '2026-12-12T10:00:00.000Z';
const LATER = '2026-12-13T10:00:00.000Z';

type OpenSpy = MockInstance<IDBFactory['open']>;

// Every connection the store opened on the database `name`, in order.
const connectionsOf = (spy: OpenSpy, name: string): IDBDatabase[] =>
  spy.mock.calls
    .map((args, i) => ({ args, request: spy.mock.results[i]?.value as IDBOpenDBRequest }))
    .filter(({ args }) => args[0] === name)
    .map(({ request }) => request.result);

const openedAt = (spy: OpenSpy, name: string, index: number): IDBDatabase => {
  const conn = connectionsOf(spy, name)[index];
  if (!conn) throw new Error(`no connection number ${index} for ${name}`);
  return conn;
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// fake-indexeddb only dispatches its own event objects, so the events are made with its class.
const fire = (conn: IDBDatabase, type: 'close' | 'versionchange') => conn.dispatchEvent(new IDBVersionChangeEvent(type));

// Makes the database a version the store cannot open (its version is 1), so the next opening fails.
const upgradeToVersion2 = (name: string) =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => reject(request.error);
  });

const deleteDatabase = (name: string) =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });

// Counts the readwrite transactions the store starts on db. The first one is aborted right after it starts,
// so that call fails once its transaction has begun. Its done promise is handled here, as the store never reads it on that path.
const abortFirstWrite = (db: IDBDatabase) => {
  const realTransaction = db.transaction.bind(db);
  const counter = { readwriteStarts: 0 };
  db.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
    const tx = realTransaction(storeNames, mode);
    if (mode === 'readwrite') {
      counter.readwriteStarts++;
      if (counter.readwriteStarts === 1) {
        wrap(tx).done.catch(() => undefined);
        tx.abort();
      }
    }
    return tx;
  }) as IDBDatabase['transaction'];
  return counter;
};

describe('openDraftStore when the connection is lost', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('after the browser dropped the connection with no event, every call works again and the data is still there', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1', 'Kept', { devA: 1 }));
    openedAt(spy, name, 0).close();

    expect(await store.get('d1')).toEqual(record('d1', 'Kept', { devA: 1 }));
    expect((await store.list()).map((m) => m.id)).toEqual(['d1']);
    await store.put(record('d2'));
    expect(await store.replaceIf('d2', { devA: 1 }, record('d2', 'Replaced', { devA: 2 }))).toBe(true);
    expect(await store.remove('d1', { devA: 1 }, 'devB', NOW)).toBe(true);
    expect((await store.all()).map((r) => r.meta.id).sort()).toEqual(['d1', 'd2']);
    expect((await store.get('d2'))?.meta.title).toBe('Replaced');
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });

  it('after a terminated (close) event, the next call opens the database again', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1'));
    fire(openedAt(spy, name, 0), 'close');
    await tick();

    expect(await store.get('d1')).toEqual(record('d1'));
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });

  it('calls made together share one reopening', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1'));
    openedAt(spy, name, 0).close();

    const results = await Promise.all([store.get('d1'), store.list(), store.get('missing'), store.all()]);
    expect(results[0]).toEqual(record('d1'));
    expect(results[2]).toBeNull();
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });

  it('a failed reopening rejects the calls made on it, and the call after them tries again', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1'));
    openedAt(spy, name, 0).close();
    // The database is now version 2, which the store's version 1 open cannot use.
    await upgradeToVersion2(name);

    await expect(store.get('d1')).rejects.toBeDefined();
    await expect(store.get('d1')).rejects.toBeDefined();
    // The first opening, the version 2 open of the upgrade, then one reopening for each failed call.
    expect(spy.mock.calls.filter(([n]) => n === name)).toHaveLength(4);

    // The database is wiped, so the store opens it fresh and works again.
    await deleteDatabase(name);
    await store.put(record('d2', 'After failure'));
    expect(await store.get('d2')).toEqual(record('d2', 'After failure'));
  });

  it('the first openDraftStore call rejects when the first opening fails', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    await upgradeToVersion2(name);

    await expect(openDraftStore(key)).rejects.toBeDefined();
    await deleteDatabase(name);
    const store = await openDraftStore(key);
    expect(await store.get('d1')).toBeNull();
  });

  it('forgets a connection that fails a running request with UnknownError, without retrying the write', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1', 'Kept', { devA: 1 }));
    const first = openedAt(spy, name, 0);
    const realTransaction = first.transaction.bind(first);
    const counter = { readwriteStarts: 0 };
    let injected = true;
    first.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
      if (mode === 'readwrite') counter.readwriteStarts++;
      if (injected && mode === 'readwrite') {
        injected = false;
        const error = new Error('The connection stopped working');
        error.name = 'UnknownError';
        return {
          store: { get: () => Promise.reject(error) },
          done: Promise.resolve(),
        } as unknown as IDBTransaction;
      }
      return realTransaction(storeNames, mode);
    }) as IDBDatabase['transaction'];

    await expect(store.put(record('d2', 'After error'))).rejects.toMatchObject({ name: 'UnknownError' });
    expect(counter.readwriteStarts).toBe(1);

    // The dead connection is forgotten, so the next call opens a new one and works.
    expect(await store.get('d1')).toEqual(record('d1', 'Kept', { devA: 1 }));
    expect(connectionsOf(spy, name)).toHaveLength(2);
    expect((await store.list()).map((m) => m.id)).toEqual(['d1']);
  });

  it('forgets a connection that fails a running request with InvalidStateError too', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1', 'Kept', { devA: 1 }));
    const first = openedAt(spy, name, 0);
    const realTransaction = first.transaction.bind(first);
    let injected = true;
    first.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
      if (injected && mode === 'readwrite') {
        injected = false;
        const error = new Error('The connection is closing');
        error.name = 'InvalidStateError';
        return {
          store: { get: () => Promise.reject(error) },
          done: Promise.resolve(),
        } as unknown as IDBTransaction;
      }
      return realTransaction(storeNames, mode);
    }) as IDBDatabase['transaction'];

    await expect(store.put(record('d2', 'After error'))).rejects.toMatchObject({ name: 'InvalidStateError' });
    expect(await store.get('d1')).toEqual(record('d1', 'Kept', { devA: 1 }));
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });

  it('forgets the connection when the second transaction() throws too, and the next call opens again', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1'));
    const first = openedAt(spy, name, 0);
    const proto = Object.getPrototypeOf(first) as IDBDatabase;
    const original = proto.transaction;
    let throwsLeft = 2;
    const invalid = () => {
      const error = new Error('The connection is closing');
      error.name = 'InvalidStateError';
      return error;
    };
    proto.transaction = (function (this: IDBDatabase, ...args: Parameters<IDBDatabase['transaction']>) {
      if (throwsLeft > 0) {
        throwsLeft -= 1;
        throw invalid();
      }
      return original.apply(this, args);
    }) as IDBDatabase['transaction'];
    try {
      await expect(store.get('d1')).rejects.toMatchObject({ name: 'InvalidStateError' });
      expect(connectionsOf(spy, name)).toHaveLength(2);
    } finally {
      proto.transaction = original;
    }

    expect(await store.get('d1')).toEqual(record('d1'));
    expect(connectionsOf(spy, name)).toHaveLength(3);
  });

  it('a replaceIf whose transaction fails after it started is not run a second time', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    const original = record('d1', 'Original', { devA: 1 });
    await store.put(original);

    const writes = abortFirstWrite(openedAt(spy, name, 0));

    await expect(store.replaceIf('d1', { devA: 1 }, record('d1', 'Replaced', { devA: 2 }))).rejects.toBeDefined();
    expect(writes.readwriteStarts).toBe(1);
    expect(await store.get('d1')).toEqual(original);
  });

  it('a remove whose transaction fails after it started is not run a second time', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1', 'Original', { devA: 1 }));

    const writes = abortFirstWrite(openedAt(spy, name, 0));

    await expect(store.remove('d1', { devA: 1 }, 'devA', NOW)).rejects.toBeDefined();
    expect(writes.readwriteStarts).toBe(1);
    expect((await store.get('d1'))?.meta.deleted).toBe(false);
  });

  it('versionchange closes the connection, so another tab can upgrade or delete the database', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1'));
    const first = openedAt(spy, name, 0);
    const closeSpy = vi.spyOn(first, 'close');

    fire(first, 'versionchange');
    await tick();
    expect(closeSpy).toHaveBeenCalled();

    expect(await store.get('d1')).toEqual(record('d1'));
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });

  it('a late event from an older connection does not throw away the newer one', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1'));
    const older = openedAt(spy, name, 0);
    older.close();
    await store.get('d1');
    expect(connectionsOf(spy, name)).toHaveLength(2);

    fire(older, 'close');
    fire(older, 'versionchange');
    await tick();
    expect(await store.get('d1')).toEqual(record('d1'));
    expect(await store.list()).toHaveLength(1);
    expect(connectionsOf(spy, name)).toHaveLength(2);
  });

  it('a normal session opens the database once only', async () => {
    const key = freshKey();
    const name = `arzi-${key}`;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openDraftStore(key);
    await store.put(record('d1'));
    await store.get('d1');
    await store.list();
    await store.replaceIf('d1', { devA: 1 }, record('d1', 'Next', { devA: 2 }));
    await store.remove('d1', { devA: 2 }, 'devA', LATER);
    await store.all();
    expect(connectionsOf(spy, name)).toHaveLength(1);
  });
});
