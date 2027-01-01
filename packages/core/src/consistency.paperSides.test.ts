// The role check reads the paper's own side words for a new draft that is not a notice, beside the existing words.
// Invented names and words only.
import { describe, expect, it } from 'vitest';
import { findContradictions } from './consistency';
import { DEFAULT_TEMPLATE } from './template';
import type { MatterBodyV1, Party, SectionDraft } from './matter';

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' });
const sec = (text: string): SectionDraft => ({ sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2030-01-15T12:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'f1', text, factIds: [], basis: null }] }] });
const matter = (id: string, text: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 2, 'Mirel Tandakar')],
  facts: [], chronology: [], annexures: [], interview: [], sections: { facts: sec(text) }, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [], docTypeId: id as MatterBodyV1['docTypeId'],
  draftLanguage: 'en', paperLayout: 2, applicationSides: 'applicant', ...over,
});
const kinds = (m: MatterBodyV1): string[] => findContradictions(m, DEFAULT_TEMPLATE, () => 'c').map((c) => c.kind);

describe('role check: the paper\'s own side words', () => {
  it('an injunction application: plaintiff beside a respondent is one note, beside the petitioner none', () => {
    expect(kinds(matter('injunction_application', 'The plaintiff [[PARTY_2]] served notice'))).toEqual(['party_role_mismatch']);
    expect(kinds(matter('injunction_application', 'The plaintiff [[PARTY_1]] served notice'))).toEqual([]);
  });

  it('a Hindi suit: वादी beside the respondent is one note', () => {
    expect(kinds(matter('injunction_application', 'वादी [[PARTY_2]] ने सूचना दी।', { draftLanguage: 'hi' })))
      .toEqual(['party_role_mismatch']);
    expect(kinds(matter('injunction_application', 'वादी [[PARTY_1]] ने सूचना दी।', { draftLanguage: 'hi' }))).toEqual([]);
  });

  it('a general application moved by the respondent: the mover called applicant raises none', () => {
    const m = matter('misc_application', 'The applicant [[PARTY_2]] seeks relief', {
      parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar')],
    });
    expect(kinds(m)).toEqual([]);
  });

  it('an appeal: plaintiff and defendant never warn, the appellant beside a respondent does', () => {
    expect(kinds(matter('first_appeal', 'the plaintiff [[PARTY_2]] had sued'))).toEqual([]);
    expect(kinds(matter('first_appeal', 'the defendant [[PARTY_2]] had sued'))).toEqual([]);
    expect(kinds(matter('first_appeal', 'the appellant [[PARTY_2]]'))).toEqual(['party_role_mismatch']);
  });

  it('a petition and an old draft stay as today', () => {
    expect(kinds(matter('petition', 'The petitioner [[PARTY_2]] served notice'))).toEqual(['party_role_mismatch']);
    expect(kinds(matter('injunction_application', 'The plaintiff [[PARTY_2]] served notice', { paperLayout: undefined })))
      .toEqual([]);
    expect(kinds(matter('first_appeal', 'the plaintiff [[PARTY_2]] had sued', { paperLayout: undefined }))).toEqual([]);
  });

  it('no note in a quotation or in a sentence on another case or the court below', () => {
    expect(kinds(matter('injunction_application', 'He said "the plaintiff [[PARTY_2]] served notice."')))
      .toEqual([]);
    expect(kinds(matter('injunction_application', 'In the earlier suit the plaintiff [[PARTY_2]] served notice.')))
      .toEqual([]);
    expect(kinds(matter('injunction_application', 'The court below called the plaintiff [[PARTY_2]] a trespasser.')))
      .toEqual([]);
  });

  it('a notice keeps today\'s words only', () => {
    expect(kinds(matter('notice_tpa_106', 'The plaintiff [[PARTY_2]] served notice'))).toEqual([]);
  });

  it('more than one output for the same check does not leak state', () => {
    const m = matter('injunction_application', 'The plaintiff [[PARTY_2]] served notice');
    expect(kinds(m)).toEqual(['party_role_mismatch']);
    expect(kinds(m)).toEqual(['party_role_mismatch']);
  });
});
