// Drive client and syncDrafts over one fake Google Drive served by a fake fetch: Hindi text round trip, a very
// large draft, every HTTP refusal Drive can answer with, a file removed in Drive between the listing and the
// download, and the draft list after a rename. Only the network and the clock are fakes.
import { describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import { DriveAccountError, type DraftStore, type DriveApi } from '../contract';
import { createDriveApi } from './drive';
import { syncDrafts } from './sync';

const EXPECTED = 'advocate@example.com';
const T0 = '2026-12-01T10:00:00.000Z';
const T1 = '2026-12-02T10:00:00.000Z';

type Op = 'about' | 'list' | 'download' | 'upload' | 'remove';

const rec = (id: string, versions: Record<string, number>, text: string, title = 'Invented draft'): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title,
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: T0,
    updatedAt: T0,
    versions,
    revision: Object.values(versions).reduce((a, b) => a + b, 0),
    deleted: false,
  },
  body: { text },
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A fake Drive served over a fake fetch: the about check, list, upload (multipart), download and delete. */
const driveServer = () => {
  const files = new Map<string, DraftRecord>();
  const calls: { op: Op; url: string; body: string }[] = [];
  let seq = 0;
  let fault: { op: Op; status: number; left: number } | null = null;
  let offline = false;

  const opOf = (url: URL, method: string): Op => {
    if (url.pathname.includes('/drive/v3/about')) return 'about';
    if (url.pathname.includes('/upload/drive/v3/files')) return 'upload';
    if (method === 'DELETE') return 'remove';
    if (url.searchParams.get('alt') === 'media') return 'download';
    return 'list';
  };

  const resourceOf = (fileId: string, record: DraftRecord) => ({
    id: fileId,
    name: `draft-${record.meta.id}.json`,
    appProperties: {
      draftId: record.meta.id,
      revision: String(record.meta.revision),
      updatedAt: record.meta.updatedAt,
    },
  });

  const recordOfMultipart = (contentType: string, body: string): DraftRecord => {
    const boundary = /boundary=(.+)$/.exec(contentType)?.[1];
    if (!boundary) throw new Error('no multipart boundary');
    const parts = body.split(`--${boundary}`);
    const recordPart = parts[2] ?? '';
    return JSON.parse(recordPart.slice(recordPart.indexOf('{'), recordPart.lastIndexOf('}') + 1)) as DraftRecord;
  };

  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (offline) throw new TypeError('invented network down');
    const url = new URL(String(input));
    const method = (init?.method ?? 'GET').toUpperCase();
    const op = opOf(url, method);
    const body = typeof init?.body === 'string' ? init.body : '';
    calls.push({ op, url: url.toString(), body });

    if (fault !== null && fault.op === op && fault.left > 0) {
      fault.left -= 1;
      return json({ error: { message: 'invented refusal' } }, fault.status);
    }

    if (op === 'about') return json({ user: { emailAddress: EXPECTED } });

    if (op === 'list') {
      const listed: ReturnType<typeof resourceOf>[] = [];
      for (const [fileId, record] of files) {
        listed.push(resourceOf(fileId, record));
      }
      return json({ files: listed });
    }

    if (op === 'upload') {
      const record = recordOfMultipart(String((init?.headers as Record<string, string> | undefined)?.['Content-Type'] ?? ''), body);
      seq += 1;
      const fileId = `file-${String(seq).padStart(4, '0')}`;
      files.set(fileId, record);
      return json(resourceOf(fileId, record));
    }

    const fileId = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    if (op === 'download') {
      const record = files.get(fileId);
      if (record === undefined) return json({ error: { message: 'file not found' } }, 404);
      return json(record);
    }
    // remove
    if (!files.has(fileId)) return json({ error: { message: 'file not found' } }, 404);
    files.delete(fileId);
    return new Response(null, { status: 204 });
  });

  return {
    fetchImpl,
    files,
    calls,
    fail: (op: Op, status: number, left = 1) => {
      fault = { op, status, left };
    },
    clearFault: () => {
      fault = null;
    },
    setOffline: (value: boolean) => {
      offline = value;
    },
    workCalls: () => calls.filter((c) => c.op !== 'about'),
  };
};

const apiOf = (server: ReturnType<typeof driveServer>): DriveApi =>
  createDriveApi({
    getAccessToken: async () => 'token-one',
    expectedEmail: EXPECTED,
    fetchImpl: server.fetchImpl as unknown as typeof fetch,
  });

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

const syncOf = (store: DraftStore, drive: DriveApi) =>
  syncDrafts(store, drive, mergeDrafts, () => T1, () => 'copy-1', { deviceId: 'devA' });

// Devanagari written in NFC: a matra and a nukta in composed form where the standard composes them.
const HINDI_TITLE = 'याचिका — किराये की दुकान';
const HINDI_TEXT =
  'सेवा में, माननीय अध्यक्ष महोदय, उत्तर प्रदेश राज्य उपभोक्ता विवाद प्रतितोष आयोग, लखनऊ। ' +
  'निवेदक किरायेदार है और प्रतिवादी मकान मालिक। दिनांक ०१/१२/२०२६ को नोटिस दिया गया। ' +
  'क्षतिपूर्ति ₹ ५०,००० (पचास हज़ार रुपये) की माँग की जाती है।';

describe('Drive round trip of drafts (fake fetch)', () => {
  it('keeps Hindi text unchanged in NFC through upload and download', async () => {
    const server = driveServer();
    const api = apiOf(server);
    const draft = rec('d1', { devA: 1 }, HINDI_TEXT, HINDI_TITLE);
    expect(draft.meta.title.normalize('NFC')).toBe(draft.meta.title);
    expect(HINDI_TEXT.normalize('NFC')).toBe(HINDI_TEXT);

    const uploaded = await api.upload(draft);
    const downloaded = await api.download(uploaded.fileId);

    expect(downloaded).toEqual(draft);
    expect(downloaded?.meta.title).toBe(HINDI_TITLE);
    expect(downloaded?.meta.title.normalize('NFC')).toBe(HINDI_TITLE);
    expect((downloaded?.body as { text: string }).text).toBe(HINDI_TEXT);
    expect((downloaded?.body as { text: string }).text.normalize('NFC')).toBe(HINDI_TEXT);
    // The bytes on Drive hold the composed text, never a decomposed form.
    expect(server.files.get(uploaded.fileId)?.meta.title).toBe(HINDI_TITLE);
  });

  it('keeps a Hindi record unchanged through a sync from one device to another', async () => {
    const server = driveServer();
    const a = fakeStore([rec('d1', { devA: 1 }, HINDI_TEXT, HINDI_TITLE)]);
    const b = fakeStore([]);
    await syncOf(a.store, apiOf(server));
    await syncOf(b.store, apiOf(server));

    const got = await b.store.get('d1');
    expect(got?.meta.title).toBe(HINDI_TITLE);
    expect((got?.body as { text: string }).text).toBe(HINDI_TEXT);
    expect((got?.body as { text: string }).text.normalize('NFC')).toBe(HINDI_TEXT);
  });

  it('round-trips a very large draft without cutting or changing it', async () => {
    const server = driveServer();
    const api = apiOf(server);
    const line = 'धारा १३८ के अधीन नोटिस की प्रति संलग्न है। ';
    const largeText = line.repeat(40_000); // about 1.8 MB of UTF-8
    expect(largeText.length).toBeGreaterThan(1_000_000);
    const draft = rec('big', { devA: 1 }, largeText, 'बड़ी याचिका');

    const uploaded = await api.upload(draft);
    const downloaded = await api.download(uploaded.fileId);

    expect(downloaded).not.toBeNull();
    expect((downloaded?.body as { text: string }).text.length).toBe(largeText.length);
    expect((downloaded?.body as { text: string }).text).toBe(largeText);

    const a = fakeStore([draft]);
    const b = fakeStore([]);
    await syncOf(a.store, apiOf(server));
    await syncOf(b.store, apiOf(server));
    expect((await b.store.get('big'))?.body).toEqual(draft.body);
    expect(server.files.size).toBe(1);
  });

  it.each([403, 429, 500, 503])(
    'a %i on upload fails once with the status in the message, leaves the draft and Drive files intact, and the next sync succeeds',
    async (status) => {
      const server = driveServer();
      const base = rec('d1', { devA: 1 }, 'saved text');
      server.files.set('seed-0001', base);
      const local = rec('d1', { devA: 2 }, 'text typed after the last sync');
      const a = fakeStore([local]);

      server.fail('upload', status);
      const error = await syncOf(a.store, apiOf(server)).then(
        () => null,
        (reason: unknown) => reason,
      );
      expect(error).toBeInstanceOf(Error);
      expect(String(error)).toContain(`HTTP ${status}`);
      // One upload attempt only: the client does not retry the same request by itself.
      expect(server.workCalls().filter((c) => c.op === 'upload')).toHaveLength(1);
      // Nothing lost: the local text stays and the earlier Drive file is not removed after a failed upload.
      expect((await a.store.get('d1'))?.body).toEqual(local.body);
      expect(server.files.get('seed-0001')?.body).toEqual(base.body);

      server.clearFault();
      const report = await syncOf(a.store, apiOf(server));
      expect(report.uploaded).toBe(1);
      const stored = [...server.files.values()];
      expect(stored).toHaveLength(1);
      expect(stored[0]?.body).toEqual(local.body);
    },
  );

  it('a 401 on upload rejects with DriveAccountError, leaves the draft and Drive files intact, and the next sync succeeds', async () => {
    const server = driveServer();
    const base = rec('d1', { devA: 1 }, 'saved text');
    server.files.set('seed-0001', base);
    const local = rec('d1', { devA: 2 }, 'text typed after the last sync');
    const a = fakeStore([local]);

    server.fail('upload', 401);
    const error = await syncOf(a.store, apiOf(server)).then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(DriveAccountError);
    expect(server.workCalls().filter((c) => c.op === 'upload')).toHaveLength(1);
    expect((await a.store.get('d1'))?.body).toEqual(local.body);
    expect(server.files.get('seed-0001')?.body).toEqual(base.body);

    server.clearFault();
    const report = await syncOf(a.store, apiOf(server));
    expect(report.uploaded).toBe(1);
    expect([...server.files.values()].map((r) => r.body)).toContainEqual(local.body);
  });

  it.each([403, 429, 500, 503])('a %i on the listing rejects with the status and keeps the local draft', async (status) => {
    const server = driveServer();
    const a = fakeStore([rec('d1', { devA: 1 }, 'kept text')]);
    server.fail('list', status);

    const error = await syncOf(a.store, apiOf(server)).then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(String(error)).toContain(`HTTP ${status}`);
    expect(server.workCalls().filter((c) => c.op === 'list')).toHaveLength(1);
    expect((await a.store.get('d1'))?.body).toEqual({ text: 'kept text' });
  });

  it('a 401 on the listing rejects with DriveAccountError and keeps the local draft', async () => {
    const server = driveServer();
    const a = fakeStore([rec('d1', { devA: 1 }, 'kept text')]);
    server.fail('list', 401);

    const error = await syncOf(a.store, apiOf(server)).then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(DriveAccountError);
    expect(server.workCalls().filter((c) => c.op === 'list')).toHaveLength(1);
    expect((await a.store.get('d1'))?.body).toEqual({ text: 'kept text' });
  });

  it('a 401 on the account check refuses every request with no Drive call sent', async () => {
    const server = driveServer();
    server.fail('about', 401, 99);
    const api = apiOf(server);
    // BUG 26: a 401 is the token refused (reason 'unauthorized'), not a check that could not run.
    await expect(api.listRemote()).rejects.toThrow(/Drive refused the access token/);
    await expect(api.upload(rec('d1', { devA: 1 }, 'x'))).rejects.toThrow(/Drive refused the access token/);
    expect(server.workCalls()).toEqual([]);
  });

  it('a file removed in Drive after the listing is skipped: the local draft is kept and uploaded again', async () => {
    const server = driveServer();
    const base = rec('d1', { devA: 1 }, 'text from another device');
    server.files.set('seed-0001', base);
    // The listing answers before the file vanishes; the download that follows finds it gone (404).
    const inner = server.fetchImpl.getMockImplementation();
    if (!inner) throw new Error('no fetch');
    let removed = false;
    server.fetchImpl.mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      if (!removed && url.searchParams.get('alt') === 'media') {
        removed = true;
        server.files.delete('seed-0001');
      }
      return inner(input, init);
    });

    const local = rec('d1', { devA: 2 }, 'text typed on this device');
    const a = fakeStore([local]);
    const report = await syncOf(a.store, apiOf(server));

    expect(report).toEqual({ uploaded: 1, downloaded: 0, conflictCopies: [] });
    expect((await a.store.get('d1'))?.body).toEqual(local.body);
    expect([...server.files.values()].map((r) => r.body)).toEqual([local.body]);
  });

  it('a remove that meets a file already deleted in Drive counts as done', async () => {
    const server = driveServer();
    const api = apiOf(server);
    await expect(api.remove('file-gone')).resolves.toBeUndefined();
  });

  it.each<[string, unknown]>([
    ['null', null],
    ['a string', 'invented words'],
    ['a number', 7],
    ['a list', ['invented words']],
  ])('a Drive copy whose body is %s fails only its draft, keeps its good local copy and lets the others sync', async (_name, body) => {
    const server = driveServer();
    const localD1 = rec('d1', { devA: 2 }, 'text typed on this device');
    const localD2 = rec('d2', { devA: 1 }, 'good words on this device');
    const untouched = rec('d3', { devA: 1 }, 'untouched text');
    server.files.set('seed-0001', rec('d1', { devA: 1 }, 'text from another device'));
    server.files.set('seed-0002', { ...rec('d2', { devA: 2 }, 'damaged words'), body } as unknown as DraftRecord);
    server.files.set('seed-0003', untouched);
    const a = fakeStore([localD1, localD2, untouched]);

    const error = await syncOf(a.store, apiOf(server)).then(() => null, (reason: unknown) => reason);

    expect(String(error)).toContain('d2');
    expect(String(error)).toContain('does not hold a draft record');
    expect((await a.store.get('d2'))?.body).toEqual(localD2.body);
    expect(server.files.get('seed-0002')).toMatchObject({ body });
    // The other two drafts synced in the same run: d1's edit was uploaded, d3 was left as it was.
    expect([...server.files.values()].filter((record) => record.meta.id === 'd1').map((record) => record.body))
      .toEqual([localD1.body]);
    expect(server.files.get('seed-0003')).toEqual(untouched);
  });

  it('accepts a Drive copy with no body at all, including a deleted-draft marker', async () => {
    const server = driveServer();
    const { body: _dropped, ...older } = rec('d1', { devA: 1 }, 'invented words');
    const deletedBase = rec('d2', { devA: 1, devB: 1 }, 'invented words');
    const { body: _droppedToo, ...deleted } = deletedBase;
    server.files.set('seed-0001', older as unknown as DraftRecord);
    server.files.set('seed-0002', {
      ...deleted,
      meta: { ...deletedBase.meta, deleted: true },
    } as unknown as DraftRecord);
    const a = fakeStore([rec('d2', { devA: 1 }, 'good words on this device')]);

    await syncOf(a.store, apiOf(server));

    expect((await a.store.get('d1'))?.body).toEqual({});
    expect((await a.store.get('d2'))?.meta.deleted).toBe(true);
  });

  it('shows the new title in the draft list after a rename, and Drive goes on holding one file', async () => {
    const server = driveServer();
    const oldTitle = 'पुराना शीर्षक';
    const newTitle = 'नया शीर्षक — संशोधित';
    const a = fakeStore([rec('d1', { devA: 1 }, 'body kept through the rename', oldTitle)]);
    await syncOf(a.store, apiOf(server));
    expect(server.files.size).toBe(1);
    expect((await a.store.list())[0]?.title).toBe(oldTitle);

    const before = await a.store.get('d1');
    if (before === null) throw new Error('missing draft');
    const renamed: DraftRecord = {
      ...before,
      meta: bumpVersion({ ...before.meta, title: newTitle, updatedAt: T1 }, 'devA', T1),
    };
    await expect(a.store.replaceIf('d1', { ...before.meta.versions }, renamed)).resolves.toBe(true);
    expect((await a.store.list())[0]?.title).toBe(newTitle);

    const report = await syncOf(a.store, apiOf(server));
    expect(report.uploaded).toBe(1);
    const remote = await apiOf(server).listRemote();
    expect(remote).toHaveLength(1);
    expect(remote[0]).toMatchObject({ draftId: 'd1', revision: renamed.meta.revision });

    // A second device reads the list and sees the new title, with the body unchanged.
    const b = fakeStore([]);
    await syncOf(b.store, apiOf(server));
    const listed = await b.store.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.title).toBe(newTitle);
    expect((await b.store.get('d1'))?.body).toEqual({ text: 'body kept through the rename' });
  });
});
