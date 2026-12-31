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
    const BASELINE_NEW: Readonly<Record<string, { en: string; hi: string }>> = {
      petition: {
        en: '0655ab2a547d75cd995c742174960003b9364b27d0b079a4b0c9fcb82758fff5',
        hi: '6ca7047cef9f20e24f75f37ed10b529f354d992cc079ca4d254cf160c95d9ffd',
      },
      stay: {
        en: '939589f0270e95ec1e93e880695bee6b2812082fc1d3d7d52e650f7f54a182b8',
        hi: '2a7a6364388375c23c4b29dd3ba17af52f17c33e3cabdfcc1300d6fdeefb73ad',
      },
      interim_relief_application: {
        en: '3a2526a0622983b30aea76853f08c1c723fca2c565190e4f9ae9c6dff96a7f46',
        hi: '107612c4173917d4b20356cdf5c978a5080a39d02551bada587353cac829adbf',
      },
      other_party_application: {
        en: '9f541605c9d5fe3c56f25a2545b1f5181ebaffa8136d3203b988d8d9e5aa0031',
        hi: 'ae14ae2a0ba377be705929c51d8b579ccd7c3e8ed13426c90a4659bbbcf4ccfd',
      },
      interim_order_application: {
        en: '62c7859d9980b0581ce5766d9a6618f89f577bd2ace12910c2bce54f259b9737',
        hi: 'c12eb0cdeb14ef6a7f3b511c34906f6e06952741e7bf19aea90de7f0fba00f11',
      },
      criminal_application: {
        en: 'ec0b2c0fced6335d30f3a14ff94fa536ff78d4b251c739be8bb6daed1bea34c5',
        hi: 'f6b5bf9687c5413b20565fd6cbfc39739f14d0af606391be216f5f5b680ffa37',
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
