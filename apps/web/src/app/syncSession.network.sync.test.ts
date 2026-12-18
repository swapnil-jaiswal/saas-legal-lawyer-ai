// syncSession over the real syncDrafts and the real Drive client, with a fake Google Drive behind a fake fetch:
// offline then online, a 401, and 403/429/5xx. Nothing here calls Google; nothing is invented but the test data.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftStore, DriveApi, SyncSnapshot } from '../contract';
import { createDriveApi } from '../sync/drive';
import { syncDrafts } from '../sync/sync';
import { createSyncSession } from './syncSession';

const EXPECTED = 'advocate@example.com';
const T0 = '2026-12-01T10:00:00.000Z';
const T1 = '2026-12-02T10:00:00.000Z';
const PLAIN_FAILURE = 'Sync failed. Your drafts are safe on this device.';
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

/** A small fake Drive: about, list, upload, download, delete; can be offline or refuse one operation. */
const driveServer = () => {
  const files = new Map<string, DraftRecord>();
  let seq = 0;
  let offline = false;
  let fault: { op: 'about' | 'list' | 'upload'; status: number } | null = null;
  const uploadAttempts: number[] = [];

  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (offline) throw new TypeError('invented network down');
    const url = new URL(String(input));
    const method = (init?.method ?? 'GET').toUpperCase();
    const op: 'about' | 'list' | 'upload' | 'download' | 'remove' = url.pathname.includes('/drive/v3/about')
      ? 'about'
      : url.pathname.includes('/upload/drive/v3/files')
        ? 'upload'
        : method === 'DELETE'
          ? 'remove'
          : url.searchParams.get('alt') === 'media'
            ? 'download'
            : 'list';
    if (fault !== null && fault.op === op) {
      if (op === 'upload') uploadAttempts.push(fault.status);
      return json({ error: { message: 'invented refusal' } }, fault.status);
    }
    if (op === 'about') return json({ user: { emailAddress: EXPECTED } });
    const resource = (id: string, r: DraftRecord) => ({
      id,
      name: `draft-${r.meta.id}.json`,
      appProperties: { draftId: r.meta.id, revision: String(r.meta.revision), updatedAt: r.meta.updatedAt },
    });
    if (op === 'list') return json({ files: [...files].map(([id, r]) => resource(id, r)) });
    if (op === 'upload') {
      if (op === 'upload') uploadAttempts.push(200);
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
    if (op === 'download') {
      if (stored === undefined) return json({ error: { message: 'not found' } }, 404);
      return json(stored);
    }
    if (stored === undefined) return json({ error: { message: 'not found' } }, 404);
    files.delete(id);
    return new Response(null, { status: 204 });
  });

  return {
    fetchImpl: fetchImpl as unknown as typeof fetch,
    files,
    uploadAttempts,
    fail: (op: 'about' | 'list' | 'upload', status: number | null) => {
      fault = status === null ? null : { op, status };
    },
    setOffline: (value: boolean) => {
      offline = value;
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
      if (rows.has(r.meta.id)) throw new Error('already exists');
      rows.set(r.meta.id, r);
    }),
    replaceIf: vi.fn(async (id, expected, next) => {
      const cur = rows.get(id) ?? null;
      const ok = expected === null ? cur === null : cur !== null && same(cur.meta.versions, expected);
      if (ok) rows.set(id, next);
      return ok;
    }),
    remove: vi.fn(async () => true),
    all: vi.fn(async () => [...rows.values()]),
  };
  return { store, rows };
};

const created: { stop(): void }[] = [];
afterEach(() => {
  for (const s of created.splice(0)) s.stop();
  vi.useRealTimers();
});

const setup = (server: ReturnType<typeof driveServer>, initial: DraftRecord[]) => {
  const local = fakeStore(initial);
  const revoke = vi.fn();
  const states: SyncSnapshot[] = [];
  const onSynced = vi.fn();
  const session = createSyncSession({
    store: local.store,
    email: EXPECTED,
    openDrive: () => ({
      drive: createDriveApi({
        getAccessToken: async () => 'token-one',
        expectedEmail: EXPECTED,
        fetchImpl: server.fetchImpl,
      }) as DriveApi,
      revoke,
    }),
    syncDrafts,
    merge: mergeDrafts,
    now: () => T1,
    newId: () => 'copy-1',
    deviceId: 'devA',
    onChange: (s) => states.push(s),
    onSynced,
  }) as ReturnType<typeof createSyncSession> & { noteLocalChange(): void };
  created.push(session);
  return { local, revoke, states, onSynced, session };
};

describe('syncSession offline, then online', () => {
  it('waits while the first account check cannot answer, then connects and syncs when the connection returns', async () => {
    vi.useFakeTimers();
    const server = driveServer();
    const draft = rec('d1', 'text typed while offline');
    const s = setup(server, [draft]);
    server.setOffline(true);

    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: DRIVE_UNREACHABLE });
    expect(server.files.size).toBe(0);
    // Nothing lost: the draft is still in the local store.
    expect((await s.local.store.get('d1'))?.body).toEqual(draft.body);
    s.revoke.mockClear();

    server.setOffline(false);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);

    expect(s.session.snapshot()).toMatchObject({ state: 'idle', message: null });
    expect(server.files.size).toBe(1);
    expect((await s.local.store.get('d1'))?.body).toEqual(draft.body);
    expect(s.states.some((state) => state.state === 'syncing')).toBe(true);
  });

  it('retries a failed run as soon as the connection returns, and nothing typed meanwhile is lost', async () => {
    vi.useFakeTimers();
    const server = driveServer();
    const s = setup(server, [rec('d1', 'first text')]);
    await s.session.connect();
    expect(s.session.snapshot().state).toBe('idle');
    expect(server.files.size).toBe(1);

    const before = await s.local.store.get('d1');
    if (before === null) throw new Error('missing draft');
    const typed: DraftRecord = {
      ...before,
      meta: { ...before.meta, versions: { devA: 2 }, revision: 2, updatedAt: T1 },
      body: { text: 'second text typed just before the signal dropped' },
    };
    await s.local.store.replaceIf('d1', { devA: 1 }, typed);

    server.setOffline(true);
    s.session.noteLocalChange();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.session.snapshot()).toMatchObject({ state: 'error', message: PLAIN_FAILURE, pending: true });
    expect((await s.local.store.get('d1'))?.body).toEqual(typed.body);

    server.setOffline(false);
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);

    expect(s.session.snapshot()).toMatchObject({ state: 'idle', message: null, pending: false });
    expect([...server.files.values()].map((r) => r.body)).toEqual([typed.body]);
  });
});

describe('syncSession and HTTP refusals from Drive', () => {
  it('a 401 on the account check asks to connect (sign in) again, revokes the token and loses nothing', async () => {
    const server = driveServer();
    const draft = rec('d1', 'text kept');
    const s = setup(server, [draft]);
    server.fail('about', 401);

    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: CHECK_FAILED });
    expect(s.revoke).toHaveBeenCalled();
    expect(server.files.size).toBe(0);
    expect((await s.local.store.get('d1'))?.body).toEqual(draft.body);
  });

  it('a 401 on a draft call is a failed account check: revokes the token, asks to connect again and stops retrying', async () => {
    vi.useFakeTimers();
    const server = driveServer();
    const draft = rec('d1', 'text kept after 401');
    const s = setup(server, [draft]);
    server.fail('upload', 401);

    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'not_connected', message: CHECK_FAILED });
    expect(s.session.snapshot().message).not.toContain('401');
    expect(s.revoke).toHaveBeenCalled();
    expect((await s.local.store.get('d1'))?.body).toEqual(draft.body);
    expect(server.uploadAttempts).toEqual([401]);

    // No sync-level retry with the dead token on the 1 minute timer.
    await vi.advanceTimersByTimeAsync(59_999);
    expect(server.uploadAttempts).toEqual([401]);
  });

  it.each([403, 429, 500, 503])(
    'a %i on upload gives a plain message, retries at 1, 2 and then every 5 minutes only, and recovers',
    async (status) => {
      vi.useFakeTimers();
      const server = driveServer();
      const draft = rec('d1', `text kept after ${status}`);
      const s = setup(server, [draft]);
      server.fail('upload', status);

      await s.session.connect();
      expect(s.session.snapshot()).toMatchObject({ state: 'error', message: PLAIN_FAILURE, pending: false });
      // The plain message carries neither the status code nor Drive's words.
      expect(s.session.snapshot().message).not.toMatch(/HTTP|Drive|invented refusal|[0-9]{3}/);
      expect((await s.local.store.get('d1'))?.body).toEqual(draft.body);
      expect(server.uploadAttempts).toHaveLength(1);

      // One attempt per run, and the wait is capped at 5 minutes (never grows without limit).
      await vi.advanceTimersByTimeAsync(59_999);
      expect(server.uploadAttempts).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(server.uploadAttempts).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(119_999);
      expect(server.uploadAttempts).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(server.uploadAttempts).toHaveLength(3);
      await vi.advanceTimersByTimeAsync(299_999);
      expect(server.uploadAttempts).toHaveLength(3);
      await vi.advanceTimersByTimeAsync(1);
      expect(server.uploadAttempts).toHaveLength(4);
      await vi.advanceTimersByTimeAsync(300_000);
      expect(server.uploadAttempts).toHaveLength(5);

      server.fail('upload', null);
      await vi.advanceTimersByTimeAsync(300_000);
      expect(s.session.snapshot()).toMatchObject({ state: 'idle', message: null });
      expect(server.uploadAttempts).toHaveLength(6);
      expect(server.files.size).toBe(1);
      expect((await s.local.store.get('d1'))?.body).toEqual(draft.body);
    },
  );

  it('a 429 on the listing is the same plain failure, and Try again (syncNow) succeeds once Drive answers', async () => {
    const server = driveServer();
    const draft = rec('d1', 'text kept while listing is refused');
    const s = setup(server, [draft]);
    server.fail('list', 429);

    await s.session.connect();
    expect(s.session.snapshot()).toMatchObject({ state: 'error', message: PLAIN_FAILURE });
    expect((await s.local.store.get('d1'))?.body).toEqual(draft.body);

    server.fail('list', null);
    await s.session.syncNow();
    expect(s.session.snapshot()).toMatchObject({ state: 'idle', message: null });
    expect(server.files.size).toBe(1);
  });
});
