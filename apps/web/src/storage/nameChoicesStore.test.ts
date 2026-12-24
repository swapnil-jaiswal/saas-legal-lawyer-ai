// The word-choices database sits beside the case store, under its own name, and follows the case register switch.
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { IDBVersionChangeEvent } from 'fake-indexeddb';
import { caseRecordOf, personOf } from '@arzi/core/caseFixtures';
import { emptyNameChoices, readNameChoices, withWordChoice, wordChoiceOf } from '@arzi/core/nameChoices';
import { foldName } from '@arzi/core/caseNameForms';
import { openCaseStore } from './caseStore';
import {
  deleteNameChoicesDatabase, NAME_CHOICES_DB_PREFIX, openNameChoicesStore,
} from './nameChoicesStore';

let count = 0;
const key = () => `invented-choices-${Date.now()}-${count++}`;
const AT = '2031-03-01T10:00:00.000Z';

const dbNames = async (): Promise<string[]> =>
  ((await indexedDB.databases?.()) ?? []).map((one) => one.name ?? '');

type OpenSpy = MockInstance<IDBFactory['open']>;
const connectionsOf = (spy: OpenSpy, name: string): IDBDatabase[] =>
  spy.mock.calls
    .map((args, i) => ({ args, request: spy.mock.results[i]?.value as IDBOpenDBRequest }))
    .filter(({ args }) => args[0] === name)
    .map(({ request }) => request.result);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('openNameChoicesStore', () => {
  it('stores one item per case in a database of its own and leaves the cases database alone', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const account = key();
    const cases = await openCaseStore(account);
    const record = caseRecordOf({ id: 'c1', people: [personOf('p1', 'Mirel Tandakar', [])] });
    await cases.update('c1', () => record);
    cases.close();
    const store = await openNameChoicesStore(account);
    expect(store).not.toBeNull();
    const item = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT);
    await store!.put(item);
    expect(await store!.get('c1')).toEqual(item);
    store!.close();
    expect(await dbNames()).toContain(NAME_CHOICES_DB_PREFIX + account);
    expect(await dbNames()).toContain('arzi-cases-' + account);
    const again = await openCaseStore(account);
    expect(await again.get('c1')).toEqual(record);
    again.close();
  });

  it('reads a lost item as empty and removes a deleted case item', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const account = key();
    const store = await openNameChoicesStore(account);
    expect(await store!.get('c1')).toBeNull();
    await store!.put(withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT));
    await store!.remove('c1');
    expect(await store!.get('c1')).toBeNull();
    expect(await store!.all()).toEqual([]);
    store!.close();
  });

  it('is never opened or created with the switch off, and deleting removes only its own database', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'off');
    const account = key();
    expect(await openNameChoicesStore(account)).toBeNull();
    expect(await dbNames()).not.toContain(NAME_CHOICES_DB_PREFIX + account);
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const store = await openNameChoicesStore(account);
    await store!.put(emptyNameChoices('c1'));
    store!.close();
    const cases = await openCaseStore(account);
    cases.close();
    await deleteNameChoicesDatabase(account);
    expect(await dbNames()).not.toContain(NAME_CHOICES_DB_PREFIX + account);
    expect(await dbNames()).toContain('arzi-cases-' + account);
  });

  it('two stores writing at once keep both choices', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const account = key();
    const first = await openNameChoicesStore(account);
    const second = await openNameChoicesStore(account);
    const rao = withWordChoice(emptyNameChoices('c1'), 'p1', 'Rao', 'hide', AT);
    const mirel = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT);
    await Promise.all([first!.put(rao), second!.put(mirel)]);
    const item = await first!.get('c1');
    expect(wordChoiceOf(item, 'p1', 'Rao')).toBe('hide');
    expect(wordChoiceOf(item, 'p1', 'Mirel')).toBe('hide');
    first!.close();
    second!.close();
  });

  it('put writes nothing with the switch off even from a store opened earlier, and remove still works', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const account = key();
    const store = await openNameChoicesStore(account);
    const item = withWordChoice(emptyNameChoices('c1'), 'p1', 'Rao', 'hide', AT);
    await store!.put(item);
    vi.stubEnv('VITE_CASE_REGISTER', 'off');
    const other = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT);
    await store!.put(other);
    expect(await store!.get('c1')).toEqual(item);
    await store!.remove('c1');
    expect(await store!.get('c1')).toBeNull();
    store!.close();
  });

  it('a word or id like __proto__ survives storing and reading back', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const account = key();
    const store = await openNameChoicesStore(account);
    const base = withWordChoice(emptyNameChoices('c1'), '__proto__', '__proto__', 'hide', AT);
    const item = withWordChoice(base, 'constructor', 'toString', 'hide', AT);
    await store!.put(item);
    const read = await store!.get('c1');
    expect(wordChoiceOf(read, '__proto__', '__proto__')).toBe('hide');
    expect(wordChoiceOf(read, 'constructor', 'toString')).toBe('hide');
    store!.close();
  });

  it('closes on versionchange so a deletion is not blocked', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const account = key();
    const name = NAME_CHOICES_DB_PREFIX + account;
    const spy = vi.spyOn(indexedDB, 'open');
    const store = await openNameChoicesStore(account);
    await store!.put(emptyNameChoices('c1'));
    const conn = connectionsOf(spy, name)[0]!;
    const closeSpy = vi.spyOn(conn, 'close');
    conn.dispatchEvent(new IDBVersionChangeEvent('versionchange'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(closeSpy).toHaveBeenCalled();
  });

  it('keeps a field from a newer app at every level through the store and its merge', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const account = key();
    const first = await openNameChoicesStore(account);
    const second = await openNameChoicesStore(account);
    const raw = {
      caseId: 'c1',
      v: 2,
      people: {
        p1: {
          words: { Mirel: { choice: 'hide', at: AT, note: 'kept' } },
          confirmedAliases: ['Tandakar'],
          color: 'blue',
        },
      },
      later: { nested: [1, 2] },
    };
    const item = readNameChoices(raw)!;
    await first!.put(item);
    await second!.put(withWordChoice(emptyNameChoices('c1'), 'p1', 'Rao', 'hide', AT));
    const itemRead = await first!.get('c1');
    const read = itemRead as unknown as Record<string, unknown>;
    expect(read.v).toBe(2);
    expect(read.later).toEqual({ nested: [1, 2] });
    const person = (read.people as Record<string, Record<string, unknown>>).p1!;
    expect(person.color).toBe('blue');
    const words = person.words as Record<string, Record<string, unknown>>;
    expect(words[foldName('Mirel')]!.note).toBe('kept');
    expect(wordChoiceOf(itemRead, 'p1', 'Mirel')).toBe('hide');
    expect(wordChoiceOf(itemRead, 'p1', 'Rao')).toBe('hide');
    first!.close();
    second!.close();
  });
});

describe('an item this version cannot read', () => {
  it('is never written over', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const account = key();
    const store = await openNameChoicesStore(account);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(NAME_CHOICES_DB_PREFIX + account);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const name = db.objectStoreNames[0]!;
    const run = <T,>(make: (rows: IDBObjectStore) => IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
      const request = make(db.transaction(name, 'readwrite').objectStore(name));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const damaged = { caseId: 7, people: 'later' };
    await run((rows) => rows.put(damaged, 'c1'));
    await expect(store!.put(withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT))).rejects.toThrow();
    expect(await run((rows) => rows.get('c1'))).toEqual(damaged);
    db.close();
    store!.close();
  });
});
