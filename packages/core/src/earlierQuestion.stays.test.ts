// The plain-no press on the Brief step stores a dismissal marker only. That marker must never travel to a model,
// must come back on a saved draft, and must survive a backup or an import without an error.
// Every name and sentence here is invented for the test.
import { describe, expect, it } from 'vitest';
import { emptyMatter, parseMatterBody, CASE_DETAIL_FIELDS } from './matterOps';
import { buildSectionRequest } from './sections';
import { earlierPetitionQuestion } from './filingChoices';
import { encryptBackup, decryptBackup } from './backup';
import type { MatterBodyV1, SectionDraft } from './matter';
import type { BackupPayload, DraftRecord } from './types';

const AT = '2030-01-02T10:00:00Z';
const PLAIN_NO = { key: 'earlier_proceedings', answer: 'No', notApplicable: false, answeredAt: AT } as const;

const section = (): SectionDraft => ({
  sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'Invented paragraph one.', factIds: [], basis: null }] }],
});

const base = (): MatterBodyV1 => ({
  ...emptyMatter(), paperLayout: 2, caseDetails: {}, interview: [{ ...PLAIN_NO }], sections: { facts: section() },
});

// The same edit MatterWorkspace makes when the advocate presses No on the question.
const pressed = (m: MatterBodyV1): MatterBodyV1 => ({
  ...m, caseDetails: { ...(m.caseDetails ?? {}), earlierQuestionDismissed: 'No' },
});

const request = (m: MatterBodyV1, instruction: string | null): string => JSON.stringify(buildSectionRequest({
  m, matterId: 'mat-1', sectionId: 'facts', instruction, requestId: 'req-1',
  passageText: () => null, today: '2030-01-10',
}));

describe('earlierQuestionDismissed never leaves the app', () => {
  it('leaves the first-draft request byte for byte the same before and after the press on No', () => {
    const before = base();
    expect(earlierPetitionQuestion(before)).toBe(true);
    const after = pressed(before);
    expect(earlierPetitionQuestion(after)).toBe(false);
    const a = request(before, null);
    const b = request(after, null);
    expect(b).toBe(a);
    expect(a).not.toContain('earlierQuestionDismissed');
  });

  it('leaves the redraft request byte for byte the same before and after the press on No', () => {
    const before = base();
    const after = pressed(before);
    const a = request(before, 'Make it shorter');
    const b = request(after, 'Make it shorter');
    expect(JSON.parse(a).task).toBe('revise_section');
    expect(b).toBe(a);
    expect(a).not.toContain('earlierQuestionDismissed');
  });

  it('is not one of the stored case-detail text fields sent anywhere', () => {
    expect(CASE_DETAIL_FIELDS as readonly string[]).not.toContain('earlierQuestionDismissed');
  });
});

describe('earlierQuestionDismissed on a saved draft, a backup and an import', () => {
  it('opens again from a saved draft with the question still gone', () => {
    const saved = JSON.parse(JSON.stringify(pressed(base()))) as Record<string, unknown>;
    const parsed = parseMatterBody(saved);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.matter.caseDetails?.earlierQuestionDismissed).toBe('No');
    expect(earlierPetitionQuestion(parsed.matter)).toBe(false);
  });

  it('is kept through a backup file without an error', async () => {
    const PHRASE = 'invented ' + 'pass phrase 1';
    const record: DraftRecord = {
      schemaVersion: 1,
      meta: { id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
        orderNote: '', paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { devA: 1 }, revision: 1, deleted: false },
      body: { text: 'placeholder body', ...(pressed(base()) as unknown as Record<string, unknown>) },
    };
    const payload: BackupPayload = { schemaVersion: 1, exportedAt: AT, drafts: [record] };
    const file = await encryptBackup(payload, PHRASE, { iterations: 1000 });
    expect(await decryptBackup(file, PHRASE)).toEqual(payload);
  });

  it('survives an import whose stored value is a wrong type, kept or dropped, without an error', () => {
    const body = { ...pressed(base()), caseDetails: { earlierQuestionDismissed: 7 } } as unknown as Record<string, unknown>;
    const parsed = parseMatterBody(body);
    expect(parsed.ok).toBe(true);
  });

  it('imports an older draft that never had the field, with the question standing again', () => {
    const body = { ...base() } as Record<string, unknown>;
    delete (body.caseDetails as Record<string, unknown>).earlierQuestionDismissed;
    const parsed = parseMatterBody(body);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(earlierPetitionQuestion(parsed.matter)).toBe(true);
  });
});
