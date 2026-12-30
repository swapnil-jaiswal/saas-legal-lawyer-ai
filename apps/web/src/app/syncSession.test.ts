// createSyncSession with a fake store, a fake Drive and a controllable syncDrafts.
// Injected: openDrive (token source + Drive API for the signed-in email), syncDrafts (sync/sync.ts),
// merge (mergeDrafts), now, newId, onChange (feeds SyncStatus) and onSynced (reloads the list).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { DriveAccountError, type CreateSyncSession, type DraftStore, type DriveApi, type SyncDrafts, type SyncReport, type SyncSnapshot } from '../contract';
import { createSyncSession as createSyncSessionImpl } from './syncSession';
import type { SyncSessionWithChange } from './syncSession';

const createSyncSession: CreateSyncSession = createSyncSessionImpl;

const local: DraftRecord = {
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented writ petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { devA: 1 }, revision: 1, deleted: false,
  },
  body: {},
};

const fakeStore = (extra: readonly DraftRecord[] = []): DraftStore => {
  const rows = new Map([local, ...extra].map((record) => [record.meta.id, record]));
  return {
    list: vi.fn(async () => [...rows.values()].map((r) => r.meta)),
    get: vi.fn(async (id: string) => rows.get(id) ?? null),
    put: vi.fn(async () => undefined),
    replaceIf: vi.fn(async () => false),
    remove: vi.fn(async () => true),
    all: vi.fn(async () => [...rows.values()]),
    storedBody: vi.fn(async (id: string) => rows.get(id)?.body ?? null),
    unreadable: vi.fn(async () => []),
  };
};

const fakeDrive = (email = 'advocate@example.com'): DriveApi => ({
  listRemote: vi.fn(async () => []),
  download: vi.fn(async () => local),
  upload: vi.fn(async () => ({ fileId: 'f1', draftId: 'd1', revision: 1, updatedAt: local.meta.updatedAt })),
  remove: vi.fn(async () => undefined),
  accountEmail: vi.fn(async () => email),
});

const report: SyncReport = { uploaded: 0, downloaded: 0, conflictCopies: [] };

const createdSessions: { session: { stop(): void } }[] = [];
afterEach(() => {
  for (const s of createdSessions.splice(0)) s.session.stop();
});

const setup = (o: { driveEmail?: string; syncDrafts?: SyncDrafts; extra?: readonly DraftRecord[] } = {}) => {
  const store = fakeStore(o.extra);
  const drive = fakeDrive(o.driveEmail);
  const revoke = vi.fn();
  const openDrive = vi.fn((_loginHint: string) => ({ drive, revoke }));
  const syncDrafts = vi.fn<SyncDrafts>(o.syncDrafts ?? (async () => report));
  const states: SyncSnapshot[] = [];
  const onSynced = vi.fn();
  const session = createSyncSession({
    store, email: 'advocate@example.com', openDrive, syncDrafts, merge: mergeDrafts,
    now: () => '2026-12-12T10:00:00.000Z', newId: () => 'copy-1', deviceId: 'device-test-1',
    onChange: (s) => states.push(s), onSynced,
  });
  createdSessions.push({ session });
  return { store, drive, revoke, openDrive, syncDrafts, states, onSynced, session };
};

/** A syncDrafts that waits until the test releases it. */
const heldSync = () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  const signals: (AbortSignal | undefined)[] = [];
  const syncDrafts: SyncDrafts = async (_s, _d, _m, _n, _i, opts) => {
    signals.push(opts?.signal);
    await gate;
    return report;
  };
  return { syncDrafts, signals, release: () => release() };
};

describe('createSyncSession', () => {
  it('asks for Drive access only when connect is called, and inside the same click', () => {
    const { session, openDrive, drive } = setup();
    expect(openDrive).not.toHaveBeenCalled();
    expect(session.snapshot().state).toBe('not_connected');
    void session.connect();
    // No await yet: the pop-up must open within the advocate's click.
    expect(openDrive).toHaveBeenCalledWith('advocate@example.com');
    expect(drive.accountEmail).toHaveBeenCalled();
  });

  it('refuses a Drive token for another account with a clear message', async () => {
    const { session, syncDrafts, revoke } = setup({ driveEmail: 'a-different-google-account' });
    await session.connect();
    expect(syncDrafts).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalled();
    expect(session.snapshot().state).toBe('not_connected');
    expect(session.snapshot().message).toMatch(/different (Google )?account/i);
  });

  it('runs syncDrafts with mergeDrafts and an AbortSignal, then reloads the list', async () => {
    const { session, syncDrafts, store, drive, onSynced, states } = setup();
    await session.connect();
    expect(syncDrafts).toHaveBeenCalledTimes(1);
    const [s, d, merge, , , opts] = syncDrafts.mock.calls[0] ?? [];
    expect(s).toBeDefined();
    if (s === undefined) return;
    // The run reads and writes the real store itself: every method is that store's own function, and with nothing
    // left out the records it hands over are the store's own.
    expect(s.list).toBe(store.list);
    expect(s.get).toBe(store.get);
    expect(s.put).toBe(store.put);
    expect(s.remove).toBe(store.remove);
    expect(s.replaceIf).toBe(store.replaceIf);
    expect(s.storedBody).toBe(store.storedBody);
    expect(s.unreadable).toBe(store.unreadable);
    expect(await s.all()).toEqual(await store.all());
    expect(d).toBe(drive);
    // The session's own device id goes with the run, so a local record its own counter is ahead of is not dropped.
    expect(opts?.deviceId).toBe('device-test-1');
    expect(merge).toBe(mergeDrafts);
    expect(opts?.signal).toBeInstanceOf(AbortSignal);
    expect(onSynced).toHaveBeenCalledTimes(1);
    expect(states.map((x) => x.state)).toContain('syncing');
    expect(session.snapshot()).toMatchObject({ state: 'idle', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
  });

  it('leaves the sample case out of the records a sync run hands over', async () => {
    const sample: DraftRecord = {
      ...local,
      meta: { ...local.meta, id: 'sample1', title: 'Sample: writ petition', sample: true },
    };
    const { session, syncDrafts, store } = setup({ extra: [sample] });
    await session.connect();
    const [s] = syncDrafts.mock.calls[0] ?? [];
    expect(s).toBeDefined();
    if (s === undefined) return;
    const ids = (await s.all()).map((record) => record.meta.id);
    expect(ids).toEqual([local.meta.id]);
    expect((await store.all()).map((record) => record.meta.id)).toContain('sample1');
  });

  it('never runs two syncs at once', async () => {
    const held = heldSync();
    const { session, syncDrafts } = setup({ syncDrafts: held.syncDrafts });
    const first = session.connect();
    await vi.waitFor(() => expect(syncDrafts).toHaveBeenCalledTimes(1));
    const second = session.syncNow();
    const third = session.syncNow();
    held.release();
    await Promise.all([first, second, third]);
    expect(syncDrafts).toHaveBeenCalledTimes(1);
    await session.syncNow();
    expect(syncDrafts).toHaveBeenCalledTimes(2);
  });

  it('aborts the running sync on stop and reports nothing afterwards', async () => {
    const held = heldSync();
    const { session, syncDrafts, onSynced, revoke, states } = setup({ syncDrafts: held.syncDrafts });
    const run = session.connect();
    await vi.waitFor(() => expect(syncDrafts).toHaveBeenCalledTimes(1));
    const changes = states.length;
    session.stop();
    expect(held.signals[0]?.aborted).toBe(true);
    expect(revoke).toHaveBeenCalled();
    held.release();
    await run.catch(() => undefined);
    expect(onSynced).not.toHaveBeenCalled();
    expect(states).toHaveLength(changes);
    await session.syncNow();
    expect(syncDrafts).toHaveBeenCalledTimes(1);
  });

  it('keeps every local draft when the sync fails', async () => {
    const { session, store, onSynced } = setup({
      syncDrafts: async () => {
        throw new Error('network down');
      },
    });
    await session.connect();
    expect(session.snapshot().state).toBe('error');
    expect(store.put).not.toHaveBeenCalled();
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
    expect(await store.all()).toEqual([local]);
    expect(onSynced).toHaveBeenCalledTimes(1);
  });

  describe('while the Drive account check is still running', () => {
    /** setup() with an accountEmail that answers only when the test releases it. */
    const heldCheck = (email = 'advocate@example.com') => {
      const s = setup();
      let answer: (value: string) => void = () => undefined;
      const pending = new Promise<string>((r) => { answer = r; });
      vi.mocked(s.drive.accountEmail).mockImplementation(() => pending);
      return { ...s, answer: () => answer(email) };
    };

    it('a second Connect click starts no second check and no sync', async () => {
      const s = heldCheck();
      const first = s.session.connect();
      const second = s.session.connect();
      await Promise.resolve();
      expect(s.openDrive).toHaveBeenCalledTimes(1);
      expect(s.drive.accountEmail).toHaveBeenCalledTimes(1);
      expect(s.syncDrafts).not.toHaveBeenCalled();
      s.answer();
      await Promise.all([first, second]);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      expect(s.drive.accountEmail).toHaveBeenCalledTimes(1);
    });

    it('syncNow starts no sync before the check has passed', async () => {
      const s = heldCheck();
      const first = s.session.connect();
      const now = s.session.syncNow();
      await Promise.resolve();
      expect(s.syncDrafts).not.toHaveBeenCalled();
      s.answer();
      await Promise.all([first, now]);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
    });

    it('never syncs when the check then finds another account, however often the advocate clicked', async () => {
      const s = heldCheck('a-different-google-account');
      const runs = [s.session.connect(), s.session.connect(), s.session.syncNow()];
      s.answer();
      await Promise.all(runs);
      expect(s.syncDrafts).not.toHaveBeenCalled();
      expect(s.session.snapshot().message).toMatch(/different (Google )?account/i);
    });
  });

  it('does nothing on syncNow before connect', async () => {
    const { session, syncDrafts, openDrive } = setup();
    await session.syncNow();
    expect(openDrive).not.toHaveBeenCalled();
    expect(syncDrafts).not.toHaveBeenCalled();
  });

  describe('a DriveAccountError', () => {
    // BUG 26: only a token Google refused (a mismatch, or a 401 read as 'unauthorized') is forgotten.
    // A check that could not run ('check_failed', or a plain network fault) keeps the token for the next try.
    const expectRefused = (s: ReturnType<typeof setup>, forgotToken: boolean) => {
      if (forgotToken) expect(s.revoke).toHaveBeenCalled();
      else expect(s.revoke).not.toHaveBeenCalled();
      expect(s.session.snapshot().state).toBe('not_connected');
      expect(s.session.snapshot().message).toEqual(expect.any(String));
      expect(s.session.snapshot().message).not.toBe('');
      expect(s.states.at(-1)?.state).toBe('not_connected');
    };

    it.each(['mismatch', 'check_failed'] as const)('during the connect check (%s) gives not_connected with a message', async (reason) => {
      const s = setup();
      vi.mocked(s.drive.accountEmail).mockRejectedValue(new DriveAccountError(reason));
      await s.session.connect().catch(() => undefined);
      expect(s.syncDrafts).not.toHaveBeenCalled();
      expectRefused(s, reason === 'mismatch');
    });

    it('forgets the token when Google refused it (reason unauthorized) during the connect check', async () => {
      const s = setup();
      vi.mocked(s.drive.accountEmail).mockRejectedValue(new DriveAccountError('unauthorized'));
      await s.session.connect().catch(() => undefined);
      expect(s.syncDrafts).not.toHaveBeenCalled();
      expectRefused(s, true);
    });

    it.each(['mismatch', 'check_failed'] as const)('from the first sync after connect (%s) gives not_connected with a message', async (reason) => {
      const s = setup({ syncDrafts: async () => { throw new DriveAccountError(reason); } });
      await s.session.connect().catch(() => undefined);
      expectRefused(s, reason === 'mismatch');
      expect(s.store.put).not.toHaveBeenCalled();
      expect(s.store.remove).not.toHaveBeenCalled();
    });

    it.each(['mismatch', 'check_failed'] as const)('from a later sync (%s, e.g. a refreshed token) gives not_connected with a message', async (reason) => {
      let fail = false;
      const s = setup({
        syncDrafts: async () => {
          if (fail) throw new DriveAccountError(reason);
          return report;
        },
      });
      await s.session.connect();
      expect(s.session.snapshot().state).toBe('idle');
      expect(s.revoke).not.toHaveBeenCalled();
      fail = true;
      await s.session.syncNow().catch(() => undefined);
      expectRefused(s, reason === 'mismatch');
      expect(s.session.snapshot().state).not.toBe('error');
    });

    it('a plain error from a later sync is still an error, not a disconnect', async () => {
      let fail = false;
      const s = setup({
        syncDrafts: async () => {
          if (fail) throw new Error('network down');
          return report;
        },
      });
      await s.session.connect();
      fail = true;
      await s.session.syncNow();
      expect(s.session.snapshot().state).toBe('error');
      expect(s.revoke).not.toHaveBeenCalled();
    });
  });

  describe('a check that could not run at all', () => {
    it('leaves the way back open: not_connected with the reason', async () => {
      const s = setup();
      vi.mocked(s.drive.accountEmail).mockRejectedValue(new Error('invented network failure'));
      await s.session.connect().catch(() => undefined);
      expect(s.syncDrafts).not.toHaveBeenCalled();
      // BUG 26: the check could not run, so the token was never refused and is kept for the next connect.
      expect(s.revoke).not.toHaveBeenCalled();
      // Connect is what the screen offers for not_connected; the message still says why.
      expect(s.session.snapshot()).toMatchObject({ state: 'not_connected' });
      expect(s.session.snapshot().message).toMatch(/could not be reached/i);
    });

    it('runs a new check on the next Connect after one that failed', async () => {
      const s = setup();
      vi.mocked(s.drive.accountEmail).mockRejectedValueOnce(new Error('invented network failure'));
      await s.session.connect().catch(() => undefined);
      expect(s.session.snapshot().state).toBe('not_connected');

      await s.session.connect();
      expect(s.openDrive).toHaveBeenCalledTimes(2);
      expect(s.drive.accountEmail).toHaveBeenCalledTimes(2);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      expect(s.session.snapshot().state).toBe('idle');
      expect(s.session.snapshot().message).toBeNull();
    });

    it('a token request refused mid-sync keeps Drive and lets Sync now try again', async () => {
      // The check passed (a token existed), then a renewal for the upload was refused, as a
      // closed pop-up is. Drive stays connected, so Sync now is the way back.
      let refused = true;
      const s = setup({
        syncDrafts: async () => {
          if (refused) throw new Error('Drive access was not granted: popup_closed');
          return report;
        },
      });
      await s.session.connect();
      expect(s.session.snapshot().state).toBe('error');
      expect(s.session.snapshot().message).toMatch(/sync failed/i);
      expect(s.revoke).not.toHaveBeenCalled();

      refused = false;
      await s.session.syncNow();
      expect(s.syncDrafts).toHaveBeenCalledTimes(2);
      expect(s.session.snapshot().state).toBe('idle');
      expect(s.session.snapshot().message).toBeNull();
    });
  });

  describe('automatic sync after local changes', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
      Reflect.deleteProperty(document, 'visibilityState');
    });
    const change = (session: { noteLocalChange(): void }): void => {
      session.noteLocalChange();
    };
    const unmark = (session: ReturnType<typeof setup>['session']) => session as SyncSessionWithChange;

    it('runs once 20 seconds after the last change, and never when nothing changed', async () => {
      const s = setup();
      await s.session.connect();
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);

      change(unmark(s.session));
      expect(s.session.snapshot()).toMatchObject({ pending: true });
      await vi.advanceTimersByTimeAsync(19_999);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.syncDrafts).toHaveBeenCalledTimes(2);
      expect(s.session.snapshot()).toMatchObject({ state: 'idle', pending: false });
    });

    it('runs at the latest 2 minutes after the first change however often the advocate types', async () => {
      const s = setup();
      await s.session.connect();
      for (let step = 0; step < 11; step += 1) {
        change(unmark(s.session));
        await vi.advanceTimersByTimeAsync(10_000);
      }
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(9_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(2);
    });

    it('runs once more when a change came during a run', async () => {
      let hold = false;
      let release: () => void = () => undefined;
      const s = setup({
        syncDrafts: async () => {
          if (hold) await new Promise<void>((resolve) => { release = resolve; });
          return report;
        },
      });
      await s.session.connect();
      hold = true;
      change(unmark(s.session));
      await vi.advanceTimersByTimeAsync(20_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(2);

      change(unmark(s.session));
      release();
      await vi.advanceTimersByTimeAsync(0);
      expect(s.syncDrafts).toHaveBeenCalledTimes(2);
      expect(s.session.snapshot()).toMatchObject({ pending: true });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(3);
      expect(s.session.snapshot()).toMatchObject({ pending: false });
    });

    it('runs at once when the connection returns and when the page is hidden', async () => {
      const online = setup();
      await online.session.connect();
      change(unmark(online.session));
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
      expect(online.syncDrafts).toHaveBeenCalledTimes(2);

      const hidden = setup();
      await hidden.session.connect();
      change(unmark(hidden.session));
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
      expect(hidden.syncDrafts).toHaveBeenCalledTimes(2);
    });

    it('runs nothing after stop, also for a late change', async () => {
      const s = setup();
      await s.session.connect();
      s.session.stop();
      change(unmark(s.session));
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
    });

    it('retries a failed run after 1 minute, 2 minutes and then every 5 minutes', async () => {
      let fail = false;
      const s = setup({
        syncDrafts: async () => {
          if (fail) throw new Error('invented network failure');
          return report;
        },
      });
      await s.session.connect();
      fail = true;
      change(unmark(s.session));
      await vi.advanceTimersByTimeAsync(20_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(2);
      expect(s.session.snapshot()).toMatchObject({ state: 'error', pending: true });

      await vi.advanceTimersByTimeAsync(59_999);
      expect(s.syncDrafts).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.syncDrafts).toHaveBeenCalledTimes(3);

      await vi.advanceTimersByTimeAsync(119_999);
      expect(s.syncDrafts).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.syncDrafts).toHaveBeenCalledTimes(4);

      await vi.advanceTimersByTimeAsync(299_999);
      expect(s.syncDrafts).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.syncDrafts).toHaveBeenCalledTimes(5);

      fail = false;
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(6);
      expect(s.session.snapshot()).toMatchObject({ state: 'idle', pending: false });
    });
  });

  describe('a first Drive account check that fails for the moment', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('tries again after 1, 2 and then every 5 minutes, and never starts a run before the check passes', async () => {
      let fail = true;
      const s = setup();
      vi.mocked(s.drive.accountEmail).mockImplementation(async () => {
        if (fail) throw new Error('invented network failure');
        return 'advocate@example.com';
      });
      await s.session.connect().catch(() => undefined);
      expect(s.syncDrafts).not.toHaveBeenCalled();
      expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', pending: false });
      expect(s.openDrive).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(59_999);
      expect(s.openDrive).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.openDrive).toHaveBeenCalledTimes(2);
      expect(s.syncDrafts).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(119_999);
      expect(s.openDrive).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.openDrive).toHaveBeenCalledTimes(3);

      await vi.advanceTimersByTimeAsync(299_999);
      expect(s.openDrive).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.openDrive).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(299_999);
      expect(s.openDrive).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.openDrive).toHaveBeenCalledTimes(5);
      expect(s.syncDrafts).not.toHaveBeenCalled();

      fail = false;
      await vi.advanceTimersByTimeAsync(300_000);
      await vi.advanceTimersByTimeAsync(0);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      expect(s.openDrive).toHaveBeenCalledTimes(6);
      expect(s.session.snapshot()).toMatchObject({ state: 'idle', pending: false });
      // A passing check clears its retry series: with nothing changed no further run starts.
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      expect(s.openDrive).toHaveBeenCalledTimes(6);
    });

    it('tries again at once when the connection returns', async () => {
      let fail = true;
      const s = setup();
      vi.mocked(s.drive.accountEmail).mockImplementation(async () => {
        if (fail) throw new Error('invented network failure');
        return 'advocate@example.com';
      });
      await s.session.connect().catch(() => undefined);
      expect(s.openDrive).toHaveBeenCalledTimes(1);
      fail = false;
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
      expect(s.openDrive).toHaveBeenCalledTimes(2);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      expect(s.session.snapshot()).toMatchObject({ state: 'idle', pending: false });
    });

    it('keeps a waiting change while the check fails and sends it once the check passes', async () => {
      let fail = true;
      const s = setup();
      vi.mocked(s.drive.accountEmail).mockImplementation(async () => {
        if (fail) throw new Error('invented network failure');
        return 'advocate@example.com';
      });
      await s.session.connect().catch(() => undefined);
      (s.session as SyncSessionWithChange).noteLocalChange();
      expect(s.session.snapshot()).toMatchObject({ pending: true });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(s.syncDrafts).not.toHaveBeenCalled();
      fail = false;
      await vi.advanceTimersByTimeAsync(40_000);
      await vi.advanceTimersByTimeAsync(0);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
      expect(s.session.snapshot()).toMatchObject({ state: 'idle', pending: false });
    });

    it('never tries again by itself when the account is a confirmed different one', async () => {
      const s = setup({ driveEmail: 'a-different-google-account' });
      await s.session.connect();
      expect(s.syncDrafts).not.toHaveBeenCalled();
      expect(s.session.snapshot().message).toMatch(/different (Google )?account/i);
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
      expect(s.openDrive).toHaveBeenCalledTimes(1);
      expect(s.syncDrafts).not.toHaveBeenCalled();
    });

    it('a later sync that finds a confirmed different account is never tried again by itself', async () => {
      let fail = false;
      const s = setup({
        syncDrafts: async () => {
          if (fail) throw new DriveAccountError('mismatch');
          return report;
        },
      });
      await s.session.connect();
      expect(s.session.snapshot().state).toBe('idle');
      fail = true;
      await s.session.syncNow().catch(() => undefined);
      expect(s.session.snapshot().message).toMatch(/different (Google )?account/i);
      const opened = s.openDrive.mock.calls.length;
      const runs = s.syncDrafts.mock.calls.length;
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
      expect(s.openDrive).toHaveBeenCalledTimes(opened);
      expect(s.syncDrafts).toHaveBeenCalledTimes(runs);
    });

    it('starts no run before the check has passed, even when the connection returns or a change waits', async () => {
      const s = setup();
      let answer: (value: string) => void = () => undefined;
      const pending = new Promise<string>((resolve) => { answer = resolve; });
      vi.mocked(s.drive.accountEmail).mockImplementation(() => pending);
      const first = s.session.connect();
      (s.session as SyncSessionWithChange).noteLocalChange();
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(25_000);
      expect(s.syncDrafts).not.toHaveBeenCalled();
      answer('advocate@example.com');
      await first;
      await vi.advanceTimersByTimeAsync(0);
      expect(s.syncDrafts).toHaveBeenCalledTimes(1);
    });
  });
});
