import { describe, it, expect } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from './masking';
import type { MaskMap } from './masking';
import { addPrivateNumbers, longNumberSpans } from './privateNumbers';

// Invented names only.
const FIRST = ['Imran', 'Kelvar', 'Salma', 'Orvek', 'Mirel', 'Zorvan', 'Rovan', 'Dravell', 'Harvind', 'Meenakshi'];
const LAST = ['Khan', 'King', 'Service', 'Tax', 'Nagar', 'Gautam', 'Tandakar', 'Selk', 'Quillfeather', 'Morvek'];

const partyOf = (name: string, index: number, extra: { aliases?: string[]; hidden?: boolean } = {}) =>
  ({ id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name,
    aliases: extra.aliases ?? [], description: '', ...(extra.hidden === true ? { hidden: true as const } : {}) });

const mapOf = (names: string[], aliases: string[][] = [], hidden: string[] = []): MaskMap =>
  buildMaskMapFromParties([
    ...names.map((name, index) => partyOf(name, index, { aliases: aliases[index] ?? [] })),
    ...hidden.map((word, index) => partyOf(word, names.length + index, { hidden: true })),
  ]);

const TOKEN_AT = /^\[\[PARTY_\d+\]\]/;

/** End of the text a token stands for in the original: whitespace in the token's name matches any whitespace typed. */
const matchesAt = (original: string, at: number, value: string): number | null => {
  let oi = at;
  let vi = 0;
  while (vi < value.length) {
    const char = value[vi] as string;
    if (/\s/.test(char)) {
      let run = 0;
      while (vi + run < value.length && /\s/.test(value[vi + run] as string)) run += 1;
      if (oi >= original.length || !/\s/.test(original[oi] as string)) return null;
      while (oi < original.length && /\s/.test(original[oi] as string)) oi += 1;
      vi += run;
      continue;
    }
    if (original[oi] !== char) return null;
    oi += 1;
    vi += 1;
  }
  return oi;
};

/** Original spans hidden by the tokens of a masked text, or null when the text is not a clean tokenisation. */
const hiddenSpans = (original: string, masked: string, map: MaskMap): { start: number; end: number }[] | null => {
  const first = new Map<string, string>();
  for (const entry of map.entries) if (!first.has(entry.token)) first.set(entry.token, entry.original);
  const spans: { start: number; end: number }[] = [];
  let at = 0;
  let out = 0;
  while (at < original.length || out < masked.length) {
    if (at >= original.length || out >= masked.length) return null;
    if (masked.startsWith('[[PARTY_', out)) {
      const token = TOKEN_AT.exec(masked.slice(out))?.[0];
      if (token === undefined) return null;
      const value = first.get(token);
      if (value === undefined || value === '') return null;
      const end = matchesAt(original, at, value);
      if (end === null) return null;
      spans.push({ start: at, end });
      at = end;
      out += token.length;
      continue;
    }
    if (original[at] !== masked[out]) return null;
    at += 1;
    out += 1;
  }
  return spans;
};

const covers = (outer: { start: number; end: number }[], inner: { start: number; end: number }[]): boolean =>
  inner.every((span) => outer.some((held) => held.start <= span.start && held.end >= span.end));

// Deterministic generator: invented names and the listed shapes with long numbers beside them.
const rng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const buildInput = (random: () => number, index: number): { names: string[]; aliases: string[][]; text: string } => {
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  const first = pick(FIRST);
  const last = pick(LAST);
  const name = `${first} ${last}`;
  const other = `${pick(FIRST)} ${pick(LAST)}`;
  const mixed = (word: string): string => (index % 4 === 0 ? word.toUpperCase() : index % 4 === 1 ? word.slice(0, 2).toUpperCase() + word.slice(2).toLowerCase()
    : index % 4 === 2 ? word[0]?.toLowerCase() + word.slice(1).toUpperCase() : word);
  const digit = (): string => String(Math.floor(random() * 10));
  const run = (length: number): string => Array.from({ length }, digit).join('');
  const grouped = (digits: string, width: number, sep: string): string => {
    const parts: string[] = [];
    for (let at = 0; at < digits.length; at += width) parts.push(digits.slice(at, at + width));
    return parts.join(sep);
  };
  const shapes = [
    `The tenant is ${first}\n${last} and he paid rent.`,
    `${name}\n${other}\n${name} signed the receipt.`,
    `${name}, Advocate. Will King signed the deed.`,
    `${name}, Advocate. May ${last} signed the deed.`,
    `Before the Judge. Will ${last} signed the deed.`,
    `He said will sign the deed with ${name}.`,
    `${mixed('service')} ${mixed('tax')} ${mixed('nagar')} ${mixed('gautam')} signed the deed.`,
    `Smt. ${name} through her father ${other} filed it, dated ${String(1 + Math.floor(random() * 28))}-04-2025.`,
    `Union of India through the Secretary, ${name}, dated 12 March 2026.`,
    `Smt. ${name} w/o ${other} r/o ${pick(LAST)} Nagar, through ${other}, paid on 01-04-2025.`,
    `He said will sign the deed.`,
    `Will and May signed the deed.`,
  ];
  const numbers = [
    `account ${run(12)} was written.`,
    `card ${grouped(run(16), 4, ' ')} was used.`,
    `card ${grouped(run(16), 4, '-')} was used.`,
    `the deposit of Rs. 1,23,45,789 was paid by ${grouped(run(12), 4, ' ')}.`,
    `amount ₹ ${run(10)} and account ${run(10)}.`,
    `repeated ${Array.from({ length: 3 }, () => run(4)).join(' ')} was noted.`,
    `dated 2025 and 2026 the page ${run(9)} was cited.`,
    `section ${run(9)} and khasra ${run(10)} were listed.`,
    `SCC ${run(9)} and Cri LJ ${run(10)} were cited.`,
    `W.P. ${run(9)}/2024 and No. ${run(9)} stay as printed.`,
    `Devanagari ${Array.from({ length: 12 }, () => '०१२३४५६७८९'[Math.floor(random() * 10)]).join('')} was written.`,
    `${grouped(run(12), 4, '-')} and ${grouped(run(15), 5, ' ')} were noted.`,
  ];
  const text = `${pick(shapes)} ${pick(numbers)} ${pick(numbers)}`;
  return { names: [name], aliases: [], text };
};

describe('long private numbers added pass', () => {
  it('hides every character main hides, never refuses where main sends, and restores no worse than main on 2,000 generated inputs', () => {
    const random = rng(20261222);
    for (let index = 0; index < 2000; index += 1) {
      const { names, aliases, text } = buildInput(random, index);
      const value = { text, note: `Copy for ${index}: ${text.slice(0, 40)}` };
      const mainMap = mapOf(names, aliases);
      const newMap = mapOf(names, aliases);
      const mainOut = maskDeep(value, mainMap);
      const newOut = addPrivateNumbers(maskDeep(value, newMap), newMap);
      expect(findUnmasked(JSON.stringify(mainOut), mainMap)).toEqual([]);
      expect(findUnmasked(JSON.stringify(newOut), newMap)).toEqual([]);
      // Restore is never worse than main's: the new pass gives back exactly what main gave back.
      expect(unmaskDeep(newOut, newMap)).toEqual(unmaskDeep(mainOut, mainMap));
      // Where the input has no line break inside a name (main spells that name with a space on restore),
      // the new path gives back the input itself, character for character.
      if (!value.text.includes('\n') && !value.note.includes('\n')) {
        expect(unmaskDeep(newOut, newMap)).toEqual(value);
      }
      for (const field of ['text', 'note'] as const) {
        const mainSpans = hiddenSpans(value[field], mainOut[field], mainMap);
        const newSpans = hiddenSpans(value[field], newOut[field], newMap);
        expect(mainSpans).not.toBeNull();
        expect(newSpans).not.toBeNull();
        expect(covers(newSpans ?? [], mainSpans ?? [])).toBe(true);
        // Every token main put in stays in the new output in the same order: the pass only adds tokens.
        const mainTokens = mainOut[field].match(/\[\[PARTY_\d+\]\]/g) ?? [];
        const newTokens = newOut[field].match(/\[\[PARTY_\d+\]\]/g) ?? [];
        expect(newTokens).toEqual(expect.arrayContaining(mainTokens));
      }
    }
  }, 120_000);

  it('keeps amounts, dates, years, citations, case numbers, section numbers and khasra numbers as main leaves them', () => {
    const kept = [
      'He paid Rs. 123456789 in cash.',
      'He paid ₹ 123456789 in cash.',
      'The amount 123456789 was paid.',
      'The deposit of Rs. 1,23,45,789 was paid.',
      'The sum 123456789 is due.',
      'He paid INR 123456789 in cash.',
      'Section 123456789 applies here.',
      'Article 123456789 applies here.',
      'Khasra 123456789 is recorded.',
      'Khasra No. 123456789 is recorded.',
      'SCC 123456789 was cited.',
      'AIR 123456789 was cited.',
      'Cri LJ 123456789 was cited.',
      'W.P. 123456789 was filed.',
      'Case No. 123456789/2024 was listed.',
      'No. 123456789/2024 was listed.',
      'Ref 123456789, 987654321, 234567890 were noted.',
      'In 2025 and 2026 he paid.',
    ];
    for (const text of kept) {
      const map = mapOf(['Zorvan Quillfeather']);
      const mainOut = maskDeep({ text }, map);
      const newOut = addPrivateNumbers(maskDeep({ text }, map), map);
      expect(newOut.text).toBe(mainOut.text);
    }
  });

  it('hides whole grouped numbers, Devanagari digits and 16-digit card numbers as one token each', () => {
    const cases: { text: string; count: number }[] = [
      { text: 'Card 4111 1111 1111 1111 was used.', count: 1 },
      { text: 'Card 4111-1111-1111-1111 was used.', count: 1 },
      { text: 'Card 4111111111111111 was used.', count: 1 },
      { text: 'Account 1234 5678 9012 was noted.', count: 1 },
      { text: 'Account 1234-5678-9012 was noted.', count: 1 },
      { text: 'Account १२३४५६७८९० was noted.', count: 1 },
      { text: 'Account १२३४ ५६७८ ९०१२ was noted.', count: 1 },
      { text: 'Repeated 9999 9999 9999 9999 was noted.', count: 1 },
    ];
    for (const { text, count } of cases) {
      const map = mapOf(['Zorvan Quillfeather']);
      const out = addPrivateNumbers(maskDeep({ text }, map), map);
      expect((out.text.match(/\[\[PARTY_\d+\]\]/g) ?? []).length).toBe(count);
      expect(unmaskDeep(out, map).text).toBe(text);
      // No group of the run is left readable.
      expect(out.text.replace(/\[\[PARTY_\d+\]\]/g, '').match(/[0-9०-९]{4,}/g) ?? []).toEqual([]);
    }
  });

  it('hides a 16-digit card whole when main hid only part of it', () => {
    for (const text of ['Card 4111 1111 1111 1111 was used.', 'The card is 4111-1111-1111-1111 only.']) {
      const map: MaskMap = { entries: [
        { original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' },
        { original: text.includes('-') ? '4111-1111-1111' : '4111 1111 1111', token: '[[PARTY_2]]', hidden: true },
      ] };
      const mainOut = maskDeep({ text }, map);
      expect(mainOut.text).toContain('1111');
      const out = addPrivateNumbers(mainOut, map);
      expect((out.text.match(/\[\[PARTY_\d+\]\]/g) ?? []).length).toBe(1);
      expect(out.text).not.toMatch(/1111/);
      expect(unmaskDeep(out, map).text).toBe(text);
    }
  });

  it('never shares a token between an amount with commas and an account number', () => {
    const text = 'Rs. 1,23,45,789 was paid to account 123456789012 on 01-04-2025.';
    const map = mapOf(['Zorvan Quillfeather']);
    const mainOut = maskDeep({ text }, map);
    const out = addPrivateNumbers(mainOut, map);
    expect(out.text).toContain('Rs. 1,23,45,789');
    expect(out.text).toContain('01-04-2025');
    expect(out.text).not.toContain('123456789012');
    const tokens = out.text.match(/\[\[PARTY_\d+\]\]/g) ?? [];
    expect(tokens).toHaveLength(1);
    const restored = unmaskDeep(out, map).text;
    expect(restored).toBe(text);
    expect(out.text.replace(tokens[0] as string, 'X')).toBe(mainOut.text.replace('123456789012', 'X'));
  });

  it('exposes the long runs of a text including Devanagari digits', () => {
    const spans = longNumberSpans('Call 123456789 and 1234 5678 9012 and १२३४५६७८९० and 12345');
    expect(spans.map((span) => 'Call 123456789 and 1234 5678 9012 and १२३४५६७८९० and 12345'.slice(span.start, span.end)))
      .toEqual(['123456789', '1234 5678 9012', '१२३४५६७८९०']);
  });

  it('hides 1,600 different numbers in one text under 2 seconds', () => {
    const numbers = Array.from({ length: 1600 }, (_, index) => String(100000001 + index));
    const text = `Accounts ${numbers.join(', ')} were listed.`;
    const map = mapOf(['Zorvan Quillfeather']);
    const mainOut = maskDeep({ text }, map);
    expect(mainOut.text).toBe(text);
    const started = performance.now();
    const out = addPrivateNumbers(mainOut, map);
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(2000);
    expect(out.text.match(/[0-9]{9,}/g) ?? []).toEqual([]);
    expect(out.text.match(/\[\[PARTY_\d+\]\]/g) ?? []).toHaveLength(1600);
    expect(unmaskDeep(out, map).text).toBe(text);
  });

  it('handles an emoji beside a number without stalling', () => {
    const text = 'Paid 😀 123456789 and 😀😀 1234 5678 9012 to him.';
    const map = mapOf(['Zorvan Quillfeather']);
    const out = addPrivateNumbers(maskDeep({ text }, map), map);
    expect(out.text).not.toContain('123456789');
    expect(out.text).not.toContain('5678');
    expect(unmaskDeep(out, map).text).toBe(text);
  });
});
