// A date's year-range tail is judged by the cited facts: the same end holds it, a bare number after "to" or a spaced
// dash holds a count, a different end in the fact drops it, and a Hindi "से … तक" tail is read on both sides.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { SectionOutput } from './matter';

const draft = (fact: string, text: string) => enforceGrounding(
  { paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] } as SectionOutput,
  {
    sectionId: 'facts', requiresFacts: true, facts: new Map([['f1', fact]]),
    knownTokens: new Set<string>(), existingIds: new Set<string>(),
    now: '2030-02-01T10:00:00Z', newId: () => 'x',
  },
);
const UNSUPPORTED = [{ paragraphId: 'p1', reason: 'unsupported_date' }];

describe('enforceGrounding: a year-range tail held by the cited facts', () => {
  const COUNTED_NOUNS = ['shareholders', 'legal heirs', 'allottees', 'flat buyers', 'other tenants', 'trustees', 'depositors'];
  it.each(COUNTED_NOUNS)('table 1: a bare count in the fact holds "to 25 %s"', (noun) => {
    const fact = 'The society sent a notice on 01.04.2019. It went to 25 shareholders.';
    const text = `The society sent a notice dated 01.04.2019 to 25 ${noun}.`;
    expect(draft(fact, text).dropped).toEqual([]);
  });

  it('table 2: Devanagari digits and a spaced dash are held by the bare count in the fact', () => {
    const fact = '01.04.2019 को 25 बोरे मिले।';
    const text = 'दिनांक ०१.०४.२०१९ - २५ बोरे मिले।';
    expect(draft(fact, text).dropped).toEqual([]);
  });

  it('table 3: "-20" and "-2020" name the same end both ways', () => {
    expect(draft('The 01.04.2019-20 accounts were audited.',
      'The 01.04.2019-2020 accounts were audited.').dropped).toEqual([]);
    expect(draft('The 01.04.2019-2020 accounts were audited.',
      'The 01.04.2019-20 accounts were audited.').dropped).toEqual([]);
  });

  it('table 4: another end in the fact drops the paragraph, whatever words follow', () => {
    expect(draft('For 01.04.2019-20 returns were filed late.',
      'For 01.04.2019-25 returns were filed late.').dropped).toEqual(UNSUPPORTED);
  });

  it('table 5: the same end is kept whatever words follow', () => {
    expect(draft('For 01.04.2019-20 returns were filed late.',
      'For 01.04.2019-20 returns were filed.').dropped).toEqual([]);
  });

  it('table 6: a Hindi "से … तक" tail is read and compared', () => {
    expect(draft('पट्टा 01.04.2019 से 2020 तक था।', 'पट्टा 01.04.2019 से 2025 तक था।').dropped).toEqual(UNSUPPORTED);
    expect(draft('पट्टा 01.04.2019 से 2020 तक था।', 'पट्टा 01.04.2019 से 2020 तक था।').dropped).toEqual([]);
    expect(draft('पट्टा 01.04.2019 से 2020 तक था।', 'पट्टा 01.04.2019 से २०२० तक था।').dropped).toEqual([]);
    expect(draft('पट्टा 01.04.2019 से २०२० तक था।', 'पट्टा 01.04.2019 से 2020 तक था।').dropped).toEqual([]);
  });

  it('rule e: "से 2020-21 तक" is a two-ended tail and "से 25 दिन" is no tail', () => {
    expect(draft('पट्टा 01.04.2019 से 2020-21 तक था।', 'पट्टा 01.04.2019 से 2020-21 तक था।').dropped).toEqual([]);
    expect(draft('पट्टा 01.04.2019 से 2020-21 तक था।', 'पट्टा 01.04.2019 से 2020-22 तक था।').dropped).toEqual(UNSUPPORTED);
    expect(draft('01.04.2019 से 25 दिन मिले।', '01.04.2019 से 25 दिन मिले।').dropped).toEqual([]);
  });

  it('table 7: a spaced dash before a bare count is held, another number is dropped', () => {
    const fact = 'On 05.03.2024 the seller delivered 45 cartons of cloth to the buyer.';
    expect(draft(fact, '05.03.2024 – 45 cartons of cloth delivered to the buyer.').dropped).toEqual([]);
    expect(draft(fact, '05.03.2024 – 46 cartons of cloth delivered to the buyer.').dropped).toEqual(UNSUPPORTED);
  });

  it('table 8: a Hindi spaced dash before a bare count is held', () => {
    const fact = 'दिनांक 05.03.2024 को 30 बोरी गेहूं दिया गया।';
    expect(draft(fact, 'दिनांक 05.03.2024 - 30 बोरी गेहूं दिया गया।').dropped).toEqual([]);
  });

  it('table 9: "to 60 working days" is held by the bare 60 in the fact', () => {
    const fact = 'The notice of 05.03.2024 gave 60 working days.';
    expect(draft(fact, 'The term ran from 05.03.2024 to 60 working days.').dropped).toEqual([]);
  });

  it('table 10: a tight hyphen with no fact tail is still dropped', () => {
    expect(draft('He paid on 01.04.2019.', 'The lease ran for 01.04.2019-25.').dropped).toEqual(UNSUPPORTED);
  });

  it('table 11: "to 2020" against "-20" is kept, "to 2021" is dropped', () => {
    const fact = 'The lease covered 01.04.2019-20.';
    expect(draft(fact, 'The lease covered 01.04.2019 to 2020.').dropped).toEqual([]);
    expect(draft(fact, 'The lease covered 01.04.2019 to 2021.').dropped).toEqual(UNSUPPORTED);
  });

  it('table 12: a spaced dash tail is held by the same end, dropped for another end', () => {
    const fact = 'On 01.04.2019 - 20 workers were removed.';
    expect(draft(fact, 'On 01.04.2019 - 20 workers were removed.').dropped).toEqual([]);
    expect(draft(fact, 'On 01.04.2019 - 25 workers were removed.').dropped).toEqual(UNSUPPORTED);
  });

  it('table 13: a tight hyphen is not held by a bare number in the fact', () => {
    const fact = 'The lease covered 01.04.2019-20. There were 25 tenants.';
    expect(draft(fact, 'The lease covered 01.04.2019-25.').dropped).toEqual(UNSUPPORTED);
  });

  it('table 14: "to 25 tenants" is held by the bare number even when the fact has another end', () => {
    const fact = 'The lease covered 01.04.2019-20. There were 25 tenants.';
    expect(draft(fact, 'The notice dated 01.04.2019 to 25 tenants was served.').dropped).toEqual([]);
  });

  it('rule b: a number in a date, a section number, a money sum or a longer number does not hold the tail', () => {
    for (const fact of [
      'The order is dated 15.03.2024.',
      'Section 25 is cited in the order of 01.04.2019.',
      'He paid Rs 25 on 01.04.2019.',
      'He paid 25/- on 01.04.2019.',
      'The order of 01.04.2019 mentions 250 workers.',
      'The order of 01.04.2019 mentions 25,000 rupees.',
    ]) {
      expect({ fact, dropped: draft(fact, 'The notice dated 01.04.2019 to 25 shareholders was served.').dropped })
        .toEqual({ fact, dropped: UNSUPPORTED });
    }
  });

  it('rule b: a number word up to ninety nine in the fact holds the tail', () => {
    expect(draft('The order of 01.04.2019 gave twenty five working days.',
      'The term ran from 01.04.2019 to 25 working days.').dropped).toEqual([]);
    expect(draft('The order of 01.04.2019 gave तीस working days.',
      'The term ran from 01.04.2019 to 30 working days.').dropped).toEqual([]);
  });
});

describe('enforceGrounding: rule d needs a bare number or the explicit COUNTED list, not a plural guess', () => {
  it('case 1: a bare plural with its verb no longer keeps a tight-hyphen tail', () => {
    const fact = 'The order is dated 01.04.2019.';
    for (const words of ['proceedings were stayed', 'payments were made', 'fees were paid', 'accounts were audited',
      'returns were filed']) {
      expect({ words, dropped: draft(fact, `The period 01.04.2019-25 ${words}.`).dropped })
        .toEqual({ words, dropped: UNSUPPORTED });
    }
  });

  it('case 2: a bare number in a fact holds a tight-hyphen two-digit tail', () => {
    const fact = 'By the order dated 01.04.2019, 25 bighas of land were sold.';
    expect(draft(fact, 'On 01.04.2019-25 bighas of land were sold.').dropped).toEqual([]);
    expect(draft(fact, 'On 01.04.2019-25 cattle were sold.').dropped).toEqual([]);
  });

  it('case 3: an explicit COUNTED word keeps a spaced-dash tail as before', () => {
    expect(draft('The order is dated 01.04.2019.', 'On 01.04.2019 - 25 workers were removed.').dropped).toEqual([]);
  });

  it('case 4: a bare number in a fact holds "to 25 constables"', () => {
    const fact = 'The order is dated 01.04.2019 and was served by 25 constables.';
    expect(draft(fact, 'The order dated 01.04.2019 to 25 constables was served.').dropped).toEqual([]);
  });

  it('rule a exception: an explicitly counted fact two-digit end holds only the same two digits', () => {
    const fact = 'On 15 March 2020-21 workers were engaged.';
    expect(draft(fact, 'The period 15 March 2020-2021 is noted.').dropped).toEqual(UNSUPPORTED);
    expect(draft(fact, 'The order dated 15 March 2020-21 workers were engaged.').dropped).toEqual([]);
  });
});

describe('enforceGrounding: a figure with a scale word, a range or a label is no bare number', () => {
  it.each([
    '25 thousand', '25 thousands', '25 hundred', '25 hundreds', '25 thousand rupees', 'Rs 25 thousand',
    '25 सौ', '25 हज़ार', '25 हजार', '25 लाख', '25 लाखों', '25 करोड़', '25 करोड़ों', '25 हज़ारों',
  ])('a scale figure "%s" in a fact does not hold a tail', (figure) => {
    const fact = `He paid ${figure} on 01.04.2019.`;
    expect(draft(fact, 'The notice dated 01.04.2019 to 25 shareholders was served.').dropped).toEqual(UNSUPPORTED);
    expect(draft(fact, 'The lease covered 01.04.2019-25.').dropped).toEqual(UNSUPPORTED);
  });

  it.each(['2019–20', '2019 - 20', '2019—20', '2019–21', '2019/20', '2019 / 21'])(
    'a figure in the range "%s" of a fact does not hold a tail', (range) => {
      const fact = `The accounts of ${range} were audited and the notice of 01.04.2019 was issued.`;
      expect(draft(fact, 'The notice dated 01.04.2019 to 20 shareholders was served.').dropped).toEqual(UNSUPPORTED);
      expect(draft(fact, 'The notice dated 01.04.2019 to 21 shareholders was served.').dropped).toEqual(UNSUPPORTED);
      expect(draft(fact, 'The notice dated 01.04.2019-21 was issued.').dropped).toEqual(UNSUPPORTED);
    });

  it.each([
    's.', 'ss.', 'u/s', 'sec.', 'section', 'cl.', 'reg.', 'regulation', 'art.', 'r.', 'rule', 'para', 'p.', 'pp.',
    'page', 'no.', 'item', 'exhibit', 'sheet', 'column',
  ])('a figure after the label "%s" in a fact does not hold a tail', (label) => {
    const fact = `The order of 01.04.2019 is under ${label} 25.`;
    expect(draft(fact, 'The notice dated 01.04.2019 to 25 shareholders was served.').dropped).toEqual(UNSUPPORTED);
  });

  it.each(['सेक्शन', 'सैक्शन', 'कलम', 'पैरा', 'धारा', 'नियम', 'पृष्ठ', 'प्रदर्श', 'क्रमांक'])(
    'a figure after the Hindi label "%s" in a fact does not hold a tail', (label) => {
      const fact = `यह आदेश 01.04.2019 का है और ${label} 25 में दर्ज है।`;
      expect(draft(fact, 'The lease covered 01.04.2019-25.').dropped).toEqual(UNSUPPORTED);
    });
});

describe('enforceGrounding: a four-digit year tail is held by the year the fact states', () => {
  const hiFact = 'पट्टा 01.04.2019 को शुरू हुआ और 2020 में समाप्त हुआ।';
  it('holds a Hindi "से 2020 तक" tail when a cited fact states 2020 as a year of its own', () => {
    expect(draft(hiFact, 'पट्टा 01.04.2019 से 2020 तक था।').dropped).toEqual([]);
    expect(draft(hiFact, 'पट्टा 01.04.2019 से २०२० तक था।').dropped).toEqual([]);
    expect(draft(hiFact, 'पट्टा 01.04.2019 से 2021 तक था।').dropped).toEqual(UNSUPPORTED);
  });

  it('holds an English "to 2020" tail when a cited fact states 2020 as a year of its own', () => {
    const fact = 'The lease started on 01.04.2019 and ended in 2020.';
    expect(draft(fact, 'The lease covered 01.04.2019 to 2020.').dropped).toEqual([]);
    expect(draft(fact, 'The lease covered 01.04.2019 to 2021.').dropped).toEqual(UNSUPPORTED);
  });

  it('does not count a year inside another date, range, section or case number', () => {
    const inDate = 'The order is dated 01.04.2020. The lease ran from 01.04.2019.';
    expect(draft(inDate, 'The lease covered 01.04.2019 to 2020.').dropped).toEqual(UNSUPPORTED);
    const inRange = 'The accounts of 2019–2020 were audited. The lease ran from 01.04.2019.';
    expect(draft(inRange, 'The lease covered 01.04.2019 to 2020.').dropped).toEqual(UNSUPPORTED);
    const inSection = 'The order of 01.04.2019 is under section 2020.';
    expect(draft(inSection, 'The lease covered 01.04.2019 to 2020.').dropped).toEqual(UNSUPPORTED);
    const inCase = 'The case is numbered 2019/2020. The lease ran from 01.04.2019.';
    expect(draft(inCase, 'The lease covered 01.04.2019 to 2020.').dropped).toEqual(UNSUPPORTED);
  });
});
