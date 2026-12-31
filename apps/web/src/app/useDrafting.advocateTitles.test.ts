// In a new draft an advocate's row whose title equals one of the app's own row titles goes out with the advocate
// prefix, so the model can always tell the two apart; its answer stays as it is and is scanned as always. An old
// draft keeps the bytes it sent before.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Question } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { buildSectionRequest } from '@arzi/core/sections';
import { ADVOCATE_ROW_PREFIX, APP_ROW_TITLES } from '@arzi/core/appRowTitles';
import { buildDocRequest } from './useDrafting';
import { buildOutgoing } from '../drafting/outgoing';
import { withRequestHidden } from '../drafting/docAnswerNames';

const AT = '2026-12-13T10:00:00.000Z';
const WITNESS = 'Tolven Harkmere';

const answered = (text: string, answer = 'Invented answer text.'): Question => ({
  id: 'q1', origin: 'model', sectionId: null, text, factKey: null, status: 'answered', answer,
  createdAt: AT, answeredAt: AT,
});

const matter = (docType: string, lang: 'en' | 'hi', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, docTypeId: docType, draftLanguage: lang,
  applicationSides: 'applicant', paperLayout: 2,
  caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], ...over,
} as unknown as MatterBodyV1);

const modelSectionOf = (id: string): string => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
  return definition.sections.find((section) => section.source === 'model')!.key;
};

const build = (m: MatterBodyV1, docType: string, sectionId: string, instruction: string | null = null) =>
  buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId, instruction, requestId: 'r-1',
    passageText: () => null, today: '2026-12-31' });

const questionOf = (rows: readonly { question: string }[], title: string): boolean =>
  rows.some((row) => row.question === title);

describe('an advocate row titled like one of the app\'s own rows in a new draft', () => {
  const insertedAppTitles: Readonly<Record<string, readonly string[]>> = {
    first_appeal: ['How this paper names the two sides'],
    notice_ni_138: ['How this notice names the two sides', 'What the app prints in this notice'],
    interim_relief_application: [],
  };
  for (const title of APP_ROW_TITLES) {
    for (const docType of ['first_appeal', 'notice_ni_138', 'interim_relief_application']) {
      for (const lang of ['en', 'hi'] as const) {
        for (const stage of [0, 1] as const) {
          it(`${title} in a new ${docType} ${lang} stage ${String(stage)} is prefixed only where the app inserts that row`, () => {
            const sectionId = modelSectionOf(docType);
            const sections = stage === 0 ? {} : { [sectionId]: { sectionId, status: 'drafted' as const, currentRev: 1,
              staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null,
                promptVersion: null, paragraphs: [{ id: 'p1', text: 'Invented paragraph text.', factIds: [],
                  basis: null }] }] } };
            const m = matter(docType, lang, { questions: [answered(title)], sections });
            const request = build(m, docType, sectionId, stage === 0 ? null : 'Shorter');
            const answers = request.matter.answers;
            const expected = insertedAppTitles[docType]!.includes(title);
            expect(questionOf(answers, `${ADVOCATE_ROW_PREFIX}${title}`), 'prefixed advocate row').toBe(expected);
            if (expected) {
              expect(answers.find((row) => row.question === `${ADVOCATE_ROW_PREFIX}${title}`)?.answer)
                .toBe('Invented answer text.');
              expect(questionOf(answers, title), 'plain title belongs to the app').toBe(true);
            } else {
              expect(answers.find((row) => row.question === title)?.answer).toBe('Invented answer text.');
            }
          });
        }
      }
    }
  }

  it('ignores spaces and capitals when the advocate title is compared with the app\'s', () => {
    const m = matter('first_appeal', 'en', { questions: [answered('  HOW  this paper names   the TWO sides ')] });
    const request = build(m, 'first_appeal', modelSectionOf('first_appeal'));
    expect(questionOf(request.matter.answers,
      `${ADVOCATE_ROW_PREFIX}  HOW  this paper names   the TWO sides `)).toBe(true);
  });

  it('keeps an old draft title as it was, with and without an app row', () => {
    for (const docType of ['first_appeal', 'interim_relief_application']) {
      const m = matter(docType, 'en', { paperLayout: undefined, questions: [answered('Note for this section')] });
      const request = build(m, docType, modelSectionOf(docType));
      expect(questionOf(request.matter.answers, 'Note for this section'), docType).toBe(true);
      expect(request.matter.answers.some((row) => row.question.startsWith(ADVOCATE_ROW_PREFIX)), docType).toBe(false);
    }
  });

  it('leaves the title as it was in the version 1 builder for a new and an old petition', () => {
    const fresh = matter('petition', 'en', { questions: [answered('What the app prints in this notice')] });
    const built = buildSectionRequest({ m: fresh, matterId: 'd1', sectionId: 'facts', instruction: null,
      requestId: 'r-1', passageText: () => null, today: '2026-12-31' });
    expect(built.matter.answers.some((row) => row.question === 'What the app prints in this notice')).toBe(true);
    expect(built.matter.answers.some((row) => row.question.startsWith(ADVOCATE_ROW_PREFIX))).toBe(false);
    const old = matter('petition', 'en', { paperLayout: undefined,
      questions: [answered('What the app prints in this notice')] });
    const kept = buildSectionRequest({ m: old, matterId: 'd1', sectionId: 'facts', instruction: null,
      requestId: 'r-1', passageText: () => null, today: '2026-12-31' });
    expect(kept.matter.answers.some((row) => row.question === 'What the app prints in this notice')).toBe(true);
    expect(kept.matter.answers.some((row) => row.question.startsWith(ADVOCATE_ROW_PREFIX))).toBe(false);
  });

  it('leaves a petition, stay and impleadment question unchanged where no app row is inserted', () => {
    for (const docType of ['petition', 'stay', 'other_party_application'] as const) {
      const definition = ALL_DEFINITIONS.find((entry) => entry.id === docType)!;
      const sectionId = definition.sections.find((section) => section.source === 'model')!.key;
      for (const title of ['How this paper names the two sides', 'How this notice names the two sides']) {
        const m = matter(docType, 'en', { questions: [answered(title)] });
        const request = buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId, instruction: null,
          requestId: 'r-1', passageText: () => null, today: '2026-12-31' });
        expect(request.matter.answers.some((row) => row.question === title), `${docType}: ${title}`).toBe(true);
        expect(request.matter.answers.some((row) => row.question.startsWith(ADVOCATE_ROW_PREFIX)), docType).toBe(false);
      }
    }
  });

  it('keeps the answer and still hides a name in it while the app row stays whole', () => {
    const m = matter('first_appeal', 'en', { questions: [answered('How this paper names the two sides',
      `The cheque was issued to ${WITNESS}.`)] });
    const definition = ALL_DEFINITIONS.find((entry) => entry.id === 'first_appeal')!;
    const request = build(m, 'first_appeal', modelSectionOf('first_appeal'));
    const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
    const built = buildOutgoing('model', request as unknown as ModelRequest, map);
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    expect(built.body.json).toContain(`${ADVOCATE_ROW_PREFIX}How this paper names the two sides`);
    expect(built.body.json).not.toContain(WITNESS);
    // The app's own row is still there whole, under its plain title.
    expect(built.body.json).toContain('"question":"How this paper names the two sides"');
    expect(built.body.json).toContain('The first side is the');
  });
});
