// F1 join: a paper made by "New paper from this case" records where it came from in its BODY under caseLink:
// { root, sourceDraftId }. root is the source's body.caseLink.root when the source has one and the source's meta.id
// otherwise; sourceDraftId is the source's meta.id. Only the new draft carries the key and the source is never
// written. caseOf(record) reads body.caseLink.root, else meta.id. Invented data only.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeviceId, DraftMeta, DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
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
const NEW_ID = 'paper-new-1';
const DEVICE_B = 'device-test-2' as DeviceId;
const ROOT = 'case-root-1';
const LINK = { root: ROOT, sourceDraftId: 'draft-a' };

const SOURCE_BODY = {
  ...emptyMatter(),
  parties: [
    { id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'Shopkeeper' },
    { id: 'b', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  bareFacts: 'The shop of Zorvan Quillfeather stands beside the invented market.',
  caseDetails: { court: 'Invented High Court', bench: 'Bench Two', caseNumber: 'Writ C 17 of 2031',
    advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031' },
};

const FORM: PaperForm = { title: 'Invented follow-up paper', paperSize: 'A4' };
const CHOICE: CarryChoice = {
  picks: { parties: true, court: true, case_number: true, advocate: true, facts: true, chronology: true,
    impugned_order: true, bare_facts: true },
  roles: {}, rolesConfirmed: false,
};

const baseMeta = (id: string, title: string): DraftMeta => ({
  id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'A4',
  createdAt: AT, updatedAt: AT, versions: { [DEVICE]: 1 }, revision: 1, deleted: false,
});

const sourceRecord = (meta?: Partial<DraftMeta>): DraftRecord => ({
  schemaVersion: 1,
  meta: { ...baseMeta(SOURCE_ID, 'Invented source case'), ...(meta ?? {}) },
  body: structuredClone(SOURCE_BODY) as Record<string, unknown>,
});

const linkedSourceRecord = (): DraftRecord => ({
  schemaVersion: 1,
  meta: baseMeta(SOURCE_ID, 'Invented source case'),
  body: { ...structuredClone(SOURCE_BODY), caseLink: { root: ROOT, sourceDraftId: ROOT } } as unknown as Record<string, unknown>,
});

/** Runs startPaper against a store holding `source` and returns the new draft as it was stored. */
const makeNewPaper = async (
  source: DraftRecord,
  newId = NEW_ID,
): Promise<{ made: DraftRecord; rows: Map<string, DraftRecord> }> => {
  const { store, rows } = fakeStore([source]);
  const result = await startPaper(FORM, CHOICE, {
    flush: async () => true,
    read: async () => store.get(source.meta.id),
    create: async (form, startBody) => {
      await store.put({
        schemaVersion: 1,
        meta: baseMeta(newId, form.title),
        body: startBody as unknown as Record<string, unknown>,
      });
      return newId;
    },
  });
  expect(result).toEqual({ ok: true, id: newId });
  const made = rows.get(newId);
  if (made === undefined) throw new Error('the new paper was not stored');
  return { made, rows };
};

// Loaded by a dynamic import so typecheck and lint pass before packages/core/src/newPaperCase exists.
const caseOfModule = '../../../../../packages/core/src/newPaperCase';
type CaseOfInput = { meta: { id: string }; body: Record<string, unknown> };
const loadCaseOf = async (): Promise<(record: CaseOfInput) => string> => {
  const mod = await import(/* @vite-ignore */ caseOfModule) as { caseOf: (record: CaseOfInput) => string };
  return mod.caseOf;
};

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

afterEach(cleanup);

describe('caseLink in the draft body', () => {
  it('a new paper made from a first paper gets caseLink root and sourceDraftId from the source meta id', async () => {
    const { made } = await makeNewPaper(sourceRecord());
    expect(made.body.caseLink).toEqual({ root: SOURCE_ID, sourceDraftId: SOURCE_ID });
  });

  it('a chain A -> B -> C keeps the first root and names the direct source', async () => {
    const { made: b } = await makeNewPaper(sourceRecord(), 'paper-b');
    expect(b.body.caseLink).toEqual({ root: SOURCE_ID, sourceDraftId: SOURCE_ID });
    const { made: c } = await makeNewPaper(b, 'paper-c');
    expect(c.body.caseLink).toEqual({ root: SOURCE_ID, sourceDraftId: 'paper-b' });
  });

  it('the first paper and the source after startPaper have no caseLink key and the source is byte-identical', async () => {
    const source = sourceRecord();
    expect('caseLink' in source.body).toBe(false);
    const before = JSON.stringify(source);
    const { made, rows } = await makeNewPaper(source);
    expect(made.meta.id).toBe(NEW_ID);
    expect('caseLink' in source.body).toBe(false);
    expect(JSON.stringify(source)).toBe(before);
    expect(JSON.stringify(rows.get(SOURCE_ID))).toBe(before);
  });

  it('caseOf returns body.caseLink.root when present and meta.id otherwise', async () => {
    const caseOf = await loadCaseOf();
    const linked: DraftRecord = {
      schemaVersion: 1,
      meta: baseMeta('d-1', 'Invented linked paper'),
      body: { ...emptyMatter(), caseLink: { root: 'c-9', sourceDraftId: 'd-0' } } as unknown as Record<string, unknown>,
    };
    expect(caseOf(linked)).toBe('c-9');
    const plain = sourceRecord();
    expect(caseOf(plain)).toBe(SOURCE_ID);
    const absent = { ...plain, body: structuredClone(SOURCE_BODY) as Record<string, unknown> };
    expect(caseOf(absent)).toBe(SOURCE_ID);
  });

  it('buildPaperFromCase builds the final caseLink from the source id and the source link root', () => {
    const body = { ...structuredClone(SOURCE_BODY), caseLink: { ...LINK } } as unknown as MatterBodyV1;
    const made = buildPaperFromCase({ source: body, sourceId: SOURCE_ID, picks: CHOICE.picks, roles: CHOICE.roles });
    expect((made as unknown as Record<string, unknown>).caseLink).toEqual({ root: ROOT, sourceDraftId: SOURCE_ID });
  });

  it('buildPaperFromCase uses the source id as root when the source has no link', () => {
    const body = structuredClone(SOURCE_BODY) as unknown as MatterBodyV1;
    const made = buildPaperFromCase({ source: body, sourceId: SOURCE_ID, picks: CHOICE.picks, roles: CHOICE.roles });
    expect((made as unknown as Record<string, unknown>).caseLink).toEqual({ root: SOURCE_ID, sourceDraftId: SOURCE_ID });
  });

  it('parseMatterBody keeps caseLink on a body that has one', () => {
    const body = { ...structuredClone(SOURCE_BODY), caseLink: { ...LINK } } as unknown as Record<string, unknown>;
    const parsed = parseMatterBody(body);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('the body did not parse');
    expect((parsed.matter as unknown as Record<string, unknown>).caseLink).toEqual(LINK);
  });

  it('the new paper keeps its caseLink through backup, restore, two-device sync and an older build save', async () => {
    const expected = { root: ROOT, sourceDraftId: SOURCE_ID };
    const { made } = await makeNewPaper(linkedSourceRecord());
    expect(made.body.caseLink).toEqual(expected);

    // Backup export, import and restore.
    const { store } = fakeStore([made]);
    const exported = await backupPayload(store);
    const opened = exported.find((r) => r.meta.id === NEW_ID);
    if (opened === undefined) throw new Error('the draft was not in the backup');
    expect(opened.body.caseLink).toEqual(expected);
    expect(opened.body).toEqual(made.body);

    const restored = fakeStore([]);
    const outcome = await restoreInto(exported, restored.store);
    expect(outcome).toMatchObject({ imported: 1, failed: 0 });
    const back = restored.rows.get(NEW_ID);
    if (back === undefined) throw new Error('the draft was not restored');
    expect(back.body.caseLink).toEqual(expected);
    expect(back.body).toEqual(made.body);

    // Device A pushes and device B pulls.
    const { store: storeA } = fakeStore([made]);
    const { drive, files } = fakeDrive([]);
    const push = await syncDrafts(storeA, drive, mergeDrafts, () => NOW, () => 'copy-2');
    expect(push.uploaded).toBe(1);
    expect(push.downloaded).toBe(0);
    const deviceB = fakeStore([]);
    const pull = await syncDrafts(deviceB.store, drive, mergeDrafts, () => NOW, () => 'copy-3');
    expect(pull.uploaded).toBe(0);
    expect(pull.downloaded).toBe(1);
    const pulled = deviceB.rows.get(NEW_ID);
    if (pulled === undefined) throw new Error('the draft was not pulled to the second device');
    expect(pulled.body.caseLink).toEqual(expected);

    // An older build on B opens the draft, edits bareFacts and saves.
    const openedB = await deviceB.store.get(NEW_ID);
    if (openedB === null) throw new Error('the draft did not open on B');
    const read = readMatter(openedB.body);
    expect(read.ok).toBe(true);
    if (!read.ok) throw new Error('the draft body did not parse on B');
    expect((bodyOf(read.matter) as unknown as Record<string, unknown>).caseLink).toEqual(expected);

    const editedFacts = 'Edited on B: the shop of Zorvan Quillfeather stands beside the invented market.';
    const options = {
      store: deviceB.store,
      deviceId: DEVICE_B,
      draftId: NEW_ID,
      initial: openedB,
      now: () => NOW,
      newId: () => 'copy-b',
    };
    const hook = renderHook(() => useMatterAutosave(options));
    expect(hook.result.current.unreadable).toBe(false);
    act(() => {
      hook.result.current.editWith((current) => ({ ...current, bareFacts: editedFacts }));
    });
    await act(async () => {
      expect(await hook.result.current.flush()).toBe(true);
    });
    hook.unmount();

    const savedB = deviceB.rows.get(NEW_ID);
    if (savedB === undefined) throw new Error('the draft is gone on B after saving');
    expect(savedB.body.caseLink).toEqual(expected);
    expect(savedB.body.bareFacts).toBe(editedFacts);

    // B syncs its save back and A pulls it.
    const backUp = await syncDrafts(deviceB.store, drive, mergeDrafts, () => NOW, () => 'copy-4', { deviceId: DEVICE_B });
    expect(backUp.uploaded).toBe(1);
    const pullToA = await syncDrafts(storeA, drive, mergeDrafts, () => NOW, () => 'copy-5', { deviceId: DEVICE });
    expect(pullToA.downloaded).toBe(1);

    for (const [label, one] of [['A', storeA], ['B', deviceB.store]] as const) {
      const row = await one.get(NEW_ID);
      if (row === null) throw new Error(`the draft is missing on ${label}`);
      expect(row.body.caseLink, label).toEqual(expected);
      expect(row.body.bareFacts, label).toBe(editedFacts);
    }
    const uploaded = files.find((x) => x.file.draftId === NEW_ID)?.record;
    if (uploaded === undefined) throw new Error('the draft was not uploaded');
    expect(uploaded.body.caseLink).toEqual(expected);
  });
});
