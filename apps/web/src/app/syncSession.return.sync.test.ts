// A tab left open is read again from Drive when the advocate comes back to it: the real session, the real sync,
// two real draft stores and a simulated Drive. Invented text only.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import type { DraftStore, DriveApi } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from '../sync/sync';
import { createSyncSession, type SyncSessionWithChange } from './syncSession';

const simDrive = () => {
  const files = new Map<string, DraftRecord>();
  let n = 0;
  let gate: Promise<void> = Promise.resolve();
  const lists = vi.fn();
  const api: DriveApi = {
    listRemote: async () => {
      lists();
      return [...files].map(([fileId, r]) => ({ fileId, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt }));
    },
    download: async (fileId) => { await gate; return structuredClone(files.get(fileId) ?? null); },
    upload: async (r) => {
      const fileId = `f${++n}`;
      files.set(fileId, structuredClone(r));
      return { fileId, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt };
    },
    remove: async (fileId) => { files.delete(fileId); },
    accountEmail: async () => 'advocate@example.com',
  };
  const hold = () => {
    let release: () => void = () => undefined;
    gate = new Promise<void>((r) => { release = r; });
    return () => release();
  };
  return { api, lists, hold };
};

const at = (minute: number): string => new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString();
const first: DraftRecord = {
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented writ petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: at(0), updatedAt: at(0), versions: { devA: 1 }, revision: 1, deleted: false,
  },
  body: { words: 'start' },
};

const sessions: SyncSessionWithChange[] = [];
let n = 0;
afterEach(() => {
  for (const s of sessions.splice(0)) s.stop();
  vi.useRealTimers();
});

const setup = async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(at(1)));
  const drive = simDrive();
  const a = await openDraftStore(`return-a-${++n}`);
  const b = await openDraftStore(`return-b-${n}`);
  await a.put(first);
  const onSynced = vi.fn();
  const session = createSyncSession({
    store: a, email: 'advocate@example.com', openDrive: () => ({ drive: drive.api, revoke: () => undefined }),
    syncDrafts, merge: mergeDrafts, now: () => new Date().toISOString(), newId: () => `copy-a-${++n}`, deviceId: 'devA',
    onChange: () => undefined, onSynced,
  }) as SyncSessionWithChange;
  sessions.push(session);
  await session.connect();
  // The other laptop takes the draft, writes on and saves to Drive.
  const sync = (store: DraftStore) => syncDrafts(store, drive.api, mergeDrafts, () => new Date().toISOString(), () => `copy-b-${++n}`);
  await sync(b);
  const held = (await b.get('d1')) as DraftRecord;
  await b.replaceIf('d1', held.meta.versions, { ...held, meta: bumpVersion(held.meta, 'devB', at(2)), body: { words: 'written on the other laptop' } });
  await sync(b);
  return { drive, a, session, onSynced };
};

const comeBack = () => { document.dispatchEvent(new Event('visibilitychange')); };
const words = async (store: DraftStore) => (await store.get('d1'))?.body['words'];
const settled = async (session: SyncSessionWithChange) => {
  await vi.waitFor(() => { expect(session.snapshot().state).not.toBe('syncing'); });
};

describe('coming back to a tab that stayed open', () => {
  it('takes in what was written on the other laptop', async () => {
    const { a, session } = await setup();
    vi.setSystemTime(new Date(at(60)));
    comeBack();
    await settled(session);
    expect(await words(a)).toBe('written on the other laptop');
  });

  it('does the same when only the window gets focus again', async () => {
    const { a, session } = await setup();
    vi.setSystemTime(new Date(at(60)));
    window.dispatchEvent(new Event('focus'));
    await settled(session);
    expect(await words(a)).toBe('written on the other laptop');
  });

  it('does not try, and reports no failure, while there is no connection', async () => {
    const { drive, session } = await setup();
    vi.setSystemTime(new Date(at(60)));
    const before = drive.lists.mock.calls.length;
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    comeBack();
    await settled(session);
    online.mockRestore();
    expect(drive.lists.mock.calls.length).toBe(before);
    expect(session.snapshot().state).toBe('idle');
  });

  it('asks Drive at most once in five minutes, however often the tab is shown', async () => {
    const { drive, session } = await setup();
    const before = drive.lists.mock.calls.length;
    for (let minute = 2; minute < 62; minute += 1) {
      vi.setSystemTime(new Date(at(minute)));
      comeBack();
      window.dispatchEvent(new Event('focus'));
      await settled(session);
    }
    expect(drive.lists.mock.calls.length - before).toBe(12);
  });

  it('changes nothing once the advocate has started typing, and claims no sync for it', async () => {
    const { a, drive, session } = await setup();
    const savedAt = session.snapshot().lastSyncedAt;
    vi.setSystemTime(new Date(at(60)));
    const release = drive.hold();
    comeBack();
    document.body.dispatchEvent(new Event('input', { bubbles: true }));
    release();
    await settled(session);
    expect(await words(a)).toBe('start');
    expect(session.snapshot()).toMatchObject({ state: 'idle', lastSyncedAt: savedAt });
  });

  it('tells the screen as soon as a draft has changed, and again when the run ends', async () => {
    const { session, onSynced } = await setup();
    vi.setSystemTime(new Date(at(60)));
    onSynced.mockClear();
    comeBack();
    await settled(session);
    expect(onSynced).toHaveBeenCalledTimes(2);
  });
});
