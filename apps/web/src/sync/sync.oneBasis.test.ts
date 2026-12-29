// A Drive copy whose only string is oneBasis holds no typed words: it never stands in for a damaged record here.
// Real store, made-up words only.
import { openDB } from 'idb';
import { describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { UnreadableDraftError, type DriveApi, type RemoteDraftFile } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const draft = (id: string, over: Record<string, unknown> = {}, body: Record<string, unknown>) => ({
  schemaVersion: 1,
  meta: {
    id, title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { devA: 1 }, revision: 1, deleted: false, ...over,
  },
  body,
}) as unknown as DraftRecord;

describe.skip('a Drive copy whose only string is oneBasis', () => {
  // Passes once l1/n-small-live (sync.ts uses the shared app-field list) is joined.
  it('is not typed words, cannot stand in, and the unreadable record here stays in place', async () => {
    const key = `oneBasis-sync-${Date.now()}-${keys++}`;
    const store = await openDraftStore(key);
    const local = {
      schemaVersion: 2,
      meta: {
        id: 'd1', title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
        orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z', versions: { devA: 1 }, revision: 1, deleted: false,
      },
      body: { kind: 'matter', version: 1, bareFacts: 'Invented words that may be newest.' },
    };
    const db = await openDB(`arzi-${key}`, 1);
    await db.put('drafts', local as unknown as DraftRecord, 'd1');
    await expect(store.get('d1')).rejects.toThrow(UnreadableDraftError);
    expect(await store.unreadable?.()).toEqual([
      { key: 'd1', title: 'Invented petition', updatedAt: '2026-12-01T10:00:00.000Z', record: local },
    ]);
    const copy = draft('d1', {}, { kind: 'matter', version: 1, oneBasis: 'records' });
    const files = new Map<string, DraftRecord>([['f1', copy]]);
    const drive = {
      listRemote: vi.fn(async (): Promise<RemoteDraftFile[]> => [...files].map(([fileId, record]) =>
        ({ fileId, draftId: record.meta.id, revision: record.meta.revision, updatedAt: record.meta.updatedAt }))),
      download: vi.fn(async (fileId: string) => files.get(fileId) ?? null),
      upload: vi.fn(async (record: DraftRecord): Promise<RemoteDraftFile> =>
        ({ fileId: 'up', draftId: record.meta.id, revision: record.meta.revision, updatedAt: record.meta.updatedAt })),
      remove: vi.fn(async () => undefined),
      accountEmail: vi.fn(async () => 'advocate@example.com'),
    } satisfies DriveApi;
    const sync = () => syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1', { deviceId: 'devB' });

    await expect(sync()).rejects.toThrow('1 skipped draft(s): d1');
    expect(await db.get('drafts', 'd1')).toEqual(local);
    expect(await db.get('drafts', 'unreadable:d1')).toBeUndefined();
    expect(await store.unreadable?.()).toEqual([
      { key: 'd1', title: 'Invented petition', updatedAt: '2026-12-01T10:00:00.000Z', record: local },
    ]);
    expect(await store.all()).toEqual([]);
    expect([...files.values()]).toEqual([copy]);
    expect(drive.upload).not.toHaveBeenCalled();
    expect(drive.remove).not.toHaveBeenCalled();
  });
});
