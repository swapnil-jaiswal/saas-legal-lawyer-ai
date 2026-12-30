// The host of the open draft names the case a taken-out paper was taken out of, while its case id stays null.
import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AT, caseRecordOf, matterOf, paperOf } from '@arzi/core/caseFixtures';
import { linkPaper, takeOutPaper } from '@arzi/core/caseMembership';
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
const draftStore = (all: () => Promise<DraftRecord[]>): DraftStore => ({
  list: async () => [], get: async () => all().then((one) => one[0] ?? null), put: async () => undefined,
  replaceIf: async () => false, remove: async () => false, all,
});
const hostFor = (open: DraftRecord) => {
  const store = draftStore(async () => [open]);
  return renderHook(() => useCaseHost({ deps, accountKey: 'invented-a', email: null,
    account: { store, deviceId: 'dev-a' }, openId: open.meta.id, rows: [], t,
    today: '2031-03-02', now: () => AT, newId: () => 'id-1', onOpen: vi.fn(), onWritten: vi.fn() }));
};

it('names the case a joined paper was taken out of, and keeps its case id null', async () => {
  const open = paperOf('d1', takeOutPaper(linkPaper(matterOf(), 'd1', 'd9')));
  const { result } = hostFor(open);
  await waitFor(() => expect(result.current).toBeDefined());
  expect(result.current?.caseId).toBeNull();
  expect(result.current?.takenOutCaseId).toBe('d9');
});

it('names its own id for the first paper taken out, and none for a paper in no case', async () => {
  const first = hostFor(paperOf('d1', takeOutPaper(linkPaper(matterOf(), 'd1', 'd1'))));
  await waitFor(() => expect(first.result.current).toBeDefined());
  expect(first.result.current).toMatchObject({ caseId: null, takenOutCaseId: 'd1' });
  const alone = hostFor(paperOf('d2', matterOf()));
  await waitFor(() => expect(alone.result.current).toBeDefined());
  expect(alone.result.current?.takenOutCaseId ?? null).toBeNull();
});

it('reads the record of the taken-out case so a deleted case is known', async () => {
  const open = paperOf('d1', takeOutPaper(linkPaper(matterOf(), 'd1', 'd9')));
  const deleted = caseRecordOf({ id: 'd9', deleted: true });
  const store: CaseStore = {
    get: async (id) => (id === 'd9' ? deleted : null), all: async () => [deleted], update: async () => null, close: vi.fn(),
  };
  const live = { openStore: async () => store } as CaseRegisterDeps;
  const drafts = draftStore(async () => [open]);
  const { result } = renderHook(() => useCaseHost({ deps: live, accountKey: 'invented-a', email: null,
    account: { store: drafts, deviceId: 'dev-a' }, openId: open.meta.id, rows: [], t,
    today: '2031-03-02', now: () => AT, newId: () => 'id-1', onOpen: vi.fn(), onWritten: vi.fn() }));
  await waitFor(() => expect(result.current?.state.record).toMatchObject({ id: 'd9', deleted: true }));
});
