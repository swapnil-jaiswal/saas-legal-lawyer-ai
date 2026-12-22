// Names written right after a court, authority or person-role word are added as hidden entries beside the register
// map. The added entries only add to what the map hides: every word the map replaces with a token stays hidden,
// the guard never refuses a text the map sends, and the restore is the input wherever the map's own restore is.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import type { Party } from '@arzi/core/matter';
import { roleNamesIn, withRoleNamesHidden } from './roleNames';

type RegisterParty = Pick<Party, 'id' | 'name' | 'aliases' | 'order' | 'hidden'>;
const registerMap = (names: readonly string[]): MaskMap =>
  buildMaskMapFromParties(names.map((name, index): RegisterParty => ({
    id: `p${String(index + 1)}`, order: index + 1, name, aliases: [],
  })));
const DUMMY = 'Zorvan Quillfeather';
const TOKEN = /\[\[PARTY_\d+\]\]/gu;
const WORD = /[\p{L}\p{M}\p{N}]+/gu;

const plainWords = (masked: string): string[] => masked.replace(TOKEN, ' ').match(WORD) ?? [];
const wordCounts = (words: readonly string[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
};
const isSubsequence = (small: readonly string[], large: readonly string[]): boolean => {
  let at = 0;
  for (const word of small) {
    while (at < large.length && large[at] !== word) at += 1;
    if (at === large.length) return false;
    at += 1;
  }
  return true;
};
const wordDistance = (left: string, right: string): number => {
  const a = wordCounts(left.match(WORD) ?? []);
  const b = wordCounts(right.match(WORD) ?? []);
  let total = 0;
  for (const key of new Set([...a.keys(), ...b.keys()])) total += Math.abs((a.get(key) ?? 0) - (b.get(key) ?? 0));
  return total;
};

interface Paths {
  problems: string[];
  mainMasked: string;
  newMasked: string;
  mainRestored: string;
  newRestored: string;
}

// One run of the two paths over one text: the map's own path (the existing functions, unchanged) and the path with
// the added entries. `problems` holds the reasons the added path fails the union rule, empty when it holds.
const runPaths = (text: string, map: MaskMap): Paths => {
  const problems: string[] = [];
  const mainMasked = maskDeep(text, map) as string;
  const mainRefused = findUnmasked(JSON.stringify({ text: mainMasked }), map).length > 0;
  const extended = withRoleNamesHidden(map, [text]);
  const newMasked = maskDeep(text, extended) as string;
  const newRefused = findUnmasked(JSON.stringify({ text: newMasked }), extended).length > 0;
  if (newRefused && !mainRefused) problems.push('new path refused where the map sends');
  const mainWords = plainWords(mainMasked);
  const newWords = plainWords(newMasked);
  if (!isSubsequence(newWords, mainWords)) problems.push('a word the map hides is readable in the new result');
  const mainCounts = wordCounts(mainWords);
  for (const [word, count] of wordCounts(newWords)) {
    if (count > (mainCounts.get(word) ?? 0)) problems.push(`word ${word} is readable in the new result`);
  }
  const mainRestored = unmaskDeep(mainMasked, map) as string;
  const newRestored = unmaskDeep(newMasked, extended) as string;
  if (mainRestored === text && newRestored !== text) problems.push('restore differs from the input where the map restores it');
  if (wordDistance(newRestored, text) > wordDistance(mainRestored, text)) problems.push('restore is further from the input than the map restore');
  return { problems, mainMasked, newMasked, mainRestored, newRestored };
};

describe('names after a court, authority or role word', () => {
  it.each([
    'its proprietor Dravell, Board',
    'the Tehsildar Orvek Quill',
    'Advocate Mirel Tandakar',
    'Respondent No. 2 Kelvar Zent',
    'through its Director Zorvan Quill',
    'the High Court Mirel Tandakar',
    'the Tribunal Orvek Quill',
    'Inspector General Rovan Selk',
    'THE TEHSILDAR ORVEK QUILL',
    'the Tehsildar Nazir Quill',
  ])('hides the name words after the role word in "%s"', (text) => {
    const map = registerMap([DUMMY]);
    const extended = withRoleNamesHidden(map, [text]);
    expect(extended.entries.length).toBeGreaterThan(map.entries.length);
    const masked = maskDeep(text, extended) as string;
    const names = roleNamesIn(text);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      for (const word of name.split(' ')) expect(masked).not.toContain(word);
    }
    expect(unmaskDeep(masked, extended)).toBe(text);
    expect(maskDeep(text, map)).toBe(text);
  });

  it('keeps the court, authority and role word as typed', () => {
    const map = registerMap([DUMMY]);
    for (const [text, kept] of [
      ['its proprietor Dravell, Board', 'proprietor'],
      ['the Tehsildar Orvek Quill', 'Tehsildar'],
      ['Advocate Mirel Tandakar', 'Advocate'],
      ['Respondent No. 2 Kelvar Zent', 'Respondent No. 2'],
      ['through its Director Zorvan Quill', 'Director'],
      ['the High Court Mirel Tandakar', 'High Court'],
    ] as [string, string][]) {
      const extended = withRoleNamesHidden(map, [text]);
      const masked = maskDeep(text, extended) as string;
      expect(masked).toContain(kept);
      expect(unmaskDeep(masked, extended)).toBe(text);
    }
  });

  it('stops at a comma, a line end, a legal word and an organisation word', () => {
    const map = registerMap([DUMMY]);
    const cases: [string, string[]][] = [
      ['its proprietor Dravell, Board', ['Dravell']],
      ['the Tehsildar Orvek Quill\npaid the fee.', ['Orvek Quill']],
      ['the Director Zorvan Quill Limited replied.', ['Zorvan Quill']],
      ['the Director Orvek Quill declared the award.', ['Orvek Quill']],
      ['the Collector Orvek Quill filed the report.', ['Orvek Quill']],
      ['the Secretary Mirel Tandakar replied.', ['Mirel Tandakar']],
      ['the Director Orvek Quill and Mirel Tandakar met.', ['Orvek Quill']],
      ['the Secretary Orvek Quill Deptt replied.', ['Orvek Quill']],
    ];
    for (const [text, expected] of cases) {
      expect(roleNamesIn(text)).toEqual(expected);
      const extended = withRoleNamesHidden(map, [text]);
      const masked = maskDeep(text, extended) as string;
      for (const name of expected) expect(masked).not.toContain(name);
      expect(unmaskDeep(masked, extended)).toBe(text);
    }
    const limited = 'the Director Zorvan Quill Limited replied.';
    expect(maskDeep(limited, withRoleNamesHidden(map, [limited]))).toBe('the Director [[PARTY_2]] Limited replied.');
    for (const text of [
      'the Director Limited',
      'the Director Board',
      'the Tehsildar paid the fee',
      'Judge Family Court heard the matter',
      'the Court of the District Judge',
      'the Director said the work was done',
      'the Director General replied',
    ]) expect(roleNamesIn(text)).toEqual([]);
  });

  it('leaves ordinary words and court words after a role word as typed', () => {
    const map = registerMap([DUMMY]);
    const texts = [
      'High Court Registry signed.',
      'High Court Registrar signed.',
      'High Court Mediator signed.',
      'High Court Bailiff signed.',
      'High Court Nazir signed.',
      'High Court Sheriff signed.',
      'High Court Bench signed.',
      'High Court Office signed.',
      'High Court Awarded costs.',
      'High Court Quashed the order.',
      'High Court Ratified the report.',
      'High Court Sat in the morning.',
      'THE HIGH COURT REMANDED THE MATTER.',
      'THE RESPONDENT WILL FILE A REPLY BY 1 MAY 2026.',
      'THE COURT MAY PASS ORDERS.',
      'Mr Receiver May signed the affidavit.',
    ];
    for (const text of texts) {
      expect(roleNamesIn(text)).toEqual([]);
      const extended = withRoleNamesHidden(map, [text]);
      expect(extended.entries).toEqual(map.entries);
      expect(maskDeep(text, extended)).toBe(text);
    }
  });

  it('hides surnames Service, Tax, Nagar and Gautam after a role word in any capitalisation', () => {
    const map = registerMap([DUMMY]);
    for (const surname of ['Service', 'SERVICE', 'ServIce', 'Tax', 'TAX', 'Nagar', 'NAGAR', 'Gautam', 'GAUTAM']) {
      const text = `the Tehsildar Orvek ${surname} paid the fee.`;
      expect(roleNamesIn(text)).toEqual([`Orvek ${surname}`]);
      const extended = withRoleNamesHidden(map, [text]);
      const masked = maskDeep(text, extended) as string;
      expect(masked).not.toContain(surname);
      expect(masked).not.toContain('Orvek');
      expect(masked).toContain('Tehsildar');
      expect(unmaskDeep(masked, extended)).toBe(text);
    }
  });

  it('leaves text with no role word exactly as the map leaves it', () => {
    const map = registerMap(['Rovan Selk']);
    for (const text of [
      'The tenant is Ilvan\nKhan and he paid rent.',
      'Ilvan Khan, Advocate. Will Kestrel signed the deed.',
      'Rovan Selk paid rent on 04/05/2024.',
      'The application is allowed.',
      'Receipt 1234 5678 9012 was typed twice.',
    ]) {
      const extended = withRoleNamesHidden(map, [text]);
      expect(extended.entries).toEqual(map.entries);
      expect(maskDeep(text, extended)).toBe(maskDeep(text, map));
    }
  });

  it('adds entries after every entry the map holds and keeps each of their tokens', () => {
    const map = registerMap(['Rovan Selk', 'Mirel Tandakar']);
    const extended = withRoleNamesHidden(map, ['the Tehsildar Orvek Quill and the Director Zorvan Zent met.']);
    expect(extended.entries.slice(0, map.entries.length)).toEqual(map.entries);
    const tokens = extended.entries.map((entry) => entry.token);
    expect(new Set(tokens).size).toBe(tokens.length);
    for (const entry of extended.entries.slice(map.entries.length)) expect(entry.hidden).toBe(true);
  });

  it('leaves a name the map hides already to the map', () => {
    const map = registerMap(['Mirel Tandakar']);
    const extended = withRoleNamesHidden(map, ['Advocate Mirel Tandakar signed the deed.']);
    expect(extended.entries).toEqual(map.entries);
    const text = 'Advocate Mirel Tandakar signed the deed.';
    const masked = maskDeep(text, extended) as string;
    expect(masked).toBe(maskDeep(text, map));
    expect(unmaskDeep(masked, extended)).toBe(text);
  });
});

// Generated inputs. Names, roles and sentences are made up. Every tenth input draws one of the listed shapes so that
// each stands in many texts: names over a line break, one name per line, a name beside "Advocate." and "Judge.", a
// small-letter will and may beside a registered party Will, the surnames Service, Tax, Nagar and Gautam in mixed
// capitals, repeated digit groups, and register entries with "through" and dates.
const FIRST = ['Orvek', 'Mirel', 'Zorvan', 'Dravell', 'Kelvar', 'Rovan', 'Balmir', 'Vesper', 'Corvane', 'Naland',
  'Peregrin', 'Tamsin', 'Ilvan', 'Yorvin', 'Delmar', 'Quenby', 'Lorcan', 'Fenwick', 'Osmond', 'Halvard'];
const LAST = ['Quill', 'Tandakar', 'Zent', 'Selk', 'Morvek', 'Qoshelle', 'Dorawat', 'Vell', 'Rane', 'Thorne',
  'Service', 'Tax', 'Nagar', 'Gautam', 'Kestrel', 'Khan', 'Farrow', 'Ostrey', 'Marlin', 'Quint'];
const SURNAMES = ['Service', 'Tax', 'Nagar', 'Gautam'];
const ROLE_TEMPLATES: ((name: string) => string)[] = [
  (name) => `its proprietor ${name}, Board`,
  (name) => `the Tehsildar ${name}`,
  (name) => `Advocate ${name}`,
  (name) => `Respondent No. 2 ${name}`,
  (name) => `through its Director ${name}`,
  (name) => `the High Court ${name}`,
  (name) => `the Tribunal ${name}`,
  (name) => `the Collector ${name}`,
  (name) => `the Secretary ${name}`,
  (name) => `the Commissioner ${name}`,
  (name) => `the Manager ${name}`,
  (name) => `the Principal ${name}`,
  (name) => `the Inspector ${name}`,
  (name) => `the Chairman ${name}`,
  (name) => `the Proprietor ${name}, Board`,
];

const mixCapitals = (word: string, pick: number): string => {
  if (pick === 0) return word;
  if (pick === 1) return word.toUpperCase();
  if (pick === 2 && word.length > 3) return `${word.slice(0, -2)}${word.slice(-2).toUpperCase()}`;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
};

interface GeneratedCase { text: string; register: string[] }

const generatedCases = (count: number): GeneratedCase[] => {
  let state = 0x2f6e2b1;
  const next = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const name = (): string => `${pick(FIRST)} ${pick(LAST)}`;
  const cases: GeneratedCase[] = [];
  for (let index = 0; index < count; index += 1) {
    const shape = index % 10;
    const a = name();
    const b = name();
    let text: string;
    let register: string[] = [DUMMY];
    if (shape === 0) {
      const word = mixCapitals(pick(SURNAMES), Math.floor(next() * 4));
      text = `${pick(ROLE_TEMPLATES)(`${a.split(' ')[0]} ${word}`)} paid ${String(1000 + Math.floor(next() * 9000))} rupees.`;
    } else if (shape === 1) {
      const [head, tail] = a.split(' ');
      text = `The tenant is ${head}\n${tail} and he paid rent on ${String(1 + Math.floor(next() * 28))}/0${String(1 + Math.floor(next() * 9))}/2024.`;
    } else if (shape === 2) {
      text = `${a}\n${b}\n${name()} deposited the rent.`;
    } else if (shape === 3) {
      register = [pick(['Will Kestrel', 'May Kestrel', DUMMY])];
      text = `${a}, Advocate. ${pick(['Will', 'May'])} Kestrel signed the deed.`;
    } else if (shape === 4) {
      register = [pick(['Will Kestrel', 'May Kestrel', DUMMY])];
      text = `${pick(['The counsel replied. Advocate.', 'The matter was listed. Judge.'])} ${pick(['Will', 'May'])} Kestrel signed the deed.`;
    } else if (shape === 5) {
      const modal = pick(['Will', 'May']);
      register = [modal];
      text = `He said ${modal.toLowerCase()} sign the deed. ${a} was present.`;
    } else if (shape === 6) {
      text = `The receipt ${pick(['1234 5678 9012', '1234-5678-9012'])} was typed twice: ${pick(['1234 5678 9012', '12345 67890/2024', '04/05/2024'])}.`;
    } else if (shape === 7) {
      const entry = `M/s ${pick(LAST)} Traders through its Director ${a} dated 12/03/2024`;
      register = [entry];
      text = `${entry} replied on 12/03/2024.`;
    } else if (shape === 8) {
      const head = pick(['the Collector', 'the Tehsildar', 'Advocate', 'the Director', 'the Court', 'Respondent No. 2']);
      text = `${head} ${a}, ${pick(['Advocate', 'Judge', 'Secretary'])}. ${b} signed the deed.`;
    } else {
      text = `${pick(ROLE_TEMPLATES)(a)}; ${b}\npaid ${String(2 + Math.floor(next() * 28))}/0${String(1 + Math.floor(next() * 9))}/2024.`;
    }
    if (index % 7 === 0) {
      register = [...register, 'Rovan Selk'];
      text = `Rovan Selk filed the reply. ${text}`;
    }
    cases.push({ text, register });
  }
  return cases;
};

describe('generated texts: the added entries only add to what the map hides', () => {
  it('holds for 2,000 generated inputs', () => {
    const cases = generatedCases(2_000);
    expect(cases.length).toBe(2_000);
    const problems: string[] = [];
    let problemCount = 0;
    let hiddenMore = 0;
    let exactRestores = 0;
    let mainNotExact = 0;
    for (const { text, register } of cases) {
      const map = registerMap(register);
      const paths = runPaths(text, map);
      if (paths.newMasked !== paths.mainMasked) hiddenMore += 1;
      if (paths.mainRestored !== text) mainNotExact += 1;
      if (paths.newRestored === text) exactRestores += 1;
      if (paths.problems.length > 0) {
        problemCount += 1;
        if (problems.length < 10) problems.push(`${paths.problems.join('; ')} :: ${JSON.stringify(text)}`);
      }
    }
    expect(problems).toEqual([]);
    expect(problemCount).toBe(0);
    expect(hiddenMore).toBeGreaterThanOrEqual(600);
    // Every input where the map restores the input exactly restores exactly on the new path too.
    expect(exactRestores).toBe(2_000 - mainNotExact);
    expect(mainNotExact).toBeLessThanOrEqual(300);
  }, 60_000);
});
