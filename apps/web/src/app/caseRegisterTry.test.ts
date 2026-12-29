// The case register's switch with "try": its store half, its word-choices half and its Drive save half all read the
// same answer, so a trial can never reach only one part of it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { emptyNameChoices, withWordChoice } from '@arzi/core/nameChoices';
import { openNameChoicesStore } from '../storage/nameChoicesStore';
import type { NameChoicesStore } from '../storage/nameChoicesStore';
import type { NameChoicesDriveApi } from '../sync/nameChoicesDrive';
import { saveNameChoices } from '../sync/nameChoicesDrive';
import { readCaseRegisterSetting } from './caseRegisterSetting';
import { TRY_KEY } from './trySwitch';
import { useNameChoices } from './useNameChoices';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllEnvs();
});

const emptyStore = (): { store: NameChoicesStore; puts: number } => {
  const state = { puts: 0 };
  const store: NameChoicesStore = {
    get: async () => null,
    put: async () => { state.puts += 1; },
    remove: async () => undefined,
    all: async () => [],
    close: () => undefined,
  };
  return { store, get puts() { return state.puts; } };
};

const emptyDrive = (): { drive: NameChoicesDriveApi; lists: number } => {
  const state = { lists: 0 };
  const drive: NameChoicesDriveApi = {
    listNameChoices: async () => { state.lists += 1; return []; },
    downloadNameChoices: async () => null,
    uploadNameChoices: async () => ({ fileId: 'f1', caseId: 'c1' }),
    removeNameChoices: async () => undefined,
  };
  return { drive, get lists() { return state.lists; } };
};

const recordOf = { id: 'c1', deleted: false } as Parameters<typeof saveNameChoices>[2];
const item = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', '2031-03-01T10:00:00.000Z');

describe('the case register under try', () => {
  it('reads off in every part without the mark', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'try');
    expect(readCaseRegisterSetting().enabled).toBe(false);
    await expect(openNameChoicesStore('acct-1')).resolves.toBeNull();

    const store = emptyStore();
    const drive = emptyDrive();
    const deps = { openStore: async () => store.store, openDrive: () => ({ drive: drive.drive, revoke: () => undefined }) };
    const hook = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: 'advocate@example.com', caseId: 'c1' }));
    expect(hook.result.current).toBeUndefined();
    await saveNameChoices(store.store, drive.drive, recordOf, item);
    expect(store.puts).toBe(0);
    expect(drive.lists).toBe(0);
  });

  it('reads on in every part with the mark', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'try');
    localStorage.setItem(TRY_KEY, '1');
    expect(readCaseRegisterSetting().enabled).toBe(true);

    const hookStore = emptyStore();
    const deps = { openStore: async () => hookStore.store };
    const hook = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: null, caseId: 'c1' }));
    expect(hook.result.current).toBeDefined();
    const store = emptyStore();
    const drive = emptyDrive();
    await saveNameChoices(store.store, drive.drive, recordOf, item);
    expect(store.puts).toBe(2);
    expect(drive.lists).toBe(1);
  });
});
