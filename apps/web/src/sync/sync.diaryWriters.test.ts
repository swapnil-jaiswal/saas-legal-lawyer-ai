// Three devices wrote over the same hearing and two of their files are on Drive at once: no text is lost, whichever
// device syncs, and a second sync makes no more copies. Invented text only.
import { describe, expect, it } from 'vitest';
import { addEntry, changeEntry, readDiary } from '@arzi/core/caseDiary';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import { markDiarySave } from '@arzi/core/diaryWriters';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import type { DraftRecord } from '@arzi/core/types';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const at = (minute: number) => new Date(Date.UTC(2031, 2, 1, 10, minute)).toISOString();
const input = (orderNote: string) => ({ hearingDate: '2031-04-02', orderNote, nextDate: null, courtOrJudge: '', toDo: '' });
const notes = (record: DraftRecord) => readDiary(record.body.diary).map((entry) => entry.orderNote);
const save = (from: DraftRecord, device: string, minute: number, change: (list: DiaryEntry[]) => DiaryEntry[]) =>
  markDiarySave(from, { ...from, meta: bumpVersion(from.meta, device, at(minute)),
    body: { ...from.body, diary: change(readDiary(from.body.diary)) } }, device);
const START: DraftRecord = {
  schemaVersion: 1,
  meta: { id: 'm1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: at(0), updatedAt: at(0), versions: { d0: 1 }, revision: 1, deleted: false },
  body: { kind: 'matter', version: 1, diary: addEntry([], input('First.'), at(0), () => 'e1') },
};
const edit = (device: string, minute: number, text: string) =>
  save(START, device, minute, (list) => changeEntry(list, 'e1', { orderNote: text }, at(minute)));
const RECORDS: Record<string, DraftRecord> = {
  d1: save(edit('d1', 5, 'Text A.'), 'd1', 20, (list) => addEntry(list, input('Added.'), at(20), () => 'e2')),
  d2: edit('d2', 6, 'Text B.'),
  d3: edit('d3', 7, 'Text C.'),
};

describe('three devices over the same hearing', () => {
  it.each([
    ['d1', 'd2', 'd3'], ['d1', 'd3', 'd2'], ['d2', 'd1', 'd3'], ['d2', 'd3', 'd1'], ['d3', 'd1', 'd2'], ['d3', 'd2', 'd1'],
  ])('keeps every text when %s syncs with the files of %s and %s', async (own, first, second) => {
    const store = await openDraftStore(`diary-${own}-${first}`);
    await store.put(RECORDS[own]!);
    const files = new Map<string, DraftRecord>([['f1', RECORDS[first]!], ['f2', RECORDS[second]!]]);
    const listed = (fileId: string, { meta }: DraftRecord): RemoteDraftFile =>
      ({ fileId, draftId: meta.id, revision: meta.revision, updatedAt: meta.updatedAt });
    let made = 0;
    const drive: DriveApi = {
      listRemote: async () => [...files].map(([id, record]) => listed(id, record)),
      download: async (id) => files.get(id) ?? null,
      upload: async (record) => { files.set(`up-${record.meta.id}`, record); return listed(`up-${record.meta.id}`, record); },
      remove: async (id) => { files.delete(id); },
      accountEmail: async () => 'advocate@example.com',
    };
    const run = () => syncDrafts(store, drive, mergeDrafts, () => at(30), () => `copy-${own}-${(made += 1)}`, { deviceId: own });
    await run();
    const all = (await Promise.all((await store.list()).map(({ id }) => store.get(id)))).filter((record) => record !== null);
    const texts = all.flatMap(notes);
    for (const text of ['Text A.', 'Text B.', 'Text C.', 'Added.']) expect(texts).toContain(text);
    expect(notes(all.find((record) => record.meta.id === 'm1')!)).toEqual(['Text C.', 'Added.']);
    await run();
    expect(await store.list()).toHaveLength(all.length);
  });
});
