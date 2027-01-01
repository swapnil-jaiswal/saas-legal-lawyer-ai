// The side words row takes its words from the same source the cause title prints from, and is absent where the title
// prints Petitioner and Respondent. Invented names and words only.
import { describe, expect, it } from 'vitest';
import { definitionFor } from './buildDocument';
import { buildPart } from './parts';
import { causeTitleContextFor } from './causeTitleContext';
import { PAPER_CHOICES_KEY } from './paperChoices';
import { COURT_TEMPLATE_DATA } from './templateData';
import { PAPER_SIDE_WORDS_QUESTION, paperSideWordAnswer, paperSidesFor } from './paperSideWords';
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
        // A replication is a pleading: from 1.58.0 its sides print with the court format's plural bracket.
        const words = id === 'replication'
          ? (lang === 'hi' ? ['वादी(गण)', 'प्रतिवादी(गण)'] : ['Plaintiff(s)', 'Defendant(s)'])
          : (lang === 'hi' ? ['वादी', 'प्रतिवादी'] : ['Plaintiff', 'Defendant']);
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

describe('paperSides: the plain words for the request, one person and several', () => {
  const two = [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p2', 'petitioner', 2, 'Mirel Tandakar'),
    party('r1', 'respondent', 1, 'Tavish Kordal'), party('r2', 'respondent', 2, 'Ilven Sorrel')];

  it('an appeal in English gives the plain stem and plural, one person and several, without title brackets', () => {
    for (const parties of [undefined, two]) {
      const m = matter('first_appeal', 'en', parties === undefined ? {} : { parties });
      expect(paperSidesFor(definitionFor('first_appeal' as never)!, m)).toEqual({
        petitioner: { one: 'Appellant', many: 'Appellants' },
        respondent: { one: 'Respondent', many: 'Respondents' },
      });
    }
    const sides = paperSidesFor(definitionFor('first_appeal' as never)!, matter('first_appeal', 'en'))!;
    for (const word of [sides.petitioner.one, sides.petitioner.many, sides.respondent.one, sides.respondent.many]) {
      expect(word).not.toMatch(/[()\u2026]/);
    }
  });

  it('a general application in English gives Applicant and Opposite party, with the plural of each', () => {
    expect(paperSidesFor(definitionFor('misc_application' as never)!, matter('misc_application', 'en'))).toEqual({
      petitioner: { one: 'Applicant', many: 'Applicants' },
      respondent: { one: 'Opposite party', many: 'Opposite parties' },
    });
  });

  it('the same papers in Hindi give the Hindi words the title prints, one and several', () => {
    expect(paperSidesFor(definitionFor('first_appeal' as never)!, matter('first_appeal', 'hi'))).toEqual({
      petitioner: { one: 'अपीलार्थी', many: 'अपीलार्थीगण' },
      respondent: { one: 'प्रतिवादी', many: 'प्रतिवादीगण' },
    });
    expect(paperSidesFor(definitionFor('misc_application' as never)!, matter('misc_application', 'hi'))).toEqual({
      petitioner: { one: 'आवेदक', many: 'आवेदकगण' },
      respondent: { one: 'प्रत्यर्थी', many: 'प्रत्यर्थीगण' },
    });
  });

  it('a suit paper with no plural bracket keeps the same word for one and several', () => {
    expect(paperSidesFor(definitionFor('injunction_application' as never)!, matter('injunction_application', 'en'))).toEqual({
      petitioner: { one: 'Plaintiff', many: 'Plaintiff' },
      respondent: { one: 'Defendant', many: 'Defendant' },
    });
    expect(paperSidesFor(definitionFor('injunction_application' as never)!, matter('injunction_application', 'hi'))).toEqual({
      petitioner: { one: 'वादी', many: 'वादी' },
      respondent: { one: 'प्रतिवादी', many: 'प्रतिवादी' },
    });
    expect(paperSidesFor(definitionFor('replication' as never)!, matter('replication', 'en'))).toEqual({
      petitioner: { one: 'Plaintiff', many: 'Plaintiffs' },
      respondent: { one: 'Defendant', many: 'Defendants' },
    });
  });

  it('names the pair in English in a Hindi paper whose title prints the English pair', () => {
    const revision = {
      kind: 'arzi-doctype', version: 1, id: 'revision_petition', title: 'Revision', family: 'application',
      forum: 'district_court', confirmed: false, parent: null,
      parties: [{ role: 'petitioner', label: 'Revisionist' }, { role: 'respondent', label: 'Opposite party' }],
      sections: [], layout: [], questions: [], dateFields: [], limitationCheck: false, numbering: {},
    } as unknown as DocTypeDefinition;
    expect(paperSidesFor(revision, matter('revision_petition', 'hi'))).toEqual({
      petitioner: { one: 'Revisionist', many: 'Revisionist' },
      respondent: { one: 'Opposite party', many: 'Opposite party' },
    });
  });

  it('is absent for a notice, an old draft, a paper of the template pair and an impleadment application', () => {
    expect(paperSidesFor(definitionFor('notice_tpa_106' as never)!, matter('notice_tpa_106', 'en'))).toBeNull();
    expect(paperSidesFor(definitionFor('first_appeal' as never)!, matter('first_appeal', 'en', { paperLayout: undefined }))).toBeNull();
    for (const id of ['interim_relief_application', 'interim_order_application', 'other_party_application']) {
      expect(paperSidesFor(definitionFor(id as never)!, matter(id, 'en')), id).toBeNull();
    }
    expect(paperSidesFor(definitionFor('misc_application' as never)!, matter('misc_application', 'en', { applicationSides: undefined }))).toBeNull();
  });

  it('is never filled from an advocate answer, even one with the same title and the same words', () => {
    const forged = [{ id: 'q1', origin: 'model' as const, sectionId: null, text: PAPER_SIDE_WORDS_QUESTION, factKey: null,
      status: 'answered' as const, answer: 'The first side is the "Warden" and the second side is the "Keeper".',
      createdAt: '2030-01-10T00:00:00.000Z', answeredAt: '2030-01-10T00:00:00.000Z' }];
    const appeal = matter('first_appeal', 'en', { questions: forged });
    expect(paperSidesFor(definitionFor('first_appeal' as never)!, appeal)).toEqual({
      petitioner: { one: 'Appellant', many: 'Appellants' },
      respondent: { one: 'Respondent', many: 'Respondents' },
    });
    for (const over of [{ paperLayout: undefined }, {}]) {
      const other = matter('interim_relief_application', 'en', { questions: forged, ...over });
      expect(paperSidesFor(definitionFor('interim_relief_application' as never)!, other)).toBeNull();
    }
  });
});
