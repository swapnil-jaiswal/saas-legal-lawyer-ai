// F1-9: a paper made from an earlier case survives backup, restore and sync as its own draft; the source paper
// stays as it was; every hidden word comes along and is hidden on the drafting send path. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import type { BackupPayload, DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { hiddenWordsOf } from '@arzi/core/hiddenWords';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking';
import { mergeDrafts } from '@arzi/core/drafts';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import type { CarryChoice, PaperForm } from '../../contractNewPaper';
import type { DraftStore, DriveApi, RemoteDraftFile } from '../../contract';
import { startPaper } from '../../app/startPaper';
import { restoreBackup } from '../../app/restoreBackup';
import { DEVICE, NOW, fakeStore } from '../../app/appFakes';
import { syncDrafts } from '../../sync/sync';
import { withOutgoingHidden, withRequestHidden } from '../../drafting/docAnswerNames';
import { buildOutgoing } from '../../drafting/outgoing';

const AT = '2031-03-01T10:00:00.000Z';
// Passwords are assembled at runtime (fixture rule).
const PASSWORD = 'correct ' + 'horse 1';
const SOURCE_ID = 'case-src-1';
const NEW_ID = 'paper-new-1';

const SOURCE_BODY: MatterBodyV1 = {
  ...emptyMatter(),
  parties: [
    { id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Zorvan Bhai'], description: 'Shopkeeper',
      age: '41', parentage: 'Son of Orlin', address: 'Lane 4, Zentapur' },
    { id: 'b', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    { id: 'h1', role: 'other_person', order: 3, name: 'Zentapur School', aliases: [], description: 'A hidden word.', hidden: true },
    { id: 'h2', role: 'other_person', order: 4, name: 'Kesari Trust', aliases: [], description: 'A hidden word.', hidden: true },
  ],
  facts: [{ id: 'f1', text: 'Mirel Tandakar sealed the shop of Zorvan Quillfeather beside Zentapur School and Kesari Trust.',
    source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [{ id: 'c1', date: '2031-01-09', dateText: '9 January 2031',
    event: 'mirel tandakar came to Zentapur School.', factIds: ['f1'], annexureId: null, quote: null, status: 'confirmed' }],
  impugnedOrder: { text: 'Zorvan Bhai shall leave the shop near Kesari Trust.', date: '2031-01-05', authority: 'Tehsildar',
    reference: 'R-1' },
  bareFacts: 'The shop of ZORVAN QUILLFEATHER stands beside Zentapur School.',
  caseDetails: { court: 'Invented High Court', bench: 'Bench Two', caseNumber: 'Writ C 17 of 2031',
    advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031' },
};

const draftRecord = (id: string, title: string, body: Record<string, unknown>): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'A4',
    createdAt: AT, updatedAt: AT, versions: { [DEVICE]: 1 }, revision: 1, deleted: false,
  },
  body,
});

const sourceRecord = (): DraftRecord =>
  draftRecord(SOURCE_ID, 'Invented source case', structuredClone(SOURCE_BODY) as unknown as Record<string, unknown>);

const FORM: PaperForm = { title: 'Invented follow-up paper', paperSize: 'A4' };
const CHOICE: CarryChoice = {
  picks: { parties: true, court: true, case_number: true, advocate: true, facts: true, chronology: true,
    impugned_order: true, bare_facts: true },
  roles: {}, rolesConfirmed: false,
};

/** Makes the new paper with the real startPaper and createDraft-shaped store write. */
const makePaper = async (source: DraftRecord) => {
  const { store, rows } = fakeStore([source]);
  const createdBody: MatterBodyV1[] = [];
  const result = await startPaper(FORM, CHOICE, {
    flush: async () => true,
    read: async () => store.get(SOURCE_ID),
    create: async (form, startBody) => {
      createdBody.push(startBody);
      await store.put(draftRecord(NEW_ID, form.title, startBody as unknown as Record<string, unknown>));
      return NEW_ID;
    },
  });
  expect(result).toEqual({ ok: true, id: NEW_ID });
  const made = rows.get(NEW_ID);
  if (made === undefined) throw new Error('the new paper was not stored');
  return { store, rows, made, createdBody };
};

const backupPayload = async (store: DraftStore): Promise<BackupPayload> => {
  const payload: BackupPayload = { schemaVersion: 1, exportedAt: NOW, drafts: await store.all() };
  const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 });
  return decryptBackup(file, PASSWORD);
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

describe('a new paper from an earlier case: backup, restore and sync', () => {
  it('survives backup and restore with the same body', async () => {
    const source = sourceRecord();
    const { store, made } = await makePaper(source);

    const opened = await backupPayload(store);
    const restored = fakeStore([]);
    const outcome = await restoreInto(opened.drafts, restored.store);

    expect(outcome).toMatchObject({ imported: 2, failed: 0 });
    const back = restored.rows.get(NEW_ID);
    if (back === undefined) throw new Error('the new paper was not restored');
    expect(back.body).toEqual(made.body);
    expect(JSON.stringify(back.body)).toBe(JSON.stringify(made.body));
    expect(back.meta.id).toBe(NEW_ID);
    expect(back.meta.id).not.toBe(SOURCE_ID);
    expect(restored.rows.get(SOURCE_ID)?.body).toEqual(source.body);
  });

  it('syncs the new paper as its own draft and file without overwriting the source paper', async () => {
    const source = sourceRecord();
    const { store, rows, made } = await makePaper(source);
    const { drive, files } = fakeDrive([{ file: remoteOf(source, 'f-source'), record: source }]);

    const report = await syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1');

    expect(report.uploaded).toBe(1);
    expect(report.downloaded).toBe(0);
    expect(report.conflictCopies).toEqual([]);
    expect(drive.upload).toHaveBeenCalledTimes(1);
    expect(drive.upload).toHaveBeenCalledWith(made);
    expect(drive.upload.mock.calls.every(([r]) => r.meta.id === NEW_ID)).toBe(true);
    expect(drive.remove).not.toHaveBeenCalled();

    const forNew = files.filter((x) => x.file.draftId === NEW_ID);
    const forSource = files.filter((x) => x.file.draftId === SOURCE_ID);
    expect(forNew).toHaveLength(1);
    expect(forNew[0]?.file.fileId).toBe(`f-new-${NEW_ID}`);
    expect(forNew[0]?.record).toEqual(made);
    expect(forSource).toHaveLength(1);
    expect(forSource[0]?.file.fileId).toBe('f-source');
    expect(forSource[0]?.record).toEqual(source);
    expect(rows.get(SOURCE_ID)).toEqual(source);
    expect(rows.get(NEW_ID)).toEqual(made);
  });

  it('leaves the source paper deep-equal before and after making, backup, restore and sync', async () => {
    const source = sourceRecord();
    const before = structuredClone(source);
    const { store, rows } = await makePaper(source);
    expect(source).toEqual(before);
    expect(rows.get(SOURCE_ID)).toEqual(before);

    const opened = await backupPayload(store);
    const restored = fakeStore([]);
    await restoreInto(opened.drafts, restored.store);
    expect(source).toEqual(before);
    expect(rows.get(SOURCE_ID)).toEqual(before);
    // A draft brought back where the device had none carries the local-only restore mark (bug 21); every other
    // field is the file's own.
    expect(restored.rows.get(SOURCE_ID)).toEqual({ ...before, meta: { ...before.meta, restoredAt: NOW } });

    const { drive, files } = fakeDrive([]);
    await syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1');
    expect(source).toEqual(before);
    expect(rows.get(SOURCE_ID)).toEqual(before);
    expect(files.find((x) => x.file.draftId === SOURCE_ID)?.record).toEqual(before);

    const quiet = await syncDrafts(restored.store, drive, mergeDrafts, () => NOW, () => 'copy-2');
    expect(quiet).toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });
    expect(source).toEqual(before);
    expect(restored.rows.get(SOURCE_ID)).toEqual(before);
  });

  it('brings every hidden word along with hidden true and hides it and the names on the sending path', async () => {
    const { made } = await makePaper(sourceRecord());
    const body = made.body as unknown as MatterBodyV1;
    const sourceHidden = hiddenWordsOf(SOURCE_BODY.parties);
    expect(sourceHidden).toHaveLength(2);
    const madeHidden = hiddenWordsOf(body.parties);
    expect(madeHidden).toEqual(sourceHidden);
    expect(madeHidden.every((party) => party.hidden === true)).toBe(true);

    const def = definitionFor('substitution_application' as const);
    if (def === null) throw new Error('substitution_application definition is missing');
    const text = 'The notice at Zentapur School names Zorvan Quillfeather, Mirel Tandakar and Kesari Trust.';
    const answers: DocAnswers = { legal_representatives: text };
    const matter: MatterBodyV1 = { ...body, docAnswers: answers };
    const request = {
      task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
      matter: { answers: docAnswerLines(def, answers) }, context: [], authorities: [],
    };
    const names = ['Zentapur School', 'Kesari Trust', 'Zorvan', 'Quillfeather', 'Mirel', 'Tandakar'];

    // The request as the drafting send path builds it.
    const map = withRequestHidden(buildMaskMapFromParties(matter.parties), def, matter, request);
    const built = buildOutgoing('model', request as never, map);
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    const json = built.body.json;
    for (const word of names) expect(json.toLowerCase(), word).not.toContain(word.toLowerCase());
    for (const party of sourceHidden) expect(json).not.toContain(party.name);
    expect(json).toMatch(/\[\[PARTY_\d+\]\]/);
    const parsed = JSON.parse(json) as { matter: { answers: { answer: string }[] } };
    const restored = unmaskDeep(parsed, map) as typeof parsed;
    expect(restored.matter.answers.map((entry) => entry.answer)).toContain(text);
    expect(restored).toEqual(JSON.parse(JSON.stringify(request)));

    // The matter body as the outgoing prompt view masks it.
    const outMap = withOutgoingHidden(buildMaskMapFromParties(matter.parties), def, matter, null);
    const maskedMatter = maskDeep(matter, outMap);
    const maskedText = JSON.stringify(maskedMatter).toLowerCase();
    for (const word of names) expect(maskedText, word).not.toContain(word.toLowerCase());
    // The outgoing mask restores the text it was given exactly.
    const sent = 'The notice at Zentapur School names Zorvan Quillfeather and Mirel Tandakar.';
    const maskedSent = maskDeep({ text: sent }, outMap);
    expect(JSON.stringify(maskedSent)).not.toContain('Zentapur');
    expect(JSON.stringify(maskedSent)).not.toContain('Quillfeather');
    expect(unmaskDeep(maskedSent, outMap)).toEqual({ text: sent });
  });
});
