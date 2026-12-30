// The papers on trial (VITE_NEW_PAPERS): a saved draft of each one opens, prints, backs up, restores and syncs the
// same words with the switch off and on, and the pickers offer the trial papers only while the switch is on.
// Tests only, invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument } from '@arzi/core/document';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { applicationIdsFor } from '@arzi/core/filingApplications';
import { checkBackupPayload, decryptBackup, encryptBackup } from '@arzi/core/backup';
import { mergeDrafts } from '@arzi/core/drafts';
import type { BackupPayload } from '@arzi/core/types';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { syncDrafts } from '../sync/sync';
import { readNewPapersSetting, readReadyPapersSetting } from '../features/vakalatnama/vakalatnamaSetting';
import { readDraftTools } from './DraftTools';
import { readMatter } from './matterBody';
import { restoreBackup } from './restoreBackup';
import { useMatterAutosave } from './useMatterAutosave';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const AT = '2031-03-01T10:00:00.000Z';
const TRIAL = ['other_party_application', 'interim_order_application', 'writ_rejoinder_affidavit'] as const;
type TrialId = (typeof TRIAL)[number];

const ANSWERS: Record<TrialId, Record<string, string>> = {
  other_party_application: { filed_under: 'Order I Rule 10', main_case: 'Invented Writ Petition No. 12 of 2030', added_as: 'respondent' },
  interim_order_application: { filed_under: 'Section 151', main_case: 'Invented Writ Petition No. 12 of 2030', interim_order: 'Invented interim order words.' },
  writ_rejoinder_affidavit: { reply_being_answered: 'Invented counter affidavit.' },
};

const DATES: Record<TrialId, Record<string, string>> = {
  other_party_application: {},
  interim_order_application: { interim_order_date: '2031-02-10' },
  writ_rejoinder_affidavit: { filing_date: '2031-03-01' },
};

const FIELDS: Record<string, string> = {
  'vakalatnama.advocates': 'Invented Mira, 1234',
  'vakalatnama.address': 'Invented address, Court Road',
  'vakalatnama.mobile': 'Invented mobile number',
  'vakalatnama.place': 'Zentapur',
  'vakalatnama.date': '2031-03-01',
  'vakalatnama.settle': 'yes',
};

const HI_TEXT = 'यह जवाबी शपथपत्र का अनुवाद है।';

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' });

const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(`${sectionId}-p1`, text)] }],
});

const definitionOf = (id: TrialId) => ALL_DEFINITIONS.find((one) => one.id === id)!;

// A saved draft of the trial paper, every section written in invented words; the rejoinder affidavit in Hindi.
const trialMatter = (id: TrialId): MatterBodyV1 => {
  const hindi = id === 'writ_rejoinder_affidavit';
  const sections: Record<string, SectionDraft> = {};
  for (const one of definitionOf(id).sections) {
    sections[one.key] = sec(one.key, hindi ? `${one.key} ${HI_TEXT}` : `Invented ${one.key} words of ${id}.`);
  }
  return {
    ...emptyMatter(),
    docTypeId: id,
    draftLanguage: hindi ? 'hi' : 'en',
    draftNumerals: hindi ? 'devanagari' : 'latin',
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    bareFacts: 'The order was passed on 4 May 2031 by the invented court.',
    facts: [{ id: 'f1', text: 'The order was passed on 4 May 2031.', source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
    docAnswers: ANSWERS[id],
    dateValues: DATES[id],
    fieldValues: FIELDS,
    sections,
  };
};

const draftOf = (id: TrialId): DraftRecord => record(
  { id: `d-${id}`, title: `Invented ${id} draft`, versions: { [DEVICE]: 1 }, revision: 1 },
  trialMatter(id) as unknown as Record<string, unknown>,
);

// An ordinary edit through the workspace's own edit function: the first paragraph of the paper's first section
// and one fact get new words; the rest is untouched.
const edited = (m: MatterBodyV1, id: TrialId, text: string): MatterBodyV1 => {
  const key = definitionOf(id).sections[0]!.key as SectionId;
  const held = m.sections[key]!;
  const next: SectionDraft = {
    ...held,
    revisions: held.revisions.map((rev, at) => (at !== 0 ? rev
      : { ...rev, paragraphs: rev.paragraphs.map((one, j) => (j !== 0 ? one : { ...one, text })) })),
  };
  return { ...m, bareFacts: `${m.bareFacts} The clerk noted it.`, sections: { ...m.sections, [key]: next } };
};

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const printed = (m: MatterBodyV1): CaseDocument => {
  let n = 0;
  return buildCaseDocument({
    matter: m, document: m.docTypeId as never, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-03-05T09:00:00.000Z', newId: () => `n-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
};

const blockTexts = (block: CaseDocument['sections'][number]['blocks'][number]): string[] => {
  if (block.kind === 'pageBreak') return [];
  if (block.kind === 'table') return [...block.columns.map((c) => c.label), ...block.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))];
  return [block.label ?? '', ...block.runs.map((run) => run.text)];
};
const paperText = (doc: CaseDocument): string[] =>
  doc.sections.flatMap((section) => section.blocks.flatMap(blockTexts));

const enabled = () => readNewPapersSetting().enabled;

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

const approvalStore = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

afterEach(() => {
  vi.unstubAllEnvs();
  cleanup();
  localStorage.clear();
});

describe('a saved trial paper with the switch off and on', () => {
  it('offers the three trial papers in the settings reader only while VITE_NEW_PAPERS is on', () => {
    expect(readNewPapersSetting({})).toEqual({ enabled: false });
    expect(readNewPapersSetting({ VITE_NEW_PAPERS: 'off' })).toEqual({ enabled: false });
    expect(readNewPapersSetting({ VITE_NEW_PAPERS: 'on' })).toEqual({ enabled: true });
    vi.stubEnv('VITE_NEW_PAPERS', 'on');
    expect(enabled()).toBe(true);
    vi.stubEnv('VITE_NEW_PAPERS', '');
    expect(enabled()).toBe(false);
  });

  it('opens a saved draft of each trial paper and keeps docTypeId, docAnswers, fieldValues and sections', () => {
    vi.stubEnv('VITE_NEW_PAPERS', '');
    expect(enabled()).toBe(false);
    for (const id of TRIAL) {
      const held = draftOf(id);
      const read = readMatter(held.body);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.matter.docTypeId).toBe(id);
      expect(read.matter.docAnswers).toEqual(ANSWERS[id]);
      expect(read.matter.fieldValues).toEqual(FIELDS);
      expect(Object.keys(read.matter.sections)).toEqual(definitionOf(id).sections.map((one) => one.key));
      expect(read.matter.draftLanguage).toBe(id === 'writ_rejoinder_affidavit' ? 'hi' : 'en');

      // Switched on again: the same record reads the same way.
      vi.stubEnv('VITE_NEW_PAPERS', 'on');
      const again = readMatter(held.body);
      expect(again).toEqual(read);
      vi.stubEnv('VITE_NEW_PAPERS', '');
    }
  });

  it('saves an ordinary edit with the switch off and prints the same paper as with the switch on', async () => {
    for (const id of TRIAL) {
      vi.stubEnv('VITE_NEW_PAPERS', 'on');
      const before = draftOf(id);
      const withOn = readMatter(before.body);
      expect(withOn.ok).toBe(true);
      if (!withOn.ok) return;
      const initialText = paperText(printed(withOn.matter));

      // Switch off: open the record, make an ordinary edit through the workspace's own autosave, and save.
      vi.stubEnv('VITE_NEW_PAPERS', '');
      expect(enabled()).toBe(false);
      const { store, rows } = fakeStore([structuredClone(before)]);
      const initial = (await store.get(`d-${id}`))!;
      const opened = readMatter(initial.body);
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      const newWords = `Invented revised words of ${id}.`;
      const next = edited(opened.matter, id, newWords);
      const hook = renderHook(() => useMatterAutosave({
        store, deviceId: DEVICE, draftId: `d-${id}`, initial, now: () => NOW, newId: () => 'id-new',
      }));
      await act(async () => {
        hook.result.current.edit(next);
        expect(await hook.result.current.flush()).toBe(true);
      });
      expect(hook.result.current.notice).toBeNull();
      hook.unmount();

      // The stored record keeps the trial paper's own fields, and the edit is in it.
      const saved = rows.get(`d-${id}`)!;
      expect(saved.body.docTypeId).toBe(id);
      expect(saved.body.docAnswers).toEqual(ANSWERS[id]);
      expect(saved.body.fieldValues).toEqual(FIELDS);
      expect(saved.body.bareFacts).toBe(`${opened.matter.bareFacts} The clerk noted it.`);
      expect((saved.body.sections as Record<string, SectionDraft>)[definitionOf(id).sections[0]!.key]!
        .revisions[0]!.paragraphs[0]!.text).toBe(newWords);

      // It prints with the switch off: the edit is in the paper, every other word is as stored.
      const offRead = readMatter(saved.body);
      expect(offRead.ok).toBe(true);
      if (!offRead.ok) return;
      const offText = paperText(printed(offRead.matter));
      expect(offText).toContain(newWords);
      expect(initialText.join('\n')).not.toContain(newWords);
      const oldWords = opened.matter.sections[definitionOf(id).sections[0]!.key]!.revisions[0]!.paragraphs[0]!.text;
      expect(offText).not.toContain(oldWords);
      for (const word of initialText.filter((one) => one !== oldWords && one !== '')) expect(offText).toContain(word);

      // Switched on again: the same saved record prints the same paper, and reads as before the edit plus the edit.
      vi.stubEnv('VITE_NEW_PAPERS', 'on');
      expect(enabled()).toBe(true);
      const onRead = readMatter(saved.body);
      expect(onRead.ok).toBe(true);
      if (!onRead.ok) return;
      expect(paperText(printed(onRead.matter))).toEqual(offText);
      expect(onRead.matter.docTypeId).toBe(id);
      expect(onRead.matter.docAnswers).toEqual(ANSWERS[id]);
      expect(onRead.matter.fieldValues).toEqual(FIELDS);
      vi.stubEnv('VITE_NEW_PAPERS', '');
    }
  });

  it('keeps the trial paper in a backup and a restore, with the switch off and on', async () => {
    const password = 'correct ' + 'horse 1';
    vi.stubEnv('VITE_NEW_PAPERS', 'on');
    const drafts = TRIAL.map((id) => draftOf(id));
    const payload: BackupPayload = { schemaVersion: 1, exportedAt: NOW, drafts };

    const file = await encryptBackup(payload, password, { iterations: 1000 });
    const read = await decryptBackup(file, password) as BackupPayload;
    expect(read.drafts.map((one) => one.body.docTypeId)).toEqual([...TRIAL]);

    // Switched off: the check, a new backup and a restore keep every trial paper whole.
    vi.stubEnv('VITE_NEW_PAPERS', '');
    expect(enabled()).toBe(false);
    expect(checkBackupPayload(read).drafts.map((one) => one.body)).toEqual(drafts.map((one) => one.body));
    const fileOff = await encryptBackup(payload, password, { iterations: 1000 });
    const readOff = await decryptBackup(fileOff, password) as BackupPayload;
    const { store, rows } = fakeStore();
    const outcome = await restoreBackup(readOff.drafts, {
      store, merge: mergeDrafts, now: () => NOW, newId: () => 'copy-1', isCurrent: () => true, deviceId: DEVICE,
    });
    expect(outcome).toMatchObject({ imported: 3, failed: 0 });
    for (const id of TRIAL) expect(rows.get(`d-${id}`)?.body).toEqual(draftOf(id).body);

    // Switched on again: each restored draft reads as before, with its answers, particulars and sections.
    vi.stubEnv('VITE_NEW_PAPERS', 'on');
    expect(enabled()).toBe(true);
    for (const id of TRIAL) {
      const back = readMatter(rows.get(`d-${id}`)!.body);
      expect(back.ok).toBe(true);
      if (!back.ok) return;
      expect(back.matter.docTypeId).toBe(id);
      expect(back.matter.docAnswers).toEqual(ANSWERS[id]);
      expect(back.matter.fieldValues).toEqual(FIELDS);
      expect(Object.keys(back.matter.sections)).toEqual(definitionOf(id).sections.map((one) => one.key));
    }
  });

  it('syncs a trial paper with the switch off and keeps docTypeId, docAnswers, fieldValues and sections on the other device', async () => {
    vi.stubEnv('VITE_NEW_PAPERS', 'on');
    const drafts = TRIAL.map((id) => draftOf(id));
    const { store, rows } = fakeStore(drafts.map((one) => structuredClone(one)));
    const { files, drive } = memoryDrive();
    const report = await syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1', { deviceId: DEVICE });
    expect(report.uploaded).toBe(3);
    expect([...files.values()].map((one) => one.body.docTypeId)).toEqual([...TRIAL]);

    // Switched off: another device downloads each trial paper with every field intact.
    vi.stubEnv('VITE_NEW_PAPERS', '');
    expect(enabled()).toBe(false);
    const other = fakeStore();
    const downloaded = await syncDrafts(other.store, drive, mergeDrafts, () => NOW, () => 'copy-2', { deviceId: 'device-other' });
    expect(downloaded.downloaded).toBe(3);
    for (const id of TRIAL) {
      const one = other.rows.get(`d-${id}`)!;
      expect(one.body.docTypeId).toBe(id);
      expect(one.body.docAnswers).toEqual(ANSWERS[id]);
      expect(one.body.fieldValues).toEqual(FIELDS);
      expect(one.body.sections).toEqual(draftOf(id).body.sections);
    }

    // Switched on again: the local and downloaded records read as before.
    vi.stubEnv('VITE_NEW_PAPERS', 'on');
    expect(enabled()).toBe(true);
    for (const id of TRIAL) {
      expect(rows.get(`d-${id}`)?.body).toEqual(draftOf(id).body);
      const back = readMatter(other.rows.get(`d-${id}`)!.body);
      expect(back.ok).toBe(true);
      if (!back.ok) return;
      expect(back.matter.docTypeId).toBe(id);
      expect(back.matter.docAnswers).toEqual(ANSWERS[id]);
      expect(back.matter.fieldValues).toEqual(FIELDS);
    }
  });
});

describe('the pickers leave the trial papers out while the switch is off', () => {
  it('never offers a trial paper as another paper application, and names each one only for its own draft', () => {
    for (const definition of ALL_DEFINITIONS) {
      const ids = applicationIdsFor(definition.id);
      for (const trialId of TRIAL) {
        // A trial paper is its own draft's application only, and another paper never lists it.
        expect(ids.includes(trialId)).toBe(definition.id === trialId && definition.family === 'application');
      }
    }
    for (const trialId of ['other_party_application', 'interim_order_application'] as const) {
      expect(applicationIdsFor('petition')).not.toContain(trialId);
      expect(applicationIdsFor(undefined)).not.toContain(trialId);
    }
    expect(applicationIdsFor('writ_rejoinder_affidavit')).toEqual(['main']);
  });

  it('offers the vakalatnama tool only when the switch is on', () => {
    expect(readDraftTools({})).not.toContain('vakalatnama');
    expect(readDraftTools({ VITE_NEW_PAPERS: 'off' })).not.toContain('vakalatnama');
    expect(readDraftTools({ VITE_NEW_PAPERS: 'on' })).toContain('vakalatnama');
  });

  it('lists the new-draft picker without the trial papers while the switch is off', async () => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    window.history.replaceState(null, '', '/');
    const store = fakeStore([record({ id: 'd1', title: 'Invented trial drafts' }, {})]).store;
    vi.stubEnv('VITE_NEW_PAPERS', '');
    vi.resetModules();
    try {
      const [{ App: FreshApp }, fakes] = await Promise.all([import('./App'), import('./appFakes')]);
      render(
        <FreshApp
          auth={fakes.fakeAuth(fakes.sessionA).auth}
          relay={fakes.fakeRelay({ ok: true, data: fakes.meOk })}
          openStore={async () => store}
          deviceIdFor={() => fakes.DEVICE}
          startSync={fakes.fakeStartSync().startSync}
          clientId="test-client-id"
          today={() => '2026-12-12'}
          now={() => fakes.NOW}
          newId={() => 'new-1'}
          approval={approvalStore()}
        />,
      );
      const nav = await screen.findByRole('navigation', { name: 'Main' });
      await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
      await userEvent.click(await screen.findByRole('button', { name: '+ New draft' }));
      await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
      const picker = await screen.findByLabelText('Document type');
      const off = within(picker).getAllByRole('option').map((option) => (option as HTMLOptionElement).value);
      expect(TRIAL.filter((id) => off.includes(id))).toEqual([]);
      expect([...['petition', 'stay'], ...off]).toEqual(GROUPED_IDS.filter((id) => !ALL_TRIAL.includes(id)));
    } finally {
      cleanup();
      vi.resetModules();
    }
  });

  it('lists the new-draft picker with the trial papers while the switch is on', async () => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    window.history.replaceState(null, '', '/');
    const store = fakeStore([record({ id: 'd1', title: 'Invented trial drafts' }, {})]).store;
    vi.stubEnv('VITE_NEW_PAPERS', 'on');
    vi.resetModules();
    try {
      const [{ App: FreshApp }, fakes] = await Promise.all([import('./App'), import('./appFakes')]);
      render(
        <FreshApp
          auth={fakes.fakeAuth(fakes.sessionA).auth}
          relay={fakes.fakeRelay({ ok: true, data: fakes.meOk })}
          openStore={async () => store}
          deviceIdFor={() => fakes.DEVICE}
          startSync={fakes.fakeStartSync().startSync}
          clientId="test-client-id"
          today={() => '2026-12-12'}
          now={() => fakes.NOW}
          newId={() => 'new-1'}
          approval={approvalStore()}
        />,
      );
      const nav = await screen.findByRole('navigation', { name: 'Main' });
      await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
      await userEvent.click(await screen.findByRole('button', { name: '+ New draft' }));
      await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
      const picker = await screen.findByLabelText('Document type');
      const on = within(picker).getAllByRole('option').map((option) => (option as HTMLOptionElement).value);
      expect(TRIAL.filter((id) => on.includes(id))).toEqual([...TRIAL]);
      expect([...['petition', 'stay'], ...on]).toEqual(GROUPED_IDS);
      const labels = within(picker).getAllByRole('option').map((option) => option.textContent ?? '');
      for (const id of TRIAL) expect(labels.some((one) => one.includes(definitionOf(id).title))).toBe(true);
    } finally {
      cleanup();
      vi.resetModules();
    }
  });
});

const ALL_TRIAL = ALL_DEFINITIONS.filter((one) => one.trial === true).map((one) => one.id);
const READY_IDS = ['other_party_application', 'interim_order_application', 'writ_rejoinder_affidavit', 'criminal_application'];

// The picker lists the papers under the five headings in the agreed order, keeping the registry order inside each
// heading. These assertions used to expect one flat registry order; the heading list is the rule now.
const GROUPED_IDS = [
  'petition',
  'stay', 'misc_application', 'condonation_application', 'early_hearing_application', 'amendment_application',
  'substitution_application', 'interim_relief_application', 'injunction_application', 'other_party_application',
  'interim_order_application', 'criminal_application',
  'first_appeal', 'second_appeal', 'fafo', 'special_appeal',
  'replication', 'rejoinder', 'evidence_affidavit', 'counter_affidavit', 'writ_rejoinder_affidavit',
  'notice_tpa_106', 'notice_ni_138',
];

describe('the four ready papers can be switched on without the vakalatnama', () => {
  it('keeps every trial paper and the vakalatnama off when no switch is set', () => {
    expect(readNewPapersSetting({}).enabled).toBe(false);
    expect(readReadyPapersSetting({}).enabled.size).toBe(0);
    expect(readDraftTools({})).not.toContain('vakalatnama');
    expect([...ALL_TRIAL].sort()).toEqual([...READY_IDS].sort());
  });

  it('turns on only the listed ready papers and keeps the vakalatnama off', () => {
    const env = { VITE_READY_PAPERS: READY_IDS.join(', ') };
    expect([...readReadyPapersSetting(env).enabled].sort()).toEqual([...READY_IDS].sort());
    expect(readNewPapersSetting(env).enabled).toBe(false);
    expect(readDraftTools(env)).not.toContain('vakalatnama');
    expect([...readDraftTools({ VITE_NEW_PAPERS: 'on' })]).toContain('vakalatnama');
  });

  it('lists exactly the four ready papers in the new-draft picker and no vakalatnama tool', async () => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    window.history.replaceState(null, '', '/');
    const store = fakeStore([record({ id: 'd1', title: 'Invented trial drafts' }, {})]).store;
    vi.stubEnv('VITE_NEW_PAPERS', '');
    vi.stubEnv('VITE_READY_PAPERS', READY_IDS.join(','));
    vi.resetModules();
    try {
      const [{ App: FreshApp }, fakes] = await Promise.all([import('./App'), import('./appFakes')]);
      render(
        <FreshApp
          auth={fakes.fakeAuth(fakes.sessionA).auth}
          relay={fakes.fakeRelay({ ok: true, data: fakes.meOk })}
          openStore={async () => store}
          deviceIdFor={() => fakes.DEVICE}
          startSync={fakes.fakeStartSync().startSync}
          clientId="test-client-id"
          today={() => '2026-12-12'}
          now={() => fakes.NOW}
          newId={() => 'new-1'}
          approval={approvalStore()}
        />,
      );
      const nav = await screen.findByRole('navigation', { name: 'Main' });
      await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
      await userEvent.click(await screen.findByRole('button', { name: '+ New draft' }));
      await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
      const picker = await screen.findByLabelText('Document type');
      const offered = within(picker).getAllByRole('option').map((option) => (option as HTMLOptionElement).value);
      expect(offered.filter((id) => ALL_TRIAL.includes(id)).sort()).toEqual([...READY_IDS].sort());
      expect([...['petition', 'stay'], ...offered]).toEqual(GROUPED_IDS);
      expect(readDraftTools({ VITE_READY_PAPERS: READY_IDS.join(',') })).not.toContain('vakalatnama');
    } finally {
      cleanup();
      vi.resetModules();
    }
  });
});
