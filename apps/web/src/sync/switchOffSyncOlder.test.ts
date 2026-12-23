// Drive sync with an older device whose switch is off: the record it saves and uploads is merged by revision,
// and the switched data of the newer copy survives the merge. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { syncDrafts } from './sync';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { readChequeDatesSetting } from '../features/chequeDates/chequeDatesSetting';
import { readScansSetting } from '../features/scans/scansSetting';
import { readReferencePapersSetting } from '../app/referencePapersSetting';
import { readCaseRegisterSetting } from '../app/caseRegisterSetting';
import { DEVICE, NOW, fakeStore, record } from '../app/appFakes';

const AT = '2031-03-01T10:00:00.000Z';
const LATER = '2031-03-02T10:00:00.000Z';

const switchedFields = (): Record<string, unknown> => ({
  annexures: [{
    id: 'ann-1', label: 'Annexure P-1', description: 'Scan of the receipt dated 4 May 2031', date: null,
    attached: true, scanned: true,
  }],
  dateValues: {
    cheque_date: '2031-01-05', presentation_date: '2031-01-12', return_memo_date: '2031-01-20',
    notice_date: '2031-01-25', bank_information_date: '2031-01-18', notice_received_date: '2031-01-28',
  },
  referencePapers: [{
    v: 1, id: '11111111-1111-4111-8111-111111111111', name: 'order-copy.pdf', source: 'pdf', fingerprint: 'a'.repeat(64), addedAt: AT,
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

const setSwitches = (value: string): void => {
  vi.stubEnv('VITE_COURT_SCANS', value);
  vi.stubEnv('VITE_CHEQUE_DATES', value);
  vi.stubEnv('VITE_REFERENCE_PAPERS', value);
  vi.stubEnv('VITE_CASE_REGISTER', value);
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('an older device with the switches off', () => {
  it('saves an ordinary edit and syncs it, and the newer copy switched data survives the merge', async () => {
    setSwitches('');
    expect({
      scans: readScansSetting().enabled,
      chequeDates: readChequeDatesSetting().enabled,
      referencePapers: readReferencePapersSetting().enabled,
      caseRegister: readCaseRegisterSetting().enabled,
    }).toEqual({ scans: false, chequeDates: false, referencePapers: false, caseRegister: false });

    // The newer copy holds the switched fields and a later fact word; the older device holds the older fact word.
    const newer = record(
      { id: 'd1', title: 'Invented cheque petition', versions: { devB: 2, [DEVICE]: 1 }, revision: 2,
        updatedAt: LATER, createdAt: AT },
      {
        kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null,
        bareFacts: 'The payment was made by cheque on 5 January 2031.', reliefSought: '',
        stay: { sought: false, interimRelief: '' }, parties: [],
        facts: [{ id: 'f1', text: 'The cheque was presented on 14 January 2031.', source: 'advocate',
          status: 'confirmed', quote: null, createdAt: AT }],
        chronology: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
        authorities: [], confirmations: [],
        ...switchedFields(),
      },
    );
    const older = record(
      { id: 'd1', title: 'Invented cheque petition', versions: { devB: 1, [DEVICE]: 2 }, revision: 2,
        updatedAt: NOW, createdAt: AT },
      {
        kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null,
        bareFacts: 'The payment was made by cheque on 5 January 2031.', reliefSought: '',
        stay: { sought: false, interimRelief: '' }, parties: [],
        facts: [{ id: 'f1', text: 'The cheque was presented on 12 January 2031.', source: 'advocate',
          status: 'confirmed', quote: null, createdAt: AT }],
        chronology: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
        authorities: [], confirmations: [],
      },
    );
    const { store, rows } = fakeStore([older]);
    const { files, drive } = memoryDrive([newer]);
    const report = await syncDrafts(store, drive, mergeDrafts, () => LATER, () => 'copy-1', { deviceId: DEVICE });
    expect(report.conflictCopies).toHaveLength(1);
    // The newer copy is later, so its body wins the merge and the switched fields stand whole.
    const merged = rows.get('d1')!;
    expect((merged.body as Record<string, unknown>).annexures).toEqual(switchedFields().annexures);
    expect((merged.body as Record<string, unknown>).dateValues).toEqual(switchedFields().dateValues);
    expect((merged.body as Record<string, unknown>).referencePapers).toEqual(switchedFields().referencePapers);
    expect((merged.body as Record<string, unknown>).caseRegister).toEqual(switchedFields().caseRegister);
    expect((merged.body as { facts: { text: string }[] }).facts[0]!.text)
      .toBe('The cheque was presented on 14 January 2031.');
    // The older device's own words are kept in a conflict copy, not lost.
    const copies = [...rows.values()].filter((one) => one.meta.id !== 'd1');
    expect(copies).toHaveLength(1);
    expect((copies[0]!.body as { facts: { text: string }[] }).facts[0]!.text)
      .toBe('The cheque was presented on 12 January 2031.');

    setSwitches('on');
    expect(readScansSetting().enabled && readChequeDatesSetting().enabled
      && readReferencePapersSetting().enabled && readCaseRegisterSetting().enabled).toBe(true);
    expect([...files.values()].some((one) => (one.body as Record<string, unknown>).referencePapers !== undefined
      && (one.body as Record<string, unknown>).dateValues !== undefined)).toBe(true);
  });
});
