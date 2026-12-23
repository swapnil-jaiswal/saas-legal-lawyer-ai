// BUG 26: one network fault during the account check must not end Drive saving until the next sign-in.
// The token source stands for a redirect session the relay could not store (renewKey: null): one Drive
// token minted at sign-in, no way to renew it, and revoke() forgets it for good. Runs over the real
// Drive client and the real syncDrafts, with a fake Google Drive behind a fake fetch.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftStore, DriveApi, SyncSnapshot } from '../contract';
import { DriveAccountError } from '../contract';
import { createDriveApi } from '../sync/drive';
import { syncDrafts } from '../sync/sync';
import { createSyncSession } from './syncSession';

const EXPECTED = 'advocate@example.com';
const T0 = '2026-12-01T10:00:00.000Z';
const T1 = '2026-12-02T10:00:00.000Z';
const DRIVE_UNREACHABLE = 'Google Drive could not be reached. Nothing on this device was changed.';
const CHECK_FAILED = 'Google Drive could not be checked for this account. Try connecting again.';

const rec = (id: string, text: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title: 'Invented draft',
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: T0,
    updatedAt: T0,
    versions: { devA: 1 },
    revision: 1,
    deleted: false,
  },
  body: { text },
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A small fake Drive: about, list, upload, download, delete; can be offline or refuse the about call. */
const driveServer = (email = EXPECTED) => {
  const files = new Map<string, DraftRecord>();
  let seq = 0;
  let offline = false;
  let aboutStatus: number | null = null;

  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (offline) throw new TypeError('invented network down');
    const url = new URL(String(input));
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.pathname.includes('/drive/v3/about')) {
      if (aboutStatus !== null) return json({ error: { message: 'invented refusal' } }, aboutStatus);
      return json({ user: { emailAddress: email } });
    }
    const resource = (id: string, r: DraftRecord) => ({
      id,
      name: `draft-${r.meta.id}.json`,
      appProperties: { draftId: r.meta.id, revision: String(r.meta.revision), updatedAt: r.meta.updatedAt },
    });
    if (url.pathname.includes('/upload/drive/v3/files')) {
      const boundary = /boundary=(.+)$/.exec(String((init?.headers as Record<string, string> | undefined)?.['Content-Type'] ?? ''))?.[1];
      const parts = String(init?.body ?? '').split(`--${boundary ?? ''}`);
      const part = parts[2] ?? '';
      const record = JSON.parse(part.slice(part.indexOf('{'), part.lastIndexOf('}') + 1)) as DraftRecord;
      seq += 1;
      const id = `file-${seq}`;
      files.set(id, record);
      return json(resource(id, record));
    }
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    const stored = files.get(id);
    if (url.searchParams.get('alt') === 'media') {
      if (stored === undefined) return json({ error: { message: 'not found' } }, 404);
      return json(stored);
    }
    if (method === 'DELETE') {
      files.delete(id);
      return new Response(null, { status: 204 });
    }
    return json({ files: [...files].map(([fileId, r]) => resource(fileId, r)) });
  });

  return {
    fetchImpl: fetchImpl as unknown as typeof fetch,
    files,
    setOffline: (value: boolean) => {
      offline = value;
    },
    failAbout: (status: number | null) => {
      aboutStatus = status;
    },
  };
};

const fakeStore = (initial: DraftRecord[]) => {
  const rows = new Map(initial.map((r) => [r.meta.id, r]));
  const same = (a: Record<string, number>, b: Record<string, number>) =>
    Object.keys({ ...a, ...b }).every((k) => (a[k] ?? 0) === (b[k] ?? 0));
  const store: DraftStore = {
    list: vi.fn(async () => [...rows.values()].map((r) => r.meta)),
    get: vi.fn(async (id: string) => rows.get(id) ?? null),
    put: vi.fn(async (r: DraftRecord) => {
      rows.set(r.meta.id, r);
    }),
    replaceIf: vi.fn(async (id, expected, next) => {
      const cur = rows.get(id) ?? null;
      const ok = expected === null ? cur === null : cur !== null && same(cur.meta.versions, expected);
      if (ok) rows.set(id, next);
      return ok;
    }),
    remove: vi.fn(async (id: string) => {
      rows.delete(id);
      return true;
    }),
    all: vi.fn(async () => [...rows.values()]),
  };
  return { store, rows };
};

/** The Drive token source of a redirect sign-in the relay could not give a renewal key. */
const tokenSource = () => {
  let token: string | null = 'fake-drive-token-1';
  const revoke = vi.fn(() => {
    token = null;
  });
  return {
    getAccessToken: async (): Promise<string> => {
      if (token === null) throw new Error('Drive token could not be renewed');
      return token;
    },
    revoke,
    token: () => token,
  };
};

const created: { stop(): void }[] = [];
afterEach(() => {
  for (const s of created.splice(0)) s.stop();
  vi.useRealTimers();
});

const setup = (server: ReturnType<typeof driveServer>, initial: DraftRecord[]) => {
  const local = fakeStore(initial);
  const tokens = tokenSource();
  const states: SyncSnapshot[] = [];
  const openDrive = vi.fn(() => ({
    drive: createDriveApi({
      getAccessToken: () => tokens.getAccessToken(),
      expectedEmail: EXPECTED,
      fetchImpl: server.fetchImpl,
    }) as DriveApi,
    revoke: () => tokens.revoke(),
  }));
  const session = createSyncSession({
    store: local.store,
    email: EXPECTED,
    openDrive,
    syncDrafts,
    merge: mergeDrafts,
    now: () => T1,
    newId: () => 'copy-1',
    deviceId: 'devA',
    onChange: (s) => states.push(s),
    onSynced: vi.fn(),
  });
  created.push(session);
  return { local, tokens, states, session, openDrive };
};

/** Like setup, but every openDrive call opens its own token source, as a new sign-in does. */
const setupEach = (
  server: ReturnType<typeof driveServer>,
  initial: DraftRecord[],
  syncDraftsFn: typeof syncDrafts = syncDrafts,
) => {
  const local = fakeStore(initial);
  const states: SyncSnapshot[] = [];
  const sources: ReturnType<typeof tokenSource>[] = [];
  const openDrive = vi.fn(() => {
    const tokens = tokenSource();
    sources.push(tokens);
    return {
      drive: createDriveApi({
        getAccessToken: () => tokens.getAccessToken(),
        expectedEmail: EXPECTED,
        fetchImpl: server.fetchImpl,
      }) as DriveApi,
      revoke: () => tokens.revoke(),
    };
  });
  const session = createSyncSession({
    store: local.store,
    email: EXPECTED,
    openDrive,
    syncDrafts: syncDraftsFn,
    merge: mergeDrafts,
    now: () => T1,
    newId: () => 'copy-1',
    deviceId: 'devA',
    onChange: (s) => states.push(s),
    onSynced: vi.fn(),
  });
  created.push(session);
  return { local, sources, states, session, openDrive };
};

/** The token source opened by call `index`, so a missing one fails the test with a clear message. */
const sourceAt = (sources: ReturnType<typeof tokenSource>[], index: number) => {
  const source = sources[index];
  if (source === undefined) throw new Error(`token source ${index} was not opened`);
  return source;
};

describe('a token with no renewal key and the account check (BUG 26)', () => {
  it('keeps the token when the first check cannot answer, and saving resumes when the connection returns', async () => {
    vi.useFakeTimers();
    const server = driveServer();
    const draft = rec('d1', 'text typed before the connection dropped');
    const s = setup(server, [draft]);
    server.setOffline(true);

    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: DRIVE_UNREACHABLE });
    // The check never ran, so the token was not refused: it is kept and no new sign-in is needed.
    expect(s.tokens.revoke).not.toHaveBeenCalled();
    expect(s.tokens.token()).toBe('fake-drive-token-1');

    server.setOffline(false);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);

    expect(s.session.snapshot()).toMatchObject({ state: 'idle', message: null });
    expect(server.files.size).toBe(1);
    expect((await s.local.store.get('d1'))?.body).toEqual(draft.body);
  });

  it('a second Connect after an offline check keeps the shared token and syncs', async () => {
    const server = driveServer();
    const draft = rec('d1', 'text kept over a fresh connect');
    const s = setup(server, [draft]);
    server.setOffline(true);

    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: DRIVE_UNREACHABLE });
    expect(s.tokens.revoke).not.toHaveBeenCalled();
    expect(s.tokens.token()).toBe('fake-drive-token-1');

    // Redirect mode hands back the same shared token source on every openDrive call.
    server.setOffline(false);
    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'idle', message: null });
    expect(server.files.size).toBe(1);
    expect(s.tokens.revoke).not.toHaveBeenCalled();
    expect(s.tokens.token()).toBe('fake-drive-token-1');
  });

  it('keeps the token when the account check gets a 429, and saving resumes on the next try', async () => {
    vi.useFakeTimers();
    const server = driveServer();
    const s = setup(server, [rec('d1', 'text kept after the refusal')]);
    server.failAbout(429);

    await s.session.connect();
    expect(s.session.snapshot().state).toBe('not_connected');
    expect(s.tokens.revoke).not.toHaveBeenCalled();
    expect(s.tokens.token()).toBe('fake-drive-token-1');

    server.failAbout(null);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);

    expect(s.session.snapshot()).toMatchObject({ state: 'idle', message: null });
    expect(server.files.size).toBe(1);
  });

  it('forgets the token when Google answers 401, so the next check needs a new sign-in', async () => {
    vi.useFakeTimers();
    const server = driveServer();
    const s = setup(server, [rec('d1', 'text kept after the refusal')]);
    server.failAbout(401);

    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: CHECK_FAILED });
    expect(s.tokens.revoke).toHaveBeenCalled();
    expect(s.tokens.token()).toBeNull();

    // L: the refused token has no renewal, so the check is not retried by itself; the advocate connects again.
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(s.openDrive).toHaveBeenCalledTimes(1);
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: CHECK_FAILED });
    expect(s.tokens.revoke).toHaveBeenCalledTimes(1);
  });

  it('forgets a token that belongs to another account, and the token kept from an earlier failed check too', async () => {
    const server = driveServer('a-different-google-account');
    const s = setupEach(server, [rec('d1', 'text kept after the refusal')]);

    // The first check cannot run: its token is kept, not revoked.
    server.setOffline(true);
    await s.session.connect();
    expect(s.sources).toHaveLength(1);
    expect(sourceAt(s.sources, 0).revoke).not.toHaveBeenCalled();
    expect(sourceAt(s.sources, 0).token()).toBe('fake-drive-token-1');

    // The next connect signs in again; its check finds another account.
    server.setOffline(false);
    await s.session.connect();
    expect(s.session.snapshot().message).toMatch(/different (Google )?account/i);
    expect(s.sources).toHaveLength(2);
    expect(sourceAt(s.sources, 0).revoke).toHaveBeenCalled();
    expect(sourceAt(s.sources, 1).revoke).toHaveBeenCalled();
    expect(sourceAt(s.sources, 1).token()).toBeNull();
  });

  it('a replaced source\'s handle is revoked at stop, and so is the new one', async () => {
    const server = driveServer();
    const s = setupEach(server, [rec('d1', 'text kept until the next connect')]);
    server.setOffline(true);
    await s.session.connect();
    expect(sourceAt(s.sources, 0).revoke).not.toHaveBeenCalled();

    server.setOffline(false);
    await s.session.connect();
    expect(s.sources).toHaveLength(2);
    // A fresh connect keeps the earlier handle held instead of revoking it first, because in redirect
    // mode it may reopen the same shared token source (rv-26b M1). stop() revokes every handle.
    expect(sourceAt(s.sources, 0).revoke).not.toHaveBeenCalled();
    expect(sourceAt(s.sources, 0).token()).toBe('fake-drive-token-1');
    expect(s.session.snapshot()).toMatchObject({ state: 'idle', message: null });
    expect(server.files.size).toBe(1);

    s.session.stop();
    expect(sourceAt(s.sources, 0).revoke).toHaveBeenCalledTimes(1);
    expect(sourceAt(s.sources, 1).revoke).toHaveBeenCalledTimes(1);
    expect(sourceAt(s.sources, 0).token()).toBeNull();
    expect(sourceAt(s.sources, 1).token()).toBeNull();
  });

  it('M1: revokes every held handle at stop, including one replaced by an automatic retry', async () => {
    vi.useFakeTimers();
    const server = driveServer();
    const s = setupEach(server, [rec('d1', 'text kept over a retry')]);
    server.setOffline(true);
    await s.session.connect();
    expect(s.sources).toHaveLength(1);

    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(s.openDrive).toHaveBeenCalledTimes(2);
    expect(sourceAt(s.sources, 0).revoke).not.toHaveBeenCalled();
    expect(sourceAt(s.sources, 1).revoke).not.toHaveBeenCalled();

    s.session.stop();
    expect(sourceAt(s.sources, 0).revoke).toHaveBeenCalled();
    expect(sourceAt(s.sources, 1).revoke).toHaveBeenCalled();
    expect(sourceAt(s.sources, 0).token()).toBeNull();
    expect(sourceAt(s.sources, 1).token()).toBeNull();
  });

  it('L: stops after one refused token mid-sync instead of retrying without a renewal', async () => {
    vi.useFakeTimers();
    const server = driveServer();
    const s = setupEach(server, [rec('d1', 'text kept after a 401')], async () => {
      throw new DriveAccountError('unauthorized');
    });

    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: CHECK_FAILED });
    expect(sourceAt(s.sources, 0).revoke).toHaveBeenCalled();
    expect(sourceAt(s.sources, 0).token()).toBeNull();

    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(s.openDrive).toHaveBeenCalledTimes(1);
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: CHECK_FAILED });
  });
});
