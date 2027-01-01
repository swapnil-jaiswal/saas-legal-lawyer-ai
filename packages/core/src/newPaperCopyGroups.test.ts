// A paper started from an old one: parties and case details come along; old dates, amounts, confirmations,
// the sworn basis and verification do not, and carried facts and dates wait for confirmation. Invented data only.
import { describe, expect, it } from 'vitest';
import type { ChronologyEntry, Fact, MatterBodyV1 } from './matter';
import { emptyMatter } from './matterOps';
import { buildPaperFromCase, carryOffers } from './newPaper';
import { carryFacts } from './newPaperFacts';
import type { CarryPicks } from './newPaperTypes';

const AT = '2031-03-01T10:00:00.000Z';
const fact: Fact = { id: 'f1', text: 'Zorvan Quillfeather sealed the shop.', source: 'advocate', status: 'confirmed',
  quote: 'sealed', createdAt: AT };
const row: ChronologyEntry = { id: 'c1', date: '2031-01-09', dateText: '9 January 2031',
  event: 'The shop was sealed.', factIds: ['f1'], annexureId: 'x1', quote: 'sealed', status: 'confirmed' };

const SOURCE = {
  ...emptyMatter(),
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'Shopkeeper' },
    { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
  caseDetails: { court: 'Invented High Court', bench: 'Bench Two', caseNumber: 'Writ C 17 of 2031',
    advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031', place: 'Zentapur', date: '1 January 2031',
    counselFor: 'Zorvan Quillfeather' },
  facts: [fact],
  chronology: [row],
  // Never carried, each holding a word that must not show in the new paper.
  dateValues: { order_date: 'NEVER_DATE' },
  fieldValues: { court_fee: 'NEVER_AMOUNT' },
  filingChecks: ['NEVER_CHECK'],
  stayFilingChecks: ['NEVER_STAY_CHECK'],
  docAnswers: { filed_under: 'NEVER_ANSWER' },
  confirmations: [{ id: 'NEVER_CONFIRMATION' }],
  sections: {
    facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: 'NEVER_APPROVAL',
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p', text: 'NEVER_BASIS', factIds: [], basis: 'personal_knowledge' }] }] },
    verification: { sectionId: 'verification', status: 'approved', currentRev: 1, staleBecause: 'NEVER_VERIFY_STATE',
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'v', text: 'NEVER_VERIFICATION', factIds: [], basis: null }] }] },
  },
} as unknown as MatterBodyV1;

const ALL: CarryPicks = { parties: true, court: true, case_number: true, advocate: true, facts: true,
  chronology: true, impugned_order: true, bare_facts: true };

describe('starting a paper from an old one', () => {
  it('brings parties, court, case number and advocate along', () => {
    const body = buildPaperFromCase({ source: SOURCE, sourceId: 's1', picks: ALL, roles: {} });
    expect(body.parties.map((one) => one.name)).toEqual(['Zorvan Quillfeather', 'Mirel Tandakar']);
    expect(body.caseDetails).toEqual({ court: 'Invented High Court', bench: 'Bench Two',
      caseNumber: 'Writ C 17 of 2031', advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031' });
  });

  it('leaves old dates, amounts, confirmations, the sworn basis and verification behind', () => {
    const body = buildPaperFromCase({ source: SOURCE, sourceId: 's1', picks: ALL, roles: {} });
    const shown = JSON.stringify(body);
    for (const word of ['NEVER_DATE', 'NEVER_AMOUNT', 'NEVER_CHECK', 'NEVER_STAY_CHECK', 'NEVER_ANSWER',
      'NEVER_CONFIRMATION', 'NEVER_APPROVAL', 'NEVER_BASIS', 'NEVER_VERIFICATION', 'NEVER_VERIFY_STATE']) {
      expect(shown).not.toContain(word);
    }
    expect(body.dateValues).toBeUndefined();
    expect(body.fieldValues).toBeUndefined();
    expect(body.sections).toEqual({});
  });

  it('starts the facts and list of dates unticked while the case details start ticked', () => {
    const offers = carryOffers(SOURCE);
    for (const key of ['parties', 'court', 'case_number', 'advocate'] as const) {
      expect(offers.find((one) => one.key === key)).toMatchObject({ ticked: true });
    }
    for (const key of ['facts', 'chronology', 'impugned_order', 'bare_facts'] as const) {
      expect(offers.find((one) => one.key === key)).toMatchObject({ ticked: false });
    }
  });

  it('carried facts and dates wait for confirmation, also after a save by an older tab', () => {
    const { facts, chronology } = carryFacts({ source: SOURCE, picks: { facts: true, chronology: true } });
    expect(facts[0]).toMatchObject({ status: 'proposed', carriedFrom: 'earlier_paper' });
    expect(chronology[0]).toMatchObject({ status: 'proposed', carriedFrom: 'earlier_paper', proposedBy: 'model' });
  });
});
