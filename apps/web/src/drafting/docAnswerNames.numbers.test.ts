// Long numbers through the whole request step: withRequestHidden, the mask, the final check and the restore.
// All numbers are invented and broken up with ~ so that no line holds one whole.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, hiddenPlaces, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withRequestHidden, withRequestHiddenBase } from './docAnswerNames';
import { extractMaskMap, extractText } from './runExtract';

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
    ['Account:1234~5678~90123:- closed.'],
    ['Account 1234~5678~90123:A was closed.'],
    ['Account 1234~5678~90123:- closed.'],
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

  it('is hidden before a colon and one more digit', () => {
    const texts = [whole('Account 1234~5678~90123:5 was closed.')];
    expect(digitsIn(run(texts).sent)).toBe('5');
    expect(run(texts).back).toEqual(requestOf(texts));
  });

  it('leaves a time, a paragraph, a sum and a case number as typed', () => {
    const texts = ['At 12:30 the clerk left.', 'Para:12 was read.', whole('The fee was Rs:2500~00000 only.'),
      whole('The account holds Rs.:2500~00000 only.'), whole('Total:2500~00000 only.')];
    expect(run(texts).sent).toEqual(texts);
  });
});

describe('a colon beside a number that is no account number', () => {
  it.each([
    ['A/c 31-03-2019 23:59 closing balance.'],
    ['Passport 12-03-2019 10:30 slot.'],
    ['Aadhaar: 12-03-2019 11:30 was the slot.'],
    ['Account No. 1234567 10:30 hrs entry.'],
    ['UID 2019-12-12 10:30:45 was logged.'],
    ['The sum was Rs:4111~1111~1111~1111 only.'],
    ['Suit No.:4111~1111~1111~1111 was filed.'],
    ['Account:1234~56789 was credited. He paid Rs. 5123~4567~89000 in all.'],
    ['Account:1234~56789 was credited. Amount: 5123~4567~89000 in all.'],
    ['Account:1234~56789 was credited, then 5123~4567~89000/- in all.'],
    ['Account:1234~56789 was credited. W.P. No. 99123~4567~89 of 2019 is pending.'],
  ])('stays as typed: %s', (broken) => {
    expect(run([whole(broken)]).sent).toEqual([whole(broken)]);
  });
});

describe('a number that the final check would then refuse', () => {
  it.each([
    ['Account:1234~56789 noted. Ref 1234~5&#54;789.'],
    ['Account:1234~56789 noted. Ref 1234~5<b>6789</b>.'],
  ])('is left out alone, and the numbers beside it stay hidden: %s', (broken) => {
    const texts = [whole(broken), whole('A/c:98~76~54~321 was closed.')];
    const { sent, back, refused } = run(texts);
    expect(refused).toEqual([]);
    expect(sent[0]).toBe(texts[0]);
    expect(digitsIn([sent[1] as string])).toBe('');
    expect(back).toEqual(requestOf(texts));
  });

  it('takes little time for 100 such numbers', () => {
    const text = Array.from({ length: 100 }, (_none, at) =>
      `Account:${String(123_456 + at)}7654321 noted. Copy ${String(123_456 + at)}<b>7654321</b>. `).join('');
    const started = performance.now();
    expect(run([text]).refused).toEqual([]);
    expect(performance.now() - started).toBeLessThan(5000);
  }, 60_000);
});

describe('the pasted text of an extraction', () => {
  const paste = (broken: string, hidden: string): { pasted: string; masked: string; back: string; refused: string[] } => {
    const matter = { ...emptyMatter(), bareFacts: whole(broken), parties: [...PARTIES,
      { id: 'p2', role: 'petitioner' as const, order: 2, name: whole(hidden), aliases: [], description: '', hidden: true as const }] };
    const map = extractMaskMap(matter, buildMaskMapFromParties(matter.parties), maskDeep);
    const pasted = extractText(matter);
    const masked = maskDeep(pasted, map);
    return { pasted, masked, back: unmaskDeep(masked, map), refused: findUnmasked(JSON.stringify({ maskedText: masked }), map) };
  };

  it('keeps a number of the register hidden whole beside a longer number', () => {
    const { pasted, masked, back, refused } = paste('Account:4321~0123~45678 noted. Call 98765 ~43210 ~12345678 seen.', '98765~43210');
    expect(masked).toMatch(/Call \[\[PARTY_\d+\]\] \d+ seen/u);
    expect(back).toBe(pasted);
    expect(refused).toEqual([]);
  });

  it('still refuses a number of the register that runs into more digits', () => {
    const { masked, refused } = paste('Account:3333~4444~55556 noted. Slip 9999 ~2222 ~3333 ~4444 ~5555 ~6 seen.', '9999~2222~3333');
    expect(masked).toMatch(/Slip \[\[PARTY_\d+\]\] /u);
    expect(refused).not.toEqual([]);
  });

  it.each([
    ['UTR:5670~12345&#160;678 was noted.', '5670~1234~5678'],
    ['UTR:5670~12345%20678901 was noted.', '5670~1234~5678~901'],
    ['Account:1234~56789<h1>0123~45678 was noted.', '1234~5678~9012~345678'],
    ['UTR:5670~12345&#54;78 was noted. Ref 5670~1234~5678 again.', '5670~1234~5678'],
    ['UTR:5670~12345\n\n2\n\n678 was noted.', '5670~1234~5678'],
    ['UTR:5670~12345\nPage 3 of 10\n678 Earlier slip 5670~1234~5678.', '5670~1234~5678'],
    ['UTR:5670~12345\nA&#160;B\n678 Earlier slip 5670~1234~5678.', '5670~1234~5678'],
    ['UTR:7098~0588~577 4377 4537 2: UTR:5057~0980~5885~77 noted.', '7098~0588~577'],
    ['UTR:91 98123 45&#160;670 noted.', '98123 ~45670'],
    ['UTR:91 98123 45\nPage 3 of 10\n670 noted.', '0 98123 ~45670'],
    ['Account No.:91 98123~45%20670 noted.', '98123~45670'],
    ['UTR:९१ ९८१२~३४५<br>६७० noted.', '+91 98123 ~45670'],
    ['UTR:9812~34567<br>0 seen. Call 0 98123 ~45670.', '0~98123~45670'],
  ])('still refuses a number of the register that would be hidden in part: %s', (broken, hidden) => {
    expect(paste(broken, hidden).refused).not.toEqual([]);
  });

  it('gives every number back as it was typed', () => {
    const { pasted, masked, back } = paste('Call 98765 ~43210 or +91 98765 ~43210. Account:1234 ~5678 ~90123.', '98765~43210');
    expect(digitsIn([masked])).toBe('');
    expect(back).toBe(pasted);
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

  it('is refused for no spelling: that one spelling alone comes back in another form', () => {
    const { sent, refused } = run([whole('राशि ६२  ६२८७~४४३५ Case No.： +91 916 262 ~874 435/- paid. FIR No.:062-6287~4435: Account 98123  ~45670.')]);
    expect(refused).toEqual([]);
    expect(sent[0]).toMatch(/Account \[\[PARTY_\d+\]\]\.$/u);
  });

  it('gives no token that a text already carries, and counts on from no token of absurd length', () => {
    const odd = [whole('Token [[PARTY_90071~99254~740992]] kept. Account:1234~5678~90123. Card:9876~5432~10987.')];
    expect(run(odd).back).toEqual(requestOf(odd));
    const near = [whole('Earlier [[PARTY_2]] was noted. Account:1234~5678~90123.')];
    expect(run(near).back).toEqual(requestOf(near));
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
      const { map, back, refused } = run(texts);
      // The final check refuses only what it refuses with the map of the earlier steps.
      if (refused.length > 0) expect(findUnmasked(JSON.stringify(maskDeep(request, base)), base), JSON.stringify(texts)).not.toEqual([]);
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

  it('takes little time for 1,000 numbers that share their last digits', () => {
    const text = Array.from({ length: 1000 }, (_none, at) => `Account:${String(100000 + at)}${'55~44~33'.replaceAll('~', '')} noted.`).join(' ');
    const started = performance.now();
    const { sent, back } = run([text]);
    expect(performance.now() - started).toBeLessThan(10_000);
    expect(digitsIn(sent)).toBe('');
    expect(back).toEqual(requestOf([text]));
  }, 120_000);

  it('keeps every other spelling as typed in a long paper when one spelling has to be left out', () => {
    // The first paragraph holds the one spelling that would change the final check. It comes back in the stored
    // spelling, and the paragraphs after it must still come back as typed.
    const others = Array.from({ length: 220 }, (_none, at) => `7${String(30_000_000 + at * 104_729)}1`);
    const register = buildMaskMapFromParties([...PARTIES,
      ...[whole('12 3456 5679~8123'), whole('98123~ Morvek'), ...others].map((name, at) =>
        ({ id: `q${String(at)}`, role: 'petitioner' as const, order: 2 + at, name, aliases: [], description: '', hidden: true }))]);
    const filler = 'The petitioner states that the respondent did not answer the notice in time. '.repeat(112);
    const texts = [whole('Seen 12 3456 567 98123~ Morvek there.'), ...Array.from({ length: 16 }, (_none, at) => {
      const digits = `4${String(10_000_000_000 + at * 791_913_131).slice(1)}`;
      return `Account:${digits} noted. Seen ${digits.slice(0, 5)} ${digits.slice(5)} there. ${filler}`;
    })];
    const request = requestOf(texts);
    const map = withRequestHidden(register, null, emptyMatter(), request);
    const masked = maskDeep(request, map);
    expect(findUnmasked(JSON.stringify(masked), map)).toEqual([]);
    expect(unmaskDeep(masked, map).current.paragraphs.slice(1)).toEqual(request.current.paragraphs.slice(1));
  }, 120_000);

  it('leaves out only the spellings that change the final check, in little time on 50 pages', () => {
    // Two paragraphs hold a spelling that would change the final check, and 250 numbers stand in other spellings.
    const hidden = ['12 3456 5679~8123', '98123~ Morvek', '13 3456 5679~8112', '98112~ Morvek'].map(whole);
    const register = buildMaskMapFromParties([...PARTIES, ...hidden.map((name, at) =>
      ({ id: `q${String(at)}`, role: 'petitioner' as const, order: 2 + at, name, aliases: [], description: '', hidden: true }))]);
    const filler = 'The petitioner states that the respondent did not answer the notice in time. '.repeat(25);
    const pages = Array.from({ length: 50 }, (_none, page) => Array.from({ length: 5 }, (_one, at) => {
      const digits = `4${String(10_000_000_000 + (page * 5 + at) * 791_913_131).slice(1)}`;
      return `Account:${digits} noted. Mobile +91 9${digits.slice(1, 5)} ${digits.slice(5, 10)} rang, not ${digits.slice(0, 5)} ${digits.slice(5)}.`;
    }).join(' ') + filler);
    const texts = [whole('Seen 12 3456 567 98123~ Morvek there.'), ...pages, whole('Seen 13 3456 567 98112~ Morvek there.')];
    const request = requestOf(texts);
    const started = performance.now();
    const map = withRequestHidden(register, null, emptyMatter(), request);
    expect(performance.now() - started).toBeLessThan(10_000);
    const masked = maskDeep(request, map);
    expect(findUnmasked(JSON.stringify(masked), map)).toEqual([]);
    expect(unmaskDeep(masked, map).current.paragraphs.slice(1, -1)).toEqual(request.current.paragraphs.slice(1, -1));
  }, 120_000);
});
