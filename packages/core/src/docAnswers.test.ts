// Document type question answers: the stored field reads back, an older body is unchanged, malformed values are
// dropped without refusing the matter, and a yes answer selects the matching title variant on the built document.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor } from './buildDocument'
import { docAnswerFreeTexts, docAnswerLines, docAnswerOf, docAnswerScreenLine, docQuestionScreenLabel, documentTitleFor,
  matchingTitleVariant } from './docAnswers'
import { formatSuitCourtAnswer } from './civilCourts'
import { ALL_DEFINITIONS } from './doctypes/index'
import { translate, UI_CATALOGUE } from './i18n'
import { emptyMatter, parseMatterBody } from './matterOps'
import { buildIndexPlan } from './indexPlan'
import { buildPart } from './parts'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'
import { BLANK_PROVISION_TEXTS, TYPED_PROVISION_TEXTS } from '../test-support/provisionBlanks'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const build = (m: MatterBodyV1, document: string): ReturnType<typeof buildCaseDocument> => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

describe('docAnswers on the matter body', () => {
  it('keeps text and yes/no answers and drops a malformed value without refusing the body', () => {
    const answers = JSON.parse(
      '{"__proto__":"x","setting_aside_abatement":true,"deceased_party":"Invented party","bad":7}')
    expect(Object.hasOwn(answers, '__proto__')).toBe(true)
    const body = { ...emptyMatter(), docTypeId: 'substitution_application', docAnswers: answers }
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.docAnswers).toEqual({ setting_aside_abatement: true, deceased_party: 'Invented party' })
    expect(Object.hasOwn(parsed.matter.docAnswers!, '__proto__')).toBe(false)
    expect(Object.getPrototypeOf(parsed.matter.docAnswers)).toBe(Object.prototype)
  })

  it('never refuses the body for a field that is not an object, and writes no key for it', () => {
    for (const bad of ['text', 7, null, [true], { only: 7 }]) {
      const parsed = parseMatterBody({ ...emptyMatter(), docAnswers: bad } as unknown as Record<string, unknown>)
      expect(parsed.ok, JSON.stringify(bad)).toBe(true)
      if (!parsed.ok) continue
      expect(parsed.matter).not.toHaveProperty('docAnswers')
    }
  })

  it('leaves a body saved before the field exactly as it was', () => {
    const body = { ...emptyMatter(), bareFacts: 'Invented bare facts.' }
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter).not.toHaveProperty('docAnswers')
    expect(parsed.matter).toEqual(body)
  })
})

describe('docAnswerLines', () => {
  const definition = definitionFor('injunction_application')!;
  const filedUnder = 'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908';

  it('sends the default answer of a question that was never edited, and omits one the advocate cleared', () => {
    const untouched = docAnswerLines(definition, { court: 'Invented Court' });
    expect(untouched).toContainEqual({ question: 'Filed under (section, order or rule, and the Act)', answer: filedUnder });
    expect(docAnswerLines(definition, undefined)).toContainEqual({
      question: 'Filed under (section, order or rule, and the Act)', answer: filedUnder });
    const cleared = docAnswerLines(definition, { filed_under: '' });
    expect(cleared.some((line) => line.question.startsWith('Filed under'))).toBe(false);
    const edited = docAnswerLines(definition, { filed_under: 'Order XXXIX Rule 3' });
    expect(edited).toContainEqual({ question: 'Filed under (section, order or rule, and the Act)', answer: 'Order XXXIX Rule 3' });
  });

  it('sends a notice 138 default answer to an old draft and none for a notice 106, and keeps both out of a new draft without a saved answer', () => {
    const ni = definitionFor('notice_ni_138')!;
    const tpa = definitionFor('notice_tpa_106')!;
    const label = 'Filed under (section, order or rule, and the Act)';
    expect(docAnswerLines(ni, undefined, false)).toContainEqual({
      question: label, answer: 'Section 138 of the Negotiable Instruments Act' });
    expect(docAnswerLines(tpa, undefined, false).some((line) => line.question === label)).toBe(false);
    expect(docAnswerLines(ni, undefined, true).some((line) => line.question === label)).toBe(false);
    expect(docAnswerLines(tpa, undefined, true).some((line) => line.question === label)).toBe(false);
    expect(docAnswerLines(tpa, { filed_under: 'Section 106 of the Transfer of Property Act' }, false))
      .toContainEqual({ question: label, answer: 'Section 106 of the Transfer of Property Act' });
  });

  it('shows a chosen civil court as the court name, not its stored marker', () => {
    const marker = formatSuitCourtAnswer('district_judge', '3');
    expect(docAnswerLines(definition, { court: marker })).toContainEqual({
      question: 'Court', answer: 'District Judge, Court No. 3',
    });
    expect(docAnswerScreenLine(definition, { question: 'Court', answer: marker }, 'en')).toEqual({
      question: 'Court', answer: 'District Judge, Court No. 3',
    });
  });

  it('leaves out a provision that is only its pre-filled default with the rule number left blank', () => {
    const impleadment = definitionFor('other_party_application')!;
    const label = 'Filed under (section, order or rule, and the Act)';
    expect(docAnswerLines(impleadment, undefined).some((line) => line.question === label)).toBe(false);
    expect(docAnswerLines(impleadment, { filed_under: 'Order I Rule __ of the Code of Civil Procedure, 1908' })
      .some((line) => line.question === label)).toBe(false);
    expect(docAnswerLines(impleadment, { filed_under: 'Order I Rule 10 of the Code of Civil Procedure, 1908' }))
      .toContainEqual({ question: label, answer: 'Order I Rule 10 of the Code of Civil Procedure, 1908' });
  });

  it('leaves out every blank provision form and keeps every typed provision in docAnswerLines', () => {
    for (const blank of BLANK_PROVISION_TEXTS) {
      expect(docAnswerLines(definition, { filed_under: blank }).some((line) => line.question.startsWith('Filed under')),
        blank).toBe(false);
    }
    for (const typed of TYPED_PROVISION_TEXTS) {
      expect(docAnswerLines(definition, { filed_under: typed }), typed)
        .toContainEqual({ question: 'Filed under (section, order or rule, and the Act)', answer: typed });
    }
  });
});

describe('a stored court marker in another answer', () => {
  it('is left exactly as typed outside the court question', () => {
    const definition = definitionFor('injunction_application')!;
    const marker = 'suit-court:district_judge|3';
    expect(docAnswerLines(definition, { court: 'X', subject_matter: marker })).toContainEqual({
      question: 'What is the property or subject matter?', answer: marker,
    });
    expect(docAnswerScreenLine(definition,
      { question: 'What is the property or subject matter?', answer: marker }, 'en')).toEqual({
      question: 'What is the property or subject matter?', answer: marker,
    });
  });
});

describe('the screen label of a document-type answer line', () => {
  const hi = (key: string): string => translate('hi', key);
  const keyOf = (definition: (typeof ALL_DEFINITIONS)[number], key: string): string => {
    const typed = `doctype.question.${definition.id}.${key}`;
    return Object.hasOwn(UI_CATALOGUE, typed) ? typed : `doctype.question.${key}`;
  };

  it('shows the question box label in Hindi and English for every question of all 23 document types', () => {
    expect(ALL_DEFINITIONS).toHaveLength(23);
    for (const definition of ALL_DEFINITIONS) {
      for (const question of definition.questions) {
        const key = keyOf(definition, question.key);
        const labelHi = hi(key);
        expect(docQuestionScreenLabel(definition, question, 'hi'), `${definition.id}.${question.key} Hindi`)
          .toBe(labelHi);
        expect(docQuestionScreenLabel(definition, question, 'hi'), `${definition.id}.${question.key} Devanagari`)
          .toMatch(/[\u0900-\u097F]/);
        expect(docQuestionScreenLabel(definition, question, 'en'), `${definition.id}.${question.key} English`)
          .toBe(translate('en', key));
        const yesNo = question.kind === 'yes_no';
        const storedAnswer = yesNo ? 'Yes' : 'Invented typed answer';
        expect(docAnswerScreenLine(definition, { question: question.label, answer: storedAnswer }, 'hi'),
          `${definition.id}.${question.key} preview in Hindi`).toEqual({
          question: labelHi, answer: yesNo ? hi('doctype.answer.yes') : 'Invented typed answer',
        });
        expect(docAnswerScreenLine(definition, { question: question.label, answer: storedAnswer }, 'en'),
          `${definition.id}.${question.key} preview in English`).toEqual({
          question: question.label, answer: storedAnswer,
        });
      }
    }
  });

  it('reads the type key before the shared key, and falls back to the definition label when no key is held', () => {
    const firstAppeal = definitionFor('first_appeal')!;
    const line = docAnswerScreenLine(firstAppeal, {
      question: 'Are there earlier proceedings between the parties?', answer: 'No',
    }, 'hi');
    expect(line).toEqual({
      question: hi('doctype.question.first_appeal.earlier_proceedings'), answer: 'No',
    });
    expect(docAnswerScreenLine(firstAppeal, {
      question: 'Is the appeal filed after the limitation period?', answer: 'No',
    }, 'hi')).toEqual({ question: hi('doctype.question.appeal_late'), answer: hi('doctype.answer.no') });
    const unknown = { key: 'not_in_the_catalogue', label: 'Invented question', interviewKey: null };
    expect(docQuestionScreenLabel(firstAppeal, unknown, 'hi')).toBe('Invented question');
    expect(docQuestionScreenLabel(firstAppeal, unknown, 'en')).toBe('Invented question');
  });

  it('falls back to the English label and Yes when a Hindi catalogue word is missing or blank, never empty', () => {
    const substitution = definitionFor('substitution_application')!;
    const questionKey = 'doctype.question.deceased_party';
    const yesKey = 'doctype.answer.yes';
    const originalQuestion = UI_CATALOGUE[questionKey];
    const originalYes = UI_CATALOGUE[yesKey];
    try {
      (UI_CATALOGUE as Record<string, { en: string; hi: string }>)[questionKey] = {
        en: 'Which party has died?', hi: '',
      };
      (UI_CATALOGUE as Record<string, { en: string; hi: string }>)[yesKey] = { en: 'Yes', hi: '   ' };
      expect(docQuestionScreenLabel(substitution,
        { key: 'deceased_party', label: 'Which party has died?', interviewKey: null }, 'hi'))
        .toBe('Which party has died?');
      expect(docAnswerScreenLine(substitution, {
        question: 'Which party has died?', answer: 'Yes',
      }, 'hi')).toEqual({ question: 'Which party has died?', answer: 'Yes' });
    } finally {
      if (originalQuestion === undefined) delete (UI_CATALOGUE as Record<string, unknown>)[questionKey];
      else (UI_CATALOGUE as Record<string, { en: string; hi: string }>)[questionKey] = originalQuestion;
      if (originalYes === undefined) delete (UI_CATALOGUE as Record<string, unknown>)[yesKey];
      else (UI_CATALOGUE as Record<string, { en: string; hi: string }>)[yesKey] = originalYes;
    }
  });

  it('keeps an answer that looks like a label as typed and an unknown older question as stored', () => {
    const substitution = definitionFor('substitution_application')!;
    expect(docAnswerScreenLine(substitution, {
      question: 'Which party has died?', answer: 'Which party has died?',
    }, 'hi')).toEqual({ question: hi('doctype.question.deceased_party'), answer: 'Which party has died?' });
    expect(docAnswerScreenLine(substitution, {
      question: 'Who should take the place of that party?', answer: 'Yes',
    }, 'hi')).toEqual({ question: hi('doctype.question.legal_representatives'), answer: 'Yes' });
    const old = { question: 'A question from an older draft', answer: 'An old stored answer' };
    expect(docAnswerScreenLine(substitution, old, 'hi')).toEqual(old);
    expect(docAnswerScreenLine(null, old, 'hi')).toBe(old);
  });
});

describe('title variants from answers', () => {
  const definition = definitionFor('substitution_application')!
  const variant = 'Application for substitution and for setting aside abatement'

  it('matches only the selected answer', () => {
    expect(matchingTitleVariant(definition, { setting_aside_abatement: true })?.title).toBe(variant)
    expect(matchingTitleVariant(definition, { setting_aside_abatement: false })).toBeNull()
    expect(matchingTitleVariant(definition, undefined)).toBeNull()
    expect(docAnswerOf({ setting_aside_abatement: false }, 'setting_aside_abatement')).toBe(false)
    expect(documentTitleFor(definition, { setting_aside_abatement: false })).toBe('Substitution application')
    expect(documentTitleFor(definition, { setting_aside_abatement: true })).toBe(variant)
  })

  it('carries the variant title on the built document only when selected', () => {
    const chosen = build({ ...emptyMatter(), docTypeId: 'substitution_application', docAnswers: { setting_aside_abatement: true } },
      'substitution_application')
    expect(chosen.documentTitle).toBe(variant)
    const plain = build({ ...emptyMatter(), docTypeId: 'substitution_application' }, 'substitution_application')
    expect(plain).not.toHaveProperty('documentTitle')
  })
})

describe('answers to a question whose condition is not met', () => {
  const definition = definitionFor('injunction_application')!
  const reasonsLabel = 'Reasons for not giving notice before seeking an ex parte order'
  const filedUnderLine = { question: 'Filed under (section, order or rule, and the Act)',
    answer: 'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908' }

  it('leaves the dependent answer out when the controlling answer is No or cleared', () => {
    const no = docAnswerLines(definition, { ex_parte_ad_interim: false, ex_parte_reasons: 'Invented stale reasons.' })
    expect(no).toEqual([filedUnderLine, { question: 'Is an ex parte ad interim order sought?', answer: 'No' }])
    const cleared = docAnswerLines(definition, { ex_parte_reasons: 'Invented stale reasons.' })
    expect(cleared.map((line) => line.question)).not.toContain(reasonsLabel)
  })

  it('keeps the dependent answer while the controlling answer is Yes', () => {
    expect(docAnswerLines(definition, { ex_parte_ad_interim: true, ex_parte_reasons: 'Invented reasons.' }))
      .toEqual([
        filedUnderLine,
        { question: 'Is an ex parte ad interim order sought?', answer: 'Yes' },
        { question: reasonsLabel, answer: 'Invented reasons.' },
      ])
  })

  it('leaves a dependent free text out as well when the condition is not met', () => {
    expect(docAnswerFreeTexts(definition, { ex_parte_ad_interim: false, ex_parte_reasons: 'Invented stale reasons.' }))
      .toEqual([])
  })
})
