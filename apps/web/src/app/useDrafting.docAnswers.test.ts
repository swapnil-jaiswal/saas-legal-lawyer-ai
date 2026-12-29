// The document-type answers (docAnswers) reach the drafting request the way the other answers do: as question and
// answer lines in the prompt matter. A yes is sent as Yes, a no as No, a typed answer as typed; an empty one is not sent.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { buildDocRequest } from './useDrafting';
import { definitionFor } from '@arzi/core/buildDocument';
import { BLANK_PROVISION_TEXTS, TYPED_PROVISION_TEXTS }
  from '../../../../packages/core/test-support/provisionBlanks';

const AT = '2026-12-21T10:00:00.000Z';

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The party died during the pendency of the appeal.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: 'substitution_application', ...over,
});

const build = (m: MatterBodyV1) => buildDocRequest({ matter: m, matterId: 'd1', docType: 'substitution_application',
  sectionId: 'application', instruction: null, requestId: 'r-1', passageText: () => null });

describe('document-type answers in the drafting request', () => {
  it('sends a yes answer as a question and answer line, under the question label', () => {
    const req = build(matter({ docAnswers: { setting_aside_abatement: true } }));
    expect(req.matter.answers).toEqual([
      { question: 'Is setting aside of abatement also sought?', answer: 'Yes' },
    ]);
  });

  it('sends a no answer as No and a typed answer as typed, and keeps the advocate question lines', () => {
    const req = build(matter({
      docAnswers: { setting_aside_abatement: false, deceased_party: '  Ramesh Kumar  ' },
      questions: [{ id: 'q1', text: 'Any interim order?', status: 'answered', answer: 'No', createdAt: AT } as never],
    }));
    expect(req.matter.answers).toEqual([
      { question: 'Any interim order?', answer: 'No' },
      { question: 'Which party has died?', answer: 'Ramesh Kumar' },
      { question: 'Is setting aside of abatement also sought?', answer: 'No' },
    ]);
  });

  it('leaves the answers as they were when no document-type answer is held or the answer is empty', () => {
    expect(build(matter()).matter.answers).toEqual([]);
    expect(build(matter({ docAnswers: { deceased_party: '   ' } })).matter.answers).toEqual([]);
  });

  it('keeps the English question labels and Yes/No in the request for a Hindi draft, byte for byte', () => {
    const req = build(matter({
      draftLanguage: 'hi',
      docAnswers: { setting_aside_abatement: true, deceased_party: '  Ramesh Kumar  ' },
    }));
    expect(req.language).toBe('hi');
    expect(JSON.stringify(req.matter.answers)).toBe(
      '[{"question":"Which party has died?","answer":"Ramesh Kumar"},'
      + '{"question":"Is setting aside of abatement also sought?","answer":"Yes"}]');
  });

  it('sends the notice sender label prefilled as Sender, the typed label, and omits it when cleared', () => {
    const notice = (answers: Record<string, string> | undefined) => buildDocRequest({ matter: matter({
      docTypeId: 'notice_tpa_106', docAnswers: answers,
    }), matterId: 'd1', docType: 'notice_tpa_106', sectionId: 'notice_subject', instruction: null,
    requestId: 'r-1', passageText: () => null });
    const line = { question: "The sender's label", answer: 'Sender' };
    expect(notice(undefined).matter.answers).toContainEqual(line);
    expect(notice({ sender_label: 'Lessor' }).matter.answers).toContainEqual({ question: "The sender's label", answer: 'Lessor' });
    expect(notice({ sender_label: '' }).matter.answers.some((one) => one.question === "The sender's label")).toBe(false);
  });

  it('sends the pre-filled provision of the injunction application, unless the advocate cleared it', () => {
    const injunction = (over: Partial<MatterBodyV1> = {}) => (matter({ docTypeId: 'injunction_application', ...over }));
    const request = (m: MatterBodyV1) => buildDocRequest({ matter: m, matterId: 'd1',
      docType: 'injunction_application', sectionId: 'brief_facts', instruction: null, requestId: 'r-1',
      passageText: () => null });
    const prefilled = { question: 'Filed under (section, order or rule, and the Act)',
      answer: 'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908' };
    expect(request(injunction()).matter.answers).toContainEqual(prefilled);
    expect(request(injunction({ docAnswers: { court: 'Invented Court' } })).matter.answers).toContainEqual(prefilled);
    expect(request(injunction({ docAnswers: { filed_under: '' } })).matter.answers).toEqual([]);
  });

  it('omits the impleadment provision while it holds the blank rule token, from the request body', () => {
    const blank = 'Order I Rule __ of the Code of Civil Procedure, 1908';
    const impleadment = (over: Partial<MatterBodyV1> = {}) => buildDocRequest({
      matter: matter({ docTypeId: 'other_party_application', ...over }), matterId: 'd1',
      docType: 'other_party_application', sectionId: 'application', instruction: null, requestId: 'r-1',
      passageText: () => null,
    });
    for (const over of [{}, { docAnswers: { filed_under: blank } }]) {
      const req = impleadment(over);
      expect(JSON.stringify(req.matter.answers)).not.toContain('Rule __');
      expect(req.matter.answers.some((line) => line.question.startsWith('Filed under'))).toBe(false);
    }
    const typed = impleadment({ docAnswers: { filed_under: 'Order I Rule 10 of the Code of Civil Procedure, 1908' } });
    expect(typed.matter.answers).toContainEqual({
      question: 'Filed under (section, order or rule, and the Act)',
      answer: 'Order I Rule 10 of the Code of Civil Procedure, 1908',
    });
  });

  it('omits the impleadment provision held in the interview or an answered question, from the request body', () => {
    const blank = 'Order I Rule __ of the Code of Civil Procedure, 1908';
    const label = 'Filed under (section, order or rule, and the Act)';
    const impleadment = (over: Partial<MatterBodyV1> = {}) => buildDocRequest({
      matter: matter({ docTypeId: 'other_party_application', ...over }), matterId: 'd1',
      docType: 'other_party_application', sectionId: 'application', instruction: null, requestId: 'r-1',
      passageText: () => null,
    });
    const question = (over: Partial<MatterBodyV1['questions'][number]> = {}) => ({
      id: 'q1', origin: 'extraction' as const, sectionId: null, text: label, factKey: 'filed_under',
      status: 'answered' as const, answer: blank, createdAt: AT, answeredAt: AT, ...over,
    });
    const interview = impleadment({ interview: [
      { key: 'filed_under', answer: blank, notApplicable: false, answeredAt: AT },
    ] });
    expect(JSON.stringify(interview)).not.toContain('Rule __');
    expect(interview.matter.interview).toEqual([]);
    const answered = impleadment({ questions: [question()] });
    expect(JSON.stringify(answered)).not.toContain('Rule __');
    expect(answered.matter.answers).toEqual([]);
    const byLabel = impleadment({ questions: [question({ factKey: null })] });
    expect(JSON.stringify(byLabel)).not.toContain('Rule __');
    expect(byLabel.matter.answers).toEqual([]);
    // A typed provision in either place still travels.
    const real = 'Order I Rule 10 of the Code of Civil Procedure, 1908';
    const kept = impleadment({
      interview: [{ key: 'filed_under', answer: real, notApplicable: false, answeredAt: AT }],
      questions: [question({ answer: real })],
    });
    expect(kept.matter.interview).toEqual([{ key: 'filed_under', answer: real }]);
    expect(kept.matter.answers).toContainEqual({ question: label, answer: real });
  });

  it('omits every blank provision form and keeps every typed provision in the request body', () => {
    for (const docType of ['stay', 'interim_order_application', 'other_party_application'] as const) {
      for (const blank of BLANK_PROVISION_TEXTS) {
        for (const over of [
          { docAnswers: { filed_under: blank } },
          { interview: [{ key: 'filed_under' as const, answer: blank, notApplicable: false, answeredAt: AT }] },
        ]) {
          const sectionId = definitionFor(docType)!.sections[0]!.key;
          const req = buildDocRequest({ matter: matter({ docTypeId: docType, ...over }), matterId: 'd1',
            docType, sectionId, instruction: null, requestId: 'r-1', passageText: () => null });
          expect(JSON.stringify(req.matter), `${docType} ${blank}`).not.toContain(blank);
          expect(req.matter.answers.some((line) => line.question.startsWith('Filed under')),
            `${docType} ${blank}`).toBe(false);
        }
      }
      for (const typed of TYPED_PROVISION_TEXTS) {
        const sectionId = definitionFor(docType)!.sections[0]!.key;
        const req = buildDocRequest({ matter: matter({ docTypeId: docType, docAnswers: { filed_under: typed } }),
          matterId: 'd1', docType, sectionId, instruction: null, requestId: 'r-1',
          passageText: () => null });
        expect(req.matter.answers, `${docType} ${typed}`).toContainEqual({
          question: 'Filed under (section, order or rule, and the Act)', answer: typed,
        });
      }
    }
  });
});
