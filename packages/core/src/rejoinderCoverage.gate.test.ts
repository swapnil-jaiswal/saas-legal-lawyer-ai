// The rejoinder affidavit says before the download which counter paragraph a confirmed fact answers is not yet
// answered, as a warning only; a preliminary section with nothing to answer is not counted as missing.
import { describe, expect, it } from 'vitest';
import { exportGate } from './exportGate';
import { COURT_TEMPLATE_DATA } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';
import type { ExportGateInput } from './export';
import type { Fact, MatterBodyV1, Paragraph, SectionDraft } from './matter';

const AT = '2099-01-01T00:00:00.000Z';
const DOC = 'writ_rejoinder_affidavit';
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const fact = (id: string, text: string): Fact => ({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT });
const para = (id: string, text: string, factIds: string[]): Paragraph => ({ id, text, factIds, basis: null });
const sec = (sectionId: string, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [
    fact('f4', 'Counter paragraph 4 denies the possession of the plot.'),
    fact('f6', 'Counter paragraph 6 says the notice was served.'),
    fact('f8', 'Counter paragraph 8 relies on ration cards; no inquiry report exists.'),
  ],
  chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Zq 1 of 2030', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
    counselFor: 'petitioner', place: 'Invented Town', date: '2030-01-10' },
  sections: {
    rejoinder_para_wise: sec('rejoinder_para_wise', [
      para('p1', 'That paragraph 4 of the counter affidavit is denied.', ['f4']),
      para('p2', 'That the notice was served as stated.', ['f6']),
    ]),
    verification: sec('verification', [para('v1', 'I verify the contents of the above reply.', [])]),
  },
  docTypeId: DOC,
});
const gate = (m: MatterBodyV1) => exportGate({
  matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: DOC,
} as ExportGateInput);

describe('rejoinder coverage before download', () => {
  it('warns with the counter paragraph left unanswered, and does not block', () => {
    const g = gate(matter());
    expect(g.items.find((item) => item.id === 'counter_paragraphs_unanswered'))
      .toMatchObject({ status: 'warn', detail: ['Counter paragraph 8 is not answered'] });
    expect(g.blockedBy).not.toContain('counter_paragraphs_unanswered');
  });

  it('is quiet once a paragraph rests on the fact about that counter paragraph', () => {
    const m = matter();
    m.sections.rejoinder_para_wise = sec('rejoinder_para_wise', [
      para('p1', 'That paragraph 4 of the counter affidavit is denied.', ['f4']),
      para('p2', 'That the notice was served as stated.', ['f6']),
      para('p3', 'That the ration cards are denied and no inquiry report exists.', ['f8']),
    ]);
    const item = gate(m).items.find((one) => one.id === 'counter_paragraphs_unanswered');
    expect(item).toMatchObject({ status: 'pass', detail: [] });
  });

  it('does not count a preliminary section with nothing to answer as missing', () => {
    const item = gate(matter()).items.find((one) => one.id === 'sections_missing');
    expect(item?.detail).not.toContain('rejoinder_preliminary');
  });
});
