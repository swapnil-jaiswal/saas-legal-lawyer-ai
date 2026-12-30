// The status of each Brief step, read from the matter alone (decision 6.1 rail). One table of cases per rule:
// the rail says done, started, not started or needs attention in words, and the facts step names the check.
import { describe, expect, it } from 'vitest';
import type { Annexure, CaseDetails, Fact, InterviewAnswer, MatterBodyV1, Party } from '@arzi/core/matter';
import type { EntryStep, StepStatus } from '../../app/stages';
import { definitionFor } from '@arzi/core/buildDocument';
import { stepStatusOf } from './stepStatus';

const at = '2026-01-05T09:00:00.000Z';

const baseMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter',
  version: 1,
  entryMode: 'full_form',
  impugnedOrder: null,
  bareFacts: '',
  reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [],
  facts: [],
  chronology: [],
  annexures: [],
  interview: [],
  sections: {},
  questions: [],
  earlierProceedingRefs: [],
  authorities: [],
  confirmations: [],
  ...over,
});

const party = (name: string): Party => ({
  id: `p-${name}`, role: 'petitioner', order: 1, name, aliases: [], description: '',
});
const fact = (id: string, status: Fact['status']): Fact => ({
  id, text: `Fact ${id}`, source: 'bare_facts', status, quote: null, createdAt: at,
});
const answer = (key: InterviewAnswer['key'], text: string, notApplicable = false): InterviewAnswer =>
  ({ key, answer: text, notApplicable, answeredAt: at });
const annexure: Annexure = { id: 'a1', label: 'A1', description: 'Order', date: null, attached: true, scanned: false };

// The nine fields the court file prints, every one filled.
const allDetails: CaseDetails = {
  court: 'Allahabad High Court', bench: 'Lucknow Bench', caseNumber: 'W.P. 1 of 2026',
  advocateName: 'Advocate Example', advocateEnrolment: 'UP/1234/2020', counselFor: 'Petitioner',
  deponent: 'Petitioner', place: 'Lucknow', date: '10 February 2027',
};

describe('stepStatusOf', () => {
  it('overview is always done, whatever the matter holds', () => {
    expect(stepStatusOf('overview', baseMatter(), { diaryCount: 0 })).toEqual({ kind: 'done' });
    expect(stepStatusOf('overview', baseMatter({ bareFacts: 'Something' }), { diaryCount: 3 })).toEqual({ kind: 'done' });
  });

  it('order is started when the order text or the bare facts hold words, and done once facts are extracted', () => {
    const cases: readonly { name: string; matter: MatterBodyV1; expected: StepStatus }[] = [
      { name: 'nothing at all', matter: baseMatter(), expected: { kind: 'not_started' } },
      { name: 'blank bare facts', matter: baseMatter({ bareFacts: '   \n\t ' }), expected: { kind: 'not_started' } },
      {
        name: 'bare facts only, nothing sent',
        matter: baseMatter({ bareFacts: 'The petitioner was transferred.' }),
        expected: { kind: 'started' },
      },
      {
        name: 'order text only, nothing sent',
        matter: baseMatter({ impugnedOrder: { text: 'The petition is dismissed.', date: null, authority: '', reference: '' } }),
        expected: { kind: 'started' },
      },
      {
        name: 'bare facts with extracted facts',
        matter: baseMatter({ bareFacts: 'The petitioner was transferred.', facts: [fact('f1', 'proposed')] }),
        expected: { kind: 'done' },
      },
      {
        name: 'blank order text and no bare facts',
        matter: baseMatter({ impugnedOrder: { text: '  ', date: null, authority: '', reference: '' } }),
        expected: { kind: 'not_started' },
      },
    ];
    for (const c of cases) expect(stepStatusOf('order', c.matter, { diaryCount: 0 }), c.name).toEqual(c.expected);
  });

  it('order stays started with the invented order and facts typed and no extracted fact', () => {
    const typed = baseMatter({
      impugnedOrder: { text: 'The invented authority passed the impugned order on 3 March 2026.', date: null, authority: '', reference: '' },
      bareFacts: 'Zorvan Quillfeather was dismissed by Mirel Tandakar on 3 March 2026.',
    });
    expect(stepStatusOf('order', typed, { diaryCount: 0 })).toEqual({ kind: 'started' });
    expect(stepStatusOf('order', { ...typed, facts: [fact('f1', 'confirmed')] }, { diaryCount: 0 }))
      .toEqual({ kind: 'done' });
  });

  it('parties is done only once one party has a name', () => {
    const cases: readonly { name: string; parties: Party[]; expected: StepStatus }[] = [
      { name: 'no party', parties: [], expected: { kind: 'not_started' } },
      { name: 'a blank party', parties: [party(''), party('   ')], expected: { kind: 'not_started' } },
      { name: 'one named party among blanks', parties: [party(''), party('Mirel Tandakar')], expected: { kind: 'done' } },
    ];
    for (const c of cases) expect(stepStatusOf('parties', baseMatter({ parties: c.parties }), { diaryCount: 0 }), c.name)
      .toEqual(c.expected);
  });

  it('parties is not done while a named party still has no role chosen', () => {
    const waiting = (name: string): Party => ({ ...party(name), role: 'other_person', roleChosen: false });
    const cases: readonly { name: string; parties: Party[]; expected: StepStatus }[] = [
      { name: 'a named party without a role', parties: [waiting('Mirel Tandakar')],
        expected: { kind: 'attention', messageKey: 'design_k3.status.parties_need_role' } },
      { name: 'a chosen party and a named party without a role',
        parties: [party('Zorvan Quillfeather'), waiting('Mirel Tandakar')],
        expected: { kind: 'attention', messageKey: 'design_k3.status.parties_need_role' } },
      { name: 'a blank new row without a role does not name a party yet', parties: [party(''), waiting('   ')],
        expected: { kind: 'not_started' } },
      { name: 'blank row and one named party whose role is chosen', parties: [party(''), party('Mirel Tandakar')],
        expected: { kind: 'done' } },
    ];
    for (const c of cases) expect(stepStatusOf('parties', baseMatter({ parties: c.parties }), { diaryCount: 0 }), c.name)
      .toEqual(c.expected);
  });

  it('questions is done when every answer is answered or not applicable, started when some are', () => {
    const cases: readonly { name: string; interview: InterviewAnswer[]; expected: StepStatus }[] = [
      { name: 'no question answered', interview: [], expected: { kind: 'not_started' } },
      {
        name: 'a stored row with a blank answer',
        interview: [answer('delay', '  ')],
        expected: { kind: 'not_started' },
      },
      {
        name: 'one of two answered',
        interview: [answer('delay', 'No delay.'), answer('urgency', '')],
        expected: { kind: 'started' },
      },
      {
        name: 'one answered and one not applicable',
        interview: [answer('delay', 'No delay.'), answer('urgency', '', true)],
        expected: { kind: 'done' },
      },
      {
        name: 'not applicable alone',
        interview: [answer('delay', '', true)],
        expected: { kind: 'done' },
      },
    ];
    for (const c of cases) expect(stepStatusOf('questions', baseMatter({ interview: c.interview }), { diaryCount: 0 }), c.name)
      .toEqual(c.expected);
  });

  it('court is started when any case detail is filled and done when all nine are', () => {
    const needs = { kind: 'not_started', messageKey: 'polish_entry.status.needed' } as const;
    const cases: readonly { name: string; details: CaseDetails | undefined; expected: StepStatus }[] = [
      { name: 'no case details', details: undefined, expected: needs },
      { name: 'empty details', details: {}, expected: needs },
      { name: 'only a blank court', details: { court: '  ' }, expected: needs },
      { name: 'the stay application number alone is not one of the nine', details: { applicationNumber: '1 of 2026' },
        expected: needs },
      { name: 'the court alone', details: { court: 'Allahabad High Court' }, expected: { kind: 'started' } },
      { name: 'eight of nine', details: { ...allDetails, date: '' }, expected: { kind: 'started' } },
      { name: 'all nine', details: allDetails, expected: { kind: 'done' } },
    ];
    for (const c of cases) {
      expect(stepStatusOf('court', baseMatter({ caseDetails: c.details }), { diaryCount: 0 }), c.name).toEqual(c.expected);
    }
  });

  it('court counts only the details the document type needs: an injunction draft is done without court, bench or number', () => {
    const injunctionDetails: CaseDetails = {
      advocateName: 'Advocate Example', advocateEnrolment: 'UP/1234/2020', counselFor: 'Plaintiff',
      deponent: 'Plaintiff', place: 'Lucknow', date: '10 February 2027',
    };
    const injunction = (details: CaseDetails): MatterBodyV1 =>
      baseMatter({ docTypeId: 'injunction_application', caseDetails: details });
    expect(stepStatusOf('court', injunction(injunctionDetails), { diaryCount: 0 })).toEqual({ kind: 'done' });
    expect(stepStatusOf('court', injunction({ ...injunctionDetails, date: '' }), { diaryCount: 0 }))
      .toEqual({ kind: 'started' });
    expect(stepStatusOf('court', injunction({}), { diaryCount: 0 }))
      .toEqual({ kind: 'not_started', messageKey: 'polish_entry.status.needed' });
    // With a court value left in the old draft too, the step is still done: those three are not counted.
    expect(stepStatusOf('court', injunction({ ...injunctionDetails, court: 'Old Court', bench: 'Old Bench',
      caseNumber: 'Old 1' }), { diaryCount: 0 })).toEqual({ kind: 'done' });
  });

  it('court still counts all nine details for a petition and every other type', () => {
    const six: CaseDetails = {
      advocateName: 'Advocate Example', advocateEnrolment: 'UP/1234/2020', counselFor: 'Petitioner',
      deponent: 'Petitioner', place: 'Lucknow', date: '10 February 2027',
    };
    for (const docTypeId of [undefined, 'petition', 'replication']) {
      expect(stepStatusOf('court', baseMatter({ docTypeId, caseDetails: six }), { diaryCount: 0 }), String(docTypeId))
        .toEqual({ kind: 'started' });
      expect(stepStatusOf('court', baseMatter({ docTypeId, caseDetails: allDetails }), { diaryCount: 0 }),
        String(docTypeId)).toEqual({ kind: 'done' });
    }
    // The evidence affidavit asks the court, the bench and the suit number itself, so its six details are all.
    expect(stepStatusOf('court', baseMatter({ docTypeId: 'evidence_affidavit', caseDetails: six }), { diaryCount: 0 }))
      .toEqual({ kind: 'done' });
    expect(stepStatusOf('court', baseMatter({ docTypeId: 'evidence_affidavit', caseDetails: { ...six, date: '' } }),
      { diaryCount: 0 })).toEqual({ kind: 'started' });
  });

  it('court is done for a replication whose named plaintiff prints above DEPONENT without a typed deponent', () => {
    const details: CaseDetails = {
      court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented 1 of 2026',
      advocateName: 'Invented Mira', advocateEnrolment: 'UP 0000/2020', counselFor: 'Invented Plaintiff',
      place: 'Invented Town', date: '2026-12-02',
    };
    const replication = baseMatter({ docTypeId: 'replication', caseDetails: details,
      parties: [party('Zorvan Quillfeather')] });
    expect(stepStatusOf('court', replication, { diaryCount: 0 })).toEqual({ kind: 'done' });
  });

  it('annexures is started when there is one and never done', () => {
    expect(stepStatusOf('annexures', baseMatter(), { diaryCount: 0 })).toEqual({ kind: 'not_started' });
    expect(stepStatusOf('annexures', baseMatter({ annexures: [annexure] }), { diaryCount: 0 })).toEqual({ kind: 'started' });
  });

  it('facts needs attention while any fact is unconfirmed, and is done when all are confirmed', () => {
    const cases: readonly { name: string; facts: Fact[]; expected: StepStatus }[] = [
      { name: 'no fact', facts: [], expected: { kind: 'not_started' } },
      {
        name: 'one proposed',
        facts: [fact('f1', 'proposed')],
        expected: { kind: 'attention', messageKey: 'stagesix_brief.status.facts_need_check' },
      },
      {
        name: 'one confirmed and one proposed',
        facts: [fact('f1', 'confirmed'), fact('f2', 'proposed')],
        expected: { kind: 'attention', messageKey: 'stagesix_brief.status.facts_need_check' },
      },
      {
        name: 'all confirmed',
        facts: [fact('f1', 'confirmed'), fact('f2', 'confirmed')],
        expected: { kind: 'done' },
      },
    ];
    for (const c of cases) expect(stepStatusOf('facts', baseMatter({ facts: c.facts }), { diaryCount: 0 }), c.name)
      .toEqual(c.expected);
  });

  it('diary is started when it holds a hearing and never done', () => {
    expect(stepStatusOf('diary', baseMatter(), { diaryCount: 0 })).toEqual({ kind: 'not_started' });
    expect(stepStatusOf('diary', baseMatter(), { diaryCount: 2 })).toEqual({ kind: 'started' });
  });

  it('covers every step of the Brief with one of the four kinds', () => {
    const steps: readonly EntryStep[] = ['overview', 'order', 'parties', 'questions', 'court', 'annexures', 'facts', 'diary'];
    for (const step of steps) {
      expect(['done', 'started', 'not_started', 'attention']).toContain(stepStatusOf(step, baseMatter(), { diaryCount: 0 }).kind);
    }
  });
});

describe('the Questions step counts what it shows for the document type', () => {
  const statusOf = (over: Partial<MatterBodyV1>, paper?: 'stay') =>
    stepStatusOf('questions', baseMatter(over), { diaryCount: 0, ...(paper === undefined ? {} : { paper }) }).kind;

  it('is started once one of the document type\'s own questions is answered', () => {
    expect(statusOf({ docTypeId: 'first_appeal', docAnswers: { filed_under: 'Section 1 of the Invented Act', decree_under_appeal: 'Decree of the trial court' } }))
      .toBe('started');
    // "No" is an answer.
    expect(statusOf({ docTypeId: 'first_appeal', docAnswers: { filed_under: 'Section 1 of the Invented Act', appeal_late: false } })).toBe('started');
    // The stay application of a petition asks its own question on the same step.
    expect(statusOf({ docAnswers: { filed_under: 'Chapter XXII' } }, 'stay')).toBe('started');
  });

  it('is started once the stay boxes hold anything', () => {
    expect(statusOf({ stay: { sought: true, interimRelief: '' } })).toBe('started');
    expect(statusOf({ stay: { sought: false, interimRelief: 'Stay the order.' } })).toBe('started');
  });

  it('needs attention while the Filed under question of a misc application is empty', () => {
    const waiting = baseMatter({ docTypeId: 'misc_application', docAnswers: {} });
    expect(stepStatusOf('questions', waiting, { diaryCount: 0 }))
      .toEqual({ kind: 'attention', messageKey: 'polish_entry.status.questions_required' });
    const answered = baseMatter({ docTypeId: 'misc_application',
      docAnswers: { filed_under: 'Section 151 of the Invented Code' } });
    expect(stepStatusOf('questions', answered, { diaryCount: 0 })).toEqual({ kind: 'started' });
    // A criminal application answers every other required question and still leaves Filed under empty: the rail
    // must ask for it as the other applications do.
    const def = definitionFor('criminal_application');
    const rest = Object.fromEntries((def?.questions ?? [])
      .filter((question) => question.required === true && question.key !== 'filed_under')
      .map((question) => [question.key, question.kind === 'yes_no' ? true : 'Invented answer.']));
    const bailWaiting = baseMatter({ docTypeId: 'criminal_application', docAnswers: rest });
    expect(stepStatusOf('questions', bailWaiting, { diaryCount: 0 }))
      .toEqual({ kind: 'attention', messageKey: 'polish_entry.status.questions_required' });
  });

  it('counts no answer the step does not show, and no blank one', () => {
    // Left over from another document type, or from the stay application while the petition is in front.
    expect(statusOf({ docTypeId: 'replication', docAnswers: { decree_under_appeal: 'Decree' } })).toBe('not_started');
    expect(statusOf({ docAnswers: { filed_under: 'Chapter XXII' } })).toBe('not_started');
    expect(statusOf({ docTypeId: 'first_appeal', docAnswers: { decree_under_appeal: ' \u200B ' } })).toBe('attention');
    expect(statusOf({ stay: { sought: false, interimRelief: '  ' } })).toBe('not_started');
  });
});
