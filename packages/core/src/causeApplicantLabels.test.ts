// The five general applications name their sides Applicant and Opposite party in the cause title, the memo of
// parties, the Hindi forms and the vakalatnama; the excluded papers and a drafted section keep their words.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument, definitionFor } from './buildDocument';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { COURT_TEMPLATE_DATA } from './templateData';
import { emptyMatter } from './matterOps';
import { PAPER_CHOICES_KEY } from './paperChoices';
import { causeTitleContextFor } from './causeTitleContext';
import type { CourtTemplateV1 } from './courtFormat';
import type { CaseDocument, DocBlock } from './document';
import type { MatterBodyV1, Party, SectionDraft } from './matter';
import type { PartValues } from './export';

const NOW = '2030-01-10T10:00:00.000Z';
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' });
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' };
const FIVE = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application'] as const;
const sec = (sectionId: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' }] }],
});
const matter = (docTypeId: MatterBodyV1['docTypeId'], lang: 'en' | 'hi', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId, draftLanguage: lang,
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar')],
  ...over,
});
const build = (m: MatterBodyV1, document: string): CaseDocument => {
  let n = 0;
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented', labels: new Map(), values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
};
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return [];
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')));
  return [b.runs.map((r) => r.text).join('')];
});
const causeTexts = (doc: CaseDocument): string[] => doc.sections
  .filter((s) => s.part === 'cause_title' || s.sectionId === 'cause_title')
  .flatMap((s) => texts(s.blocks));

describe('applicant and opposite party labels for the five general applications', () => {
  it('prints the right plural for Applicant and Opposite party when the label follows the party count', () => {
    for (const id of FIVE) {
      const m = { ...matter(id, 'en', {
        [PAPER_CHOICES_KEY]: { partyLabelsByCount: true },
        parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p2', 'petitioner', 2, 'Invented Second'),
          party('r1', 'respondent', 1, 'Mirel Tandakar'), party('r2', 'respondent', 2, 'Invented Third')],
      } as Partial<MatterBodyV1>) };
      const cause = causeTexts(build(m, id));
      expect(cause, id).toContain('…Applicants');
      expect(cause, id).toContain('…Opposite parties');
      expect(cause, id).not.toContain('…Opposite partys');
      expect(cause.join('\n'), id).not.toMatch(/Petitioner|Respondent/);
    }
  });

  it('names the sides Applicant and Opposite party in the Hindi forms of the memo of parties and the cause title', () => {
    for (const id of FIVE) {
      const m = matter(id, 'hi');
      const def = definitionFor(id)!;
      expect(causeTitleContextFor(def, m).partyLabels, id).toEqual({
        petitioner: '…Applicant(s)', respondent: '…Opposite party(s)',
      });
      const doc = build(m, id);
      expect(texts(doc.sections.find((s) => s.part === 'cause_title')!.blocks).join('\n'), id)
        .not.toMatch(/याचिकाकर्ता|प्रतिवादी/);
    }
  });

  it('prints the same labels in the memo of parties, English and Hindi', () => {
    for (const id of FIVE) {
      for (const lang of ['en', 'hi'] as const) {
        const m = matter(id, lang);
        const def = definitionFor(id)!;
        let n = 0;
        const ctx = { matter: m, template: tpl(), labels: new Map<string, string>(), values: VALUES,
          ...causeTitleContextFor(def, m) };
        const memo = texts(buildPart('memo_of_parties', ctx, () => `id-${++n}`).blocks);
        if (lang === 'en') {
          expect(memo, id).toContain('…Applicant(s)');
          expect(memo, id).toContain('…Opposite party(s)');
        } else {
          expect(memo, id).toContain('…आवेदक(गण)');
          expect(memo, id).toContain('…प्रत्यर्थी(गण)');
        }
        expect(memo.join('\n'), `${id} ${lang}`).not.toMatch(/Petitioner|Respondent|याचिकाकर्ता|प्रतिवादी/);
      }
    }
  });

  it('leaves a drafted sentence that says the petitioner untouched when the labels change', () => {
    const drafted = 'The petitioner submits that the opposite party be heard.';
    const m = matter('misc_application', 'en', {
      sections: { application: sec('application', drafted),
        application_affidavit: sec('application_affidavit', 'The petitioner affirms this affidavit.') },
    });
    const doc = build(m, 'misc_application');
    const all = texts(doc.sections.flatMap((s) => (s.blocks))).join('\n');
    expect(all).toContain(drafted);
    expect(all).toContain('The petitioner affirms this affidavit.');
    expect(causeTexts(doc)).toContain('…Applicant(s)');
    expect(causeTexts(doc)).toContain('…Opposite party(s)');
  });

  it('keeps the excluded papers and a writ petition exactly as they print today', () => {
    for (const id of ['petition', 'interim_relief_application', 'other_party_application',
      'interim_order_application', 'injunction_application', 'criminal_application'] as const) {
      const en = causeTexts(build(matter(id, 'en'), id));
      const hi = causeTexts(build(matter(id, 'hi'), id));
      if (id === 'criminal_application') {
        expect(en, id).toContain('…Applicant(s)');
        expect(en, id).toContain('…Opposite party');
        expect(hi, id).toContain('…आवेदक(गण)');
        expect(hi, id).toContain('…प्रत्यर्थी');
      } else if (id === 'injunction_application') {
        expect(en, id).toContain('Plaintiff');
        expect(en, id).toContain('Defendant');
      } else {
        expect(en, id).toContain('…Petitioner(s)');
        expect(en, id).toContain('…Respondent(s)');
        expect(hi, id).toContain('…याचिकाकर्ता(गण)');
        expect(hi, id).toContain('…प्रतिवादी(गण)');
      }
    }
  });
});
