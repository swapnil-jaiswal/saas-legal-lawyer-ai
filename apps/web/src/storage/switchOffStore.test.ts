// Stored work of the switched features stays in the draft store when a switch is turned off and on again.
// Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { repairDraft } from '@arzi/core/draftRepair';
import { readChequeDatesSetting } from '../features/chequeDates/chequeDatesSetting';
import { readScansSetting } from '../features/scans/scansSetting';
import { readReferencePapersSetting } from '../app/referencePapersSetting';
import { readCaseRegisterSetting } from '../app/caseRegisterSetting';
import { openDraftStore } from './draftStore';

const AT = '2031-03-01T10:00:00.000Z';
let keys = 0;
const freshKey = () => `switch-off-${Date.now()}-${keys++}`;

const switchedBody = (): Record<string, unknown> => ({
  kind: 'matter',
  version: 1,
  entryMode: 'interview',
  impugnedOrder: null,
  bareFacts: 'The payment was made by cheque on 5 January 2031.',
  reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [],
  facts: [{ id: 'f1', text: 'The cheque was presented on 12 January 2031.', source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [],
  annexures: [{
    id: 'ann-1', label: 'Annexure P-1', description: 'Scan of the receipt dated 4 May 2031', date: null,
    attached: true, scanned: true,
  }],
  interview: [],
  sections: {},
  questions: [],
  earlierProceedingRefs: [],
  authorities: [],
  confirmations: [],
  dateValues: {
    cheque_date: '2031-01-05', presentation_date: '2031-01-12', return_memo_date: '2031-01-20',
    notice_date: '2031-01-25', bank_information_date: '2031-01-18', notice_received_date: '2031-01-28',
  },
  referencePapers: [{
    v: 1, id: 'ref-1', name: 'order-copy.pdf', source: 'pdf', fingerprint: 'a'.repeat(64), addedAt: AT,
    unitKind: 'page', unitCount: 2, unread: [{ n: 2, status: 'scanned' }],
    decisions: [{ kind: 'typed', n: 2, text: 'Typed words of page two', at: AT }], setAside: [],
  }],
  caseLink: { root: 'd1', sourceDraftId: 'd0' },
  caseRegister: {
    version: 1, state: 'in',
    links: [{
      itemKind: 'fact', itemId: 'f1', entryId: 'e1', versionId: 'e1-v1',
      words: { kind: 'fact', text: 'The shop was sealed at noon.', asOn: null },
      direction: 'taken', at: AT, decision: null, declined: null,
    }],
  },
});

const record = (): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented cheque petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { devA: 1 }, revision: 1, deleted: false,
  },
  body: switchedBody(),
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

describe('a draft stored while the switches are on', () => {
  it('keeps every switched word and value when the switches are turned off and on again', async () => {
    setSwitches('on');
    expect(enabledSwitches()).toEqual({ scans: true, chequeDates: true, referencePapers: true, caseRegister: true });
    const key = freshKey();
    const store = await openDraftStore(key);
    const written = record();
    await store.put(written);

    // Switched on: the stored record reads back whole.
    expect(await store.get('d1')).toEqual(written);
    expect((await store.all())[0]?.body).toEqual(switchedBody());

    // Switched off: the features are hidden, and every stored word and value is still there.
    setSwitches('');
    expect(enabledSwitches()).toEqual({ scans: false, chequeDates: false, referencePapers: false, caseRegister: false });
    const off = await openDraftStore(key);
    expect(await off.get('d1')).toEqual(written);
    expect(repairDraft(written)).toEqual(written);
    const offBody = (await off.get('d1'))!.body as Record<string, unknown>;
    expect((offBody.annexures as { description: string }[])[0]!.description).toBe('Scan of the receipt dated 4 May 2031');
    expect(offBody.dateValues).toEqual(switchedBody().dateValues);
    expect((offBody.referencePapers as { name: string }[])[0]!.name).toBe('order-copy.pdf');
    expect(offBody.caseRegister).toEqual(switchedBody().caseRegister);

    // Switched on again: the same stored record, unchanged.
    setSwitches('  ON ');
    expect(enabledSwitches()).toEqual({ scans: true, chequeDates: true, referencePapers: true, caseRegister: true });
    const onAgain = await openDraftStore(key);
    expect(await onAgain.get('d1')).toEqual(written);
    expect(repairDraft((await onAgain.get('d1'))!)).toEqual(written);
  });

  it('keeps the switched fields through a save made with the switches off', async () => {
    setSwitches('on');
    const store = await openDraftStore(freshKey());
    await store.put(record());
    setSwitches('');
    const read = (await store.get('d1'))!;
    const saved = { ...read, meta: { ...read.meta, title: 'Invented cheque petition edited', versions: { devA: 2 }, revision: 2 } };
    expect(await store.replaceIf('d1', { devA: 1 }, saved)).toBe(true);
    setSwitches('on');
    const back = (await store.get('d1'))!;
    expect(back.body).toEqual(switchedBody());
    expect(back.body).toEqual(saved.body);
  });
});
