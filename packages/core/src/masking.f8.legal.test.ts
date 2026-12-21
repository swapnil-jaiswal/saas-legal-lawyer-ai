// Legal text in a document answer (section lists, Acts, dates, amounts) keeps its numbers in clear; real phone
// numbers and email addresses are still found and hidden. Numbers are assembled from pieces, as other mask tests do.
import { describe, expect, it } from 'vitest';
import { maskDeep, personalContactRuns, personalNumberRuns, suggestLowercaseNames, unmaskDeep } from './masking';
import type { MaskMap } from './masking';

const SEC_LIST = ['65', '66', '67', '72', '79'].join('/');
const AMOUNT_RS = ['8000', '0000', '00'].join('');
const AMOUNT_PAISE = ['60000000', '.00'].join('');
const DATE_DIARY = ['7.12.2025', '123'].join(' ');
const DATE_PLAIN = ['21/12', '/2026'].join('');
const EMAIL = ['advocate', 'example.com'].join('@');
const MOBILE = ['98765', '43210'].join('');
const PLUS_SPACE = ['+91', '98765', '43210'].join(' ');
const PLUS_DASH = ['+91', '98765', '43210'].join('-');
const DASH = ['98765', '43210'].join('-');
const LAND_011 = ['011', '2345', '6789'].join(' ');
const LAND_022 = ['022', '23456789'].join('-');
const LAND_BARE = ['011', '23456789'].join('');
const DOTTED = ['98', '76', '54', '32', '10'].join('.');
const DOT_PAIR = ['98765', '43210'].join('.');
const GLUED = ['paid', MOBILE].join('');
const PAID_RANGE_RS = `Paid ${DASH} Rs`;
const DATE_DOTTED = ['21', '12', '2026'].join('.');

describe('personal number runs leave legal text alone', () => {
  const legal = [
    `Sections ${SEC_LIST} of the Act apply`,
    `The claim is INR ${AMOUNT_RS} in all`,
    `The claim is INR ${AMOUNT_PAISE} in all`,
    `Order dated ${DATE_DIARY} was passed`,
    `Order dated ${DATE_PLAIN} was passed`,
    `Order dated ${DATE_DOTTED} was passed`,
    `The fee is Rs. ${MOBILE} in all`,
    `The fee is ₹${MOBILE} in all`,
    `Case No. ${DOTTED} is listed`,
    `Diary No. ${DOT_PAIR} is listed`,
    'Section 151 CPC applies',
    'Negotiable Instruments Act is invoked',
  ];
  for (const text of legal) {
    it(`finds no phone number in "${text}"`, () => {
      expect(personalNumberRuns(text)).toEqual([]);
      expect(personalContactRuns(text)).toEqual([]);
    });
  }

  const phones: [string, string][] = [
    [MOBILE, MOBILE],
    [`Call ${PLUS_SPACE} now`, `91${MOBILE}`],
    [`Call ${PLUS_DASH} now`, `91${MOBILE}`],
    [`Call ${DASH} now`, MOBILE],
    [`Call ${LAND_011} now`, '01123456789'],
    [`Call ${LAND_022} now`, '02223456789'],
    [`Call ${LAND_BARE} now`, '01123456789'],
    [`Call ${DOTTED} now`, MOBILE],
    [`Call ${DOT_PAIR} now`, MOBILE],
    [GLUED, MOBILE],
    [PAID_RANGE_RS, MOBILE],
  ];
  for (const [text, digits] of phones) {
    it(`still finds the phone number in "${text}"`, () => {
      expect(personalNumberRuns(text)).toContain(digits);
    });
  }

  it.each([[DOTTED, DOTTED], [DOT_PAIR, DOT_PAIR], [GLUED, MOBILE], [PAID_RANGE_RS, DASH]])(
    'hides the spelling in "%s"', (text, spelling) => {
      expect(personalContactRuns(text)).toContain(spelling);
      const map: MaskMap = { entries: personalContactRuns(text).map((raw, at) => ({ original: raw, token: `[[PARTY_${String(at + 1)}]]`, hidden: true })) };
      const masked = maskDeep({ text }, map) as { text: string };
      expect(masked.text).not.toContain(spelling);
      expect((unmaskDeep(masked, map) as { text: string }).text).toBe(text);
    });

  it('finds an email address as typed', () => {
    expect(personalContactRuns(`Write to ${EMAIL} today`)).toEqual([EMAIL]);
  });

  it('hides the full spelling of a +91 number and restores it whole', () => {
    const original = PLUS_SPACE;
    const map: MaskMap = { entries: [{ original, token: '[[PARTY_1]]', hidden: true }] };
    const masked = maskDeep({ text: `Call ${original} now` }, map) as { text: string };
    expect(masked.text).toBe('Call [[PARTY_1]] now');
    expect((unmaskDeep(masked, map) as { text: string }).text).toBe(`Call ${original} now`);
  });

  it('offers no legal Latin phrase or amount in words as a lower-case name', () => {
    for (const text of ['without prejudice', 'ex parte', 'prima facie', 'rupees fifty thousand']) {
      expect(suggestLowercaseNames(text), text).toEqual([]);
    }
  });

  it('does not take legal words, dates or case references for a PAN, and still hides a real PAN', () => {
    for (const text of ['Order 2024 A', 'Diary 1234 A', 'dated 2024 a']) {
      expect(personalNumberRuns(text), text).toEqual([]);
      expect(personalContactRuns(text), text).toEqual([]);
    }
    const PAN = ['ABCDE', '1234', 'F'].join('');
    const PAN_LOWER = ['abcde', '1234', 'f'].join('');
    expect(personalContactRuns(`Code ${PAN} is recorded`)).toContain(PAN);
    expect(personalContactRuns(`Code ${PAN_LOWER} is recorded`)).toContain(PAN_LOWER);
  });

  it('leaves a ten-digit number after a case or diary reference in clear, but still hides a phone cue', () => {
    const TEN = ['12345', '67890'].join('');
    for (const cue of ['Case No.', 'Diary No.', 'Suit No.', 'Petition No.', 'Appeal No.']) {
      const text = `${cue} ${TEN} is listed`;
      expect(personalNumberRuns(text), text).toEqual([]);
      expect(personalContactRuns(text), text).toEqual([]);
    }
    expect(personalNumberRuns(`Phone No. ${TEN} is listed`)).toContain(TEN);
    expect(personalNumberRuns(`Call ${TEN} now`)).toContain(TEN);
  });

  it('masks only the entries given in the map and leaves other legal text beside them alone', () => {
    const map: MaskMap = { entries: [
      { original: SEC_LIST, token: '[[PARTY_1]]', hidden: true },
      { original: AMOUNT_RS, token: '[[PARTY_2]]', hidden: true },
      { original: AMOUNT_PAISE, token: '[[PARTY_3]]', hidden: true },
      { original: DATE_DIARY, token: '[[PARTY_4]]', hidden: true },
    ] };
    const text = `Sections ${SEC_LIST}: INR ${AMOUNT_RS} and INR ${AMOUNT_PAISE}, order dated ${DATE_DIARY}.`;
    const masked = maskDeep({ text }, map) as { text: string };
    expect(masked.text).toBe(`Sections [[PARTY_1]]: INR [[PARTY_2]] and INR [[PARTY_3]], order dated [[PARTY_4]].`);
  });
});
