// Tests of the review findings on the case register wiring: account and case keys, abandoned work,
// errors per task, a sync after a write and one sentence for each failure.
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { useEffect, useLayoutEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AT, caseRecordOf, paperOf } from '@arzi/core/caseFixtures';
import type { CaseRecord } from '@arzi/core/caseTypes';
import { translate } from '@arzi/core/i18n';
import type { CaseDriveApi, CaseRegisterDeps, CaseStore, RemoteCaseFile } from '../contractCaseRegister';
import { openCaseStore } from '../storage/caseStore';
import { useCaseRegister } from './useCaseRegister';

const now = () => AT;
let count = 0;
const newAccount = (label: string): string => `invented-${label}-${Date.now()}-${++count}`;

type UpdateFn = (id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => Promise<CaseRecord | null>;

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const fakeStore = (
  held: () => CaseRecord | null,
  update: UpdateFn,
): CaseStore => ({
  get: vi.fn(async (id: string) => {
    const record = held();
    return record !== null && record.id === id ? record : null;
  }),
  all: vi.fn(async () => {
    const record = held();
    return record === null ? [] : [record];
  }),
  update,
  close: vi.fn(),
});

// Runs a change and answers its result, or 'timeout' when the promise has not settled in time.
const settledWithin = async (work: Promise<boolean>, ms = 150): Promise<boolean | 'timeout'> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), ms);
  });
  const answer = await Promise.race([work, timeout]);
  if (timer !== undefined) clearTimeout(timer);
  return answer;
};

const quietDrive = (): CaseDriveApi => ({
  listCases: vi.fn(async () => []),
  downloadCase: vi.fn(async () => null),
  uploadCase: vi.fn(async (record: CaseRecord) => ({ fileId: 'f-a', caseId: record.id })),
  removeCase: vi.fn(async () => undefined),
});

describe('useCaseRegister, review findings', () => {
  it('returns empty state on the first render of another account', async () => {
    const accountA = newAccount('h1-a');
    const accountB = newAccount('h1-b');
    let heldA: CaseRecord | null = caseRecordOf({ id: 'd1', name: { value: 'Invented case A', at: AT, device: 'dev-a' } });
    let failUpdate = false;
    const updateA: UpdateFn = vi.fn(async (_id, change) => {
      if (failUpdate) throw new Error('invented quota failure');
      const next = change(heldA);
      if (next !== null) heldA = next;
      return heldA;
    }) as unknown as UpdateFn;
    const storeA = fakeStore(() => heldA, updateA);
    const storeB = fakeStore(() => null, vi.fn(async () => null));
    const openStore = vi.fn(async (accountKey: string) => (accountKey === accountA ? storeA : storeB));
    const revoke = vi.fn();
    const openDrive = vi.fn(() => ({ drive: quietDrive(), revoke }));
    const deps: CaseRegisterDeps = { openStore, openDrive };
    const drafts = [paperOf('d1')];
    type SeenState = {
      accountKey: string;
      record: unknown;
      lastSyncedAt: unknown;
      error: unknown;
      busy: boolean;
    };
    const seen: SeenState[] = [];
    let latest: ReturnType<typeof useCaseRegister> | null = null;
    const Probe = ({ accountKey }: { accountKey: string }) => {
      const state = useCaseRegister({ deps, accountKey, email: 'advocate@example.com', caseId: 'd1', drafts, now });
      latest = state;
      seen.push({
        accountKey,
        record: state.record,
        lastSyncedAt: state.lastSyncedAt,
        error: state.error,
        busy: state.busy,
      });
      return null;
    };
    const { rerender } = render(<Probe accountKey={accountA} />);
    await waitFor(() => expect(latest?.record).toMatchObject({ id: 'd1' }));
    await waitFor(() => expect(latest?.lastSyncedAt).toBe(AT));
    failUpdate = true;
    await act(async () => {
      expect(await latest!.change((one) => ({ ...one }))).toBe(false);
    });
    await waitFor(() => expect(latest?.error).toBe(translate('en', 'case_register.error.not_saved')));

    const beforeSwitch = seen.length;
    rerender(<Probe accountKey={accountB} />);
    const firstOfB = seen.slice(beforeSwitch).find((entry) => entry.accountKey === accountB);
    expect(firstOfB).toBeDefined();
    expect(firstOfB?.record).toBeNull();
    expect(firstOfB?.lastSyncedAt).toBeNull();
    expect(firstOfB?.error).toBeNull();
    expect(firstOfB?.busy).toBe(false);
    await waitFor(() => expect(latest?.record).toBe('missing'));
  });

  it('keeps the displayed record of the newly opened case when an older case change lands', async () => {
    const account = newAccount('h2');
    const held = new Map<string, CaseRecord | null>([
      ['d1', caseRecordOf({ id: 'd1', name: { value: 'Invented one', at: AT, device: 'dev-a' } })],
      ['d2', caseRecordOf({ id: 'd2', name: { value: 'Invented two', at: AT, device: 'dev-a' } })],
    ]);
    let releaseUpdate: (() => void) | null = null;
    const store: CaseStore = {
      get: vi.fn(async (id: string) => held.get(id) ?? null),
      all: vi.fn(async () => [...held.values()].filter((value): value is CaseRecord => value !== null)),
      update: vi.fn((id, change) => {
        const next = change(held.get(id) ?? null);
        if (id !== 'd1') {
          if (next !== null) held.set(id, next);
          return Promise.resolve(next);
        }
        return new Promise<CaseRecord | null>((resolve) => {
          releaseUpdate = () => {
            if (next !== null) held.set(id, next);
            resolve(next);
          };
        });
      }),
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ caseId }: { caseId: string }) => useCaseRegister({ deps, accountKey: account, email: null, caseId, drafts, now }),
      { initialProps: { caseId: 'd1' } },
    );
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));

    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented one changed', at: AT },
      }));
    });
    await waitFor(() => expect(releaseUpdate).not.toBeNull());
    rerender({ caseId: 'd2' });
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd2', name: { value: 'Invented two' } }));

    let answer = false;
    await act(async () => {
      releaseUpdate?.();
      answer = await pending;
    });
    expect(answer).toBe(true);
    expect(result.current.record).toMatchObject({ id: 'd2', name: { value: 'Invented two' } });
    expect(held.get('d1')?.name.value).toBe('Invented one changed');
  });

  it('busy returns to false when a read is abandoned for another case', async () => {
    const account = newAccount('m1-read');
    const pendingRead = deferred<CaseRecord | null>();
    const get = vi.fn((id: string) => (id === 'd1' ? pendingRead.promise : Promise.resolve(null)));
    const store: CaseStore = {
      get,
      all: vi.fn(async () => []),
      update: vi.fn(async () => null),
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ caseId }: { caseId: string }) => useCaseRegister({ deps, accountKey: account, email: null, caseId, drafts, now }),
      { initialProps: { caseId: 'd1' } },
    );
    await waitFor(() => expect(get).toHaveBeenCalledWith('d1'));
    rerender({ caseId: 'd2' });
    await waitFor(() => expect(result.current.record).toBe('missing'));
    await waitFor(() => expect(result.current.busy).toBe(false));
    await act(async () => {
      pendingRead.resolve(caseRecordOf({ id: 'd1', name: { value: 'Invented old case', at: AT, device: 'dev-a' } }));
      await Promise.resolve();
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.record).toBe('missing');
  });

  it('busy returns to false when a sync is abandoned for an email change', async () => {
    const account = newAccount('m1-sync');
    const record = caseRecordOf({ id: 'd1' });
    const store: CaseStore = {
      get: vi.fn(async () => record),
      all: vi.fn(async () => [record]),
      update: vi.fn(async (_id, change) => {
        const next = change(record);
        return next ?? record;
      }),
      close: vi.fn(),
    };
    const pendingList = deferred<RemoteCaseFile[]>();
    const revoke = vi.fn();
    const drive: CaseDriveApi = {
      listCases: vi.fn(() => pendingList.promise),
      downloadCase: vi.fn(async () => null),
      uploadCase: vi.fn(async (one: CaseRecord) => ({ fileId: 'f1', caseId: one.id })),
      removeCase: vi.fn(async () => undefined),
    };
    const deps: CaseRegisterDeps = {
      openStore: vi.fn(async () => store),
      openDrive: vi.fn(() => ({ drive, revoke })),
    };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ email }: { email: string | null }) => useCaseRegister({ deps, accountKey: account, email, caseId: 'd1', drafts, now }),
      { initialProps: { email: 'advocate@example.com' as string | null } },
    );
    await waitFor(() => expect(drive.listCases).toHaveBeenCalled());
    rerender({ email: null });
    await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.busy).toBe(false));
    await act(async () => {
      pendingList.resolve([]);
      await Promise.resolve();
    });
    expect(result.current.busy).toBe(false);
    expect(drive.uploadCase).not.toHaveBeenCalled();
  });

  it('keeps a failed save sentence when a sync succeeds', async () => {
    const account = newAccount('m2-save');
    let held: CaseRecord | null = caseRecordOf({ id: 'd1', name: { value: 'Invented case', at: AT, device: 'dev-a' } });
    let failUpdate = false;
    const update: UpdateFn = vi.fn(async (_id, change) => {
      if (failUpdate) throw new Error('invented quota failure');
      const next = change(held);
      if (next !== null) held = next;
      return held;
    }) as unknown as UpdateFn;
    const store = fakeStore(() => held, update);
    const drive = quietDrive();
    const deps: CaseRegisterDeps = {
      openStore: vi.fn(async () => store),
      openDrive: vi.fn(() => ({ drive, revoke: vi.fn() })),
    };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ email }: { email: string | null }) => useCaseRegister({ deps, accountKey: account, email, caseId: 'd1', drafts, now }),
      { initialProps: { email: null as string | null } },
    );
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    failUpdate = true;
    await act(async () => {
      expect(await result.current.change((one) => ({ ...one }))).toBe(false);
    });
    await waitFor(() => expect(result.current.error).toBe(translate('en', 'case_register.error.not_saved')));
    failUpdate = false;
    rerender({ email: 'advocate@example.com' });
    await waitFor(() => expect(drive.listCases).toHaveBeenCalled());
    await waitFor(() => expect(result.current.lastSyncedAt).toBe(AT));
    expect(result.current.error).toBe(translate('en', 'case_register.error.not_saved'));
  });

  it('keeps a failed sync sentence when a local save succeeds', async () => {
    const account = newAccount('m2-sync');
    const held: CaseRecord = caseRecordOf({ id: 'd1', name: { value: 'Invented case', at: AT, device: 'dev-a' } });
    const store: CaseStore = {
      get: vi.fn(async () => held),
      all: vi.fn(async () => [held]),
      update: vi.fn(async (_id, change) => {
        const next = change(held);
        return next ?? held;
      }),
      close: vi.fn(),
    };
    const laterDownload = deferred<CaseRecord | null>();
    let downloads = 0;
    const drive: CaseDriveApi = {
      listCases: vi.fn(async () => [{ fileId: 'f1', caseId: 'd1' }]),
      downloadCase: vi.fn(() => {
        downloads += 1;
        if (downloads === 1) return Promise.reject(new Error('invented download failure'));
        return laterDownload.promise;
      }),
      uploadCase: vi.fn(async (one: CaseRecord) => ({ fileId: 'f2', caseId: one.id })),
      removeCase: vi.fn(async () => undefined),
    };
    const deps: CaseRegisterDeps = {
      openStore: vi.fn(async () => store),
      openDrive: vi.fn(() => ({ drive, revoke: vi.fn() })),
    };
    const drafts = [paperOf('d1')];
    const { result } = renderHook(() => useCaseRegister({
      deps, accountKey: account, email: 'advocate@example.com', caseId: 'd1', drafts, now,
    }));
    await waitFor(() => expect(result.current.error).toBe(translate('en', 'case_register.error.not_synced')));
    await act(async () => {
      expect(await result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented renamed', at: AT },
      }))).toBe(true);
    });
    await waitFor(() => expect(downloads).toBe(2));
    expect(result.current.error).toBe(translate('en', 'case_register.error.not_synced'));
    laterDownload.resolve(null);
  });

  it('runs one sync after a successful write', async () => {
    const account = newAccount('m3-once');
    const seed = await openCaseStore(account);
    await seed.update('d1', () => caseRecordOf({ id: 'd1', name: { value: 'Invented before', at: AT, device: 'dev-a' } }));
    const drive = quietDrive();
    const deps: CaseRegisterDeps = {
      openStore: openCaseStore,
      openDrive: vi.fn(() => ({ drive, revoke: vi.fn() })),
    };
    const drafts = [paperOf('d1')];
    const { result } = renderHook(() => useCaseRegister({
      deps, accountKey: account, email: 'advocate@example.com', caseId: 'd1', drafts, now,
    }));
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    await waitFor(() => expect(drive.listCases).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(drive.uploadCase).toHaveBeenCalledTimes(1));
    await act(async () => {
      expect(await result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented after', at: AT, device: 'dev-a' },
      }))).toBe(true);
    });
    await waitFor(() => expect(drive.listCases).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(drive.uploadCase).toHaveBeenCalledTimes(2));
    const uploaded = vi.mocked(drive.uploadCase).mock.calls[1]![0];
    expect(uploaded.name.value).toBe('Invented after');
  });

  it('never runs two syncs at once when a write arrives during a sync', async () => {
    const account = newAccount('m3-queue');
    const seed = await openCaseStore(account);
    await seed.update('d1', () => caseRecordOf({ id: 'd1', name: { value: 'Invented before', at: AT, device: 'dev-a' } }));
    const gates: Array<() => void> = [];
    let active = 0;
    let maxActive = 0;
    const drive: CaseDriveApi = {
      listCases: vi.fn(() => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        const gate = deferred<RemoteCaseFile[]>();
        gates.push(() => {
          active -= 1;
          gate.resolve([]);
        });
        return gate.promise;
      }),
      downloadCase: vi.fn(async () => null),
      uploadCase: vi.fn(async (one: CaseRecord) => ({ fileId: 'f-a', caseId: one.id })),
      removeCase: vi.fn(async () => undefined),
    };
    const deps: CaseRegisterDeps = {
      openStore: openCaseStore,
      openDrive: vi.fn(() => ({ drive, revoke: vi.fn() })),
    };
    const drafts = [paperOf('d1')];
    const { result } = renderHook(() => useCaseRegister({
      deps, accountKey: account, email: 'advocate@example.com', caseId: 'd1', drafts, now,
    }));
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    await waitFor(() => expect(gates.length).toBe(1));
    await act(async () => {
      gates[0]!();
      await Promise.resolve();
    });
    await waitFor(() => expect(drive.uploadCase).toHaveBeenCalledTimes(1));

    await act(async () => {
      expect(await result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented after one', at: AT, device: 'dev-a' },
      }))).toBe(true);
    });
    await waitFor(() => expect(gates.length).toBe(2));
    await act(async () => {
      expect(await result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented after two', at: AT, device: 'dev-a' },
      }))).toBe(true);
    });
    expect(gates.length).toBe(2);
    expect(active).toBe(1);

    await act(async () => {
      gates[1]!();
      await Promise.resolve();
    });
    await waitFor(() => expect(gates.length).toBe(3));
    expect(active).toBe(1);
    expect(maxActive).toBe(1);
    await act(async () => {
      gates[2]!();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.busy).toBe(false));
  });

  it('uses the read sentence for a failed read and the sync sentence for a failed sync', async () => {
    const readAccount = newAccount('low-read');
    const failingRead: CaseStore = {
      get: vi.fn(async () => { throw new Error('invented read failure'); }),
      all: vi.fn(async () => []),
      update: vi.fn(async () => null),
      close: vi.fn(),
    };
    const readDeps: CaseRegisterDeps = { openStore: vi.fn(async () => failingRead) };
    const readHook = renderHook(() => useCaseRegister({
      deps: readDeps, accountKey: readAccount, email: null, caseId: 'd1', drafts: [paperOf('d1')], now,
    }));
    await waitFor(() => expect(readHook.result.current.error).toBe(translate('en', 'case_register.error.not_read')));
    expect(readHook.result.current.error).not.toBe(translate('en', 'case_register.error.not_saved'));
    expect(translate('hi', 'case_register.error.not_read')).toMatch(/[\u0900-\u097F]/);
    readHook.unmount();

    const openAccount = newAccount('low-open');
    const openDeps: CaseRegisterDeps = {
      openStore: vi.fn(async () => { throw new Error('invented open failure'); }),
    };
    const openHook = renderHook(() => useCaseRegister({
      deps: openDeps, accountKey: openAccount, email: null, caseId: 'd1', drafts: [paperOf('d1')], now,
    }));
    await waitFor(() => expect(openHook.result.current.error).toBe(translate('en', 'case_register.error.not_read')));
    openHook.unmount();

    const syncAccount = newAccount('low-sync');
    const record = caseRecordOf({ id: 'd1' });
    const syncStore: CaseStore = {
      get: vi.fn(async () => record),
      all: vi.fn(async () => [record]),
      update: vi.fn(async (_id, change) => {
        const next = change(record);
        return next ?? record;
      }),
      close: vi.fn(),
    };
    const drive: CaseDriveApi = {
      listCases: vi.fn(async () => [{ fileId: 'f1', caseId: 'd1' }]),
      downloadCase: vi.fn(async () => { throw new Error('invented download failure'); }),
      uploadCase: vi.fn(async (one: CaseRecord) => ({ fileId: 'f2', caseId: one.id })),
      removeCase: vi.fn(async () => undefined),
    };
    const syncDeps: CaseRegisterDeps = {
      openStore: vi.fn(async () => syncStore),
      openDrive: vi.fn(() => ({ drive, revoke: vi.fn() })),
    };
    const syncHook = renderHook(() => useCaseRegister({
      deps: syncDeps, accountKey: syncAccount, email: 'advocate@example.com', caseId: 'd1', drafts: [paperOf('d1')], now,
    }));
    await waitFor(() => expect(syncHook.result.current.error).toBe(translate('en', 'case_register.error.not_synced')));
    expect(syncHook.result.current.error).not.toBe(translate('en', 'case_register.error.not_saved'));
    expect(translate('hi', 'case_register.error.not_synced')).toMatch(/[\u0900-\u097F]/);
    syncHook.unmount();
  });

  it('never returns the previous case record when a failed change lands after d1 to d2 to d1', async () => {
    const account = newAccount('h1-fail');
    const records = new Map<string, CaseRecord>([
      ['d1', caseRecordOf({ id: 'd1', name: { value: 'Invented one', at: AT, device: 'dev-a' } })],
      ['d2', caseRecordOf({ id: 'd2', name: { value: 'Invented two', at: AT, device: 'dev-a' } })],
    ]);
    let d1Reads = 0;
    const pendingD1Read = deferred<CaseRecord | null>();
    const pendingUpdate = deferred<CaseRecord | null>();
    const update = vi.fn(() => pendingUpdate.promise) as unknown as UpdateFn;
    const store: CaseStore = {
      get: vi.fn((id: string) => {
        if (id === 'd1') {
          d1Reads += 1;
          if (d1Reads === 1) return Promise.resolve(records.get('d1') ?? null);
          return pendingD1Read.promise;
        }
        return Promise.resolve(records.get(id) ?? null);
      }),
      all: vi.fn(async () => [...records.values()]),
      update,
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    const seen: Array<{ caseId: string; record: unknown; error: unknown }> = [];
    let latest: ReturnType<typeof useCaseRegister> | null = null;
    const Probe = ({ caseId }: { caseId: string }) => {
      const state = useCaseRegister({ deps, accountKey: account, email: null, caseId, drafts, now });
      latest = state;
      seen.push({ caseId, record: state.record, error: state.error });
      return null;
    };
    const { rerender } = render(<Probe caseId="d1" />);
    await waitFor(() => expect(latest!.record).toMatchObject({ id: 'd1' }));

    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = latest!.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented changed one', at: AT },
      }));
    });
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    rerender(<Probe caseId="d2" />);
    await waitFor(() => expect(latest!.record).toMatchObject({ id: 'd2', name: { value: 'Invented two' } }));

    rerender(<Probe caseId="d1" />);
    expect(latest!.record).toBeNull();
    const beforeFailure = seen.length;
    let answer = true;
    await act(async () => {
      pendingUpdate.reject(new Error('invented store failure'));
      answer = await pending;
    });
    expect(answer).toBe(false);
    await waitFor(() => expect(latest!.error).toBe(translate('en', 'case_register.error.not_saved')));
    const forD1 = seen.slice(beforeFailure).filter((entry) => entry.caseId === 'd1');
    expect(forD1.length).toBeGreaterThan(0);
    for (const entry of forD1) {
      expect(entry.record === null || (entry.record as { id?: string }).id === 'd1').toBe(true);
    }
    expect(latest!.record).toBeNull();

    await act(async () => {
      pendingD1Read.resolve(records.get('d1') ?? null);
      await Promise.resolve();
    });
    await waitFor(() => expect(latest!.record).toMatchObject({ id: 'd1', name: { value: 'Invented one' } }));
    expect(latest!.error).toBe(translate('en', 'case_register.error.not_saved'));
  });

  it('keeps a save error with its own case when another case is opened', async () => {
    const account = newAccount('h2-save');
    const records = new Map<string, CaseRecord>([
      ['d1', caseRecordOf({ id: 'd1', name: { value: 'Invented one', at: AT, device: 'dev-a' } })],
      ['d2', caseRecordOf({ id: 'd2', name: { value: 'Invented two', at: AT, device: 'dev-a' } })],
    ]);
    let failUpdate = false;
    const update: UpdateFn = vi.fn(async (id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      if (failUpdate) throw new Error('invented store failure');
      const next = change(records.get(id) ?? null);
      if (next !== null) records.set(id, next);
      return next;
    }) as unknown as UpdateFn;
    const store: CaseStore = {
      get: vi.fn(async (id: string) => records.get(id) ?? null),
      all: vi.fn(async () => [...records.values()]),
      update,
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    const seen: Array<{ caseId: string; error: unknown }> = [];
    let latest: ReturnType<typeof useCaseRegister> | null = null;
    const Probe = ({ caseId }: { caseId: string }) => {
      const state = useCaseRegister({ deps, accountKey: account, email: null, caseId, drafts, now });
      latest = state;
      seen.push({ caseId, error: state.error });
      return null;
    };
    const { rerender } = render(<Probe caseId="d1" />);
    await waitFor(() => expect(latest!.record).toMatchObject({ id: 'd1' }));

    failUpdate = true;
    await act(async () => {
      expect(await latest!.change((one) => ({ ...one }))).toBe(false);
    });
    await waitFor(() => expect(latest!.error).toBe(translate('en', 'case_register.error.not_saved')));

    const beforeSwitch = seen.length;
    rerender(<Probe caseId="d2" />);
    await waitFor(() => expect(latest!.record).toMatchObject({ id: 'd2', name: { value: 'Invented two' } }));
    const forD2 = seen.slice(beforeSwitch).filter((entry) => entry.caseId === 'd2');
    expect(forD2.length).toBeGreaterThan(0);
    for (const entry of forD2) expect(entry.error).toBeNull();
    expect(latest!.error).toBeNull();

    rerender(<Probe caseId="d1" />);
    await waitFor(() => expect(latest!.record).toMatchObject({ id: 'd1' }));
    expect(latest!.error).toBe(translate('en', 'case_register.error.not_saved'));

    failUpdate = false;
    await act(async () => {
      expect(await latest!.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented saved one', at: AT },
      }))).toBe(true);
    });
    expect(latest!.error).toBeNull();
  });

  it('shows a read failure only on the case whose read failed', async () => {
    const account = newAccount('h2-read');
    const d2Record = caseRecordOf({ id: 'd2', name: { value: 'Invented two', at: AT, device: 'dev-a' } });
    const store: CaseStore = {
      get: vi.fn(async (id: string) => {
        if (id === 'd1') throw new Error('invented read failure');
        return d2Record;
      }),
      all: vi.fn(async () => [d2Record]),
      update: vi.fn(async () => null),
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ caseId }: { caseId: string }) => useCaseRegister({ deps, accountKey: account, email: null, caseId, drafts, now }),
      { initialProps: { caseId: 'd1' } },
    );
    await waitFor(() => expect(result.current.error).toBe(translate('en', 'case_register.error.not_read')));
    expect(result.current.record).toBeNull();

    rerender({ caseId: 'd2' });
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd2' }));
    expect(result.current.error).toBeNull();

    rerender({ caseId: 'd1' });
    await waitFor(() => expect(result.current.error).toBe(translate('en', 'case_register.error.not_read')));
  });

  it('hides a save error when the case is closed and shows it again on reopening', async () => {
    const account = newAccount('m1-close');
    const held = new Map<string, CaseRecord>([
      ['d1', caseRecordOf({ id: 'd1', name: { value: 'Invented one', at: AT, device: 'dev-a' } })],
    ]);
    let failUpdate = false;
    const update: UpdateFn = vi.fn(async (id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      if (failUpdate) throw new Error('invented store failure');
      const next = change(held.get(id) ?? null);
      if (next !== null) held.set(id, next);
      return next;
    }) as unknown as UpdateFn;
    const store: CaseStore = {
      get: vi.fn(async (id: string) => held.get(id) ?? null),
      all: vi.fn(async () => [...held.values()]),
      update,
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ caseId }: { caseId: string | null }) => useCaseRegister({
        deps, accountKey: account, email: null, caseId, drafts, now,
      }),
      { initialProps: { caseId: 'd1' as string | null } },
    );
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));

    failUpdate = true;
    await act(async () => {
      expect(await result.current.change((one) => ({ ...one }))).toBe(false);
    });
    await waitFor(() => expect(result.current.error).toBe(translate('en', 'case_register.error.not_saved')));

    rerender({ caseId: null });
    expect(result.current.record).toBeNull();
    expect(result.current.error).toBeNull();

    rerender({ caseId: 'd1' });
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    expect(result.current.error).toBe(translate('en', 'case_register.error.not_saved'));

    failUpdate = false;
    await act(async () => {
      expect(await result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented saved one', at: AT },
      }))).toBe(true);
    });
    expect(result.current.error).toBeNull();
  });

  it('ignores a refresh read that started before a successful save of the same case', async () => {
    const account = newAccount('m1-read-save');
    let held: CaseRecord = caseRecordOf({ id: 'd1', name: { value: 'Invented old', at: AT, device: 'dev-a' } });
    const pendingList = deferred<RemoteCaseFile[]>();
    const pendingRead = deferred<CaseRecord | null>();
    let listCalls = 0;
    let d1Reads = 0;
    const store: CaseStore = {
      get: vi.fn((id: string) => {
        if (id !== 'd1') return Promise.resolve(null);
        d1Reads += 1;
        if (d1Reads === 2) return pendingRead.promise;
        return Promise.resolve(held);
      }),
      all: vi.fn(async () => [held]),
      update: vi.fn(async (_id, change) => {
        const next = change(held);
        if (next !== null) held = next;
        return held;
      }),
      close: vi.fn(),
    };
    const drive: CaseDriveApi = {
      listCases: vi.fn(() => {
        listCalls += 1;
        if (listCalls === 1) return pendingList.promise;
        return new Promise<RemoteCaseFile[]>(() => undefined);
      }),
      downloadCase: vi.fn(async () => null),
      uploadCase: vi.fn(async (one: CaseRecord) => ({ fileId: 'f-a', caseId: one.id })),
      removeCase: vi.fn(async () => undefined),
    };
    const deps: CaseRegisterDeps = {
      openStore: vi.fn(async () => store),
      openDrive: vi.fn(() => ({ drive, revoke: vi.fn() })),
    };
    const drafts = [paperOf('d1')];
    const { result } = renderHook(() => useCaseRegister({
      deps, accountKey: account, email: 'advocate@example.com', caseId: 'd1', drafts, now,
    }));
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented old' } }));
    await waitFor(() => expect(drive.listCases).toHaveBeenCalledTimes(1));
    await act(async () => {
      pendingList.resolve([]);
      await Promise.resolve();
    });
    await waitFor(() => expect(d1Reads).toBe(2));
    await act(async () => {
      expect(await result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented saved', at: AT },
      }))).toBe(true);
    });
    expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented saved' } });
    await act(async () => {
      pendingRead.resolve(caseRecordOf({ id: 'd1', name: { value: 'Invented old', at: AT, device: 'dev-a' } }));
      await Promise.resolve();
    });
    expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented saved' } });
    expect(held.name.value).toBe('Invented saved');
  });

  it('ignores a read of d1 that started before a save of d1, across a case switch', async () => {
    const account = newAccount('m1-switch-save');
    const held = new Map<string, CaseRecord | null>([
      ['d1', caseRecordOf({ id: 'd1', name: { value: 'Invented old', at: AT, device: 'dev-a' } })],
      ['d2', caseRecordOf({ id: 'd2', name: { value: 'Invented two', at: AT, device: 'dev-a' } })],
    ]);
    let d1Reads = 0;
    const pendingD1Read = deferred<CaseRecord | null>();
    const store: CaseStore = {
      get: vi.fn((id: string) => {
        if (id === 'd1') {
          d1Reads += 1;
          if (d1Reads === 2) return pendingD1Read.promise;
        }
        return Promise.resolve(held.get(id) ?? null);
      }),
      all: vi.fn(async () => [...held.values()].filter((value): value is CaseRecord => value !== null)),
      update: vi.fn(async (id, change) => {
        const next = change(held.get(id) ?? null);
        if (next !== null) held.set(id, next);
        return next;
      }),
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ caseId }: { caseId: string }) => useCaseRegister({ deps, accountKey: account, email: null, caseId, drafts, now }),
      { initialProps: { caseId: 'd1' } },
    );
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented old' } }));
    rerender({ caseId: 'd2' });
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd2', name: { value: 'Invented two' } }));
    rerender({ caseId: 'd1' });
    await waitFor(() => expect(d1Reads).toBe(2));
    await act(async () => {
      expect(await result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented saved', at: AT },
      }))).toBe(true);
    });
    expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented saved' } });
    await act(async () => {
      pendingD1Read.resolve(caseRecordOf({ id: 'd1', name: { value: 'Invented old', at: AT, device: 'dev-a' } }));
      await Promise.resolve();
    });
    expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented saved' } });
  });

  it('refreshes the reopened account view and syncs when a write from the earlier visit lands', async () => {
    const accountA = newAccount('m2-a');
    const accountB = newAccount('m2-b');
    let heldA: CaseRecord | null = caseRecordOf({
      id: 'd1', name: { value: 'Invented A old', at: AT, device: 'dev-a' },
    });
    let releaseUpdate: (() => void) | null = null;
    const updateA: UpdateFn = vi.fn((id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      const next = change(heldA);
      if (id !== 'd1' || next === null) return Promise.resolve(heldA);
      return new Promise<CaseRecord | null>((resolve) => {
        releaseUpdate = () => {
          heldA = next;
          resolve(next);
        };
      });
    }) as unknown as UpdateFn;
    const storeA = fakeStore(() => heldA, updateA);
    const storeB = fakeStore(() => null, vi.fn(async () => null));
    const openStore = vi.fn(async (accountKey: string) => (accountKey === accountA ? storeA : storeB));
    const drive = quietDrive();
    const deps: CaseRegisterDeps = {
      openStore,
      openDrive: vi.fn(() => ({ drive, revoke: vi.fn() })),
    };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ accountKey }: { accountKey: string }) => useCaseRegister({
        deps, accountKey, email: 'advocate@example.com', caseId: 'd1', drafts, now,
      }),
      { initialProps: { accountKey: accountA } },
    );
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented A old' } }));
    await waitFor(() => expect(drive.listCases).toHaveBeenCalledTimes(1));

    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented A new', at: AT },
      }));
    });
    await waitFor(() => expect(releaseUpdate).not.toBeNull());

    rerender({ accountKey: accountB });
    await waitFor(() => expect(result.current.record).toBe('missing'));
    await waitFor(() => expect(drive.listCases).toHaveBeenCalledTimes(2));
    rerender({ accountKey: accountA });
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented A old' } }));
    await waitFor(() => expect(drive.listCases).toHaveBeenCalledTimes(3));
    expect(result.current.busy).toBe(false);

    let answer = false;
    await act(async () => {
      releaseUpdate?.();
      answer = await pending;
    });
    expect(answer).toBe(true);
    expect(heldA?.name.value).toBe('Invented A new');
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented A new' } }));
    await waitFor(() => expect(drive.listCases).toHaveBeenCalledTimes(4));
  });

  it('refuses a change callback kept from before an account was closed and reopened', async () => {
    const accountA = newAccount('low-callback-a');
    const accountB = newAccount('low-callback-b');
    let heldA: CaseRecord | null = caseRecordOf({ id: 'd1', name: { value: 'Invented old', at: AT, device: 'dev-a' } });
    const updateA = vi.fn(async (_id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      const next = change(heldA);
      if (next !== null) heldA = next;
      return heldA;
    });
    const storeA = fakeStore(() => heldA, updateA as unknown as UpdateFn);
    const storeB = fakeStore(() => null, vi.fn(async () => null));
    const openStore = vi.fn(async (accountKey: string) => (accountKey === accountA ? storeA : storeB));
    const deps: CaseRegisterDeps = { openStore };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ accountKey }: { accountKey: string }) => useCaseRegister({
        deps, accountKey, email: null, caseId: 'd1', drafts, now,
      }),
      { initialProps: { accountKey: accountA } },
    );
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    const changeOldA = result.current.change;

    rerender({ accountKey: accountB });
    await waitFor(() => expect(result.current.record).toBe('missing'));
    rerender({ accountKey: accountA });
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented old' } }));

    const callsBefore = updateA.mock.calls.length;
    await act(async () => {
      expect(await changeOldA((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented stale callback write', at: AT },
      }))).toBe(false);
    });
    expect(updateA.mock.calls.length).toBe(callsBefore);
    expect(heldA?.name.value).toBe('Invented old');
    expect(result.current.record).toMatchObject({ id: 'd1', name: { value: 'Invented old' } });
  });

  it('writes a change made from the first render and from a mount effect of the open case', async () => {
    const account = newAccount('med-first-render');
    let held: CaseRecord | null = caseRecordOf({
      id: 'd1', name: { value: 'Invented one', at: AT, device: 'dev-a' },
    });
    const update: UpdateFn = vi.fn(async (_id, change) => {
      const next = change(held);
      if (next !== null) held = next;
      return held;
    }) as unknown as UpdateFn;
    const store = fakeStore(() => held, update);
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    let latest: ReturnType<typeof useCaseRegister> | null = null;
    let firstChange: ReturnType<typeof useCaseRegister>['change'] | null = null;
    let effectAnswer: Promise<boolean> | null = null;
    const started = { effect: false };
    const MountWriter = ({ state }: { state: ReturnType<typeof useCaseRegister> }) => {
      useEffect(() => {
        if (started.effect) return;
        started.effect = true;
        effectAnswer = state.change((one) => ({
          ...one,
          name: { ...one.name, value: 'Invented from effect', at: AT },
        }));
      }, [state]);
      return null;
    };
    const Probe = () => {
      const state = useCaseRegister({ deps, accountKey: account, email: null, caseId: 'd1', drafts, now });
      latest = state;
      if (firstChange === null) firstChange = state.change;
      return <MountWriter state={state} />;
    };
    render(<Probe />);
    await waitFor(() => expect(effectAnswer).not.toBeNull());
    await act(async () => {
      expect(await effectAnswer).toBe(true);
    });
    await act(async () => {
      expect(await firstChange!((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented from first render', at: AT },
      }))).toBe(true);
    });
    expect(update).toHaveBeenCalledTimes(2);
    expect(held?.name.value).toBe('Invented from first render');
    await waitFor(() => expect(latest?.record).toMatchObject({
      id: 'd1', name: { value: 'Invented from first render' },
    }));
  });

  it('refuses a change callback kept from a case that is no longer open', async () => {
    const account = newAccount('low-case-switch');
    const held = new Map<string, CaseRecord | null>([
      ['d1', caseRecordOf({ id: 'd1', name: { value: 'Invented one', at: AT, device: 'dev-a' } })],
      ['d2', caseRecordOf({ id: 'd2', name: { value: 'Invented two', at: AT, device: 'dev-a' } })],
    ]);
    const update = vi.fn(async (id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      const next = change(held.get(id) ?? null);
      if (next !== null) held.set(id, next);
      return next;
    });
    const store: CaseStore = {
      get: vi.fn(async (id: string) => held.get(id) ?? null),
      all: vi.fn(async () => [...held.values()].filter((value): value is CaseRecord => value !== null)),
      update: update as unknown as UpdateFn,
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ caseId }: { caseId: string }) => useCaseRegister({
        deps, accountKey: account, email: null, caseId, drafts, now,
      }),
      { initialProps: { caseId: 'd1' } },
    );
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    const changeOfD1 = result.current.change;

    rerender({ caseId: 'd2' });
    await waitFor(() => expect(result.current.record).toMatchObject({
      id: 'd2', name: { value: 'Invented two' },
    }));
    const callsBefore = update.mock.calls.length;
    await act(async () => {
      expect(await changeOfD1((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented stale d1 write', at: AT },
      }))).toBe(false);
    });
    expect(update.mock.calls.length).toBe(callsBefore);
    expect(held.get('d1')?.name.value).toBe('Invented one');
    expect(held.get('d2')?.name.value).toBe('Invented two');
    expect(result.current.record).toMatchObject({ id: 'd2', name: { value: 'Invented two' } });
  });

  it('settles at once and refuses a change callback from the first render after A to B to A', async () => {
    const accountA = newAccount('m1-first-a');
    const accountB = newAccount('m1-first-b');
    let heldA: CaseRecord | null = caseRecordOf({
      id: 'd1', name: { value: 'Invented old', at: AT, device: 'dev-a' },
    });
    const updateA = vi.fn(async (_id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      const next = change(heldA);
      if (next !== null) heldA = next;
      return heldA;
    });
    const storeA = fakeStore(() => heldA, updateA as unknown as UpdateFn);
    const storeB = fakeStore(() => null, vi.fn(async () => null));
    const openStore = vi.fn(async (accountKey: string) => (accountKey === accountA ? storeA : storeB));
    const deps: CaseRegisterDeps = { openStore };
    const drafts = [paperOf('d1')];
    let latest: ReturnType<typeof useCaseRegister> | null = null;
    let firstChange: ReturnType<typeof useCaseRegister>['change'] | null = null;
    const Probe = ({ accountKey }: { accountKey: string }) => {
      const state = useCaseRegister({ deps, accountKey, email: null, caseId: 'd1', drafts, now });
      latest = state;
      if (firstChange === null) firstChange = state.change;
      return null;
    };
    const { rerender } = render(<Probe accountKey={accountA} />);
    await waitFor(() => expect(latest?.record).toMatchObject({ id: 'd1', name: { value: 'Invented old' } }));
    rerender(<Probe accountKey={accountB} />);
    await waitFor(() => expect(latest?.record).toBe('missing'));
    rerender(<Probe accountKey={accountA} />);
    await waitFor(() => expect(latest?.record).toMatchObject({ id: 'd1', name: { value: 'Invented old' } }));
    const callsBefore = updateA.mock.calls.length;
    let answer: boolean | 'timeout' = 'timeout';
    await act(async () => {
      answer = await settledWithin(firstChange!((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented stale first', at: AT },
      })));
    });
    expect(answer).toBe(false);
    expect(updateA.mock.calls.length).toBe(callsBefore);
    expect(heldA?.name.value).toBe('Invented old');
  });

  it('settles at once and refuses a change callback from the first render after sign-out and sign-in', async () => {
    const account = newAccount('m1-signout');
    let held: CaseRecord | null = caseRecordOf({
      id: 'd1', name: { value: 'Invented old', at: AT, device: 'dev-a' },
    });
    const update = vi.fn(async (_id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      const next = change(held);
      if (next !== null) held = next;
      return held;
    });
    const store = fakeStore(() => held, update as unknown as UpdateFn);
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const drafts = [paperOf('d1')];
    let latest: ReturnType<typeof useCaseRegister> | null = null;
    let firstChange: ReturnType<typeof useCaseRegister>['change'] | null = null;
    const Probe = ({ accountKey }: { accountKey: string | null }) => {
      const state = useCaseRegister({ deps, accountKey, email: null, caseId: 'd1', drafts, now });
      latest = state;
      if (firstChange === null) firstChange = state.change;
      return null;
    };
    const { rerender } = render(<Probe accountKey={account} />);
    await waitFor(() => expect(latest?.record).toMatchObject({ id: 'd1', name: { value: 'Invented old' } }));
    rerender(<Probe accountKey={null} />);
    await waitFor(() => expect(latest?.record).toBeNull());
    rerender(<Probe accountKey={account} />);
    await waitFor(() => expect(latest?.record).toMatchObject({ id: 'd1', name: { value: 'Invented old' } }));
    const callsBefore = update.mock.calls.length;
    let answer: boolean | 'timeout' = 'timeout';
    await act(async () => {
      answer = await settledWithin(firstChange!((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented stale sign-in', at: AT },
      })));
    });
    expect(answer).toBe(false);
    expect(update.mock.calls.length).toBe(callsBefore);
    expect(held?.name.value).toBe('Invented old');
  });

  it('settles at once and refuses a change callback from an earlier visit of account B', async () => {
    const accountA = newAccount('m1-visit-a');
    const accountB = newAccount('m1-visit-b');
    let heldB: CaseRecord | null = caseRecordOf({
      id: 'd1', name: { value: 'Invented B old', at: AT, device: 'dev-b' },
    });
    const updateB = vi.fn(async (_id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      const next = change(heldB);
      if (next !== null) heldB = next;
      return heldB;
    });
    const storeA = fakeStore(() => null, vi.fn(async () => null));
    const storeB = fakeStore(() => heldB, updateB as unknown as UpdateFn);
    const openStore = vi.fn(async (accountKey: string) => (accountKey === accountA ? storeA : storeB));
    const deps: CaseRegisterDeps = { openStore };
    const drafts = [paperOf('d1')];
    let latest: ReturnType<typeof useCaseRegister> | null = null;
    let visitChange: ReturnType<typeof useCaseRegister>['change'] | null = null;
    const Probe = ({ accountKey }: { accountKey: string }) => {
      const state = useCaseRegister({ deps, accountKey, email: null, caseId: 'd1', drafts, now });
      latest = state;
      if (accountKey === accountB && visitChange === null) visitChange = state.change;
      return null;
    };
    const { rerender } = render(<Probe accountKey={accountA} />);
    await waitFor(() => expect(latest?.record).toBe('missing'));
    rerender(<Probe accountKey={accountB} />);
    await waitFor(() => expect(latest?.record).toMatchObject({ id: 'd1', name: { value: 'Invented B old' } }));
    expect(visitChange).not.toBeNull();
    rerender(<Probe accountKey={accountA} />);
    await waitFor(() => expect(latest?.record).toBe('missing'));
    rerender(<Probe accountKey={accountB} />);
    await waitFor(() => expect(latest?.record).toMatchObject({ id: 'd1', name: { value: 'Invented B old' } }));
    const callsBefore = updateB.mock.calls.length;
    let answer: boolean | 'timeout' = 'timeout';
    await act(async () => {
      answer = await settledWithin(visitChange!((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented stale visit', at: AT },
      })));
    });
    expect(answer).toBe(false);
    expect(updateB.mock.calls.length).toBe(callsBefore);
    expect(heldB?.name.value).toBe('Invented B old');
  });

  it('refuses a change that started while the store was opening after the case switched', async () => {
    const account = newAccount('low1-open-switch');
    const held = new Map<string, CaseRecord | null>([
      ['d1', caseRecordOf({ id: 'd1', name: { value: 'Invented one', at: AT, device: 'dev-a' } })],
      ['d2', caseRecordOf({ id: 'd2', name: { value: 'Invented two', at: AT, device: 'dev-a' } })],
    ]);
    const update = vi.fn(async (id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      const next = change(held.get(id) ?? null);
      if (next !== null) held.set(id, next);
      return next;
    });
    const store: CaseStore = {
      get: vi.fn(async (id: string) => held.get(id) ?? null),
      all: vi.fn(async () => [...held.values()].filter((value): value is CaseRecord => value !== null)),
      update: update as unknown as UpdateFn,
      close: vi.fn(),
    };
    const opened = deferred<CaseStore>();
    const openStore = vi.fn(() => opened.promise);
    const deps: CaseRegisterDeps = { openStore };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ caseId }: { caseId: string }) => useCaseRegister({
        deps, accountKey: account, email: null, caseId, drafts, now,
      }),
      { initialProps: { caseId: 'd1' } },
    );
    await waitFor(() => expect(openStore).toHaveBeenCalled());
    await waitFor(() => expect(result.current.record).toBeNull());
    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented move d1', at: AT },
      }));
    });
    rerender({ caseId: 'd2' });
    await act(async () => {
      opened.resolve(store);
      await Promise.resolve();
    });
    let answer: boolean | 'timeout' = 'timeout';
    await act(async () => {
      answer = await settledWithin(pending);
    });
    expect(answer).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(held.get('d1')?.name.value).toBe('Invented one');
  });

  it('writes a change called from a layout effect on the render that switches account', async () => {
    const accountA = newAccount('low2-a');
    const accountB = newAccount('low2-b');
    let heldB: CaseRecord | null = caseRecordOf({
      id: 'd1', name: { value: 'Invented B old', at: AT, device: 'dev-b' },
    });
    const updateB = vi.fn(async (_id: string, change: (stored: CaseRecord | null) => CaseRecord | null) => {
      const next = change(heldB);
      if (next !== null) heldB = next;
      return heldB;
    });
    const storeA = fakeStore(() => null, vi.fn(async () => null));
    const storeB = fakeStore(() => heldB, updateB as unknown as UpdateFn);
    const openStore = vi.fn(async (accountKey: string) => (accountKey === accountA ? storeA : storeB));
    const deps: CaseRegisterDeps = { openStore };
    const drafts = [paperOf('d1')];
    let latest: ReturnType<typeof useCaseRegister> | null = null;
    let layoutAnswer: Promise<boolean> | null = null;
    const Probe = ({ accountKey }: { accountKey: string }) => {
      const state = useCaseRegister({ deps, accountKey, email: null, caseId: 'd1', drafts, now });
      latest = state;
      useLayoutEffect(() => {
        if (accountKey !== accountB || layoutAnswer !== null) return;
        layoutAnswer = state.change((one) => ({
          ...one,
          name: { ...one.name, value: 'Invented from layout', at: AT },
        }));
      }, [accountKey, state]);
      return null;
    };
    const { rerender } = render(<Probe accountKey={accountA} />);
    await waitFor(() => expect(latest?.record).toBe('missing'));
    rerender(<Probe accountKey={accountB} />);
    await waitFor(() => expect(layoutAnswer).not.toBeNull());
    let answer: boolean | 'timeout' = 'timeout';
    await act(async () => {
      answer = await settledWithin(layoutAnswer!);
    });
    expect(answer).toBe(true);
    expect(heldB?.name.value).toBe('Invented from layout');
    await waitFor(() => expect(latest?.record).toMatchObject({
      id: 'd1', name: { value: 'Invented from layout' },
    }));
  });
});