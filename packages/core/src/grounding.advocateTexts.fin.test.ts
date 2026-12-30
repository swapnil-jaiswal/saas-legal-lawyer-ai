// Fix pass: a sum the advocate stated somewhere other than a confirmed fact. The chronology, the annexure
// descriptions, the interview answers, the impugned order and the instruction for the section are the advocate's own
// words too, so a figure found in one of them is not an invention and is not dropped. Both directions are held: a figure
// none of those texts and none of the cited facts carries is still dropped and asked about, a figure that differs from
// the cited fact is dropped unless another of those texts carries it, and nothing about dates changes. The field is
// optional, so every existing caller keeps exactly the reading it had.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import { buildSectionRequest } from './sections';
import { emptyMatter } from './matterOps';
import type { GroundingResult, MatterBodyV1, ModelSectionId, SectionOutput } from './matter';

const AT = '2026-12-13T10:00:00.000Z';
let n = 0;
const ctx = (facts: ReadonlyMap<string, string>, advocateTexts?: readonly string[]) => ({
  sectionId: 'facts' as ModelSectionId,
  requiresFacts: true,
  facts,
  knownTokens: new Set<string>(),
  existingIds: new Set<string>(),
  now: AT,
  newId: () => `id-${++n}`,
  ...(advocateTexts === undefined ? {} : { advocateTexts }),
});

// One paragraph over the fact it cites, by id.
const run = (text: string, fact: string, advocateTexts?: readonly string[]): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] },
    ctx(new Map([['f1', fact]]), advocateTexts));

const reasons = (result: GroundingResult): string[] => result.dropped.map((entry) => entry.reason);

// A fact that states no figure at all, so the amount can stand only on one of the other texts.
const NO_FIGURE = 'The petitioner sought the quashing of the order.';

describe('grounding: a figure the advocate stated outside the cited facts is not invented', () => {
  // Each of the texts the brief names, with the sum it carries and the paragraph that states the same sum.
  const TEXTS: readonly (readonly [string, string])[] = [
    ['the chronology', 'On 4 April 2031 the petitioner deposited Rs 2,50,000 with the registry.'],
    ['an annexure description', 'Receipt for Rs 2,50,000 issued by the office on 4 April 2031.'],
    ['an interview answer', 'The payment was Rs 2,50,000, made in one instalment.'],
    ['the impugned order', 'The respondent was directed to refund Rs 2,50,000 to the petitioner.'],
    ['the instruction for this section', 'Say that the fee of Rs 2,50,000 was paid in one instalment.'],
  ];

  for (const [where, text] of TEXTS) {
    it(`keeps a paragraph whose sum is in ${where}`, () => {
      const result = run('The petitioner paid Rs 2,50,000 as the fee.', NO_FIGURE, [text]);
      expect(result.dropped).toEqual([]);
      expect(result.paragraphs.map((p) => p.text)).toEqual(['The petitioner paid Rs 2,50,000 as the fee.']);
    });

    it(`still drops a sum ${where} does not carry`, () => {
      const result = run('The petitioner paid Rs 3,50,000 as the fee.', NO_FIGURE, [text]);
      expect(reasons(result)).toEqual(['unsupported_amount']);
      expect(result.paragraphs).toEqual([]);
    });
  }

  it('compares values, not spellings, across the two sources', () => {
    // The fact has no figure; the chronology writes the sum as a lakh, the paragraph in rupees.
    expect(run('The fee was ₹2,50,000.', NO_FIGURE, ['The fee was 2.5 lakh, paid at once.']).dropped).toEqual([]);
    expect(run('The fee was 2.5 lakh.', NO_FIGURE, ['The fee was ₹2,50,000.00, paid at once.']).dropped).toEqual([]);
  });

  it('reads the sum of a cited fact and of another text together: one of each must both be held', () => {
    // The paragraph agrees with the fact on one sum and with the chronology on the other, so both are held.
    const result = run('The fee was Rs 1,20,000 and the costs were Rs 30,000.', 'The fee was Rs 1,20,000.',
      ['The costs were Rs 30,000.']);
    expect(result.dropped).toEqual([]);
  });

  it('drops the one sum of two that nothing carries', () => {
    const result = run('The fee was Rs 1,20,000 and the costs were Rs 90,000.', 'The fee was Rs 1,20,000.',
      ['The costs were Rs 30,000.']);
    expect(reasons(result)).toEqual(['unsupported_amount']);
  });
});

describe('grounding: a differing figure is still dropped while no other text carries it', () => {
  it('drops a figure that differs from the cited fact when the other text carries the fact\'s figure only', () => {
    // The break-pass case: a zero moved in the paragraph, and the chronology repeats what the fact says.
    const result = run('The petitioner paid Rs 12,00,000 as the fee.', 'The petitioner paid Rs 1,20,000 as the fee.',
      ['The petitioner paid Rs 1,20,000 as the fee on 4 April 2031.']);
    expect(reasons(result)).toEqual(['unsupported_amount']);
  });

  it('keeps the same paragraph once another of the advocate\'s texts carries its figure', () => {
    const result = run('The petitioner paid Rs 12,00,000 as the fee.', 'The petitioner paid Rs 1,20,000 as the fee.',
      ['The total fee agreed was Rs 12,00,000, of which Rs 1,20,000 was paid.']);
    expect(result.dropped).toEqual([]);
  });

  it('drops a sum the model added up, though the other texts carry both of its parts', () => {
    const result = run('The petitioner paid Rs 1,50,000 in all.', 'The fee was Rs 1,20,000.',
      ['The costs were Rs 30,000.']);
    expect(reasons(result)).toEqual(['unsupported_amount']);
  });
});

describe('grounding: the field is optional and adds only amounts', () => {
  it('reads exactly as before when the caller gives no other texts', () => {
    expect(run('The petitioner paid Rs 2,50,000 as the fee.', NO_FIGURE).dropped)
      .toEqual([{ paragraphId: 'p1', reason: 'unsupported_amount' }]);
  });

  it('reads exactly as before when the caller gives an empty list', () => {
    expect(reasons(run('The petitioner paid Rs 2,50,000 as the fee.', NO_FIGURE, []))).toEqual(['unsupported_amount']);
  });

  it('is additive only for amounts: a date in another text never grounds a date', () => {
    // The chronology holds the date, the fact does not, and the date rule is unchanged: the paragraph is dropped for
    // its date before any amount is weighed.
    const result = run('The order was passed on 4 April 2031 for a sum of Rs 2,50,000.', NO_FIGURE,
      ['On 4 April 2031 the petitioner deposited Rs 2,50,000.']);
    expect(reasons(result)).toEqual(['unsupported_date']);
  });

  it('still leaves a cited fact that speaks of money in words alone, whatever the other texts say', () => {
    expect(run('The fee was Rs 12,00,000.', 'The fee was rupees twelve lakh.', ['The advance was Rs 5,000.']).dropped)
      .toEqual([]);
  });

  it('still leaves a paragraph that is nothing but the figure, where no text it stands on holds a sum', () => {
    // F152A: the fragment is left alone only where there is no sum for it to answer to. Beside a stated sum it is
    // judged like any other paragraph, so the older line here — a bare 'Rs. 4,00,000' beside an advance of Rs 5,000 —
    // asserted the very exemption the review asked to narrow, and is corrected rather than weakened: both directions
    // are held now.
    expect(run('Rs. 4,00,000', NO_FIGURE, ['The advance was paid in cash.']).dropped).toEqual([]);
    expect(reasons(run('Rs. 4,00,000', NO_FIGURE, ['The advance was Rs 5,000.']))).toEqual(['unsupported_amount']);
  });

  it('drops nothing when the paragraph states no amount at all', () => {
    expect(run('The order was quashed.', NO_FIGURE, ['The advance was Rs 5,000.']).dropped).toEqual([]);
  });
});

describe('grounding: nothing new is sent for this check', () => {
  const texts = [
    'On 4 April 2031 the petitioner deposited Rs 2,50,000 with the registry.',
    'Receipt for Rs 2,50,000 issued by the office.',
    'The payment was Rs 2,50,000, made in one instalment.',
    'The respondent was directed to refund Rs 2,50,000.',
  ];
  const matter = (): MatterBodyV1 => ({
    ...emptyMatter(),
    parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    facts: [{ id: 'f1', text: 'The petitioner deposited the fee.', source: 'bare_facts', status: 'confirmed',
      quote: null, createdAt: AT }],
    chronology: [{ id: 'c1', date: null, dateText: '4 April 2031', event: texts[0] ?? '', factIds: [],
      annexureId: null, quote: null, status: 'confirmed' }],
    annexures: [{ id: 'a1', label: 'Annexure 1', description: texts[1] ?? '', date: null, attached: true, scanned: false }],
    interview: [{ key: 'urgency', answer: texts[2] ?? '', notApplicable: false, answeredAt: AT }],
    impugnedOrder: { text: texts[3] ?? '', date: null, authority: '', reference: '' },
    // One draft in force, so a request built with an instruction is the revamp of it rather than a fresh draft.
    sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'The petitioner deposited the fee.', factIds: ['f1'], basis: null }] }] } },
  });
  // The day is fixed: the request carries `today` (1109c87c: the India calendar day it is asked on).
  const TODAY = '2031-04-05'
  const request = (instruction: string | null) => buildSectionRequest({ m: matter(), matterId: 'mat-1', sectionId: 'facts',
    instruction, requestId: 'req-1', passageText: () => null, today: TODAY });

  it('carries every text the check reads in the request the relay already gets, and nothing besides', () => {
    // The same texts the grounding check now reads are the ones this request has carried all along, so the check needs
    // no new field and no new bytes: it reads less than it sends.
    for (const instruction of [null, 'Say that the sum of Rs 2,50,000 was paid.']) {
      const bytes = JSON.stringify(request(instruction));
      for (const text of texts) expect(bytes).toContain(text);
      // The shape of the request is the one the contract names, key for key: no field was added for grounding.
      // `today` (1109c87c) is the day the draft is asked on, carried by every draft and revision request.
      expect(Object.keys(request(instruction)).sort()).toEqual(
        instruction === null
          ? ['authorities', 'context', 'matter', 'matterId', 'requestId', 'sectionId', 'task', 'today']
          : ['authorities', 'context', 'current', 'instruction', 'matter', 'matterId', 'requestId', 'sectionId', 'task', 'today']);
      expect(Object.keys(request(instruction).matter).sort()).toEqual(['annexures', 'answers', 'chronology', 'facts',
        'impugnedOrder', 'interview', 'parties', 'reliefSought', 'stay']);
    }
  });

  it('gives the same bytes for the same inputs, so the request never depends on the check', () => {
    const first = JSON.stringify(request(null));
    const second = JSON.stringify(buildSectionRequest({ m: matter(), matterId: 'mat-1', sectionId: 'facts',
      instruction: null, requestId: 'req-1', passageText: () => null, today: TODAY }));
    expect(second).toBe(first);
    // The grounding check reads its texts from the matter, and the request is not touched by it.
    const out: SectionOutput = { paragraphs: [{ id: 'p1', text: 'The fee was Rs 2,50,000.', factIds: ['f1'] }],
      questions: [] };
    expect(enforceGrounding(out, ctx(new Map([['f1', NO_FIGURE]]), texts)).dropped).toEqual([]);
    expect(JSON.stringify(request(null))).toBe(first);
  });
});
