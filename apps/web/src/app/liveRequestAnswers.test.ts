// The typed answers and dates of the live walks reach the draft request of the section they belong to.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { buildDocRequest } from './useDrafting';

const AT = '2026-12-21T10:00:00.000Z';

const matter = (docTypeId: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The invented record shows the disputed order.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId, ...over,
});

const build = (m: MatterBodyV1, sectionId: string) => buildDocRequest({
  matter: m, matterId: 'd1', docType: m.docTypeId!, sectionId, instruction: null, requestId: 'r-1',
  passageText: () => null,
});

const answersOf = (m: MatterBodyV1, sectionId: string) => build(m, sectionId).matter.answers;

describe('typed answers reach the section request', () => {
  it('(a) second appeal: decree under appeal, questions of law and earlier proceedings reach their sections', () => {
    const m = matter('second_appeal', {
      docAnswers: {
        filed_under: 'Invented provision 9 of the Invented Act',
        decree_under_appeal: 'Invented decree of 15 October 2026 of the Invented Civil Court',
        questions_of_law: 'Whether the invented notice was valid.',
        earlier_proceedings: 'No earlier proceeding was filed.',
      },
    });
    expect(answersOf(m, 'questions_of_law')).toContainEqual({
      question: 'Which questions of law arise for decision?', answer: 'Whether the invented notice was valid.',
    });
    expect(answersOf(m, 'facts')).toContainEqual({
      question: 'Which decree is under appeal?',
      answer: 'Invented decree of 15 October 2026 of the Invented Civil Court',
    });
    expect(answersOf(m, 'grounds_of_appeal')).toContainEqual({
      question: 'Are there earlier proceedings between the parties?', answer: 'No earlier proceeding was filed.',
    });
  });

  it('(b) special appeal: earlier proceedings and the order under appeal reach their sections', () => {
    const m = matter('special_appeal', {
      interview: [{ key: 'earlier_proceedings', answer: 'Invented earlier proceeding before the Invented Court',
        notApplicable: false, answeredAt: AT }],
      docAnswers: {
        earlier_proceedings: 'Invented earlier proceeding before the Invented Court',
        filed_under: 'Invented provision 9 of the Invented Act',
        order_under_appeal: 'Invented order of the Invented Court',
      },
    });
    expect(answersOf(m, 'facts')).toContainEqual({
      question: 'Are there earlier proceedings between the parties?',
      answer: 'Invented earlier proceeding before the Invented Court',
    });
    expect(build(m, 'grounds_of_appeal').matter.interview).toContainEqual({
      key: 'earlier_proceedings', answer: 'Invented earlier proceeding before the Invented Court',
    });
    expect(answersOf(m, 'grounds_of_appeal')).toContainEqual({
      question: 'Which order is under appeal?', answer: 'Invented order of the Invented Court',
    });
  });

  it('(c) second appeal: the decree date and the certified copy dates reach the section request as facts', () => {
    const m = matter('second_appeal', {
      dateValues: { decree_date: '2026-10-15', copy_applied_date: '2026-10-20', copy_ready_date: '2026-11-05' },
    });
    const facts = build(m, 'facts').matter.facts;
    expect(facts.map((f) => f.id)).toEqual(expect.arrayContaining([
      'date:decree_date', 'date:copy_applied_date', 'date:copy_ready_date',
    ]));
    const texts = facts.map((f) => f.text).join('\n');
    expect(texts).toContain('Date of the decree: 15 October 2026.');
    expect(texts).toContain('Date the certified copy was applied for: 20 October 2026.');
    expect(texts).toContain('Date the certified copy was ready: 5 November 2026.');
  });

  it('(d) replication: the date the reply was served reaches the section request as a fact', () => {
    const m = matter('replication', { dateValues: { reply_served_date: '2026-11-20' } });
    const facts = build(m, 'reply').matter.facts;
    expect(facts).toContainEqual(expect.objectContaining({
      id: 'date:reply_served_date', text: 'Date the reply was served: 20 November 2026.',
    }));
    expect(build(m, 'verification').matter.facts.some((f) => f.id === 'date:reply_served_date')).toBe(true);
  });
});
