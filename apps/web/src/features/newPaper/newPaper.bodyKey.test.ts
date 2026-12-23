// F1-9c: an extra top-level key in a draft body (caseLink, a matter record the app does not name) survives backup,
// restore, two-device sync and a save made by an older build that knows nothing of the key; the source record stays
// byte-identical when a new paper is made from it. Invented data only.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeviceId, DraftMeta, DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { mergeDrafts } from '@arzi/core/drafts';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import { buildPaperFromCase } from '@arzi/core/newPaper';
import type { CarryChoice, PaperForm } from '../../contractNewPaper';
import type { DraftStore, DriveApi, RemoteDraftFile } from '../../contract';
import { startPaper } from '../../app/startPaper';
import { restoreBackup } from '../../app/restoreBackup';
import { bodyOf, readMatter } from '../../app/matterBody';
import { useMatterAutosave } from '../../app/useMatterAutosave';
import { DEVICE, NOW, fakeStore } from '../../app/appFakes';
import { syncDrafts } from '../../sync/sync';

const AT = '2031-03-01T10:00:00.000Z';
// Passwords are assembled at runtime (fixture rule).
const PASSWORD = 'correct ' + 'horse 1';
const SOURCE_ID = 'case-src-1';
const DRAFT_ID = 'paper-new-1';
const DEVICE_B = 'device-test-2' as DeviceId;

const LINK = { root: 'c-1', sourceDraftId: 'd-1' };

const BODY: MatterBodyV1 = {
  ...emptyMatter(),
  parties: [
    { id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'Shopkeeper' },
    { id: 'b', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  bareFacts: 'The shop of Zorvan Quillfeather stands beside the invented market.',
  caseDetails: { court: 'Invented High Court', bench: 'Bench Two', caseNumber: 'Writ C 17 of 2031',
    advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031' },
};

// The coming contract's key, set with a cast: the types do not name caseLink yet.
const linkedBody = (): Record<string, unknown> =>
  ({ ...structuredClone(BODY), caseLink: { ...LINK } } as unknown as Record<string, unknown>);

const baseMeta = (id: string, title: string): DraftMeta => ({
  id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'A4',
  createdAt: AT, updatedAt: AT, versions: { [DEVICE]: 1 }, revision: 1, deleted: false,
});

const draftRecord = (id: string, title: string, body: Record<string, unknown>): DraftRecord => ({
  schemaVersion: 1,
  meta: baseMeta(id, title),
  body,
});

const linkedRecord = (): DraftRecord => draftRecord(DRAFT_ID, 'Invented follow-up paper', linkedBody());

const linkOfBody = (body: Record<string, unknown>): unknown => body.caseLink;

const backupPayload = async (store: DraftStore): Promise<DraftRecord[]> => {
  const payload = { schemaVersion: 1 as const, exportedAt: NOW, drafts: await store.all() };
  const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 });
  const opened = await decryptBackup(file, PASSWORD);
  return opened.drafts;
};

const restoreInto = async (drafts: DraftRecord[], store: DraftStore) =>
  restoreBackup(drafts, {
    store, merge: mergeDrafts, now: () => NOW, newId: () => 'copy-1', isCurrent: () => true, deviceId: DEVICE,
  });

const remoteOf = (r: DraftRecord, fileId: string): RemoteDraftFile => ({
  fileId, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt,
});

// Files never change: upload creates a new one with its own id, remove deletes one, as in sync.test.ts.
const fakeDrive = (initial: { file: RemoteDraftFile; record: DraftRecord }[]) => {
  const files = initial;
  let nextFile = 0;
  const drive = {
    listRemote: vi.fn(async () => files.map((x) => x.file)),
    download: vi.fn(async (fileId: string): Promise<DraftRecord | null> => {
      const hit = files.find((x) => x.file.fileId === fileId);
      if (!hit) throw new Error('no such file');
      return hit.record;
    }),
    upload: vi.fn(async (r: DraftRecord) => {
      nextFile += 1;
      const file = remoteOf(r, `f-up-${nextFile}`);
      files.push({ file, record: r });
      return file;
    }),
    remove: vi.fn(async (fileId: string) => {
      const index = files.findIndex((x) => x.file.fileId === fileId);
      if (index >= 0) files.splice(index, 1);
    }),
    accountEmail: vi.fn(async () => 'advocate@example.com'),
  } satisfies DriveApi;
  return { drive, files };
};

const FORM: PaperForm = { title: 'Invented follow-up paper', paperSize: 'A4' };
const CHOICE: CarryChoice = {
  picks: { parties: true, court: true, case_number: true, advocate: true, facts: true, chronology: true,
    impugned_order: true, bare_facts: true },
  roles: {}, rolesConfirmed: false,
};

afterEach(cleanup);

describe('an extra body key (caseLink) through backup, sync and an older build\'s save', () => {
  it('keeps caseLink deep-equal through backup export, import and restore', async () => {
    const record = linkedRecord();
    expect(linkOfBody(record.body)).toEqual(LINK);

    const { store } = fakeStore([record]);
    const exported = await backupPayload(store);
    const opened = exported.find((r) => r.meta.id === DRAFT_ID);
    if (opened === undefined) throw new Error('the draft was not in the backup');
    expect(linkOfBody(opened.body)).toEqual(LINK);
    expect(opened.body).toEqual(record.body);

    const restored = fakeStore([]);
    const outcome = await restoreInto(exported, restored.store);
    expect(outcome).toMatchObject({ imported: 1, failed: 0 });
    const back = restored.rows.get(DRAFT_ID);
    if (back === undefined) throw new Error('the draft was not restored');
    expect(linkOfBody(back.body)).toEqual(LINK);
    expect(back.body).toEqual(record.body);
  });

  it('keeps caseLink deep-equal on device B after device A pushes and B pulls', async () => {
    const { store: storeA } = fakeStore([linkedRecord()]);
    const { drive, files } = fakeDrive([]);
    const push = await syncDrafts(storeA, drive, mergeDrafts, () => NOW, () => 'copy-1');
    expect(push.uploaded).toBe(1);
    expect(push.downloaded).toBe(0);

    const deviceB = fakeStore([]);
    const pull = await syncDrafts(deviceB.store, drive, mergeDrafts, () => NOW, () => 'copy-2');
    expect(pull.uploaded).toBe(0);
    expect(pull.downloaded).toBe(1);
    const pulled = deviceB.rows.get(DRAFT_ID);
    if (pulled === undefined) throw new Error('the draft was not pulled to the second device');
    expect(linkOfBody(pulled.body)).toEqual(LINK);

    const uploaded = files.find((x) => x.file.draftId === DRAFT_ID)?.record;
    if (uploaded === undefined) throw new Error('the draft was not uploaded');
    expect(linkOfBody(uploaded.body)).toEqual(LINK);
  });

  it('keeps caseLink on both devices when an older build on B edits bareFacts and saves', async () => {
    const editedFacts = 'Edited on B: the shop of Zorvan Quillfeather stands beside the invented market.';
    const { store: storeA } = fakeStore([linkedRecord()]);
    const { drive, files } = fakeDrive([]);
    expect((await syncDrafts(storeA, drive, mergeDrafts, () => NOW, () => 'copy-1')).uploaded).toBe(1);
    const deviceB = fakeStore([]);
    expect((await syncDrafts(deviceB.store, drive, mergeDrafts, () => NOW, () => 'copy-2')).downloaded).toBe(1);

    // The normal open path of an older build: store.get, then readMatter (parseMatterBody) on the stored body. Then
    // the normal save path: useMatterAutosave edits the matter and writes bodyOf(matter) back with store.replaceIf.
    const opened = await deviceB.store.get(DRAFT_ID);
    if (opened === null) throw new Error('the draft did not open on B');
    const read = readMatter(opened.body);
    expect(read.ok).toBe(true);
    if (!read.ok) throw new Error('the draft body did not parse on B');
    expect(linkOfBody(bodyOf(read.matter))).toEqual(LINK);

    const hook = renderHook(() => useMatterAutosave({
      store: deviceB.store, deviceId: DEVICE_B, draftId: DRAFT_ID, initial: opened,
      now: () => NOW, newId: () => 'copy-b',
    }));
    expect(hook.result.current.unreadable).toBe(false);
    act(() => {
      hook.result.current.editWith((current) => ({ ...current, bareFacts: editedFacts }));
    });
    await act(async () => {
      expect(await hook.result.current.flush()).toBe(true);
    });
    hook.unmount();

    const savedB = deviceB.rows.get(DRAFT_ID);
    if (savedB === undefined) throw new Error('the draft is gone on B after saving');
    expect(linkOfBody(savedB.body)).toEqual(LINK);
    expect(savedB.body.bareFacts).toBe(editedFacts);

    // B syncs its save back, A pulls it.
    const backUp = await syncDrafts(deviceB.store, drive, mergeDrafts, () => NOW, () => 'copy-3', { deviceId: DEVICE_B });
    expect(backUp.uploaded).toBe(1);
    const pullToA = await syncDrafts(storeA, drive, mergeDrafts, () => NOW, () => 'copy-4', { deviceId: DEVICE });
    expect(pullToA.downloaded).toBe(1);

    for (const [label, store] of [['A', storeA], ['B', deviceB.store]] as const) {
      const row = (await store.get(DRAFT_ID));
      if (row === null) throw new Error(`the draft is missing on ${label}`);
      expect(linkOfBody(row.body), label).toEqual(LINK);
      expect(row.body.bareFacts, label).toBe(editedFacts);
    }
    const uploaded = files.find((x) => x.file.draftId === DRAFT_ID)?.record;
    if (uploaded === undefined) throw new Error('the draft was not uploaded');
    expect(linkOfBody(uploaded.body)).toEqual(LINK);
  });

  it('leaves the source record byte-identical after a new paper is made, backed up, restored and synced', async () => {
    const source: DraftRecord = draftRecord(SOURCE_ID, 'Invented source case', linkedBody());
    const before = JSON.stringify(source);

    const made = buildPaperFromCase({ source: structuredClone(BODY), sourceId: SOURCE_ID, picks: CHOICE.picks,
      roles: CHOICE.roles });
    expect(JSON.stringify(source)).toBe(before);
    expect(JSON.stringify(made)).not.toBe(before);

    const { store, rows } = fakeStore([source]);
    const result = await startPaper(FORM, CHOICE, {
      flush: async () => true,
      read: async () => store.get(SOURCE_ID),
      create: async (form, startBody) => {
        await store.put(draftRecord(DRAFT_ID, form.title, startBody as unknown as Record<string, unknown>));
        return DRAFT_ID;
      },
    });
    expect(result).toEqual({ ok: true, id: DRAFT_ID });
    expect(JSON.stringify(source)).toBe(before);
    expect(JSON.stringify(rows.get(SOURCE_ID))).toBe(before);

    const exported = await backupPayload(store);
    const fromBackup = exported.find((r) => r.meta.id === SOURCE_ID);
    if (fromBackup === undefined) throw new Error('the source was not in the backup');
    expect(JSON.stringify(fromBackup)).toBe(before);

    const restored = fakeStore([]);
    await restoreInto(exported, restored.store);
    // A draft brought back where the device had none carries the local-only restore mark (bug 21); every other
    // field is byte-identical to the source record.
    expect(JSON.stringify(restored.rows.get(SOURCE_ID)))
      .toBe(JSON.stringify({ ...source, meta: { ...source.meta, restoredAt: NOW } }));
    expect(JSON.stringify(source)).toBe(before);

    const { drive, files } = fakeDrive([]);
    await syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1');
    expect(JSON.stringify(source)).toBe(before);
    expect(JSON.stringify(rows.get(SOURCE_ID))).toBe(before);
    const uploaded = files.find((x) => x.file.draftId === SOURCE_ID)?.record;
    if (uploaded === undefined) throw new Error('the source was not uploaded');
    expect(JSON.stringify(uploaded)).toBe(before);

    const quiet = await syncDrafts(restored.store, drive, mergeDrafts, () => NOW, () => 'copy-2');
    expect(quiet).toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });
    expect(JSON.stringify(source)).toBe(before);
    expect(JSON.stringify(restored.rows.get(SOURCE_ID))).toBe(before);
  });
});
