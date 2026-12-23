// The word-choices database sits beside the case store, under its own name, and follows the case register switch.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { caseRecordOf, personOf } from '@arzi/core/caseFixtures';
import { emptyNameChoices, withWordChoice } from '@arzi/core/nameChoices';
import { openCaseStore } from './caseStore';
import {
  deleteNameChoicesDatabase, NAME_CHOICES_DB_PREFIX, openNameChoicesStore,
} from './nameChoicesStore';

let count = 0;
const key = () => `invented-choices-${Date.now()}-${count++}`;
const AT = '2031-03-01T10:00:00.000Z';

const dbNames = async (): Promise<string[]> =>
  ((await indexedDB.databases?.()) ?? []).map((one) => one.name ?? '');

afterEach(() => {
  vi.unstubAllEnvs();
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
});
