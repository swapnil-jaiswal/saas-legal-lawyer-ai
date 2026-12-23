// The app layer that loads a stored record and saves an edited one: the switched data of the record
// (scan annexure words, cheque dates, the reference paper list, the case register links) stays unchanged
// through an ordinary edit made while the switches are off, and reads back whole when they are on again.
// Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Paragraph } from '@arzi/core/matter';
import { markStale } from '@arzi/core/matterOps';
import { takeParagraphIntoSection } from '@arzi/core/conflictCopies';
import { paperEntriesOf } from '@arzi/core/referencePapers/paperStore';
import { readChequeDatesSetting } from '../features/chequeDates/chequeDatesSetting';
import { readScansSetting } from '../features/scans/scansSetting';
import { readReferencePapersSetting } from './referencePapersSetting';
import { readCaseRegisterSetting } from './caseRegisterSetting';
import { readMatter } from './matterBody';
import { useMatterAutosave } from './useMatterAutosave';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const AT = '2031-03-01T10:00:00.000Z';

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
    v: 1, id: '11111111-1111-4111-8111-111111111111', name: 'order-copy.pdf', source: 'pdf', fingerprint: 'a'.repeat(64), addedAt: AT,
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

const draft = (): DraftRecord => record(
  { id: 'd1', title: 'Invented cheque petition', versions: { [DEVICE]: 1 }, revision: 1 }, switchedBody(),
);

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

describe('an ordinary edit saved while the switches are off', () => {
  it('keeps the scan words, cheque dates, reference papers and register links of the stored record', async () => {
    setSwitches('on');
    expect(enabledSwitches()).toEqual({ scans: true, chequeDates: true, referencePapers: true, caseRegister: true });
    const { store, rows } = fakeStore([draft()]);
    const initial = (await store.get('d1'))!;

    // Switches off: the stored record loads into the working matter whole.
    setSwitches('');
    expect(enabledSwitches()).toEqual({ scans: false, chequeDates: false, referencePapers: false, caseRegister: false });
    const loaded = readMatter(initial.body);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const opened = loaded.matter;
    expect(opened.annexures[0]?.description).toBe('Scan of the receipt dated 4 May 2031');
    expect(opened.annexures[0]?.scanned).toBe(true);
    expect(opened.dateValues).toEqual(switchedBody().dateValues);
    expect(paperEntriesOf(opened)).toHaveLength(1);
    expect((opened as Record<string, unknown>).caseRegister).toEqual(switchedBody().caseRegister);

    // The same functions the workspace uses: change one fact's words, add a section, save.
    const options = {
      store, deviceId: DEVICE, draftId: 'd1', initial, now: () => NOW, newId: () => 'id-new',
    };
    const hook = renderHook(() => useMatterAutosave(options));
    const editedFacts = [{ ...opened.facts[0]!, text: 'The cheque was presented on 14 January 2031.' }];
    const next: MatterBodyV1 = markStale({ ...opened, facts: editedFacts }, ['f1'], 'a fact changed');
    const paragraph: Paragraph = { id: 'p-new', text: 'Invented ground of appeal.', factIds: ['f1'], basis: null };
    const withSection = takeParagraphIntoSection(next, 'grounds', paragraph, { at: NOW }, () => 'id-new');
    await act(async () => {
      hook.result.current.edit(withSection);
      expect(await hook.result.current.flush()).toBe(true);
    });
    expect(hook.result.current.notice).toBeNull();
    const saved = rows.get('d1')!.body as Record<string, unknown>;
    expect((saved.facts as { text: string }[])[0]!.text).toBe('The cheque was presented on 14 January 2031.');
    expect((saved.sections as Record<string, { revisions: { paragraphs: { text: string }[] }[] }>).grounds)
      .toBeDefined();

    // Switches on again: every stored switched word and value is still there, unchanged.
    setSwitches('on');
    expect(enabledSwitches()).toEqual({ scans: true, chequeDates: true, referencePapers: true, caseRegister: true });
    const again = readMatter(rows.get('d1')!.body);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.matter.annexures[0]?.description).toBe('Scan of the receipt dated 4 May 2031');
    expect(again.matter.annexures[0]?.scanned).toBe(true);
    expect(again.matter.dateValues).toEqual(switchedBody().dateValues);
    expect((again.matter as Record<string, unknown>).referencePapers).toEqual(switchedBody().referencePapers);
    expect(paperEntriesOf(again.matter)).toMatchObject([{ kind: 'paper', paper: { name: 'order-copy.pdf' } }]);
    expect((again.matter as Record<string, unknown>).caseRegister).toEqual(switchedBody().caseRegister);
    expect((again.matter as Record<string, unknown>).caseLink).toEqual(switchedBody().caseLink);
    hook.unmount();
  });

  it('keeps the cheque date values when the box is off and another date field is typed', async () => {
    setSwitches('');
    const { store, rows } = fakeStore([draft()]);
    const initial = (await store.get('d1'))!;
    const loaded = readMatter(initial.body);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    // The workspace's own date writer: one key of dateValues replaced, the rest spread.
    const next = { ...loaded.matter, dateValues: { ...(loaded.matter.dateValues ?? {}), notice_date: '2031-01-27' } };
    const options = {
      store, deviceId: DEVICE, draftId: 'd1', initial, now: () => NOW, newId: () => 'id-new',
    };
    const hook = renderHook(() => useMatterAutosave(options));
    await act(async () => {
      hook.result.current.edit(next);
      expect(await hook.result.current.flush()).toBe(true);
    });
    setSwitches('on');
    const back = readMatter(rows.get('d1')!.body);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.matter.dateValues).toEqual({ ...(switchedBody().dateValues as Record<string, string>), notice_date: '2031-01-27' });
    hook.unmount();
  });

  it('renaming the draft keeps every switched field of the record', async () => {
    setSwitches('');
    const { store, rows } = fakeStore([draft()]);
    const held = (await store.get('d1'))!;
    const renamed: DraftRecord = { ...held, meta: { ...held.meta, title: 'Invented cheque petition renamed' } };
    expect(await store.replaceIf('d1', { ...held.meta.versions }, renamed)).toBe(true);
    setSwitches('on');
    const read = (await store.get('d1'))!;
    expect(read.meta.title).toBe('Invented cheque petition renamed');
    expect(read.body).toEqual(switchedBody());
    expect(rows.get('d1')?.body).toEqual(switchedBody());
  });
});
