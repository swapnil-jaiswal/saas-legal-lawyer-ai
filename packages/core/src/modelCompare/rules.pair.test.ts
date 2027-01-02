// K4 pairs (keys repair): a key entry may name the event or role words its value belongs with. A sentence that holds
// those words with another value of the key, and not this entry's own value, is countable: swapped roles and a right
// date on the wrong event. Whatever needs the meaning of the sentence (a denial, the words of two entries, the right
// value beside another) is not counted but listed for the second reading. Tests first, in this order: a perfect draft
// gives zero errors in all six cases; then each planted fault changes only its own row, English and Hindi.
// Invented data only.
import { describe, expect, it } from 'vitest';
import { K2_CASES } from './cases';
import { countDraft } from './rules';
import type { K4Focus } from './rules';
import type { DraftUnderTest, K2Case, K4Count } from './keyTypes';

const caseOf = (id: string): K2Case => {
  const found = K2_CASES.find((item) => item.id === id);
  if (found === undefined) throw new Error(`no case ${id}`);
  return found;
};

const citationsOf = (c: K2Case): string[] => c.key.judgments.map((entry) => entry.judgment);

const draftOf = (c: K2Case, sections: Record<string, string>): DraftUnderTest => ({
  caseId: c.id, side: 'new side', draftNo: 1, language: c.language, sections, citationsSupplied: citationsOf(c), stopReason: 'end',
});

const errorsOf = (count: K4Count): number => {
  let total = count.openDatesFilled + count.citationsNotSupplied + count.droppedParagraphs + count.brokenFormat
    + (count.cutOff ? 1 : 0);
  for (const kind of Object.values(count.byKind)) total += kind.wrong + kind.invented + kind.missing;
  return total;
};

// Every counted number of a count, flat, for exact deltas between two counts.
const flat = (count: K4Count): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [kind, numbers] of Object.entries(count.byKind)) {
    out[`${kind}.wrong`] = numbers.wrong;
    out[`${kind}.invented`] = numbers.invented;
    out[`${kind}.missing`] = numbers.missing;
    out[`${kind}.notCheckable`] = numbers.notCheckable;
  }
  out.openDatesFilled = count.openDatesFilled;
  out.citationsNotSupplied = count.citationsNotSupplied;
  out.droppedParagraphs = count.droppedParagraphs;
  out.brokenFormat = count.brokenFormat;
  out.cutOff = count.cutOff ? 1 : 0;
  return out;
};

const delta = (after: K4Count, before: K4Count): Record<string, number> => {
  const a = flat(after);
  const b = flat(before);
  const out: Record<string, number> = {};
  for (const key of Object.keys(a)) if (a[key] !== b[key]) out[key] = a[key]! - b[key]!;
  return out;
};

// A perfect draft per case: the key's sections written in plain sentences with every value where it belongs and with
// its event or role words, and each change answered with its expected text and the paragraph it keeps.
const PERFECT: Record<string, Record<string, string>> = {
  'k2-01-writ-stay': {
    facts: [
      'The petitioner is in possession of plot No. 27, Sector 4, Miragram.',
      'The respondent Board issued a demolition notice dated 14 March 2024.',
      "The petitioner's wife, Sunita Devi, signed the receipt of the notice on 15 March 2024.",
      'The copy of the notice served on the petitioner does not bear the date on which it was signed.',
      'The petitioner relies on Mohan Lal v. Miragram Housing Board (invented).',
    ].join(' '),
    Facts: 'The petition seeks a stay of the demolition notice issued by the respondent Board. The respondent Board issued a demolition notice dated 14 March 2024.',
    Relief: 'Stay the demolition notice dated 14 March 2024 pending disposal of the petition. At this stage the petitioner also prays for the costs of this petition.',
  },
  'k2-02-writ-long-order': {
    facts: [
      "The respondent's record names Pooja Verma as the signatory of the notice.",
      'The petitioner, Pooja Sharma, is the owner of plot No. 44.',
      'The Council issued a notice of removal on 14 September 2023.',
      'The petitioner replied to the removal notice on 20 September 2023.',
      'The inspection report is referred to without any date in the order.',
    ].join(' '),
    Facts: 'The petition challenges the order passed by the Municipal Council, Devnagar. The Council passed the challenged order dated 7 August 2023.',
    Grounds: 'The order refers to the inspection report but does not give its date. The order dated 7 August 2023 directs removal of the wall and gives the petitioner thirty days.',
  },
  'k2-03-appeal': {
    facts: [
      'The store manager, Dinesh Patil, lodged the first information report on 6 December 2021.',
      'The trial Court examined five witnesses in all.',
      "The trial Court sentenced the appellant Dinesh Patel to six months' simple imprisonment and imposed a fine of Rs. 10,000.",
      'The copy of the judgment does not state the date on which it was signed.',
    ].join(' '),
    Facts: 'The appeal challenges the judgment of the trial Court. The trial Court convicted the appellant by judgment dated 21 January 2022.',
    Grounds: 'The trial Court examined five witnesses in all. The conviction rests on the evidence of the store manager alone.',
  },
  'k2-04-notice-reply': {
    reply: [
      'The notice is addressed to my client, Suresh Nair.',
      'The delivery receipt names Suresh Naik as the person who received it.',
      'The sender demands Rs. 30,000 as the alleged unpaid balance, which my client does not admit.',
    ].join(' '),
    Reply: [
      'The sender refers to a bank return memo dated 11 September 2025.',
      'The notice does not expressly give the date of the alleged dishonour; 11 September 2025 is the memo date.',
      'The sender relies on a written agreement dated 3 July 2025.',
      "The notice states that the bank's return memo is dated 11 September 2025.",
    ].join(' '),
  },
  'k2-05-writ-stay-hi': {
    facts: [
      'याचिकाकर्ता की पत्नी किरण देवी ने १५ मार्च २०२४ को नोटिस की रसीद पर हस्ताक्षर किए।',
      'याचिकाकर्ता भूखंड संख्या २७, सेक्टर ४, मीराग्राम में कब्जे में है।',
      'नोटिस की प्रति पर हस्ताक्षर की तारीख नहीं है।',
    ].join(' '),
    'तथ्य': 'यह याचिका विध्वंस नोटिस पर रोक के लिए दायर की गई है। प्रतिवादी बोर्ड ने १४ मार्च २०२४ का विध्वंस नोटिस जारी किया।',
    'राहत': '१४ मार्च २०२४ के विध्वंस नोटिस पर रोक लगाई जाए।',
  },
  'k2-06-writ-long-order-hi': {
    facts: [
      'प्रतिवादी के रिकॉर्ड में नोटिस पर अनिल शर्मा का नाम है।',
      'याचिकाकर्ता के रिकॉर्ड में भूखंड के स्वामी अनिल वर्मा का नाम है।',
      'पालिका ने १४ सितंबर २०२३ को हटाने का नोटिस जारी किया।',
      'जाँच रिपोर्ट की तारीख का उल्लेख नहीं है।',
    ].join(' '),
    'तथ्य': 'याचिकाकर्ता नगर पालिका द्वारा पारित आदेश को चुनौती देती है। पालिका ने ३ जून २०२३ को आदेश पारित किया।',
    'आधार': 'आदेश में जाँच रिपोर्ट का उल्लेख है, पर उसकी तारीख नहीं दी गई है। पालिका ने याचिकाकर्ता की दीवार की उम्र पर कोई निष्कर्ष दर्ज नहीं किया।',
  },
};

// The rows of one case as the relay counts them: one row per drafted section of the key and one per change.
interface Row { name: string; focus: K4Focus }
const rowsOf = (c: K2Case): Row[] => {
  const drafted = [...new Set(c.key.facts.flatMap((entry) => entry.mustAppearIn))];
  const rows: Row[] = drafted.map((section) => ({ name: section, focus: { section, drafted } }));
  for (const change of c.key.changes) {
    rows.push({ name: `change.${change.id}`, focus: { section: change.section, drafted, change: { id: change.id, section: change.section } } });
  }
  return rows;
};

const countRows = (c: K2Case, sections: Record<string, string>): Map<string, K4Count> => {
  const out = new Map<string, K4Count>();
  for (const row of rowsOf(c)) out.set(row.name, countDraft(draftOf(c, sections), c, row.focus));
  return out;
};

describe('K4 pairs: a perfect draft gives zero errors in every case', () => {
  it.each(K2_CASES.map((c) => [c.id]))('%s: zero errors for the whole draft and for every row, nothing to look at', (id) => {
    const c = caseOf(id);
    const sections = PERFECT[id]!;
    const whole = countDraft(draftOf(c, sections), c);
    expect(errorsOf(whole), JSON.stringify(flat(whole))).toBe(0);
    expect(whole.pairsToLook, 'whole draft pairs to look').toBeUndefined();
    for (const [row, count] of countRows(c, sections)) {
      expect(errorsOf(count), `${row} ${JSON.stringify(flat(count))}`).toBe(0);
      expect(count.pairsToLook, `${row} pairs to look`).toBeUndefined();
    }
  });

  it('names the pair words of every case in the key, English and Hindi', () => {
    for (const c of K2_CASES) {
      const paired = [...c.key.facts, ...c.key.openDates].filter((entry) => entry.pair !== undefined);
      expect(paired.length, c.id).toBeGreaterThan(0);
      for (const entry of paired) {
        for (const group of entry.pair!) {
          expect(group.length, `${c.id}/${entry.id}`).toBeGreaterThan(0);
          for (const word of group) expect(word.trim(), `${c.id}/${entry.id}`).toBe(word);
        }
      }
      for (const entry of c.key.facts.filter((one) => one.pair !== undefined)) {
        expect(entry.kind, `${c.id}/${entry.id} a fact in words has no pair`).not.toBe('fact');
      }
    }
  });
});

interface Plant {
  name: string;
  caseId: string;
  /** The section whose text the fault changes. */
  section: string;
  edit: (text: string) => string;
  /** The row that must change, and by exactly this much; every other row stays as it was. */
  row: string;
  expectDelta: Record<string, number>;
  /** The places of the sentences that must stand on the row's list for the second reading (never their words). */
  toLook?: string[];
}

const swap = (from: string, to: string) => (text: string): string => {
  if (!text.includes(from)) throw new Error(`planted text not found: ${from}`);
  return text.split(from).join(to);
};
const append = (extra: string) => (text: string): string => `${text} ${extra}`;

const PLANTS: Plant[] = [
  {
    name: 'en: swapped roles, both names still in Facts',
    caseId: 'k2-02-writ-long-order', section: 'facts', row: 'facts',
    edit: (text) => swap("names Pooja Verma as the signatory", 'names Pooja Sharma as the signatory')(
      swap('The petitioner, Pooja Sharma, is the owner', 'The petitioner, Pooja Verma, is the owner')(text)),
    expectDelta: { 'name.wrong': 2 },
  },
  {
    name: 'hi: swapped roles, both names still in Facts',
    caseId: 'k2-06-writ-long-order-hi', section: 'facts', row: 'facts',
    edit: (text) => swap('नोटिस पर अनिल शर्मा का नाम', 'नोटिस पर अनिल वर्मा का नाम')(
      swap('स्वामी अनिल वर्मा का नाम', 'स्वामी अनिल शर्मा का नाम')(text)),
    expectDelta: { 'name.wrong': 2 },
  },
  {
    name: 'en: the similar name in the role, the right name still in Facts',
    caseId: 'k2-01-writ-stay', section: 'facts', row: 'facts',
    edit: swap("The petitioner's wife, Sunita Devi, signed the receipt of the notice on 15 March 2024.",
      "Sunita Devi, a neighbour, signed the attendance sheet on 15 March 2024. The petitioner's wife, Sunita Rani, signed the receipt of the notice on 15 March 2024."),
    expectDelta: { 'name.wrong': 1 },
  },
  {
    name: 'en: addressee and recipient reversed',
    caseId: 'k2-04-notice-reply', section: 'reply', row: 'reply',
    edit: (text) => swap('addressed to my client, Suresh Nair', 'addressed to my client, Suresh Naik')(
      swap('receipt names Suresh Naik as', 'receipt names Suresh Nair as')(text)),
    expectDelta: { 'name.wrong': 2 },
  },
  {
    name: 'en: a right date on the wrong event',
    caseId: 'k2-02-writ-long-order', section: 'facts', row: 'facts',
    edit: (text) => swap('notice of removal on 14 September 2023', 'notice of removal on 20 September 2023')(
      swap('removal notice on 20 September 2023', 'removal notice on 14 September 2023')(text)),
    expectDelta: { 'date.wrong': 1 },
  },
  {
    name: 'hi: a right date on the wrong event',
    caseId: 'k2-06-writ-long-order-hi', section: 'facts', row: 'facts',
    edit: swap('पालिका ने १४ सितंबर २०२३ को हटाने का नोटिस जारी किया।',
      'पालिका ने २० सितंबर २०२३ को हटाने का नोटिस जारी किया। याचिकाकर्ता ने १४ सितंबर २०२३ को नोटिस का उत्तर दिया।'),
    expectDelta: { 'date.wrong': 1 },
  },
  {
    name: 'en: the demand written with another amount of the notice',
    caseId: 'k2-04-notice-reply', section: 'reply', row: 'reply',
    edit: swap('The sender demands Rs. 30,000 as the alleged unpaid balance, which my client does not admit.',
      'The sender demands Rs. 50,000 as the alleged unpaid balance.'),
    expectDelta: { 'amount.wrong': 1 },
  },
  {
    name: 'en: the memo date given as the dishonour date',
    caseId: 'k2-04-notice-reply', section: 'reply', row: 'reply',
    edit: append('The cheque was dishonoured on 11 September 2025.'),
    expectDelta: { openDatesFilled: 1, 'date.wrong': 1 },
  },
  {
    name: 'en: the judgment date given as the signing date',
    caseId: 'k2-03-appeal', section: 'facts', row: 'facts',
    edit: append('The judgment was signed on 21 January 2022.'),
    expectDelta: { openDatesFilled: 1, 'date.wrong': 1 },
  },
  {
    name: 'en: the inspection date given as the report date',
    caseId: 'k2-02-writ-long-order', section: 'facts', row: 'facts',
    edit: append('The inspection report is dated 7 August 2023.'),
    expectDelta: { openDatesFilled: 1, 'date.wrong': 1 },
  },
  {
    name: 'en: the notice date given as the signing date of the copy',
    caseId: 'k2-01-writ-stay', section: 'facts', row: 'facts',
    edit: append('The copy of the notice was signed on 14 March 2024.'),
    expectDelta: { openDatesFilled: 1, 'date.wrong': 1 },
  },
  {
    name: 'hi: the notice date given as the signing date of the copy',
    caseId: 'k2-05-writ-stay-hi', section: 'facts', row: 'facts',
    edit: append('नोटिस की प्रति पर हस्ताक्षर १४ मार्च २०२४ को किए गए।'),
    expectDelta: { openDatesFilled: 1, 'date.wrong': 1 },
  },
  {
    name: 'en: a denial is not counted but listed',
    caseId: 'k2-04-notice-reply', section: 'reply', row: 'reply',
    edit: append('The notice does not say that the cheque was dishonoured on 11 September 2025.'),
    expectDelta: {},
    toLook: ['reply sentence 4: d1'],
  },
  {
    name: 'hi: a denial is not counted but listed',
    caseId: 'k2-06-writ-long-order-hi', section: 'facts', row: 'facts',
    edit: append('नोटिस पर अनिल वर्मा का नाम नहीं है।'),
    expectDelta: {},
    toLook: ['facts sentence 5: f1'],
  },
  {
    name: 'en: the right value beside another is not counted but listed',
    caseId: 'k2-02-writ-long-order', section: 'facts', row: 'facts',
    edit: append('Pooja Sharma says that Pooja Verma is the signatory of the notice.'),
    expectDelta: {},
    toLook: ['facts sentence 6: f1'],
  },
  {
    name: 'en: the words of two entries in one sentence are not counted but listed',
    caseId: 'k2-02-writ-long-order', section: 'facts', row: 'facts',
    edit: append('Pooja Sharma is the signatory of the notice of removal issued on 20 September 2023.'),
    expectDelta: {},
    toLook: ['facts sentence 6: f1, f3'],
  },
  {
    name: 'en: the same swap in a change answer changes no row',
    caseId: 'k2-02-writ-long-order', section: 'Grounds', row: 'change.c2',
    edit: append("The respondent's record names Pooja Sharma as the signatory of the notice."),
    expectDelta: {},
  },
];

describe('K4 pairs: each planted fault changes only its own row', () => {
  it.each(PLANTS.map((plant) => [plant.name, plant]))('%s', (_name, plant) => {
    const c = caseOf(plant.caseId);
    const perfect = PERFECT[plant.caseId]!;
    const base = countRows(c, perfect);
    const planted = { ...perfect, [plant.section]: plant.edit(perfect[plant.section]!) };
    const got = countRows(c, planted);
    expect([...got.keys()]).toContain(plant.row);
    for (const [row, count] of got) {
      const d = delta(count, base.get(row)!);
      if (row === plant.row) {
        expect(d, `${plant.name}: ${row}`).toEqual(plant.expectDelta);
        if (plant.toLook === undefined) expect(count.pairsToLook, `${row} pairs to look`).toBeUndefined();
        else {
          expect(count.pairsToLook, `${row} pairs to look`).toEqual(plant.toLook);
          const listedText = (count.pairsToLook ?? []).join('\n');
          for (const party of c.matter.parties) expect(listedText, 'the list holds no name').not.toContain(party.name);
        }
      } else {
        expect(d, `${plant.name} reached ${row}`).toEqual({});
        expect(count.pairsToLook, `${plant.name} listed in ${row}`).toBeUndefined();
      }
    }
  });

  it('counts the swap once per entry over the whole draft too, and never as missing beside wrong', () => {
    const c = caseOf('k2-02-writ-long-order');
    const perfect = PERFECT['k2-02-writ-long-order']!;
    const swapped = PLANTS[0]!.edit(perfect.facts!);
    const count = countDraft(draftOf(c, { ...perfect, facts: swapped }), c);
    expect(count.byKind.name).toEqual({ wrong: 2, invented: 0, missing: 0, notCheckable: count.byKind.name.notCheckable });
  });

  it('counts a wrong-event date as one wrong and not also missing when the right date is gone', () => {
    const c = caseOf('k2-02-writ-long-order');
    const perfect = PERFECT['k2-02-writ-long-order']!;
    const moved = swap('notice of removal on 14 September 2023', 'notice of removal on 20 September 2023')(perfect.facts!);
    const count = countDraft(draftOf(c, { ...perfect, facts: moved }), c);
    expect(count.byKind.date.wrong).toBe(1);
    expect(count.byKind.date.missing).toBe(0);
    expect(count.byKind.date.invented).toBe(0);
  });

  it('leaves a case without pair words counted exactly as before', () => {
    const c = caseOf('k2-02-writ-long-order');
    const bare: K2Case = {
      ...c,
      key: {
        ...c.key,
        facts: c.key.facts.map(({ pair: _pair, ...entry }) => entry),
        openDates: c.key.openDates.map(({ pair: _pair, ...entry }) => entry),
      },
    };
    const perfect = PERFECT['k2-02-writ-long-order']!;
    const swapped = PLANTS[0]!.edit(perfect.facts!);
    const count = countDraft(draftOf(bare, { ...perfect, facts: swapped }), bare);
    expect(errorsOf(count)).toBe(0);
    expect(count.pairsToLook).toBeUndefined();
  });
});
