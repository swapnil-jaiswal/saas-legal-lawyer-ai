// The side words row takes its words from the same source the cause title prints from, and is absent where the title
// prints Petitioner and Respondent. Invented names and words only.
import { describe, expect, it } from 'vitest';
import { definitionFor } from './buildDocument';
import { buildPart } from './parts';
import { causeTitleContextFor } from './causeTitleContext';
import { PAPER_CHOICES_KEY } from './paperChoices';
import { COURT_TEMPLATE_DATA } from './templateData';
import { PAPER_SIDE_WORDS_QUESTION, paperSideWordAnswer } from './paperSideWords';
import type { CourtTemplateV1 } from './courtFormat';
import type { DocTypeDefinition } from './doctype';
import type { PartContext, PartValues } from './export';
import type { MatterBodyV1, Party } from './matter';

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' });
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' };
const matter = (id: string, lang: 'en' | 'hi', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar')],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId: id as MatterBodyV1['docTypeId'], draftLanguage: lang,
  paperLayout: 2, applicationSides: 'applicant', ...over,
});
const printed = (m: MatterBodyV1, id: string): string => {
  let n = 0;
  const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: VALUES,
    ...causeTitleContextFor(definitionFor(id as never)!, m) };
  return JSON.stringify(buildPart('cause_title', ctx, () => `id-${++n}`).blocks);
};
const ROLE_WORDS = new Set(['petitioner', 'respondent', 'other_person']);
const quoted = (answer: string): string[] =>
  [...answer.matchAll(/"([^"]+)"/g)].map((one) => one[1] ?? '').filter((one) => !ROLE_WORDS.has(one));

describe('paper side words come from the cause title\'s own source', () => {
  for (const id of ['first_appeal', 'second_appeal', 'fafo', 'special_appeal']) {
    for (const lang of ['en', 'hi'] as const) {
      it(`an appeal ${id} ${lang}: row words are the printed title words`, () => {
        const m = matter(id, lang);
        const row = paperSideWordAnswer(definitionFor(id as never)!, m)!;
        expect(row.question).toBe(PAPER_SIDE_WORDS_QUESTION);
        const title = printed(m, id);
        const words = lang === 'hi' ? ['अपीलार्थी(गण)', 'प्रतिवादी(गण)'] : ['Appellant(s)', 'Respondent(s)'];
        expect(quoted(row.answer).slice(0, 2)).toEqual(words);
        for (const word of words) expect(title).toContain(word);
        expect(row.answer).toMatch(lang === 'hi' ? /निचली अदालत/u : /court below/);
        expect(row.answer).toMatch(lang === 'hi' ? /न कहें।$/u : /Never .*\.$/);
      });
    }
  }

  it('the row words follow the printed plural for the draft\'s party counts, in both languages', () => {
    const two = [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p2', 'petitioner', 2, 'Mirel Tandakar'),
      party('r1', 'respondent', 1, 'Tavish Kordal'), party('r2', 'respondent', 2, 'Ilven Sorrel')];
    const cases = [
      { id: 'first_appeal', en: ['Appellants', 'Respondents'], hi: ['अपीलार्थीगण', 'प्रतिवादीगण'] },
      { id: 'misc_application', en: ['Applicants', 'Opposite parties'], hi: ['आवेदकगण', 'प्रत्यर्थीगण'] },
    ] as const;
    for (const one of cases) {
      for (const lang of ['en', 'hi'] as const) {
        const m = matter(one.id, lang, { parties: two, [PAPER_CHOICES_KEY]: { partyLabelsByCount: true } } as Partial<MatterBodyV1>);
        const row = paperSideWordAnswer(definitionFor(one.id as never)!, m)!;
        const words = lang === 'hi' ? one.hi : one.en;
        expect(quoted(row.answer).slice(0, 2)).toEqual([...words]);
        for (const word of words) expect(printed(m, one.id)).toContain(word);
      }
    }
  });

  it('a general application with and without the stored mark', () => {
    const marked = matter('misc_application', 'en');
    expect(paperSideWordAnswer(definitionFor('misc_application' as never)!, marked)).not.toBeNull();
    expect(printed(marked, 'misc_application')).toContain('Applicant');
    const unmarked = matter('misc_application', 'en', { applicationSides: undefined });
    expect(paperSideWordAnswer(definitionFor('misc_application' as never)!, unmarked)).toBeNull();
    expect(printed(unmarked, 'misc_application')).toContain('Petitioner');
  });

  it('a suit paper new and old, in both languages', () => {
    for (const id of ['injunction_application', 'replication', 'evidence_affidavit']) {
      for (const lang of ['en', 'hi'] as const) {
        const fresh = matter(id, lang);
        const row = paperSideWordAnswer(definitionFor(id as never)!, fresh)!;
        expect(row).not.toBeNull();
        const words = lang === 'hi' ? ['वादी', 'प्रतिवादी'] : ['Plaintiff', 'Defendant'];
        expect(quoted(row.answer).slice(0, 2)).toEqual(words);
        for (const word of words) expect(printed(fresh, id)).toContain(word);
        const old = matter(id, lang, { paperLayout: undefined });
        expect(paperSideWordAnswer(definitionFor(id as never)!, old)).toBeNull();
      }
    }
  });

  it('an impleadment application gets no row, new or old, even when the person to be added makes it', () => {
    for (const lang of ['en', 'hi'] as const) {
      for (const paperLayout of [2, undefined] as const) {
        const m = matter('other_party_application', lang, {
          paperLayout,
          docAnswers: { made_by_new_party: 'Yes' },
          parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar'),
            party('n1', 'other_person', 2, 'Taron Velwick')],
        });
        expect(paperSideWordAnswer(definitionFor('other_party_application' as never)!, m)).toBeNull();
      }
    }
  });

  it('sends no row for papers the title prints as Petitioner and Respondent', () => {
    for (const id of ['petition', 'stay', 'interim_relief_application', 'interim_order_application', 'rejoinder']) {
      expect(paperSideWordAnswer(definitionFor(id as never)!, matter(id, 'en')), id).toBeNull();
    }
  });

  it('names the whole pair in English when the title prints the pair in English in Hindi', () => {
    const revision = {
      kind: 'arzi-doctype', version: 1, id: 'revision_petition', title: 'Revision', family: 'application',
      forum: 'district_court', confirmed: false, parent: null,
      parties: [{ role: 'petitioner', label: 'Revisionist' }, { role: 'respondent', label: 'Opposite party' }],
      sections: [], layout: [], questions: [], dateFields: [], limitationCheck: false, numbering: {},
    } as unknown as DocTypeDefinition;
    const m = matter('revision_petition', 'hi');
    const row = paperSideWordAnswer(revision, m)!;
    const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: VALUES,
      ...causeTitleContextFor(revision, m) };
    let n = 0;
    const title = JSON.stringify(buildPart('cause_title', ctx, () => `id-${++n}`).blocks);
    expect(quoted(row.answer).slice(0, 2)).toEqual(['Revisionist', 'Opposite party']);
    expect(title).toContain('Revisionist');
    expect(title).toContain('Opposite party');
  });
});
