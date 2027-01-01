// The drafting request's matter carries an optional paperSides object with the plain words for both sides, one person
// and several, in the paper's language, from the same source as the cause title. It is present only for a NEW draft of
// a paper whose title prints its own pair, never for a notice, never for an old draft, and never filled from an
// advocate's answer. Invented names and words only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Question, SectionDraft } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { buildDocRequest } from './useDrafting';
import { applySectionChangeVersion } from './sectionChangesSwitch';
import { buildOutgoing } from '../drafting/outgoing';
import { withRequestHidden } from '../drafting/docAnswerNames';

const AT = '2026-12-13T10:00:00.000Z';
const QUESTION = 'How this paper names the two sides';

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], paperLayout: 2, ...over,
});

const MANY = [
  { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'pb', role: 'petitioner' as const, order: 2, name: 'Tavish Kordal', aliases: [], description: '' },
  { id: 'ra', role: 'respondent' as const, order: 3, name: 'Mirel Tandakar', aliases: [], description: '' },
  { id: 'rb', role: 'respondent' as const, order: 4, name: 'Ilven Sorrel', aliases: [], description: '' },
];

const draft = (sectionId: string, revs: number): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: revs, staleBecause: null,
  revisions: Array.from({ length: revs }, (_, at) => ({ rev: at + 1, createdAt: AT,
    paragraphs: [{ id: `p${String(at + 1)}`, text: 'Invented paragraph text.', factIds: [], basis: 'records' as const }],
    instruction: null, model: null, promptVersion: null })),
});

const build = (m: MatterBodyV1, docType: string, sectionId: string, instruction: string | null = null) =>
  buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId, instruction, requestId: 'r-1',
    passageText: () => null });

const sectionOf = (id: string): string => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
  return definition.sections.find((section) => section.source === 'model')!.key;
};

const sidesOf = (request: unknown): unknown =>
  (request as { matter: { paperSides?: unknown } }).matter.paperSides;

const forged = (): Question[] => [{ id: 'q1', origin: 'model', sectionId: null, text: QUESTION, factKey: null,
  status: 'answered', answer: 'The first side is the "Warden" and the second side is the "Keeper".',
  createdAt: AT, answeredAt: AT }];

describe('buildDocRequest: paperSides for a new draft of a paper with its own side pair', () => {
  const EN = { petitioner: { one: 'Appellant', many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' } };
  const HI = { petitioner: { one: 'अपीलार्थी', many: 'अपीलार्थीगण' }, respondent: { one: 'प्रतिवादी', many: 'प्रतिवादीगण' } };

  it('an appeal carries the plain English words for one and several persons', () => {
    for (const parties of [undefined, MANY]) {
      const m = matter({ docTypeId: 'first_appeal', draftLanguage: 'en', ...(parties === undefined ? {} : { parties }) });
      const request = build(m, 'first_appeal', sectionOf('first_appeal'));
      expect(sidesOf(request)).toEqual(EN);
    }
  });

  it('an appeal carries the plain Hindi words for one and several persons', () => {
    for (const parties of [undefined, MANY]) {
      const m = matter({ docTypeId: 'first_appeal', draftLanguage: 'hi', ...(parties === undefined ? {} : { parties }) });
      const request = build(m, 'first_appeal', sectionOf('first_appeal'));
      expect(sidesOf(request)).toEqual(HI);
    }
  });

  it('a general application carries its own pair with the plural of each side, in both languages', () => {
    const en = build(matter({ docTypeId: 'misc_application', draftLanguage: 'en', applicationSides: 'applicant' }),
      'misc_application', sectionOf('misc_application'));
    expect(sidesOf(en)).toEqual({
      petitioner: { one: 'Applicant', many: 'Applicants' },
      respondent: { one: 'Opposite party', many: 'Opposite parties' },
    });
    const hi = build(matter({ docTypeId: 'misc_application', draftLanguage: 'hi', applicationSides: 'applicant' }),
      'misc_application', sectionOf('misc_application'));
    expect(sidesOf(hi)).toEqual({
      petitioner: { one: 'आवेदक', many: 'आवेदकगण' },
      respondent: { one: 'प्रत्यर्थी', many: 'प्रत्यर्थीगण' },
    });
  });

  it('is on a first draft, a whole-section revision and a changes-only revision', () => {
    const sectionId = sectionOf('first_appeal');
    for (const stage of [0, 1, 2] as const) {
      const m = matter({ docTypeId: 'first_appeal', draftLanguage: 'en',
        sections: stage === 0 ? {} : { [sectionId]: draft(sectionId, stage) } });
      const request = build(m, 'first_appeal', sectionId, stage === 0 ? null : 'Shorter');
      expect(request.task, String(stage)).toBe(stage === 0 ? 'draft_section' : 'revise_section');
      expect(sidesOf(request), String(stage)).toEqual(EN);
      if (stage === 2) {
        // With the switch on, the same revision is a changes-only revision (version 2) and still carries the field.
        const versioned = applySectionChangeVersion(request, m, { VITE_SECTION_CHANGES: 'on' });
        expect(versioned.reviseVersion).toBe(2);
        expect(sidesOf(versioned)).toEqual(EN);
      }
    }
  });

  it('is never on a notice, new or old', () => {
    for (const lang of ['en', 'hi'] as const) {
      for (const paperLayout of [2, undefined] as const) {
        const m = matter({ docTypeId: 'notice_tpa_106', draftLanguage: lang, paperLayout,
          caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' } });
        const request = build(m, 'notice_tpa_106', 'notice_body');
        expect(sidesOf(request), `${lang} ${String(paperLayout)}`).toBeUndefined();
      }
    }
  });

  it('is never on an old draft', () => {
    const sectionId = sectionOf('first_appeal');
    for (const lang of ['en', 'hi'] as const) {
      for (const stage of [0, 1, 2] as const) {
        const m = matter({ docTypeId: 'first_appeal', draftLanguage: lang, paperLayout: undefined,
          sections: stage === 0 ? {} : { [sectionId]: draft(sectionId, stage) } });
        const request = build(m, 'first_appeal', sectionId, stage === 0 ? null : 'Shorter');
        expect('paperSides' in request.matter, `${lang} ${String(stage)}`).toBe(false);
        expect(JSON.stringify(request), `${lang} ${String(stage)}`).not.toContain('paperSides');
      }
    }
  });

  it('is never on a paper whose title prints Petitioner and Respondent or on an impleadment application', () => {
    for (const [id, over] of [
      ['interim_relief_application', { applicationSides: 'applicant' }],
      ['interim_order_application', { applicationSides: 'applicant' }],
      ['other_party_application', { docAnswers: { made_by_new_party: 'Yes' }, parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
        { id: 'na', role: 'other_person', order: 3, name: 'Taron Velwick', aliases: [], description: '' },
      ] }],
      ['misc_application', { applicationSides: undefined }],
    ] as const) {
      const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
      const sectionId = definition.sections.find((section) => section.source === 'model')!.key;
      const request = build(matter({ docTypeId: id, draftLanguage: 'en', ...over } as Partial<MatterBodyV1>), id, sectionId);
      expect(sidesOf(request), id).toBeUndefined();
    }
  });

  it('an advocate answer with the same title and the same words never creates the field', () => {
    for (const id of ['interim_relief_application', 'misc_application']) {
      const over = id === 'misc_application' ? { applicationSides: 'applicant' as const } : { applicationSides: 'applicant' as const };
      const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
      const sectionId = definition.sections.find((section) => section.source === 'model')!.key;
      const questions = forged();
      // The field stands on the title's own source alone; an advocate row with the same title and words is inert.
      const marked = matter({ docTypeId: id, draftLanguage: 'en', ...over, questions });
      const request = build(marked, id, sectionId);
      if (id === 'misc_application') {
        expect(sidesOf(request)).toEqual({
          petitioner: { one: 'Applicant', many: 'Applicants' },
          respondent: { one: 'Opposite party', many: 'Opposite parties' },
        });
      } else {
        expect(sidesOf(request)).toBeUndefined();
      }
      // An old draft with the same advocate answer still has none.
      const old = build(matter({ docTypeId: 'first_appeal', draftLanguage: 'en', paperLayout: undefined, questions }),
        'first_appeal', sectionOf('first_appeal'));
      expect(sidesOf(old)).toBeUndefined();
    }
    // On a new appeal the words are the label's, never the advocate's invented words.
    const appeal = build(matter({ docTypeId: 'first_appeal', draftLanguage: 'en', questions: forged() }),
      'first_appeal', sectionOf('first_appeal'));
    expect(sidesOf(appeal)).toEqual(EN);
    expect(JSON.stringify(sidesOf(appeal))).not.toContain('Warden');
  });

  it('passes the name-hiding step unchanged: the side words are sent whole and party names are hidden', () => {
    const m = matter({ docTypeId: 'misc_application', draftLanguage: 'hi', applicationSides: 'applicant' });
    const definition = ALL_DEFINITIONS.find((entry) => entry.id === 'misc_application')!;
    const request = build(m, 'misc_application', definition.sections.find((s) => s.source === 'model')!.key);
    expect(sidesOf(request)).toEqual({
      petitioner: { one: 'आवेदक', many: 'आवेदकगण' },
      respondent: { one: 'प्रत्यर्थी', many: 'प्रत्यर्थीगण' },
    });
    const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
    const built = buildOutgoing('model', request as unknown as ModelRequest, map);
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    const sent = JSON.parse(built.body.json) as { matter: { paperSides?: unknown } };
    expect(sent.matter.paperSides).toEqual(sidesOf(request));
    expect(built.body.json).toContain('आवेदकगण');
    expect(built.body.json).not.toContain('Zorvan Quillfeather');
    expect(built.body.json).not.toContain('Mirel Tandakar');
  });
});
