// Two tabs of one browser, one store, one Drive: both sync at once (both hear that the connection returned) while the
// draft was also edited on another device. One conflict copy is owed, not one from each tab. Made-up words only.
// The real draft store and the real merge; the browser's lock manager, which this test environment lacks, is stood in
// for by a queue per name.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';

const record = (versions: Record<string, number>, text: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z',
    versions, revision: Object.values(versions).reduce((sum, count) => sum + count, 0), deleted: false,
  },
  body: { text },
});

const lockQueue = () => {
  const tails = new Map<string, Promise<unknown>>();
  return {
    request: (name: string, _options: unknown, work: () => Promise<unknown>) => {
      const turn = (tails.get(name) ?? Promise.resolve()).then(work);
      tails.set(name, turn.catch(() => undefined));
      return turn;
    },
  };
};

describe('two tabs syncing one diverged draft at once', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps one conflict copy', async () => {
    vi.stubGlobal('navigator', { locks: lockQueue() });
    const account = 'invented-two-tabs';
    const first = await openDraftStore(account);
    const second = await openDraftStore(account);
    await first.put(record({ devA: 2 }, 'words typed here'));
    const files = new Map([['r1', record({ devA: 1, devB: 1 }, 'words from the other device')]]);
    const listed = (fileId: string, r: DraftRecord) =>
      ({ fileId, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt });
    let uploads = 0;
    const drive = {
      listRemote: async () => [...files].map(([fileId, r]) => listed(fileId, r)),
      download: async (fileId: string) => files.get(fileId) ?? null,
      upload: async (r: DraftRecord) => { const id = `u${(uploads += 1)}`; files.set(id, r); return listed(id, r); },
      remove: async (fileId: string) => { files.delete(fileId); },
    };
    // Each tab's first read of the draft waits a moment for the other's, so that both would act on the same record.
    let reads = 0;
    let both!: () => void;
    const bothRead = new Promise<void>((done) => { both = done; });
    const meeting = (store: typeof first): typeof first => {
      let met = false;
      return { ...store, get: async (id: string) => {
        const found = await store.get(id);
        if (!met) {
          met = true;
          if ((reads += 1) === 2) both();
          await Promise.race([bothRead, new Promise((done) => setTimeout(done, 100))]);
        }
        return found;
      } };
    };
    let ids = 0;
    const run = (store: typeof first) => syncDrafts(meeting(store), drive as never, mergeDrafts, () => NOW,
      () => `copy-${(ids += 1)}`, { deviceId: 'devA' });

    await Promise.all([run(first), run(second)]);

    const titles = (await first.all()).map((r) => r.meta.title).sort();
    expect(titles).toEqual(['Invented draft', 'Invented draft (conflict copy)']);
  });

  it('goes on without the lock when another tab never lets go of it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      // The browser's own rule: a request that is still waiting is refused when its signal is aborted.
      vi.stubGlobal('navigator', { locks: { request: (_name: string, options: { signal: AbortSignal }) =>
        new Promise((_done, refuse) => { options.signal.addEventListener('abort', () => { refuse(new Error('aborted')); }); }) } });
      const stored = new Map([['d1', record({ devA: 2 }, 'words typed here')]]);
      const store = { get: async (id: string) => stored.get(id) ?? null, list: async () => [...stored.values()],
        all: async () => [...stored.values()], put: async (r: DraftRecord) => { stored.set(r.meta.id, r); } };
      const upload = vi.fn(async (r: DraftRecord) => ({ fileId: 'u1', draftId: r.meta.id, revision: r.meta.revision,
        updatedAt: r.meta.updatedAt }));
      const drive = { listRemote: async () => [], download: async () => null, upload, remove: async () => undefined };
      const run = syncDrafts(store as never, drive as never, mergeDrafts, () => NOW, () => 'c1');
      await vi.advanceTimersByTimeAsync(6_000);
      await run;
      expect(upload).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
