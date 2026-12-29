// One party of a side becomes several, or several become one: the note before the download (party_count) already
// names the paper's own word for that side, so the section is NOT marked stale as well and must not be marked twice.
// The one direction that stays silent in the note (one of several respondents) is no fault there and stays silent
// here too. The mark, where one is made for another reason, is a note and never a stop. Invented data only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DocumentId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { notesBeforeDownload } from '@arzi/core/notesBeforeDownload';
import { markForParties } from './partyMarks';

const NOW = '2026-01-01T00:00:00.000Z';
const party = (id: string, name: string, role: Party['role'] = 'petitioner', over: Partial<Party> = {}): Party =>
  ({ id, role, order: 1, name, aliases: [], description: '', ...over });
const section = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: 'invented-model', promptVersion: null,
    paragraphs: [{ id: `p-${sectionId}`, text, factIds: [], basis: 'records' }] }] });
const draft = (parties: Party[], text: string, docTypeId: DocumentId = 'petition',
  sectionId: SectionId = 'facts'): MatterBodyV1 =>
  ({ ...emptyMatter(), docTypeId, parties, sections: { [sectionId]: section(sectionId, text) } });
const countNotes = (m: MatterBodyV1, document: DocumentId = 'petition') =>
  notesBeforeDownload({ matter: m, document, template: null, left: [] })
    .filter((note) => note.kind === 'party_count').map((note) => note.detail);

const P1 = party('p-1', 'Zorvan Quillfeather');
const P2 = party('p-2', 'Mirel Tandakar');
const P3 = party('p-3', 'Ruvin Mosswell');
const P4 = party('p-4', 'Tessa Morrow');
const R1 = party('r-1', 'Harn Vellin', 'respondent');
const R2 = party('r-2', 'Qorvin Lampleaf', 'respondent');

/** A register edited once from `before` to `after`, and the section as it then stands. */
const edited = (before: Party[], after: Party[], text: string, docTypeId: DocumentId = 'petition',
  sectionId: SectionId = 'facts') => {
  const base = draft(before, text, docTypeId, sectionId);
  const held = markForParties(null, base, { ...base, parties: after });
  return { matter: held.left, section: held.left.sections[sectionId]! };
};

describe('one of a side becomes several, or several become one: the note before download says it, not a mark', () => {
  it.each([
    ['one petitioner becomes two, text singular', [P1, R1], [P1, P2, R1], 'The petitioner states that the order is bad.',
      'petition', 'facts', 'many_petitioners'],
    ['two petitioners become one, text plural', [P1, P2, R1], [P1, R1], 'The petitioners state that the order is bad.',
      'petition', 'facts', 'one_petitioner'],
    ['two respondents become one, text plural', [P1, R1, R2], [P1, R1], 'The respondents state that the order is good.',
      'petition', 'facts', 'one_respondent'],
    ['a changed role respondent to petitioner makes two', [P1, R1], [P1, party('r-1', 'Harn Vellin', 'petitioner')],
      'The petitioner states that the order is bad.', 'petition', 'facts', 'many_petitioners'],
    ['a changed role petitioner to respondent leaves one', [P1, P2, R1],
      [P1, party('p-2', 'Mirel Tandakar', 'respondent'), R1], 'The petitioners state that the order is bad.',
      'petition', 'facts', 'one_petitioner'],
    ['Hindi petitioner becomes two', [P1, R1], [P1, P2, R1], 'याचिकाकर्ता का कथन है।', 'petition', 'facts',
      'many_petitioners'],
    ['Hindi petitioners become one', [P1, P2, R1], [P1, R1], 'याचिकाकर्तागण का कथन है।', 'petition', 'facts',
      'one_petitioner'],
    ['Hindi respondents become one', [P1, R1, R2], [P1, R1], 'प्रतिवादियों का कथन है।', 'petition', 'facts',
      'one_respondent'],
    ['appeal appellants become two', [P1, R1], [P1, P2, R1], 'The appellant states so.', 'first_appeal' as DocumentId,
      'facts', 'many_appellants'],
    ['bail applicant becomes two', [P1, R1], [P1, P2, R1], 'The applicant states so.',
      'criminal_application' as DocumentId, 'application' as SectionId, 'many_applicants'],
    ['bail applicants become one', [P1, P2, R1], [P1, R1], 'The applicants state so.',
      'criminal_application' as DocumentId, 'application' as SectionId, 'one_applicant'],
    ['suit plaintiffs become two', [P1, R1], [P1, P2, R1], 'The plaintiff states so.', 'replication' as DocumentId,
      'reply' as SectionId, 'many_plaintiffs'],
    ['suit defendants become one', [P1, R1, R2], [P1, R1], 'The defendants state so.', 'replication' as DocumentId,
      'reply' as SectionId, 'one_defendant'],
    ['notice senders become two', [P1, R1], [P1, P2, R1], 'The sender states so.', 'notice_tpa_106' as DocumentId,
      'notice_body' as SectionId, 'many_senders'],
    ['notice addressees become one', [P1, R1, R2], [P1, R1], 'The addressees state so.', 'notice_tpa_106' as DocumentId,
      'notice_body' as SectionId, 'one_addressee'],
    ['Hindi applicant becomes two', [P1, R1], [P1, P2, R1], 'यह कि आवेदक ने कहा।', 'criminal_application' as DocumentId,
      'application' as SectionId, 'many_applicants'],
  ])('%s', (_why, before, after, text, docTypeId, sectionId, detail) => {
    const { matter, section: now } = edited(before as Party[], after as Party[], text, docTypeId as DocumentId,
      sectionId as SectionId);
    expect(now.status).toBe('approved');
    expect(countNotes(matter, docTypeId as DocumentId)).toContain(detail);
  });
});

describe('stays silent: a false mark on every section is worse than one missed', () => {
  it('does not mark one of several respondents: the note treats that as no fault', () => {
    const { matter, section: now } = edited([P1, R1], [P1, R1, R2], 'The respondent states that the order is good.');
    expect(now.status).toBe('approved');
    expect(countNotes(matter)).toEqual([]);
  });

  it('does not mark one of several opposite parties', () => {
    const { matter, section: now } = edited([P1, R1], [P1, R1, R2], 'The opposite party states so.',
      'criminal_application' as DocumentId, 'application' as SectionId);
    expect(now.status).toBe('approved');
    expect(countNotes(matter, 'criminal_application' as DocumentId)).toEqual([]);
  });

  it('does not mark a step from three to four', () => {
    const { matter, section: now } = edited([P1, P2, P3, R1], [P1, P2, P3, P4, R1], 'The petitioners state so.');
    expect(now.status).toBe('approved');
    expect(countNotes(matter)).toEqual([]);
  });

  it.each([
    ['an empty row', [P1, R1], [P1, party('n', ''), R1], 'The petitioner states so.'],
    ['a new party without a chosen role', [P1, R1],
      [P1, party('n', 'New Person', 'other_person', { roleChosen: false }), R1], 'The petitioner states so.'],
    ['a reorder', [P1, P2, R1], [P2, P1, R1], 'The petitioners state so.'],
    ['a corrected spelling', [party('p-1', 'Zorvan Quilfeather'), R1], [P1, R1], 'The petitioner states so.'],
    ['petitioner No. 1', [P1, P2, R1], [P1, P2], 'The petitioner No. 1 states so.'],
  ])('does not mark %s and gives no count note', (_why, before, after, text) => {
    const { matter, section: now } = edited(before as Party[], after as Party[], text);
    expect(now.status).toBe('approved');
    expect(countNotes(matter)).toEqual([]);
  });
});
