// Further tests of the case register wiring: switch off, account switch, failures, stamps, storage and revoke.
import { act, renderHook, waitFor } from '@testing-library/react';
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

describe('useCaseRegister, further rules', () => {
  it('does nothing while the switch is off', async () => {
    const openStore = vi.fn(async () => { throw new Error('must not open the store'); });
    const openDrive = vi.fn(() => { throw new Error('must not open Drive'); });
    const options = {
      deps: undefined,
      accountKey: newAccount('off'),
      email: 'advocate@example.com',
      caseId: 'd1',
      drafts: [paperOf('d1')],
      now,
    };
    const { result } = renderHook(() => useCaseRegister(options));
    expect(result.current.record).toBeNull();
    expect(result.current.papers).toEqual([]);
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.lastSyncedAt).toBeNull();
    await act(async () => {
      expect(await result.current.change((record) => record)).toBe(false);
    });
    expect(openStore).not.toHaveBeenCalled();
    expect(openDrive).not.toHaveBeenCalled();
  });

  it('never writes a running change into the other account store', async () => {
    const accountA = newAccount('change-a');
    const accountB = newAccount('change-b');
    const recordA = caseRecordOf({ id: 'd1', name: { value: 'Invented case A', at: AT, device: 'dev-a' } });
    let heldA: CaseRecord | null = recordA;
    let heldB: CaseRecord | null = null;
    let release: (() => void) | null = null;
    const updateA: UpdateFn = vi.fn((_id, change) => {
      const next = change(heldA);
      return new Promise<CaseRecord | null>((resolve) => {
        release = () => {
          if (next !== null) heldA = next;
          resolve(next ?? heldA);
        };
      });
    }) as unknown as UpdateFn;
    const updateB: UpdateFn = vi.fn(async (_id, change) => {
      heldB = change(heldB);
      return heldB;
    });
    const storeA = fakeStore(() => heldA, updateA);
    const storeB = fakeStore(() => heldB, updateB);
    const openStore = vi.fn(async (accountKey: string) => (accountKey === accountA ? storeA : storeB));
    const deps: CaseRegisterDeps = { openStore };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ accountKey }: { accountKey: string }) => useCaseRegister({ deps, accountKey, email: null, caseId: 'd1', drafts, now }),
      { initialProps: { accountKey: accountA } },
    );
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));

    let pending: Promise<boolean> = Promise.resolve(false);
    const changeOfA = result.current.change;
    act(() => {
      pending = changeOfA((record) => ({
        ...record,
        name: { ...record.name, value: 'Invented changed name', at: AT },
      }));
    });
    await waitFor(() => expect(release).not.toBeNull());
    rerender({ accountKey: accountB });
    await waitFor(() => expect(result.current.record).toBe('missing'));
    let staleAnswer = true;
    await act(async () => {
      staleAnswer = await changeOfA((record) => ({
        ...record,
        name: { ...record.name, value: 'Invented stale change', at: AT },
      }));
    });
    expect(staleAnswer).toBe(false);
    await act(async () => {
      release?.();
      await pending;
    });
    expect(updateB).not.toHaveBeenCalled();
    expect(heldB).toBeNull();
    expect(heldA?.name.value).toBe('Invented changed name');
    expect(result.current.record).toBe('missing');
  });

  it('never merges a running sync into the other account store', async () => {
    const accountA = newAccount('sync-a');
    const accountB = newAccount('sync-b');
    const email = 'advocate@example.com';
    let heldA: CaseRecord | null = caseRecordOf({ id: 'd1', name: { value: 'Invented case A', at: AT, device: 'dev-a' } });
    let heldB: CaseRecord | null = null;
    const updateA: UpdateFn = vi.fn(async (_id, change) => {
      heldA = change(heldA);
      return heldA;
    });
    const updateB: UpdateFn = vi.fn(async (_id, change) => {
      heldB = change(heldB);
      return heldB;
    });
    const storeA = fakeStore(() => heldA, updateA);
    const storeB = fakeStore(() => heldB, updateB);
    let releaseList: ((files: RemoteCaseFile[]) => void) | null = null;
    const listA = vi.fn(() => new Promise<RemoteCaseFile[]>((resolve) => { releaseList = resolve; }));
    const driveA: CaseDriveApi = {
      listCases: listA,
      downloadCase: vi.fn(async () => null),
      uploadCase: vi.fn(async (record: CaseRecord) => ({ fileId: 'f-a', caseId: record.id })),
      removeCase: vi.fn(async () => undefined),
    };
    const listB = vi.fn(async () => []);
    const driveB: CaseDriveApi = {
      listCases: listB,
      downloadCase: vi.fn(async () => null),
      uploadCase: vi.fn(async (record: CaseRecord) => ({ fileId: 'f-b', caseId: record.id })),
      removeCase: vi.fn(async () => undefined),
    };
    const revokeA = vi.fn();
    const revokeB = vi.fn();
    let driveCalls = 0;
    const openDrive = vi.fn((_email: string) => {
      driveCalls += 1;
      return driveCalls === 1 ? { drive: driveA, revoke: revokeA } : { drive: driveB, revoke: revokeB };
    });
    const openStore = vi.fn(async (accountKey: string) => (accountKey === accountA ? storeA : storeB));
    const deps: CaseRegisterDeps = { openStore, openDrive };
    const drafts = [paperOf('d1')];
    const { result, rerender } = renderHook(
      ({ accountKey }: { accountKey: string }) => useCaseRegister({ deps, accountKey, email, caseId: 'd1', drafts, now }),
      { initialProps: { accountKey: accountA } },
    );
    await waitFor(() => expect(listA).toHaveBeenCalled());
    rerender({ accountKey: accountB });
    await waitFor(() => expect(revokeA).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(listB).toHaveBeenCalled());
    await act(async () => {
      releaseList?.([{ fileId: 'f1', caseId: 'd1' }]);
      await Promise.resolve();
    });
    expect(updateB).not.toHaveBeenCalled();
    expect(heldB).toBeNull();
    expect(updateA).not.toHaveBeenCalled();
    expect(driveA.downloadCase).not.toHaveBeenCalled();
    expect(result.current.record).toBe('missing');
  });

  it('answers false on a store failure and keeps the name out of the error', async () => {
    const account = newAccount('fail');
    const hiddenName = 'Invented Secret Party';
    const record = caseRecordOf({ id: 'd1', name: { value: hiddenName, at: AT, device: 'dev-a' } });
    const store: CaseStore = {
      get: vi.fn(async () => record),
      all: vi.fn(async () => [record]),
      update: vi.fn(async () => { throw new Error('invented store failure'); }),
      close: vi.fn(),
    };
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store) };
    const options = { deps, accountKey: account, email: null, caseId: 'd1', drafts: [paperOf('d1')], now };
    const { result } = renderHook(() => useCaseRegister(options));
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    let answer = true;
    await act(async () => {
      answer = await result.current.change((one) => one);
    });
    expect(answer).toBe(false);
    expect(result.current.error).toBe(translate('en', 'case_register.error.not_saved'));
    expect(result.current.error ?? '').not.toContain(hiddenName);
    expect(result.current.busy).toBe(false);
  });

  it('stamps a changed name, title and purpose after a future stored stamp', async () => {
    const account = newAccount('stamp');
    const future = '2035-01-01T00:00:00.000Z';
    const afterFuture = '2035-01-01T00:00:00.001Z';
    const oldRecord = caseRecordOf({
      id: 'd1',
      name: { value: 'Invented case old', at: future, device: 'dev-a' },
      papers: [{
        draftId: 'd1',
        title: { value: 'Invented title old', at: future, device: 'dev-a' },
        purpose: { value: 'Old purpose', at: future, device: 'dev-a' },
        filed: [],
      }],
    });
    const seed = await openCaseStore(account);
    await seed.update('d1', () => oldRecord);
    const deps: CaseRegisterDeps = { openStore: openCaseStore };
    const drafts = [paperOf('d1')];
    const { result } = renderHook(() => useCaseRegister({ deps, accountKey: account, email: null, caseId: 'd1', drafts, now }));
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    await act(async () => {
      expect(await result.current.change((one) => ({
        ...one,
        name: { value: 'Invented case new', at: AT, device: 'dev-b' },
        papers: one.papers.map((paper) => ({
          ...paper,
          title: { value: 'Invented title new', at: AT, device: 'dev-b' },
          purpose: { value: 'New purpose', at: AT, device: 'dev-b' },
        })),
      }))).toBe(true);
    });
    const stored = await (await openCaseStore(account)).get('d1');
    expect(stored?.name).toEqual({ value: 'Invented case new', at: afterFuture, device: 'dev-b' });
    expect(stored?.papers[0]?.title).toEqual({ value: 'Invented title new', at: afterFuture, device: 'dev-b' });
    expect(stored?.papers[0]?.purpose).toEqual({ value: 'New purpose', at: afterFuture, device: 'dev-b' });
  });

  it('stores a record that survives a JSON round trip with no undefined value', async () => {
    const account = newAccount('roundtrip');
    const seed = await openCaseStore(account);
    await seed.update('d1', () => caseRecordOf({ id: 'd1' }));
    const deps: CaseRegisterDeps = { openStore: openCaseStore };
    const drafts = [paperOf('d1')];
    const { result } = renderHook(() => useCaseRegister({ deps, accountKey: account, email: null, caseId: 'd1', drafts, now }));
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    await act(async () => {
      const answer = await result.current.change((one) => ({
        ...one,
        name: { ...one.name, value: 'Invented round trip' },
        papers: [{
          draftId: 'd1',
          title: { value: 'Invented round trip paper', at: AT, device: 'dev-a' },
          purpose: undefined,
          filed: [],
        }],
      } as unknown as CaseRecord));
      expect(answer).toBe(true);
    });
    const stored = await (await openCaseStore(account)).get('d1');
    expect(stored).not.toBeNull();
    expect(stored?.papers[0]?.purpose).toBeNull();
    const serialized = JSON.stringify(stored);
    expect(serialized).not.toContain('undefined');
    expect(JSON.parse(serialized)).toStrictEqual(stored);
  });

  it('revokes the Drive api on unmount', async () => {
    const account = newAccount('revoke');
    const store: CaseStore = {
      get: vi.fn(async () => null),
      all: vi.fn(async () => []),
      update: vi.fn(async () => null),
      close: vi.fn(),
    };
    const drive: CaseDriveApi = {
      listCases: vi.fn(async () => []),
      downloadCase: vi.fn(async () => null),
      uploadCase: vi.fn(async (record: CaseRecord) => ({ fileId: 'f1', caseId: record.id })),
      removeCase: vi.fn(async () => undefined),
    };
    const revoke = vi.fn();
    const openDrive = vi.fn(() => ({ drive, revoke }));
    const deps: CaseRegisterDeps = { openStore: vi.fn(async () => store), openDrive };
    const drafts = [paperOf('d1')];
    const { unmount } = renderHook(() => useCaseRegister({
      deps, accountKey: account, email: 'advocate@example.com', caseId: 'd1', drafts, now,
    }));
    await waitFor(() => expect(drive.listCases).toHaveBeenCalled());
    unmount();
    expect(revoke).toHaveBeenCalledTimes(1);
  });
});
