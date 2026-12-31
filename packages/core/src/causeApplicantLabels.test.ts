// The five general applications name their sides Applicant and Opposite party in the cause title, the memo of
// parties, the Hindi forms and the vakalatnama; the excluded papers and a drafted section keep their words.
import { createHash } from 'node:crypto';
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
  ...emptyMatter(), docTypeId, draftLanguage: lang, applicationSides: 'applicant',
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
        petitioner: '…Applicant(s)', respondent: '…Opposite party(ies)',
      });
      const cause = causeTexts(build(m, id)).join('\n');
      expect(cause, id).toContain('…आवेदक(गण)');
      expect(cause, id).toContain('…प्रत्यर्थी(गण)');
      expect(cause, id).not.toMatch(/याचिकाकर्ता|प्रतिवादी/);
      let n = 0;
      const ctx = { matter: m, template: tpl(), labels: new Map<string, string>(), values: VALUES,
        ...causeTitleContextFor(def, m) };
      const memo = texts(buildPart('memo_of_parties', ctx, () => `id-${++n}`).blocks).join('\n');
      expect(memo, id).toContain('…आवेदक(गण)');
      expect(memo, id).toContain('…प्रत्यर्थी(गण)');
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
          expect(memo, id).toContain('…Opposite party(ies)');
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
    expect(causeTexts(doc)).toContain('…Opposite party(ies)');
  });

  it('keeps the full built text of every excluded paper and a writ petition exactly as at 0f1c21db', () => {
    // SHA-256 of the full built text (every section's text joined with newlines) at 0f1c21db for the same fixture.
    const BASELINE: Readonly<Record<string, { en: string; hi: string }>> = {
      // Changed in 29ad40172 "Hindi index and titles: words the app already prints": a Hindi draft prints
      // "अनुक्रमणिका" as the index heading instead of "INDEX".
      petition: {
        en: 'd3c124e0f766cd38e8cbd7376c571e3916ba8756d98c38c6fc86582d95fbd73e',
        hi: '1b6302479743479a43de31371278d0cf5e9b9f5251d0e409037cf78a4327bd9b',
      },
      // Changed in 29ad40172 for the Hindi index heading, as for the petition.
      stay: {
        en: '978feede0864291d070bddd70e4e25cef4ff4105c3948af6c87b7c88647becea',
        hi: '9eafaa9ce2c8f7725b7b1871ee64dba83a719884661a601169063261abe4b770',
      },
      // Changed in 187a831c "Notice, counter affidavit, application and appeal headings": the paper now prints
      // its own title heading, "Interim relief application" / "अंतरिम राहत आवेदन".
      interim_relief_application: {
        en: '5875b1cf9ffb82e6badba63c0dcbc0469698379a043cfd485556102668d97f06',
        hi: '6cd1c9bd24a7d378cad42b5f3d13d530463e76bd18b042f1698e1690954cae85',
      },
      // Changed in "Impleadment: the rule number is asked before download": an untyped rule blank in the suggested
      // provision prints the blank UNDER line instead of the provision with the untyped rule blank.
      other_party_application: {
        en: '3d095dee66b02b3a295cefa7e72754329739716f62295f83c1b14d4df0effde9',
        hi: 'e4af73bcc7300b44016745533fa94d5fef642d55750170b7dfacbf504885089e',
      },
      // Changed in 77893936 "Impleadment suggests Order I; stay vacation has no default provision":
      // its empty under line is no longer printed.
      interim_order_application: {
        en: 'c81752dface2f4a0c69e5aeffa9626423a14a46a2c189e9149c3353a29d4953d',
        hi: '65e45e285744bfeb643dbee519c939e00d64e25e600ecf709f06935915451fff',
      },
      // An old draft (no paperLayout 2) prints as 50aecd18 did in both languages.
      injunction_application: {
        en: 'fefe3250a7abceb52dfea7c83771e175a74e4f88037c485745529c8d41053216',
        hi: 'fefe3250a7abceb52dfea7c83771e175a74e4f88037c485745529c8d41053216',
      },
      criminal_application: {
        en: '45c2eb518c6b90ba95792c462f16de1f09cdbfe1b33dc74403d4a4fe581db036',
        hi: '34ab089a8d099b0275baba190ef565c1062e4a4fabc55d65c026cd3463919357',
      },
    };
    // The same papers as new drafts (paperLayout 2): the new print of 1.58.0.
    // Retaken when a new draft began to print its date in words: with that one date line put back to 2030-01-10,
    // each text still gives the earlier hash.
    const BASELINE_NEW: Readonly<Record<string, { en: string; hi: string }>> = {
      petition: {
        en: 'f18b718c093c8bcee1ba84cca16e3bf80866889e32edc690d45835c829f3c4f9',
        hi: '63a36bfb6de9271a63752aab5139f942f014f7044c9bf30b863e1a12f5c1d206',
      },
      stay: {
        en: '403bf63ee54dc11638954debf67459b0cc7bbf12b12eadbf69c2a8455094cd18',
        hi: '9dd9466f83ba07420296ac39abe636153572e16f10a2dbc588a7cc02bdf4fd37',
      },
      interim_relief_application: {
        en: '4cf10995dec93a9b490558fd91190c0f4d41f760739093c2c03eecefdb997d0b',
        hi: 'c3a96266f049aa50f91dd79f70ab37914f4d279cd5eefbad8e285f024d7b2f15',
      },
      other_party_application: {
        en: 'a18c5138904bc40df3161e1e4e5e93d3264c9e906f59f7745b782b7635b12783',
        hi: 'fbf8b2d973a2b1477d9fb75e845b2e32525d909c4eadc6954a8b9c210354c52c',
      },
      interim_order_application: {
        en: '332028e0df5e8dd3f8ce649abae63b70d2031de67bc464a862ce0818262864c0',
        hi: '73f618b2bd552b406edf102dbf1dded7e8d27db569856fe46b5272172df704bb',
      },
      criminal_application: {
        en: 'f975ffb13c59b25a29ac61fbced75a581c224352a3bfa950fbf8a4d8511b8e8d',
        hi: '66324ecb8c4ad913bd30a272fbcace13be0338dfd5b7772b667e5e33015b3e24',
      },
    };
    for (const [id, expected] of Object.entries(BASELINE)) {
      for (const lang of ['en', 'hi'] as const) {
        const doc = build(matter(id as MatterBodyV1['docTypeId'], lang), id);
        const full = doc.sections.flatMap((s) => texts(s.blocks)).join('\n');
        const hash = createHash('sha256').update(full).digest('hex');
        expect(hash, `${id} ${lang}`).toBe(expected[lang]);
      }
    }
    for (const [id, expected] of Object.entries(BASELINE_NEW)) {
      for (const lang of ['en', 'hi'] as const) {
        const doc = build(matter(id as MatterBodyV1['docTypeId'], lang, { paperLayout: 2 }), id);
        const full = doc.sections.flatMap((s) => texts(s.blocks)).join('\n');
        const hash = createHash('sha256').update(full).digest('hex');
        expect(hash, `new ${id} ${lang}`).toBe(expected[lang]);
      }
    }
    // The side words printed in the excluded papers stay what they were.
    expect(causeTexts(build(matter('criminal_application', 'en'), 'criminal_application'))).toContain('…Opposite party');
    expect(causeTexts(build(matter('criminal_application', 'hi'), 'criminal_application'))).toContain('…प्रत्यर्थी');
    expect(causeTexts(build(matter('injunction_application', 'en'), 'injunction_application'))).toContain('Plaintiff');
    expect(causeTexts(build(matter('injunction_application', 'en'), 'injunction_application'))).toContain('Defendant');
    for (const id of ['petition', 'stay', 'interim_relief_application', 'other_party_application',
      'interim_order_application'] as const) {
      const en = build(matter(id, 'en'), id);
      const hi = build(matter(id, 'hi'), id);
      const enText = texts(en.sections.flatMap((s) => s.blocks)).join('\n');
      const hiText = texts(hi.sections.flatMap((s) => s.blocks)).join('\n');
      expect(enText, id).toContain('…Petitioner(s)');
      expect(enText, id).toContain('…Respondent(s)');
      expect(hiText, id).toContain('…याचिकाकर्ता(गण)');
      expect(hiText, id).toContain('…प्रतिवादी(गण)');
    }
  });
});
