// A paper's Leave answers live in the item's "papers" key: saved through the port, read back after a reload on the
// same device, and joined from Drive on another device. Invented names only.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyNameChoices, readNameChoices, type CaseNameChoices } from '@arzi/core/nameChoices';
import type { PaperLeaves } from '@arzi/core/caseNameDecisions';
import type { NameChoicesStore } from '../storage/nameChoicesStore';
import type { NameChoicesDriveApi, RemoteNameChoicesFile } from '../sync/nameChoicesDrive';
import { useNameChoices, type NameChoicesDeps } from './useNameChoices';

const EMAIL = 'advocate@example.com';
const ACCOUNT = 'acct-1';
const LEAVE: PaperLeaves = { tandakar: ['0123abcd', '5678ef90'] };

const storeOf = () => {
  const rows = new Map<string, CaseNameChoices>();
  const store: NameChoicesStore = {
    async get(caseId) { const held = rows.get(caseId); return held === undefined ? null : JSON.parse(JSON.stringify(held)); },
    async put(item) { rows.set(item.caseId, JSON.parse(JSON.stringify(item))); },
    async remove(caseId) { rows.delete(caseId); },
    async all() { return [...rows.values()]; },
    close() {},
  };
  return { store, rows };
};

const driveOf = () => {
  const files: { fileId: string; caseId: string; item: CaseNameChoices }[] = [];
  let seq = 0;
  const api: NameChoicesDriveApi = {
    async listNameChoices(): Promise<RemoteNameChoicesFile[]> {
      return files.map((file) => ({ fileId: file.fileId, caseId: file.caseId }));
    },
    async downloadNameChoices(fileId) {
      const held = files.find((file) => file.fileId === fileId)?.item;
      return held === undefined ? null : JSON.parse(JSON.stringify(held));
    },
    async uploadNameChoices(item) {
      const fileId = `f-${(seq += 1)}`;
      files.push({ fileId, caseId: item.caseId, item: JSON.parse(JSON.stringify(item)) });
      return { fileId, caseId: item.caseId };
    },
    async removeNameChoices(fileId) {
      const at = files.findIndex((file) => file.fileId === fileId);
      if (at >= 0) files.splice(at, 1);
    },
  };
  return { api, files };
};

const depsOf = (store: NameChoicesStore, drive: NameChoicesDriveApi): NameChoicesDeps => ({
  openStore: async () => store,
  openDrive: () => ({ drive, revoke: vi.fn() }),
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('a paper\'s leaves in the name choices item', () => {
  it('saves under papers, reads back after a reload and joins from Drive on another device', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const local = storeOf();
    const remote = driveOf();
    const firstDeps = depsOf(local.store, remote.api);
    const first = renderHook(() => useNameChoices({ deps: firstDeps, accountKey: ACCOUNT,
      email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(first.result.current?.ready).toBe(true));
    await act(async () => {
      await first.result.current!.save((item) => ({
        ...(readNameChoices(item) ?? emptyNameChoices('c1')),
        papers: { m1: LEAVE },
      }));
    });
    expect(local.rows.get('c1')?.papers).toEqual({ m1: LEAVE });
    await waitFor(() => expect(remote.files.length).toBe(1));
    expect(remote.files[0]!.item.papers).toEqual({ m1: LEAVE });
    first.unmount();

    // The same device opens the paper again.
    const againDeps = depsOf(local.store, remote.api);
    const again = renderHook(() => useNameChoices({ deps: againDeps, accountKey: ACCOUNT,
      email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(again.result.current?.ready).toBe(true));
    await waitFor(() => expect(again.result.current?.item?.papers).toEqual({ m1: LEAVE }));
    again.unmount();

    // Another device with an empty local store reads the leaves from Drive.
    const other = storeOf();
    const otherDeps = depsOf(other.store, remote.api);
    const elsewhere = renderHook(() => useNameChoices({ deps: otherDeps, accountKey: ACCOUNT,
      email: EMAIL, caseId: 'c1' }));
    await waitFor(() => expect(elsewhere.result.current?.ready).toBe(true));
    await waitFor(() => expect(elsewhere.result.current?.item?.papers).toEqual({ m1: LEAVE }));
  });
});
