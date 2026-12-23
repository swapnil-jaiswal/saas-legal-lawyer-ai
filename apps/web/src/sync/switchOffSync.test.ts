// Drive sync keeps the words and values of the switched features, and the case register keeps its entries,
// with the switches turned off and on again. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { caseRecordOf, entryOf, factOf, personOf, versionOf } from '@arzi/core/caseFixtures';
import type { CaseRecord } from '@arzi/core/caseTypes';
import type { CaseDriveApi, CaseStore } from '../contractCaseRegister';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { openCaseStore } from '../storage/caseStore';
import { restoreCases } from '../app/restoreCases';
import { syncCases } from './caseSync';
import { syncDrafts } from './sync';
import { DEVICE, NOW, fakeStore, record } from '../app/appFakes';
import { readChequeDatesSetting } from '../features/chequeDates/chequeDatesSetting';
import { readScansSetting } from '../features/scans/scansSetting';
import { readReferencePapersSetting } from '../app/referencePapersSetting';
import { readCaseRegisterSetting } from '../app/caseRegisterSetting';

const AT = '2031-03-01T10:00:00.000Z';

const switchedBody = (): Record<string, unknown> => ({
  annexures: [{
    id: 'ann-1', label: 'Annexure P-1', description: 'Scan of the receipt dated 4 May 2031', date: null,
    attached: true, scanned: true,
  }],
  dateValues: {
    cheque_date: '2031-01-05', presentation_date: '2031-01-12', return_memo_date: '2031-01-20',
    notice_date: '2031-01-25', bank_information_date: '2031-01-18', notice_received_date: '2031-01-28',
  },
  referencePapers: [{
    v: 1, id: 'ref-1', name: 'order-copy.pdf', source: 'pdf', fingerprint: 'a'.repeat(64), addedAt: AT,
    unitKind: 'page', unitCount: 2, unread: [{ n: 2, status: 'scanned' }],
    decisions: [{ kind: 'typed', n: 2, text: 'Typed words of page two', at: AT }], setAside: [],
  }],
  caseRegister: {
    version: 1, state: 'in',
    links: [{
      itemKind: 'fact', itemId: 'f1', entryId: 'e1', versionId: 'e1-v1',
      words: { kind: 'fact', text: 'The shop was sealed at noon.', asOn: null },
      direction: 'taken', at: AT, decision: null, declined: null,
    }],
  },
});

const draft = (): DraftRecord => record({ id: 'd1', title: 'Invented cheque petition', versions: { [DEVICE]: 1 }, revision: 1 }, switchedBody());

/** A Drive in memory that keeps every uploaded record as its own file. */
const memoryDrive = (initial: DraftRecord[] = []) => {
  const files = new Map<string, DraftRecord>(initial.map((one, i) => [`f${i}`, structuredClone(one)]));
  let next = files.size;
  const drive: DriveApi = {
    accountEmail: async () => 'advocate@example.com',
    listRemote: async (): Promise<RemoteDraftFile[]> => [...files].map(([fileId, one]) => ({
      fileId, draftId: one.meta.id, revision: one.meta.revision, updatedAt: one.meta.updatedAt,
    })),
    download: async (fileId) => files.get(fileId) ?? null,
    upload: async (one) => {
      const fileId = `f${next++}`;
      files.set(fileId, structuredClone(one));
      return { fileId, draftId: one.meta.id, revision: one.meta.revision, updatedAt: one.meta.updatedAt };
    },
    remove: async (fileId) => { files.delete(fileId); },
  };
  return { files, drive };
};

const storedCase = () => caseRecordOf({
  entries: [entryOf('e1', versionOf('e1-v1', { content: factOf('The shop was sealed at noon.') }))],
  people: [personOf('p1', 'Mirel Tandakar', ['Tandakar'])],
});

const memoryCases = (...records: CaseRecord[]): CaseStore => {
  const rows = new Map(records.map((one) => [one.id, one]));
  return {
    get: async (id) => rows.get(id) ?? null,
    all: async () => [...rows.values()],
    close: () => {},
    update: async (id, change) => {
      const next = change(rows.get(id) ?? null);
      if (next !== null) rows.set(id, next);
      return rows.get(id) ?? null;
    },
  };
};

const caseFolder = (...records: CaseRecord[]) => {
  const files = new Map(records.map((one, i) => [`f${i}`, one]));
  let next = files.size;
  const drive: CaseDriveApi = {
    listCases: async () => [...files].map(([fileId, one]) => ({ fileId, caseId: one.id })),
    downloadCase: async (fileId) => files.get(fileId) ?? null,
    uploadCase: async (one) => { const fileId = `f${next++}`; files.set(fileId, structuredClone(one)); return { fileId, caseId: one.id }; },
    removeCase: async (fileId) => { files.delete(fileId); },
  };
  return { files, drive };
};

const setSwitches = (value: string): void => {
  vi.stubEnv('VITE_COURT_SCANS', value);
  vi.stubEnv('VITE_CHEQUE_DATES', value);
  vi.stubEnv('VITE_REFERENCE_PAPERS', value);
  vi.stubEnv('VITE_CASE_REGISTER', value);
};

const enabledSwitches = () => ({
  scans: readScansSetting().enabled,
  chequeDates: readChequeDatesSetting().enabled,
  referencePapers: readReferencePapersSetting().enabled,
  caseRegister: readCaseRegisterSetting().enabled,
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Drive sync with the switches turned off and on', () => {
  it('keeps every switched word and value in the uploaded draft and in the draft another device downloads', async () => {
    setSwitches('on');
    expect(enabledSwitches()).toEqual({ scans: true, chequeDates: true, referencePapers: true, caseRegister: true });
    const { store, rows } = fakeStore([draft()]);
    const { files, drive } = memoryDrive();
    const report = await syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1', { deviceId: DEVICE });
    expect(report.uploaded).toBe(1);
    expect([...files.values()][0]?.body).toEqual(switchedBody());

    // Switched off: another device downloads the case and still holds every switched value.
    setSwitches('');
    expect(enabledSwitches()).toEqual({ scans: false, chequeDates: false, referencePapers: false, caseRegister: false });
    const other = fakeStore();
    const downloaded = await syncDrafts(other.store, { ...drive, listRemote: async () => [...files].map(([fileId, one]) => ({
      fileId, draftId: one.meta.id, revision: one.meta.revision, updatedAt: one.meta.updatedAt,
    })) }, mergeDrafts, () => NOW, () => 'copy-2', { deviceId: 'device-other' });
    expect(downloaded.downloaded).toBe(1);
    expect(other.rows.get('d1')?.body).toEqual(switchedBody());

    // Switched on again: the stored record and the Drive file still hold the same words.
    setSwitches('on');
    expect(enabledSwitches()).toEqual({ scans: true, chequeDates: true, referencePapers: true, caseRegister: true });
    expect(rows.get('d1')?.body).toEqual(switchedBody());
    expect((other.rows.get('d1')!.body as Record<string, unknown>).dateValues).toEqual(switchedBody().dateValues);
  });

  it('keeps the register entries in the case store, a backup restore and a case sync, off and on again', async () => {
    setSwitches('on');
    const account = `switch-off-cases-${Date.now()}`;
    const store = await openCaseStore(account);
    await restoreCases([storedCase()], store, () => true);
    expect((await store.get('d1'))?.entries).toEqual(storedCase().entries);
    setSwitches('');
    expect(enabledSwitches().caseRegister).toBe(false);
    expect((await store.get('d1'))?.people).toEqual(storedCase().people);
    setSwitches('on');
    expect((await store.get('d1'))?.entries.map((one) => one.id)).toEqual(['e1']);

    // Another device's register gets the same entries by a case sync, with the switch off, and keeps them when on.
    setSwitches('');
    const here = memoryCases();
    const { drive } = caseFolder(storedCase());
    expect(await syncCases(here, drive)).toMatchObject({ failed: 0 });
    expect((await here.get('d1'))?.entries).toEqual(storedCase().entries);
    setSwitches('on');
    expect((await here.get('d1'))?.entries).toEqual(storedCase().entries);
    expect((await here.get('d1'))?.people).toEqual(storedCase().people);
    store.close();
  });
});
