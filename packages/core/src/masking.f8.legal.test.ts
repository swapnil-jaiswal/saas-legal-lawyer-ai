// Legal text in a document answer (section lists, Acts, dates, amounts) keeps its numbers in clear; real phone
// numbers and email addresses are still found and hidden. Numbers are assembled from pieces, as other mask tests do.
import { describe, expect, it } from 'vitest';
import { maskDeep, personalContactRuns, personalNumberRuns, unmaskDeep } from './masking';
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

describe('personal number runs leave legal text alone', () => {
  const legal = [
    `Sections ${SEC_LIST} of the Act apply`,
    `The claim is INR ${AMOUNT_RS} in all`,
    `The claim is INR ${AMOUNT_PAISE} in all`,
    `Order dated ${DATE_DIARY} was passed`,
    `Order dated ${DATE_PLAIN} was passed`,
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
  ];
  for (const [text, digits] of phones) {
    it(`still finds the phone number in "${text}"`, () => {
      expect(personalNumberRuns(text)).toContain(digits);
    });
  }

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
