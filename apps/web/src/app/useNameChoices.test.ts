// One case's word choices: device first, then Drive; saves land on the device first and a failed Drive write waits
// for the next sync run. With the switch off nothing is opened, listed, read or written.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyNameChoices, mergeNameChoices, withWordChoice, type CaseNameChoices } from '@arzi/core/nameChoices';
import type { NameChoicesStore } from '../storage/nameChoicesStore';
import type { NameChoicesDriveApi, RemoteNameChoicesFile } from '../sync/nameChoicesDrive';
import { DRIVE_WAIT_MS, deleteAccountNameChoices, useNameChoices, type NameChoicesDeps } from './useNameChoices';

const AT = '2031-03-01T10:00:00.000Z';
const EMAIL = 'advocate@example.com';

const choice = (caseId: string, personId: string, word: string, value: 'hide' | 'ask', at = AT): CaseNameChoices =>
  withWordChoice(emptyNameChoices(caseId), personId, word, value, at);

const makeStore = (order: string[], failPut = false) => {
  const rows = new Map<string, CaseNameChoices>();
  const calls = { get: 0, put: 0, remove: 0, all: 0, close: 0 };
  let refuse = failPut;
  const store: NameChoicesStore = {
    async get(caseId) {
      calls.get += 1;
      order.push('get');
      const held = rows.get(caseId);
      return held === undefined ? null : JSON.parse(JSON.stringify(held)) as CaseNameChoices;
    },
    async put(item) {
      calls.put += 1;
      order.push('put');
      if (refuse) throw new Error('disk full');
      rows.set(item.caseId, JSON.parse(JSON.stringify(item)) as CaseNameChoices);
    },
    async remove(caseId) {
      calls.remove += 1;
      order.push('remove');
      rows.delete(caseId);
    },
    async all() {
      calls.all += 1;
      return [...rows.values()];
    },
    close() {
      calls.close += 1;
    },
  };
  return { store, rows, calls, setRefusePut: (value: boolean) => { refuse = value; } };
};

const makeDrive = (order: string[], initial: { fileId: string; caseId: string; item: CaseNameChoices | null }[] = []) => {
  const files = [...initial];
  const calls = { list: 0, download: 0, upload: 0, remove: 0, revoke: 0 };
  let refuseUpload = false;
  let seq = 0;
  const api: NameChoicesDriveApi = {
    async listNameChoices(): Promise<RemoteNameChoicesFile[]> {
      calls.list += 1;
      order.push('list');
      return files.map((file) => ({ fileId: file.fileId, caseId: file.caseId }));
    },
    async downloadNameChoices(fileId) {
      calls.download += 1;
      order.push('download');
      const held = files.find((file) => file.fileId === fileId)?.item ?? null;
      return held === null ? null : JSON.parse(JSON.stringify(held)) as CaseNameChoices;
    },
    async uploadNameChoices(item) {
      calls.upload += 1;
      order.push('upload');
      if (refuseUpload) throw new Error('offline');
      const fileId = `f-${(seq += 1)}`;
      files.push({ fileId, caseId: item.caseId, item: JSON.parse(JSON.stringify(item)) as CaseNameChoices });
      return { fileId, caseId: item.caseId };
    },
    async removeNameChoices(fileId) {
      calls.remove += 1;
      order.push('remove');
      const at = files.findIndex((file) => file.fileId === fileId);
      if (at >= 0) files.splice(at, 1);
    },
  };
  return { api, files, calls, setRefuseUpload: (value: boolean) => { refuseUpload = value; } };
};

const depsFor = (store: NameChoicesStore | null, drive: NameChoicesDriveApi | null) => {
  const openStore = vi.fn(async () => store);
  const openDrive = vi.fn(() => {
    if (drive === null) throw new Error('no drive');
    return {
      drive,
      revoke: vi.fn(() => { (drive as unknown as { revoked?: boolean }).revoked = true; }),
    };
  });
  const deps: NameChoicesDeps = { openStore, ...(drive === null ? {} : { openDrive }) };
  return { deps, openStore, openDrive };
};

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('useNameChoices', () => {
  it('opens, lists, reads and writes nothing while the switch is off', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'off');
    const order: string[] = [];
    const local = makeStore(order);
    const remote = makeDrive(order, [{ fileId: 'f1', caseId: 'c1', item: choice('c1', 'p1', 'Mirel', 'hide') }]);
    const { deps, openStore, openDrive } = depsFor(local.store, remote.api);
    const { result } = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current).toBeUndefined();
    expect(openStore).not.toHaveBeenCalled();
    expect(openDrive).not.toHaveBeenCalled();
    expect(local.calls).toEqual({ get: 0, put: 0, remove: 0, all: 0, close: 0 });
    expect(remote.calls).toEqual({ list: 0, download: 0, upload: 0, remove: 0, revoke: 0 });
    await deleteAccountNameChoices(deps, 'acct-1', EMAIL);
    expect(openStore).not.toHaveBeenCalled();
    expect(openDrive).not.toHaveBeenCalled();
  });

  it('does nothing for a paper with no case link or with no wiring', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const order: string[] = [];
    const local = makeStore(order);
    const remote = makeDrive(order);
    const { deps, openStore, openDrive } = depsFor(local.store, remote.api);
    const noCase = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: null }));
    const noDeps = renderHook(() => useNameChoices({ deps: undefined, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(noCase.result.current).toBeUndefined();
    expect(noDeps.result.current).toBeUndefined();
    expect(openStore).not.toHaveBeenCalled();
    expect(openDrive).not.toHaveBeenCalled();
  });

  it('says whether Drive has been asked once, also when Drive fails or there is none', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const order: string[] = [];
    const remote = makeDrive(order, [{ fileId: 'f1', caseId: 'c1', item: choice('c1', 'p1', 'Mirel', 'hide') }]);
    const held: { answer: () => void } = { answer: () => undefined };
    const list = remote.api.listNameChoices.bind(remote.api);
    remote.api.listNameChoices = async () => { await new Promise<void>((resolve) => { held.answer = resolve; }); return list(); };
    const slow = depsFor(makeStore(order).store, remote.api);
    const { result } = renderHook(() => useNameChoices({ deps: slow.deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(result.current?.ready).toBe(true));
    expect(result.current?.driveAsked).toBe(false);
    await act(async () => { held.answer(); });
    await waitFor(() => expect(result.current?.driveAsked).toBe(true));
    expect(result.current?.item?.people.p1).toBeDefined();

    const offline = makeDrive(order);
    offline.api.listNameChoices = async () => { throw new Error('offline'); };
    const failing = depsFor(makeStore(order).store, offline.api);
    const second = renderHook(() => useNameChoices({ deps: failing.deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(second.result.current?.driveAsked).toBe(true));

    const alone = depsFor(makeStore(order).store, null);
    const third = renderHook(() => useNameChoices({ deps: alone.deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(third.result.current?.driveAsked).toBe(true));
  });

  it('stops waiting for a Drive that never answers', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    vi.useFakeTimers();
    try {
      const order: string[] = [];
      const remote = makeDrive(order);
      remote.api.listNameChoices = () => new Promise(() => undefined);
      const { deps } = depsFor(makeStore(order).store, remote.api);
      const { result } = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
      await act(async () => { await vi.advanceTimersByTimeAsync(DRIVE_WAIT_MS - 1000); });
      expect(result.current?.ready).toBe(true);
      expect(result.current?.driveAsked).toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(result.current?.driveAsked).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads this device first, then merges what Drive holds', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const order: string[] = [];
    const local = makeStore(order);
    const before = Date.now();
    const onDevice = choice('c1', 'p1', 'Mirel', 'hide', new Date(before - 120_000).toISOString());
    onDevice.people.p1!.confirmedAliases = ['Tandakar'];
    local.rows.set('c1', onDevice);
    const onDrive = choice('c1', 'p1', 'Mirel', 'ask', new Date(before - 60_000).toISOString());
    onDrive.people.p1!.confirmedAliases = ['मिरेल'];
    const remote = makeDrive(order, [{ fileId: 'f1', caseId: 'c1', item: onDrive }]);
    const { deps } = depsFor(local.store, remote.api);
    const { result } = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(result.current?.ready).toBe(true));
    await waitFor(() => expect(result.current?.item).toEqual(mergeNameChoices(onDevice, onDrive)));
    expect(order.indexOf('get')).toBeLessThan(order.indexOf('list'));
    expect(result.current?.item?.people.p1?.confirmedAliases).toEqual(['Tandakar', 'मिरेल']);
    expect(result.current?.item?.people.p1?.words.mirel?.choice).toBe('ask');
  });

  it('saves on this device first, resolves without waiting for Drive, and tries a failed Drive write again at the next sync', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const order: string[] = [];
    const local = makeStore(order);
    const remote = makeDrive(order);
    const { deps } = depsFor(local.store, remote.api);
    const { result, rerender } = renderHook(
      ({ syncRuns }: { syncRuns: number }) => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1', syncRuns }),
      { initialProps: { syncRuns: 0 } },
    );
    await waitFor(() => expect(result.current?.ready).toBe(true));
    remote.setRefuseUpload(true);
    await act(async () => {
      await result.current!.save((item) => withWordChoice(item ?? emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT));
    });
    expect(local.rows.get('c1')).toEqual(choice('c1', 'p1', 'Mirel', 'hide'));
    await waitFor(() => expect(remote.calls.upload).toBe(1));
    expect(order.indexOf('put')).toBeLessThan(order.indexOf('upload'));
    expect(remote.files).toHaveLength(0);
    remote.setRefuseUpload(false);
    rerender({ syncRuns: 1 });
    await waitFor(() => expect(remote.files).toHaveLength(1));
    expect(remote.files[0]?.item).toEqual(choice('c1', 'p1', 'Mirel', 'hide'));
    expect(remote.calls.upload).toBe(2);
  });

  it('keeps the answer in memory and marks storage refused when this device refuses the save', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const order: string[] = [];
    const local = makeStore(order, true);
    const remote = makeDrive(order);
    const { deps } = depsFor(local.store, remote.api);
    const { result } = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(result.current?.ready).toBe(true));
    await act(async () => {
      await result.current!.save((item) => withWordChoice(item ?? emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT));
    });
    expect(result.current?.item).toEqual(choice('c1', 'p1', 'Mirel', 'hide'));
    expect(result.current?.storageRefused).toBe(true);
    expect(local.rows.has('c1')).toBe(false);
  });

  it('keeps a choice saved while a Drive file is coming in, in memory and in the uploaded file', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const order: string[] = [];
    const local = makeStore(order);
    const older = choice('c1', 'p1', 'Mirel', 'ask', new Date(Date.parse(AT) - 60_000).toISOString());
    local.rows.set('c1', older);
    let release: () => void = () => undefined;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    let started: () => void = () => undefined;
    const downloading = new Promise<void>((resolve) => { started = resolve; });
    const files = [{ fileId: 'f1', caseId: 'c1', item: older }];
    const uploads: CaseNameChoices[] = [];
    const api: NameChoicesDriveApi = {
      async listNameChoices() { return files.map((file) => ({ fileId: file.fileId, caseId: file.caseId })); },
      async downloadNameChoices(fileId) {
        started();
        await waiting;
        return files.find((file) => file.fileId === fileId)?.item ?? null;
      },
      async uploadNameChoices(item) {
        uploads.push(JSON.parse(JSON.stringify(item)) as CaseNameChoices);
        return { fileId: 'f2', caseId: item.caseId };
      },
      async removeNameChoices() {},
    };
    const { deps } = depsFor(local.store, api);
    const { result } = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await downloading;
    await act(async () => {
      await result.current!.save((item) => withWordChoice(item ?? emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT));
    });
    expect(result.current?.item?.people.p1?.words.mirel?.choice).toBe('hide');
    release();
    await waitFor(() => expect(uploads.length).toBeGreaterThan(0));
    expect(result.current?.item?.people.p1?.words.mirel?.choice).toBe('hide');
    expect(uploads.at(-1)?.people.p1?.words.mirel?.choice).toBe('hide');
    expect(local.rows.get('c1')?.people.p1?.words.mirel?.choice).toBe('hide');
  });

  it('keeps the answers in memory for the session and marks storage refused when the store will not open', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const { deps } = depsFor(null, null);
    const { result } = renderHook(() => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(result.current?.ready).toBe(true));
    expect(result.current?.item).toBeNull();
    await act(async () => {
      await result.current!.save((item) => withWordChoice(item ?? emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT));
    });
    expect(result.current?.item).toEqual(choice('c1', 'p1', 'Mirel', 'hide'));
    expect(result.current?.storageRefused).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current?.item).toEqual(choice('c1', 'p1', 'Mirel', 'hide'));
  });

  it('empties the item on the device and in Drive when its case is deleted', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const order: string[] = [];
    const local = makeStore(order);
    const onDevice = choice('c1', 'p1', 'Mirel', 'hide');
    local.rows.set('c1', onDevice);
    const remote = makeDrive(order, [{ fileId: 'f1', caseId: 'c1', item: onDevice }]);
    const { deps } = depsFor(local.store, remote.api);
    const { result, rerender } = renderHook(
      ({ caseDeleted }: { caseDeleted: boolean }) => useNameChoices({ deps, accountKey: 'acct-1', email: EMAIL, caseId: 'c1', caseDeleted }),
      { initialProps: { caseDeleted: false } },
    );
    await waitFor(() => expect(result.current?.item).toEqual(onDevice));
    rerender({ caseDeleted: true });
    await waitFor(() => expect(local.rows.has('c1')).toBe(false));
    await waitFor(() => expect(remote.files).toEqual([]));
    expect(result.current?.item).toBeNull();
  });

  it('closes the device store and revokes Drive on sign-out, and shows another account nothing of the first', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const order: string[] = [];
    const first = makeStore(order);
    const second = makeStore(order);
    first.rows.set('c1', choice('c1', 'p1', 'Mirel', 'hide'));
    const driveA = makeDrive(order, []);
    const driveB = makeDrive(order, []);
    const revoke = vi.fn();
    const openStore = vi.fn(async (accountKey: string) => (accountKey === 'acct-1' ? first.store : second.store));
    const openDrive = vi.fn((email: string) => ({
      drive: email === 'advocate@example.com' ? driveA.api : driveB.api,
      revoke,
    }));
    const deps: NameChoicesDeps = { openStore, openDrive };
    const { result, rerender } = renderHook(
      ({ accountKey, email }: { accountKey: string | null; email: string | null }) =>
        useNameChoices({ deps, accountKey, email, caseId: 'c1' }),
      { initialProps: { accountKey: 'acct-1' as string | null, email: 'advocate@example.com' as string | null } },
    );
    await waitFor(() => expect(result.current?.item).not.toBeNull());
    rerender({ accountKey: null, email: null });
    await waitFor(() => expect(first.calls.close).toBeGreaterThan(0));
    expect(revoke).toHaveBeenCalled();
    expect(result.current).toBeUndefined();
    rerender({ accountKey: 'acct-2', email: ['other', 'example.invalid'].join('@') });
    await waitFor(() => expect(second.calls.get).toBeGreaterThan(0));
    await waitFor(() => expect(result.current?.ready).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current?.item).toBeNull();
    expect(openStore).toHaveBeenLastCalledWith('acct-2');
  });

  it('clears the Drive file of a deleted case later when Drive did not answer before the case was closed', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const { store } = makeStore([]);
    const drive = makeDrive([], [{ fileId: 'f-old', caseId: 'c1', item: choice('c1', 'p1', 'mirel', 'hide') }]);
    const list = drive.api.listNameChoices.bind(drive.api);
    let offline = true;
    drive.api.listNameChoices = async () => {
      if (offline) throw new Error('offline');
      return list();
    };
    const { deps } = depsFor(store, drive.api);
    const view = renderHook((props: { caseId: string | null; caseDeleted: boolean; syncRuns: number }) =>
      useNameChoices({ deps, accountKey: 'acc', email: EMAIL, ...props }),
    { initialProps: { caseId: 'c1' as string | null, caseDeleted: true, syncRuns: 0 } });
    await waitFor(() => { expect(view.result.current?.ready).toBe(true); });
    view.rerender({ caseId: null, caseDeleted: false, syncRuns: 0 });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    expect(drive.files).toHaveLength(1);
    offline = false;
    view.rerender({ caseId: null, caseDeleted: false, syncRuns: 1 });
    await waitFor(() => { expect(drive.files).toHaveLength(0); });
  });
});
