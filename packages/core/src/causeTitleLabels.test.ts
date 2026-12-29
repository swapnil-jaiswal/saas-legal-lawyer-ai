// Cause-title side labels: appeals print Appellant and Respondent in English and Hindi; the five general
// applications print Applicant and Opposite party while the excluded papers keep the template's Petitioner and
// Respondent (the main case is not chosen explicitly yet); the injunction, replication and evidence affidavit keep
// the labels they print today. The existing partyLabelsByCount choice keeps working for the new labels.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument, definitionFor } from './buildDocument';
import { causeTitleContextFor } from './causeTitleContext';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { COURT_TEMPLATE_DATA } from './templateData';
import { emptyMatter } from './matterOps';
import { PAPER_CHOICES_KEY } from './paperChoices';
import type { CourtTemplateV1 } from './courtFormat';
import type { CaseDocument, DocBlock } from './document';
import type { MatterBodyV1, Party } from './matter';
import type { PartValues } from './export';

const NOW = '2030-01-10T10:00:00.000Z';
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' });
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' };

const APPEALS = ['first_appeal', 'second_appeal', 'fafo', 'special_appeal'] as const;
const APPLICATION_IDS = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application', 'interim_relief_application'] as const;

const matter = (docTypeId: MatterBodyV1['docTypeId'], lang: 'en' | 'hi', over: Partial<MatterBodyV1> = {}):
  MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId,
  draftLanguage: lang,
  applicationSides: 'applicant',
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

describe('cause-title side labels', () => {
  it('prints Appellant and Respondent in the cause title of every appeal in English', () => {
    for (const id of APPEALS) {
      const cause = causeTexts(build(matter(id, 'en'), id));
      expect(cause, id).toContain('…Appellant(s)');
      expect(cause, id).toContain('…Respondent(s)');
      expect(cause, id).not.toContain('…Petitioner(s)');
    }
  });

  it('prints the Hindi words for Appellant and Respondent with the bracket plural', () => {
    for (const id of APPEALS) {
      const cause = causeTexts(build(matter(id, 'hi'), id));
      expect(cause, id).toContain('…अपीलार्थी(गण)');
      expect(cause, id).toContain('…प्रतिवादी(गण)');
      expect(cause, id).not.toContain('…Appellant(s)');
      expect(cause, id).not.toContain('…Petitioner(s)');
    }
  });

  // Built the way the workspace builds an application draft: docTypeId is the application's own id. No answer, not
  // even one that names an appeal, changes the pair: the main case is not chosen explicitly yet.
  it('gives the five general applications Applicant and Opposite party, and keeps interim relief Petitioner and Respondent, whatever the main-case answer says', () => {
    const APPLICANT_APPS = ['misc_application', 'condonation_application', 'early_hearing_application',
      'amendment_application', 'substitution_application'] as const;
    for (const app of APPLICATION_IDS) {
      for (const over of [{}, { docAnswers: { main_case: '' } }, { docAnswers: { main_case: 'Writ Petition No. 7 of 2091' } },
        { docAnswers: { main_case: 'Appealing facts were noted' } }, { docAnswers: { main_case: 'First Appeal No. 12 of 2091' } }]) {
        const en = causeTexts(build(matter(app, 'en', over), app));
        if ((APPLICANT_APPS as readonly string[]).includes(app)) {
          expect(en, app).toContain('…Applicant(s)');
          expect(en, app).toContain('…Opposite party(ies)');
          expect(en, app).not.toContain('…Petitioner(s)');
          expect(en, app).not.toContain('…Respondent(s)');
        } else {
          expect(en, app).toContain('…Petitioner(s)');
          expect(en, app).not.toContain('…Appellant(s)');
        }
      }
    }
  });

  it('gives the five general applications Applicant and Opposite party in English and Hindi, and keeps interim relief Petitioner and Respondent', () => {
    const APPLICANT_APPS = ['misc_application', 'condonation_application', 'early_hearing_application',
      'amendment_application', 'substitution_application'] as const;
    for (const app of APPLICATION_IDS) {
      const en = causeTexts(build(matter(app, 'en'), app));
      const hi = causeTexts(build(matter(app, 'hi'), app));
      if ((APPLICANT_APPS as readonly string[]).includes(app)) {
        expect(en, app).toContain('…Applicant(s)');
        expect(en, app).toContain('…Opposite party(ies)');
        expect(hi, app).toContain('…आवेदक(गण)');
        expect(hi, app).toContain('…प्रत्यर्थी(गण)');
        expect(hi.join('\n'), app).not.toContain('Applicant');
        expect(hi.join('\n'), app).not.toContain('Opposite party');
      } else {
        expect(en, app).toContain('…Petitioner(s)');
        expect(en, app).toContain('…Respondent(s)');
        expect(hi, app).toContain('…याचिकाकर्ता(गण)');
        expect(hi, app).toContain('…प्रतिवादी(गण)');
        expect(hi.join('\n'), app).not.toContain('Applicant');
        expect(hi.join('\n'), app).not.toContain('Opposite party');
      }
    }
  });

  it('keeps the injunction, replication and evidence affidavit labels exactly as they print today', () => {
    const injunctionEn = causeTexts(build(matter('injunction_application', 'en',
      { docAnswers: { court: 'Invented Court', suit_number: 'Invented Suit 1' } }), 'injunction_application'));
    expect(injunctionEn).toContain('Plaintiff');
    expect(injunctionEn).toContain('Defendant');
    const evidenceEn = causeTexts(build(matter('evidence_affidavit', 'en'), 'evidence_affidavit'));
    expect(evidenceEn).toContain('…Petitioner(s)');
    expect(evidenceEn).toContain('…Respondent(s)');
    const replicationEn = causeTexts(build(matter('replication', 'en'), 'replication'));
    expect(replicationEn).toContain('…Plaintiff(s)');
    expect(replicationEn).toContain('…Defendant(s)');
    expect(replicationEn).not.toContain('…Petitioner(s)');
    expect(replicationEn).not.toContain('…Respondent(s)');
    for (const id of ['injunction_application', 'evidence_affidavit']) {
      const hi = causeTexts(build(matter(id, 'hi',
        { docAnswers: { court: 'काल्पनिक न्यायालय', suit_number: 'काल्पनिक वाद १' } }), id));
      expect(hi, id).toContain('Plaintiff');
      expect(hi, id).toContain('Defendant');
      expect(hi.join('\n'), id).not.toMatch(/अपीलार्थी|याचिकाकर्ता/);
    }
    const replicationHi = causeTexts(build(matter('replication', 'hi'), 'replication'));
    expect(replicationHi).toContain('…वादी(गण)');
    expect(replicationHi).toContain('…प्रतिवादी(गण)');
    expect(replicationHi.join('\n')).not.toContain('Plaintiff');
    expect(replicationHi.join('\n')).not.toContain('Defendant');
  });

  it('names a notice sender by the typed label and the other side Addressee', () => {
    for (const id of ['notice_tpa_106', 'notice_ni_138'] as const) {
      const def = definitionFor(id)!;
      expect(causeTitleContextFor(def, matter(id, 'en')).partyLabels, id)
        .toEqual({ petitioner: 'Sender', respondent: 'Addressee' });
      for (const lang of ['en', 'hi'] as const) {
        expect(causeTitleContextFor(def, matter(id, lang, { docAnswers: { sender_label: 'Landlord' } })).partyLabels, id)
          .toEqual({ petitioner: 'Landlord', respondent: 'Addressee' });
      }
    }
  });

  it('keeps the partyLabelsByCount choice working for appeals in English and Hindi', () => {
    const two = (lang: 'en' | 'hi', id: MatterBodyV1['docTypeId']): MatterBodyV1 => matter(id, lang, {
      [PAPER_CHOICES_KEY]: { partyLabelsByCount: true },
      parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
        party('p2', 'petitioner', 2, 'Mirel Tandakar'), party('r1', 'respondent', 1, 'Tavish Kordal')],
    } as Partial<MatterBodyV1>);
    const en = causeTexts(build(two('en', 'first_appeal'), 'first_appeal'));
    expect(en).toContain('…Appellants');
    expect(en).toContain('…Respondent');
    expect(en).not.toContain('…Appellant(s)');
    const hi = causeTexts(build(two('hi', 'first_appeal'), 'first_appeal'));
    expect(hi).toContain('…अपीलार्थीगण');
    expect(hi).toContain('…प्रतिवादी');
    expect(hi).not.toContain('…अपीलार्थी(गण)');
  });
});
