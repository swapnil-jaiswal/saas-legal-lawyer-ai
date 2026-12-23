// A case host over plain memory, for the tests of this folder. Never imported by product code. Lead-owned.
import { vi } from 'vitest';
import { AT, caseRecordOf, matterOf, paperOf } from '@arzi/core/caseFixtures';
import { translate } from '@arzi/core/i18n';
import type { CaseMatter, CaseRecord } from '@arzi/core/caseTypes';
import type { DraftRecord } from '@arzi/core/types';
import type { CaseStore } from '../../contractCaseRegister';
import type { CaseHost, HostPaper } from './contract';

export const memoryStore = (records: readonly CaseRecord[] = []) => {
  const rows = new Map(records.map((one) => [one.id, one]));
  const store: CaseStore = {
    get: async (id) => rows.get(id) ?? null,
    all: async () => [...rows.values()],
    update: async (id, change) => {
      const next = change(rows.get(id) ?? null);
      if (next !== null) rows.set(id, next);
      return rows.get(id) ?? null;
    },
    close: vi.fn(),
  };
  return { rows, store };
};

/** The world of one test. Call host() and paper() again for each render: they read what is stored at that moment. */
export const world = (i: { records?: readonly CaseRecord[]; drafts?: readonly DraftRecord[]; caseId?: string | null;
  matter?: CaseMatter; filed?: boolean } = {}) => {
  const memory = memoryStore(i.records ?? [caseRecordOf()]);
  const drafts = new Map((i.drafts ?? [paperOf('d1')]).map((one) => [one.meta.id, one]));
  let count = 0;
  const w = {
    ...memory, drafts,
    caseId: i.caseId === undefined ? 'd1' : i.caseId,
    matter: i.matter ?? matterOf(),
    /** Set to make the next writes fail. */
    refuse: { record: false, paper: false, draft: false },
    reload: vi.fn(),
    openPaper: vi.fn(),
    host: (): CaseHost => ({
      t: (key, params) => translate('en', key, params), today: '2031-03-02', deviceId: 'dev-a', now: () => AT,
      newId: () => `id-${++count}`, caseId: w.caseId, reload: w.reload, openPaper: w.openPaper,
      state: {
        record: w.caseId === null ? null : (memory.rows.get(w.caseId) ?? 'missing'),
        papers: [...drafts.values()], lastSyncedAt: null, busy: false, error: null,
        change: async (next) => {
          const held = w.caseId === null ? undefined : memory.rows.get(w.caseId);
          if (w.refuse.record || held === undefined) return false;
          memory.rows.set(held.id, next(held));
          return true;
        },
      },
      withStore: async (run) => { if (w.refuse.record) throw new Error('closed'); return run(memory.store); },
      readDrafts: async () => [...drafts.values()],
      writeDraft: async (id, change) => {
        const held = drafts.get(id);
        if (w.refuse.draft || held === undefined) return false;
        drafts.set(id, { ...held, body: change(held.body as CaseMatter) });
        return true;
      },
    }),
    paper: (): HostPaper => ({
      draftId: 'd1', title: 'Invented petition', filed: i.filed ?? false, matter: w.matter,
      edit: (change) => { w.matter = change(w.matter); return true; },
      flush: async () => !w.refuse.paper,
    }),
  };
  return w;
};
