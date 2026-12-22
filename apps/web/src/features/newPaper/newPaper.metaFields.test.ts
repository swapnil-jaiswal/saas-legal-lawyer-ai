// F1-9b: the case link fields a paper made from an earlier case carries in its meta (caseId and sourceDraftId)
// survive backup, restore and sync unchanged; a draft without them stays without them; the source record is never
// changed. These tests need no new product code. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import type { DraftMeta, DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import { mergeDrafts } from '@arzi/core/drafts';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import { buildPaperFromCase } from '@arzi/core/newPaper';
import type { CarryChoice, PaperForm } from '../../contractNewPaper';
import type { DraftStore, DriveApi, RemoteDraftFile } from '../../contract';
import { startPaper } from '../../app/startPaper';
import { restoreBackup } from '../../app/restoreBackup';
import { DEVICE, NOW, fakeStore } from '../../app/appFakes';
import { syncDrafts } from '../../sync/sync';

const AT = '2031-03-01T10:00:00.000Z';
// Passwords are assembled at runtime (fixture rule).
const PASSWORD = 'correct ' + 'horse 1';
const DRAFT_ID = 'paper-new-1';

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

const baseMeta = (id: string, title: string): DraftMeta => ({
  id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'A4',
  createdAt: AT, updatedAt: AT, versions: { [DEVICE]: 1 }, revision: 1, deleted: false,
});

const draftRecord = (id: string, title: string, body: Record<string, unknown>): DraftRecord => ({
  schemaVersion: 1,
  meta: baseMeta(id, title),
  body,
});

const linkedRecord = (): DraftRecord => ({
  schemaVersion: 1,
  meta: { ...baseMeta(DRAFT_ID, 'Invented follow-up paper'), caseId: 'c-1', sourceDraftId: 'd-1' } as DraftMeta,
  body: structuredClone(BODY) as unknown as Record<string, unknown>,
});

const plainRecord = (): DraftRecord => ({
  schemaVersion: 1,
  meta: baseMeta(DRAFT_ID, 'Invented follow-up paper'),
  body: structuredClone(BODY) as unknown as Record<string, unknown>,
});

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

// Files never change: upload creates a new one, remove deletes one, as in sync.test.ts.
const fakeDrive = (initial: { file: RemoteDraftFile; record: DraftRecord }[]) => {
  const files = initial;
  const drive = {
    listRemote: vi.fn(async () => files.map((x) => x.file)),
    download: vi.fn(async (fileId: string): Promise<DraftRecord | null> => {
      const hit = files.find((x) => x.file.fileId === fileId);
      if (!hit) throw new Error('no such file');
      return hit.record;
    }),
    upload: vi.fn(async (r: DraftRecord) => {
      const file = remoteOf(r, `f-new-${r.meta.id}`);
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

/** Pushes from the first device, then pulls on a second device with its own empty store. */
const syncRoundTrip = async (deviceA: DraftStore) => {
  const { drive, files } = fakeDrive([]);
  const push = await syncDrafts(deviceA, drive, mergeDrafts, () => NOW, () => 'copy-1');
  expect(push.uploaded).toBe(1);
  expect(push.downloaded).toBe(0);
  const deviceB = fakeStore([]);
  const pull = await syncDrafts(deviceB.store, drive, mergeDrafts, () => NOW, () => 'copy-2');
  expect(pull.uploaded).toBe(0);
  expect(pull.downloaded).toBe(1);
  const pulled = deviceB.rows.get(DRAFT_ID);
  if (pulled === undefined) throw new Error('the draft was not pulled to the second device');
  return { pulled, files };
};

const extrasOf = (meta: DraftMeta): Record<string, unknown> => {
  const m = meta as unknown as Record<string, unknown>;
  return { caseId: m.caseId, sourceDraftId: m.sourceDraftId };
};

const FORM: PaperForm = { title: 'Invented follow-up paper', paperSize: 'A4' };
const CHOICE: CarryChoice = {
  picks: { parties: true, court: true, case_number: true, advocate: true, facts: true, chronology: true,
    impugned_order: true, bare_facts: true },
  roles: {}, rolesConfirmed: false,
};

describe('case link fields in DraftMeta: backup, restore and sync', () => {
  it('keeps caseId and sourceDraftId unchanged through backup, restore and a two-device sync', async () => {
    const record = linkedRecord();
    const expected = { caseId: 'c-1', sourceDraftId: 'd-1' };
    expect(extrasOf(record.meta)).toEqual(expected);

    const { store } = fakeStore([record]);
    const opened = await backupPayload(store);
    const exported = opened.find((r) => r.meta.id === DRAFT_ID);
    if (exported === undefined) throw new Error('the draft was not in the backup');
    expect(extrasOf(exported.meta)).toEqual(expected);

    const restored = fakeStore([]);
    const outcome = await restoreInto(opened, restored.store);
    expect(outcome).toMatchObject({ imported: 1, failed: 0 });
    const back = restored.rows.get(DRAFT_ID);
    if (back === undefined) throw new Error('the draft was not restored');
    expect(extrasOf(back.meta)).toEqual(expected);

    const { pulled, files } = await syncRoundTrip(store);
    expect(extrasOf(pulled.meta)).toEqual(expected);
    const uploaded = files.find((x) => x.file.draftId === DRAFT_ID)?.record;
    if (uploaded === undefined) throw new Error('the draft was not uploaded');
    expect(extrasOf(uploaded.meta)).toEqual(expected);
  });

  it('leaves a draft without the fields opening, backing up, restoring and syncing with the fields absent', async () => {
    const record = plainRecord();
    expect('caseId' in record.meta).toBe(false);
    expect('sourceDraftId' in record.meta).toBe(false);

    const { store, rows } = fakeStore([record]);
    const openedDraft = await store.get(DRAFT_ID);
    if (openedDraft === null) throw new Error('the draft did not open');
    expect(parseMatterBody(openedDraft.body).ok).toBe(true);
    expect('caseId' in openedDraft.meta).toBe(false);
    expect('sourceDraftId' in openedDraft.meta).toBe(false);

    const opened = await backupPayload(store);
    const exported = opened.find((r) => r.meta.id === DRAFT_ID);
    if (exported === undefined) throw new Error('the draft was not in the backup');
    expect('caseId' in exported.meta).toBe(false);
    expect('sourceDraftId' in exported.meta).toBe(false);

    const restored = fakeStore([]);
    await restoreInto(opened, restored.store);
    const back = restored.rows.get(DRAFT_ID);
    if (back === undefined) throw new Error('the draft was not restored');
    expect('caseId' in back.meta).toBe(false);
    expect('sourceDraftId' in back.meta).toBe(false);

    const { pulled } = await syncRoundTrip(store);
    expect('caseId' in pulled.meta).toBe(false);
    expect('sourceDraftId' in pulled.meta).toBe(false);
    expect(rows.get(DRAFT_ID)).toEqual(record);
  });

  it('leaves the source record byte-identical after startPaper and buildPaperFromCase make the new paper', async () => {
    const source: DraftRecord = draftRecord('case-src-1', 'Invented source case',
      structuredClone(BODY) as unknown as Record<string, unknown>);
    const before = JSON.stringify(source);

    const made = buildPaperFromCase({ source: structuredClone(BODY), picks: CHOICE.picks, roles: CHOICE.roles });
    expect(JSON.stringify(source)).toBe(before);
    expect(JSON.stringify(made)).not.toBe(before);

    const { store, rows } = fakeStore([source]);
    const result = await startPaper(FORM, CHOICE, {
      flush: async () => true,
      read: async () => store.get('case-src-1'),
      create: async (form, startBody) => {
        await store.put(draftRecord(DRAFT_ID, form.title, startBody as unknown as Record<string, unknown>));
        return DRAFT_ID;
      },
    });
    expect(result).toEqual({ ok: true, id: DRAFT_ID });
    expect(JSON.stringify(source)).toBe(before);
    expect(JSON.stringify(rows.get('case-src-1'))).toBe(before);
  });
});
