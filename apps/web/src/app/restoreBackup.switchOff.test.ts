// A backup and a restore keep the words and values of the switched features, with the switches off and on.
// Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BackupPayload, DraftRecord } from '@arzi/core/types';
import { checkBackupPayload, decryptBackup, encryptBackup } from '@arzi/core/backup';
import { mergeDrafts } from '@arzi/core/drafts';
import { caseRecordOf, entryOf, factOf, personOf, versionOf } from '@arzi/core/caseFixtures';
import { readChequeDatesSetting } from '../features/chequeDates/chequeDatesSetting';
import { readScansSetting } from '../features/scans/scansSetting';
import { readReferencePapersSetting } from './referencePapersSetting';
import { readCaseRegisterSetting } from './caseRegisterSetting';
import { restoreBackup } from './restoreBackup';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const PW = 'correct ' + 'horse 1';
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

const storedCase = () => caseRecordOf({
  entries: [entryOf('e1', versionOf('e1-v1', { content: factOf('The shop was sealed at noon.') }))],
  people: [personOf('p1', 'Mirel Tandakar', ['Tandakar'])],
});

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

describe('backup and restore with the switches turned off and on', () => {
  it('keeps every switched word and value in the backup file and in the restored draft', async () => {
    setSwitches('on');
    expect(enabledSwitches()).toEqual({ scans: true, chequeDates: true, referencePapers: true, caseRegister: true });
    const payload: BackupPayload & { cases?: unknown[] } = {
      schemaVersion: 1, exportedAt: NOW, drafts: [draft()], cases: [storedCase()],
    };

    // Backed up with the switches on.
    const file = await encryptBackup(payload, PW, { iterations: 1000 });
    const read = await decryptBackup(file, PW) as BackupPayload & { cases?: unknown[] };
    expect(read.drafts[0]?.body).toEqual(switchedBody());
    expect(read.cases).toEqual([storedCase()]);

    // Switched off: the check, the backup and the restore still carry the same words.
    setSwitches('');
    expect(enabledSwitches()).toEqual({ scans: false, chequeDates: false, referencePapers: false, caseRegister: false });
    expect(checkBackupPayload(read).drafts[0]?.body).toEqual(switchedBody());
    const fileOff = await encryptBackup(payload, PW, { iterations: 1000 });
    const readOff = await decryptBackup(fileOff, PW) as BackupPayload;
    expect(readOff.drafts[0]?.body).toEqual(switchedBody());
    const { store, rows } = fakeStore();
    const outcome = await restoreBackup(readOff.drafts, {
      store, merge: mergeDrafts, now: () => NOW, newId: () => 'copy-1', isCurrent: () => true, deviceId: DEVICE,
    });
    expect(outcome).toMatchObject({ imported: 1, failed: 0 });
    expect(rows.get('d1')?.body).toEqual(switchedBody());

    // Switched on again: the restored record still holds every switched value.
    setSwitches('on');
    const back = rows.get('d1')!.body as Record<string, unknown>;
    expect((back.annexures as { description: string }[])[0]!.description).toBe('Scan of the receipt dated 4 May 2031');
    expect(back.dateValues).toEqual(switchedBody().dateValues);
    expect((back.referencePapers as { decisions: { text: string }[] }[])[0]!.decisions[0]!.text).toBe('Typed words of page two');
    expect(back.caseRegister).toEqual(switchedBody().caseRegister);
  });
});
