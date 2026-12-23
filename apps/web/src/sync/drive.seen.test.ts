// A Drive file never changes, so the client downloads each one once (improvement 2): a later run asks Google only for
// files it has not read yet. Made-up names only.
import { describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { openDraftStore } from '../storage/draftStore';
import { createDriveApi } from './drive';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const rec = (id: string, count = 1, text = `words of ${id}`): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id, title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: `2026-12-01T10:0${count}:00.000Z`,
    versions: { devA: count }, revision: count, deleted: false,
  },
  body: { text },
});

/** Google Drive as a list of files, reached through fetch, with every request written down. */
const google = (...records: DraftRecord[]) => {
  const files = new Map<string, DraftRecord>(records.map((record, i) => [`f${i + 1}`, record]));
  const asked: string[] = [];
  const faults = { download: 0 };
  let made = 0;
  const listed = (id: string, record: DraftRecord) => ({ id, appProperties: {
    draftId: record.meta.id, revision: String(record.meta.revision), updatedAt: record.meta.updatedAt } });
  const answer = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    if (url.pathname.endsWith('/about')) return answer({ user: { emailAddress: 'advocate@example.com' } });
    if (init?.method === 'POST') {
      const record = JSON.parse(String(init.body).split('\r\n').filter((line) => line.startsWith('{'))[1]!) as DraftRecord;
      const fileId = `up${(made += 1)}`;
      files.set(fileId, record);
      asked.push(`upload ${record.meta.id}`);
      return answer(listed(fileId, record));
    }
    if (init?.method === 'DELETE') {
      asked.push(`remove ${id}`);
      return files.delete(id) ? answer(null, 204) : answer({}, 404);
    }
    if (url.searchParams.get('alt') === 'media') {
      asked.push(`download ${id}`);
      if (faults.download > 0) {
        faults.download -= 1;
        return answer({}, 500);
      }
      const record = files.get(id);
      return record === undefined ? answer({}, 404) : answer(record);
    }
    return answer({ files: [...files].map(([fileId, record]) => listed(fileId, record)) });
  });
  /** The requests since the last look. */
  const since = () => asked.splice(0);
  return { files, faults, since, fetchImpl: fetchImpl as unknown as typeof fetch };
};
const client = (g: ReturnType<typeof google>, signal?: AbortSignal) => createDriveApi({
  getAccessToken: async () => 'token-1', expectedEmail: 'advocate@example.com', fetchImpl: g.fetchImpl, ...(signal === undefined ? {} : { signal }) });

describe('a Drive file already read', () => {
  it('is not downloaded again, and holds the same record', async () => {
    const g = google(rec('d1'), rec('d2'));
    const drive = client(g);
    expect(await drive.download('f1')).toEqual(rec('d1'));
    expect(await drive.download('f1')).toEqual(rec('d1'));
    expect(await drive.download('f2')).toEqual(rec('d2'));
    expect(g.since()).toEqual(['download f1', 'download f2']);
  });

  it('is asked for again after a failed download, a missing file, or by a new client', async () => {
    const g = google(rec('d1'));
    const drive = client(g);
    g.faults.download = 1;
    await expect(drive.download('f1')).rejects.toThrow();
    expect(await drive.download('f1')).toEqual(rec('d1'));
    expect(await drive.download('gone')).toBeNull();
    expect(await drive.download('gone')).toBeNull();
    await client(g).download('f1');
    expect(g.since()).toEqual(['download f1', 'download f1', 'download gone', 'download gone', 'download f1']);
  });

  it('is forgotten when it is removed here or no longer listed', async () => {
    const g = google(rec('d1'), rec('d2'));
    const drive = client(g);
    await drive.download('f1');
    await drive.download('f2');
    await drive.remove('f1');
    expect(await drive.download('f1')).toBeNull();
    g.files.delete('f2');
    await drive.listRemote();
    expect(await drive.download('f2')).toBeNull();
  });

  it('is not handed out once the session has ended', async () => {
    const stop = new AbortController();
    const g = google(rec('d1'));
    const drive = client(g, stop.signal);
    await drive.download('f1');
    stop.abort();
    await expect(drive.download('f1')).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('is remembered as it was sent when this client uploaded it, whatever happens to the record afterwards', async () => {
    const g = google();
    const drive = client(g);
    const mine = rec('d1');
    const { fileId } = await drive.upload(mine);
    mine.body.text = 'changed later';
    expect(await drive.download(fileId)).toEqual(rec('d1'));
    expect(g.since()).toEqual(['upload d1']);
  });
});

describe('a second run of the sync', () => {
  it('downloads nothing it has read, and only the new file of another device', async () => {
    const store = await openDraftStore(`seen-${Date.now()}-${keys++}`);
    const g = google(rec('d1'), rec('d2'), rec('d3'));
    const drive = client(g);
    const run = () => syncDrafts(store, drive, mergeDrafts, () => NOW, () => `copy-${(keys += 1)}`, { deviceId: 'devA' });
    await run();
    expect(g.since()).toEqual(['download f1', 'download f2', 'download f3']);
    await run();
    expect(g.since()).toEqual([]);

    // One draft is edited here: only that draft travels, and its old file goes.
    await store.replaceIf('d2', { devA: 1 }, rec('d2', 2, 'edited here'));
    await run();
    expect(g.since()).toEqual(['upload d2', 'remove f2']);
    await run();
    expect(g.since()).toEqual([]);

    // Another device saves d3: only its new file is read.
    g.files.delete('f3');
    g.files.set('g3', { ...rec('d3', 2, 'edited elsewhere'), meta: { ...rec('d3', 2).meta, versions: { devA: 1, devB: 1 } } });
    await run();
    expect(g.since()).toEqual(['download g3']);
    expect((await store.get('d3'))?.body.text).toBe('edited elsewhere');
    expect([...g.files.values()].map((record) => record.body.text).sort()).toEqual(['edited elsewhere', 'edited here', 'words of d1']);
  });

  it('keeps both texts when two devices edit the same draft between runs', async () => {
    const store = await openDraftStore(`seen-${Date.now()}-${keys++}`);
    const g = google(rec('d1'));
    const drive = client(g);
    const run = () => syncDrafts(store, drive, mergeDrafts, () => NOW, () => `copy-${(keys += 1)}`, { deviceId: 'devA' });
    await run();
    await store.replaceIf('d1', { devA: 1 }, rec('d1', 2, 'edited here'));
    g.files.delete('f1');
    g.files.set('g1', { ...rec('d1', 2, 'edited elsewhere'), meta: { ...rec('d1', 2).meta, versions: { devA: 1, devB: 1 } } });
    const report = await run();
    expect(report.conflictCopies).toHaveLength(1);
    const texts = ['edited elsewhere', 'edited here'];
    expect((await store.all()).map((record) => record.body.text).sort()).toEqual(texts);
    expect([...g.files.values()].map((record) => record.body.text).sort()).toEqual(texts);
    g.since();
    await run();
    expect(g.since()).toEqual([]);
  });
});
