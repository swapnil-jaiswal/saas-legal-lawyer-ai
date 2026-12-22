// Round 4 privacy rulings: private numbers, registered common words, capitalised modals and long digit runs.
// Invented names and numbers only; numbers are built from pieces as the other mask tests do.
import { describe, expect, it } from 'vitest';
import type { Party } from './matter';
import {
  buildMaskMapFromParties, findUnmasked, mask, personalContactRuns, personalNumberRuns, previewMask,
  suggestNames, unmask,
} from './masking';
import type { MaskMap } from './masking';

const PHONE = ['98765', '43210'].join('');
const PHONE_SPACED = ['98765', '43210'].join(' ');
const AADHAAR = ['2345', '6789', '0123'].join('');
const AADHAAR_SPACED = ['2345', '6789', '0123'].join(' ');
const ACCOUNT = ['112233', '445566'].join('');
const AADHAAR_LIKE = ['987654', '321012'].join('');
const TEN_REF = ['12345', '67890'].join('');

const party = (name: string, id = 'p1', order = 1): Party =>
  ({ id, role: 'respondent', order, name, aliases: [], description: '' });
const register = (...names: string[]): MaskMap =>
  buildMaskMapFromParties(names.map((name, index) => party(name, `p${String(index + 1)}`, index + 1)));

const hiddenRunsMap = (text: string): { map: MaskMap; runs: string[] } => {
  const runs = personalContactRuns(text);
  return {
    runs,
    map: { entries: runs.map((raw, index) => ({ original: raw, token: `[[PARTY_${String(index + 1)}]]`, hidden: true })) },
  };
};
const withSuggestions = (text: string, ...names: string[]): MaskMap => {
  const base = register(...names);
  const next = base.entries.length + 1;
  const extra = suggestNames(text).map((original, index) =>
    ({ original, token: `[[PARTY_${String(next + index)}]]`, hidden: true as const }));
  return { entries: [...base.entries, ...extra] };
};

describe('H3 private numbers behind new legal-number cues stay hidden as on main', () => {
  const shapes: [string, string, string][] = [
    [`On 12 March 2026 he used SIM ${PHONE}.`, PHONE, `On 12 March 2026 he used SIM [[PARTY_1]].`],
    [`On 5 May 2026 UID ${AADHAAR_SPACED} was shown.`, AADHAAR, `On 5 May 2026 UID [[PARTY_1]] was shown.`],
    [`In 2025 he paid from HDFC ${ACCOUNT}.`, ACCOUNT, `In 2025 he paid from HDFC [[PARTY_1]].`],
    [`The deponent in 2024 gave DL ${AADHAAR_LIKE}.`, AADHAAR_LIKE, `The deponent in 2024 gave DL [[PARTY_1]].`],
    [`PIN ${PHONE}`, PHONE, `PIN [[PARTY_1]]`],
    [`The mobile on file ${PHONE} is his.`, PHONE, `The mobile on file [[PARTY_1]] is his.`],
    [`His Aadhaar on page ${AADHAAR_SPACED}`, AADHAAR, `His Aadhaar on page [[PARTY_1]]`],
    [`${AADHAAR_SPACED} only is his Aadhaar`, AADHAAR, `[[PARTY_1]] only is his Aadhaar`],
    [`Call him on ${PHONE_SPACED} am`, PHONE, `Call him on [[PARTY_1]] am`],
    [`ID no. ${PHONE}/2026`, PHONE, `ID no. [[PARTY_1]]/2026`],
  ];
  it.each(shapes)('finds and hides the number in %j', (text, digits, expected) => {
    expect(personalNumberRuns(text)).toEqual([digits]);
    const { map } = hiddenRunsMap(text);
    expect(mask(text, map)).toBe(expected);
    const preview = previewMask(text, map);
    expect(preview.masked).toBe(expected);
    expect(preview.unmaskedHits).toEqual([]);
    expect(unmask(expected, map)).toBe(text);
  });

  // round 5 ruling: back to main. No report name makes a long number a citation: main has no such rule.
  it('accepts no report name as a citation', () => {
    const listed = `AIR 2091 SC ${TEN_REF}`;
    expect(personalNumberRuns(listed)).toEqual([TEN_REF]);
    const notReport = `SIM 2091 SC ${TEN_REF}`;
    expect(personalNumberRuns(notReport)).toEqual([TEN_REF]);
  });
});

describe('H4 registered common-word party stays as main (clear on every core function)', () => {
  it('clears Sales and West for a full registered party name', () => {
    const salesMap = register('Sales Kumar');
    const salesText = 'The witness and Sales were present.';
    expect(mask(salesText, salesMap)).toBe(salesText);
    expect(previewMask(salesText, salesMap).masked).toBe(salesText);
    expect(findUnmasked(salesText, salesMap)).toEqual([]);
    expect(suggestNames(salesText)).toEqual([]);

    const westMap = register('West Kumar');
    for (const text of ['I met West of the village.', 'West Delhi signed the deed.']) {
      expect(mask(text, westMap)).toBe(text);
      expect(previewMask(text, westMap).masked).toBe(text);
      expect(findUnmasked(text, westMap)).toEqual([]);
      expect(suggestNames(text)).toEqual([]);
    }
  });
});

describe('M2 capitalised WILL and MAY stay clear as on main for an unrelated register', () => {
  it('leaves MAY clear in THE PARTIES MAY COMPLY as on main', () => {
    // round 4 ruling: back to main
    const text = 'THE PARTIES MAY COMPLY.';
    expect(suggestNames(text)).toEqual([]);
    const map = withSuggestions(text, 'Zorvan Quillfeather');
    expect(mask(text, map)).toBe(text);
    expect(previewMask(text, map).masked).toBe(text);
  });

  it('leaves WILL clear in THE PARTIES WILL COMPLY as on main', () => {
    // round 4 ruling: back to main
    const text = 'THE PARTIES WILL COMPLY.';
    expect(suggestNames(text)).toEqual([]);
    const map = withSuggestions(text, 'Zorvan Quillfeather');
    expect(mask(text, map)).toBe(text);
  });

  it('still hides MAY when May itself is registered', () => {
    const text = 'THE PARTIES MAY COMPLY.';
    const map = register('May');
    expect(mask(text, map)).toBe('THE PARTIES [[PARTY_1]] COMPLY.');
  });

  it('keeps the date 1 MAY 2026 clear with May Kumar registered', () => {
    const text = 'Dated 1 MAY 2026.';
    expect(suggestNames(text)).toEqual([]);
    const map = withSuggestions(text, 'May Kumar');
    expect(mask(text, map)).toBe(text);
    expect(previewMask(text, map).masked).toBe(text);
  });
});

describe('M3 Board stays clear as on main, and a registered party containing Board still hides', () => {
  const clear = ['The said Board approved.', 'That Board approved.'];
  it.each(clear)('keeps %j clear for an ordinary map', (text) => {
    const map = register('Zorvan Quillfeather');
    expect(mask(text, map)).toBe(text);
    expect(previewMask(text, map).masked).toBe(text);
    expect(findUnmasked(text, map)).toEqual([]);
    expect(suggestNames(text)).toEqual([]);
  });

  it('keeps those words clear with Board Kumar registered, while the full name hides', () => {
    const map = register('Board Kumar');
    for (const text of clear) {
      expect(mask(text, map)).toBe(text);
      expect(previewMask(text, map).masked).toBe(text);
      expect(findUnmasked(text, map)).toEqual([]);
    }
    const named = 'Board Kumar approved.';
    expect(mask(named, map)).toBe('[[PARTY_1]] approved.');
    expect(mask('The said Board Kumar approved.', map)).toBe('The said [[PARTY_1]] approved.');
  });
});

describe('M4 a long run of comma-grouped digits stays fast and hides every digit', () => {
  it('produces no error and stays under 200ms on the core entry points', () => {
    const big = '1234,'.repeat(1600);
    expect(big).toHaveLength(8000);
    const timed = <T>(name: string, fn: () => T): T => {
      const start = performance.now();
      const value = fn();
      const ms = performance.now() - start;
      expect(ms, `${name} took ${String(ms)}ms`).toBeLessThan(200);
      return value;
    };
    const runs = timed('personalNumberRuns', () => personalNumberRuns(big));
    expect(runs).toEqual(['1234'.repeat(11), '1234'.repeat(5)]);
    const contacts = timed('personalContactRuns', () => personalContactRuns(big));
    expect(contacts).toEqual(['1234,1234,1234,1234,1234,1234,1234,1234,1234,1234,1234',
      '1234,1234,1234,1234,1234']);
    const map: MaskMap = { entries: contacts.map((raw, index) =>
      ({ original: raw, token: `[[PARTY_${String(index + 1)}]]`, hidden: true })) };
    const masked = timed('mask', () => mask(big, map));
    const expected = [...Array<string>(145).fill('[[PARTY_1]]'), '[[PARTY_2]]'].join(',') + ',';
    expect(masked).toBe(expected);
    expect(masked.replace(/\[\[PARTY_\d+\]\]/gu, '')).not.toMatch(/\p{Nd}/u);
    expect(unmask(masked, map)).toBe(big);
    const preview = timed('previewMask', () => previewMask(big, map));
    expect(preview.masked).toBe(expected);
    expect(timed('findUnmasked', () => findUnmasked(masked, map))).toEqual([]);
  });
});
