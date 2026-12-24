// A failed read of the drafts list must not remove the register from a paper in a case: the host stays, the register
// reads as unread and the download is held back. Invented names only.
import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AT, matterOf, paperOf } from '@arzi/core/caseFixtures';
import { registerBlocks } from '@arzi/core/caseFlags';
import { translate } from '@arzi/core/i18n';
import type { DraftRecord } from '@arzi/core/types';
import type { CaseRegisterDeps, CaseStore } from '../../contractCaseRegister';
import type { DraftStore } from '../../contract';
import { useCaseHost } from './useCaseHost';

const t = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
const caseStore = (): CaseStore => ({
  get: async () => null, all: async () => [], update: async () => null, close: vi.fn(),
});
const deps: CaseRegisterDeps = { openStore: async () => caseStore() };
const draftStore = (all: () => Promise<DraftRecord[]>, get: (id: string) => Promise<DraftRecord | null>): DraftStore => ({
  list: async () => [], get, put: async () => undefined, replaceIf: async () => false, remove: async () => false, all,
});
const inCase = paperOf('d2', matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd1' } }));
const host = (store: DraftStore) => renderHook(() => useCaseHost({ deps, accountKey: 'invented-a', email: null,
  account: { store, deviceId: 'dev-a' }, openId: 'd2', rows: [], t, today: '2031-03-02', now: () => AT,
  newId: () => 'id-1', onOpen: vi.fn(), onWritten: vi.fn() }));

it('keeps the host for the open draft when the drafts list fails to read, and holds the download back', async () => {
  const store = draftStore(async () => { throw new Error('The drafts could not be read'); }, async () => inCase);
  const { result } = host(store);
  await waitFor(() => expect(result.current?.state.record).toBe('missing'));
  expect(result.current?.caseId).toBe('d1');
  expect(result.current?.filed).toBe(false);
  const matter = matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd1' } });
  expect(registerBlocks(matter, result.current!.state.record, false).unread).toBe(true);
});
it('keeps the host and holds the download back when the open draft cannot be read on its own either', async () => {
  const store = draftStore(async () => { throw new Error('The drafts could not be read'); },
    async () => { throw new Error('This draft could not be read'); });
  const { result } = host(store);
  await waitFor(() => expect(result.current).toBeDefined());
  expect(result.current?.caseId).not.toBeNull();
  await waitFor(() => expect(result.current?.state.record).toBe('missing'));
  const matter = matterOf();
  expect(registerBlocks(matter, result.current!.state.record, false).unread).toBe(true);
});
it('keeps the case of the open draft when it is deleted on another device', async () => {
  const root = paperOf('d2', matterOf(), { deleted: true });
  const child = paperOf('d3', matterOf({ caseLink: { root: 'd2', sourceDraftId: 'd2' } }));
  const { result } = host(draftStore(async () => [root, child], async () => root));
  await waitFor(() => expect(result.current).toBeDefined());
  expect(result.current?.caseId).toBe('d2');
});
it('never gives a draft the case of the one open before it', async () => {
  let fails = false;
  const alone = paperOf('d9', matterOf());
  const wait = new Promise<DraftRecord | null>(() => undefined);
  const store = draftStore(async () => { if (fails) throw new Error('The drafts could not be read'); return [inCase, alone]; },
    (id) => (id === 'd2' ? Promise.resolve(inCase) : wait));
  const account = { store, deviceId: 'dev-a' };
  const props = { deps, accountKey: 'invented-a', email: null, account, t, today: '2031-03-02', now: () => AT,
    newId: () => 'id-1', onOpen: vi.fn(), onWritten: vi.fn() };
  const view = renderHook((p: { openId: string; rows: [] }) => useCaseHost({ ...props, ...p }), { initialProps: { openId: 'd2', rows: [] as [] } });
  await waitFor(() => expect(view.result.current?.caseId).toBe('d1'));
  fails = true;
  view.rerender({ openId: 'd2', rows: [] });
  await new Promise((resolve) => setTimeout(resolve, 30));
  view.rerender({ openId: 'd9', rows: [] });
  expect(view.result.current?.caseId ?? null).toBeNull();
});

const copyOf = (id: string, of: string) => {
  const one = paperOf(id, matterOf(), { title: `Invented paper ${of} (conflict copy)` });
  return { ...one, meta: { ...one.meta, conflictOf: of } };
};
it('gives the copy that took the place of a deleted first paper that paper\'s case', async () => {
  const child = paperOf('d3', matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd1' } }));
  const copy = copyOf('d2', 'd1');
  const { result } = host(draftStore(async () => [paperOf('d1', matterOf(), { deleted: true }), child, copy], async () => copy));
  await waitFor(() => expect(result.current).toBeDefined());
  expect(result.current).toMatchObject({ caseId: 'd1', rootId: 'd1', copy: false });
  expect(result.current?.copiedCase).toBeUndefined();
});
it('names the case of a copy whose first paper is there, and none for the copy of a paper that stands alone', async () => {
  const child = paperOf('d3', matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd1' } }));
  const copy = copyOf('d2', 'd1');
  const held = host(draftStore(async () => [paperOf('d1', matterOf()), child, copy], async () => copy));
  await waitFor(() => expect(held.result.current?.copiedCase?.record).toBe('missing'));
  expect(held.result.current).toMatchObject({ caseId: null, copy: true, state: { record: null } });
  const alone = host(draftStore(async () => [paperOf('d1', matterOf()), copy], async () => copy));
  await waitFor(() => expect(alone.result.current).toBeDefined());
  expect(alone.result.current).toMatchObject({ caseId: null, copy: true });
  expect(alone.result.current?.copiedCase).toBeUndefined();
});
it('does not guess the case of a copy while the drafts cannot be read', async () => {
  const copy = copyOf('d2', 'd1');
  const { result } = host(draftStore(async () => { throw new Error('The drafts could not be read'); }, async () => copy));
  await waitFor(() => expect(result.current?.caseId).toBe('unread'));
});

it.each([[false], [true]])('says that a copy of a paper in a case is in one, also when the record is not here (deleted: %s)', async (deleted) => {
  const first = paperOf('d1', matterOf({ caseRegister: { version: 1, state: 'in', links: [] } }), { deleted });
  const copy = copyOf('d2', 'd1');
  const { result } = host(draftStore(async () => [first, copy], async () => copy));
  await waitFor(() => expect(deleted ? result.current?.state.record : result.current?.copiedCase?.record).toBe('missing'));
  expect(result.current?.saysInCase).toBe(true);
});

it('keeps the case of an older copy that is deleted on another device while it is open', async () => {
  const first = paperOf('d1', matterOf({ caseRegister: { version: 1, state: 'in', links: [] } }));
  const old = paperOf('d2', matterOf(), { title: 'Invented paper d1 (conflict copy)', deleted: true });
  const { result } = host(draftStore(async () => [first, old], async () => old));
  await waitFor(() => expect(result.current?.copiedCase?.record).toBe('missing'));
  expect(result.current).toMatchObject({ copy: true, saysInCase: true });
});
