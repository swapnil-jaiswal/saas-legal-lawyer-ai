// Long numbers through the whole request step: withRequestHidden, the mask, the final check and the restore.
// All numbers are invented and broken up with ~ so that no line holds one whole.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, hiddenPlaces, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withRequestHidden, withRequestHiddenBase } from './docAnswerNames';

const PARTIES = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const REGISTER = buildMaskMapFromParties(PARTIES);
const whole = (text: string): string => text.replaceAll('~', '');
const requestOf = (texts: readonly string[]) => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', matter: {}, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: texts.map((text, at) => ({ id: `p-${String(at)}`, text, factIds: [], basis: null })) },
  instruction: 'Repeat the point plainly.',
});
const run = (texts: readonly string[]): { map: MaskMap; sent: string[]; back: unknown; refused: string[] } => {
  const request = requestOf(texts);
  const map = withRequestHidden(REGISTER, null, emptyMatter(), request);
  const masked = maskDeep(request, map);
  return { map, sent: masked.current.paragraphs.map((paragraph) => paragraph.text), back: unmaskDeep(masked, map),
    refused: findUnmasked(JSON.stringify(masked), map) };
};
const digitsIn = (texts: readonly string[]): string =>
  texts.join(' ').replace(/\[\[PARTY_\d+\]\]/gu, '').replace(/[^0-9०-९]/gu, '');

describe('a long number beside a colon', () => {
  it.each([
    ['Account:1234~5678~9012 was noted.'],
    ['Account :12345~6789 was noted.'],
    ['A/c No.:12345~6789: closed.'],
    ['Account 1234~5678~9012: closed.'],
    ['Customer ID:4567~8901~234 was noted.'],
    ['Card:4111 ~1111 ~1111 ~1111 was used.'],
    ['Aadhaar:2345-~6789-~1123 was noted.'],
    ['खाता संख्या:१२३४~५६७८~९०१२ दर्ज है।'],
    ['खाताः१२३४~५६७८~९०१२ दर्ज है।'],
    ['Account：1234~5678~9012 was noted.'],
    ['UTR:1234~5678~90123; the slip reads 911234~5678~90123 again.'],
  ])('is hidden and comes back as typed: %s', (broken) => {
    const texts = [whole(broken)];
    const { sent, back, refused } = run(texts);
    expect(digitsIn(sent)).toBe('');
    expect(back).toEqual(requestOf(texts));
    expect(refused).toEqual([]);
  });

  it('leaves a time, a paragraph, a sum and a case number as typed', () => {
    const texts = ['At 12:30 the clerk left.', 'Para:12 was read.', whole('The fee was Rs:2500~00000 only.'),
      whole('The account holds Rs.:2500~00000 only.'), whole('Total:2500~00000 only.')];
    expect(run(texts).sent).toEqual(texts);
  });
});

describe('every number comes back as it was typed', () => {
  it.each([
    [['ph 00 91 5  6  4  3  8  1  3  1  5  4. Aadhaar 56438 ~13154 and mobile 56438~13154, Rs. +91 56438~13154.']],
    [['Account No. 98123~45670. See his number ((91) 98123 ~45670).']],
    [['Account 9189~3360~1466. Call +91 89336~01466. Rs 089336~01466 paid.']],
    [['Account 98123~45670; see ref (0091~98123~45670) in the passbook.']],
    [['Case No. 9179~2756~8946/2019 Account No. 9275~68946 and ph 00 91 7  9  2  7  5  6  8  9  4  6.']],
    [['A/c No.:098~765~43210. खाता संख्या ९८७~६५४~३२१०.']],
    [['Account 753~2-8~441-47 and phone +91 ~753~2844147.']],
    [['Customer ID:795~801~3046. His office telephone is (0795) 801~3046.']],
    [['Account:123~456~78901234 is the reference.', 'His account 123~456~789012 was frozen.']],
    [['Account 1234  5678  90~12.', 'Account 1234 5678 90~12.']],
  ])('%j', (broken) => {
    const texts = broken.map(whole);
    const { back, refused } = run(texts);
    expect(back).toEqual(requestOf(texts));
    expect(refused).toEqual([]);
  });

  it('hides the whole of each number where spellings overlap', () => {
    const { sent } = run([whole('ph 00 91 5  6  4  3  8  1  3  1  5  4. Aadhaar 56438 ~13154 and mobile 56438~13154.')]);
    expect(digitsIn(sent)).toBe('');
  });

  it('gives no token that a text already carries', () => {
    const texts = [whole('Earlier [[PARTY_40]] was noted. Account:1234~5678~9012 and ref 1234 ~5678 ~9012.')];
    const { map, back } = run(texts);
    expect(map.entries.map((entry) => entry.token)).not.toContain('[[PARTY_40]]');
    expect(back).toEqual(requestOf(texts));
  });
});

const rng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

describe('generated papers', () => {
  it('come back exactly, and keep hidden what the earlier steps hide', () => {
    const next = rng(0x5eed);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
    const digits = (length: number): string => Array.from({ length }, () => String(1 + Math.floor(next() * 9))).join('');
    const spell = (number: string): string => {
      const gap = pick([' ', '-', '  ', '.', ' - ']);
      const grouped = pick([number, (number.match(/.{1,5}/gu) ?? []).join(gap), (number.match(/.{1,4}/gu) ?? []).join(gap),
        Array.from(number).join('  ')]);
      return pick(['', '', '+91 ', '0', '(91) ', '0091 ', '91-', '00 91 ']) + grouped;
    };
    for (let round = 0; round < 250; round += 1) {
      const pool = [`9${digits(9)}`, digits(pick([9, 11, 12, 14, 16]))];
      pool.push(`91${pool[0] as string}`, (pool[1] as string).slice(0, 9));
      const texts = Array.from({ length: 2 }, () => Array.from({ length: 4 }, () =>
        pick(['Account', 'A/c No.', 'Aadhaar', 'खाता संख्या', 'ph', 'Rs.', 'Case No.', 'see ref']) + pick([':', ' ', ': ', ':-'])
        + pick(['', '', '(']) + spell(pick(pool)) + pick(['. ', ': ', '; ', ') ', '/2020 '])).join(''));
      const request = requestOf(texts);
      const base = withRequestHiddenBase(REGISTER, null, emptyMatter(), request);
      const { map, back } = run(texts);
      expect(back, JSON.stringify(texts)).toEqual(request);
      const before = hiddenPlaces(texts, base);
      const after = hiddenPlaces(texts, map);
      texts.forEach((text, index) => {
        const hidden = new Set((after[index] ?? []).flatMap(({ start, end }) =>
          Array.from({ length: end - start }, (_none, at) => start + at)));
        for (const { start, end } of before[index] ?? []) {
          for (let at = start; at < end; at += 1) {
            if (/\d/u.test(text.charAt(at))) expect(hidden.has(at), JSON.stringify(texts)).toBe(true);
          }
        }
      });
    }
  }, 120_000);

  it('prints the time for 1,000 numbers that share their last digits', () => {
    const text = Array.from({ length: 1000 }, (_none, at) => `Account:${String(100000 + at)}${'55~44~33'.replaceAll('~', '')} noted.`).join(' ');
    const started = performance.now();
    const { sent, back } = run([text]);
    process.stdout.write(`1,000 numbers beside a colon: ${(performance.now() - started).toFixed(0)} ms\n`);
    expect(digitsIn(sent)).toBe('');
    expect(back).toEqual(requestOf([text]));
  }, 120_000);
});
