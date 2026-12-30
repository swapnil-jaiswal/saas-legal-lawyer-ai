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
        en: '4bae31d40ae7869b238255a914bc14e8f4f45f09564fa1fae2bf32f510056934',
        hi: '89b4dbcc362a353eab898258732c727a51c41c24c05f9497bd1a84c8deae1136',
      },
      // Changed in 29ad40172 for the Hindi index heading, as for the petition.
      stay: {
        en: '978feede0864291d070bddd70e4e25cef4ff4105c3948af6c87b7c88647becea',
        hi: '793fca2908bdac3f65d51a99de78427bb0382085b550a2e0fac0b2d7a8ddf155',
      },
      // Changed in 187a831c "Notice, counter affidavit, application and appeal headings": the paper now prints
      // its own title heading, "Interim relief application" / "अंतरिम राहत आवेदन".
      interim_relief_application: {
        en: '65644cb8731e640842578ac38cfa76e954532484b8af65366e68fb2952c8579c',
        hi: '8d2a98ac9c5f2b6934f68a92a502550bbc24f95fd4c2288ae579cccb7197a522',
      },
      // Changed in "Impleadment: the rule number is asked before download": an untyped rule blank in the suggested
      // provision prints the blank UNDER line instead of the provision with the untyped rule blank.
      other_party_application: {
        en: 'd6eff196d139bbb80b60d337c8931eeb41488529627baa42576c7a9345aebec8',
        hi: '81200fb4984be2f07d0f3b0d1b81ec717aa286d63308c1ac52ce5aa585a607c9',
      },
      // Changed in 77893936 "Impleadment suggests Order I; stay vacation has no default provision":
      // its empty under line is no longer printed.
      interim_order_application: {
        en: '7567eb3a0044ff9d32db7fe22e163ff484ae33e9360c8b4129f6782ee29fc733',
        hi: 'e1563d791a5c35e624472d334c867f72cb8ea070b6cf493e97dafbc3a96163df',
      },
      // Changed in e8cfda33 "Suit papers: sides, court heading and Hindi words": the Hindi draft prints the
      // Hindi title "अस्थायी निषेधाज्ञा आवेदन" and the Hindi side words.
      injunction_application: {
        en: 'fefe3250a7abceb52dfea7c83771e175a74e4f88037c485745529c8d41053216',
        hi: '133dbb0e6f2dd47144161c45d3d8a58cb069742865d2fa7ac7c5723f5867b006',
      },
      criminal_application: {
        en: 'e79eeaac13c56263973d03d49b2dc89444649bc3ffb77b2d4681b0e55c9dad7a',
        hi: '2cebebe79ad4440d44f9e9680a61340f7098e48b77584210537c26a82c8587d1',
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
