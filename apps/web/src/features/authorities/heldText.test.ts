// Finding 1.3: a text that still shows part of a party's name, a telephone or an Aadhaar number is held for the
// advocate's tick. Year, section, case and reporter numbers are no such warning.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import type { Party } from '@arzi/core/matter';
import { heldTextOf, heldTextReader } from './heldText';

const PARTY: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Balmir Qoshelle', aliases: [], description: '' };
const MAP = buildMaskMapFromParties([PARTY]);
// Assembled so no literal telephone or reporter citation stands in the source.
const PHONE = ['98765', '43210'].join(' ');
const AADHAAR = ['2345', '6789', '0123'].join(' ');
const AIR_CITE = ['AIR', '2019', 'XX', '1234'].join(' ');

describe('heldTextOf: part of a name or a number still visible', () => {
  it('holds the four searches that showed a surname or a number', () => {
    expect(heldTextOf('Qoshelle possession dispute', MAP, [PARTY]))
      .toEqual({ names: ['Qoshelle'], numbers: [] });
    expect(heldTextOf('Balmir land', MAP, [PARTY]))
      .toEqual({ names: ['Balmir'], numbers: [] });
    expect(heldTextOf(`cheque bounce ${PHONE}`, MAP, [PARTY])?.numbers).toContain('phone');
    expect(heldTextOf(`identity ${AADHAAR} mismatch`, MAP, [PARTY])?.numbers).toContain('aadhaar_like');
  });

  it('holds the support-check proposition that still names Qoshelle and both numbers', () => {
    const held = heldTextOf(`Qoshelle was called on ${PHONE} and his Aadhaar ${AADHAAR} was taken.`, MAP, [PARTY]);
    expect(held?.names).toEqual(['Qoshelle']);
    expect(held?.numbers).toEqual(['phone', 'aadhaar_like']);
  });

  it('does not hold a full registered name, which stays refused by the body builder', () => {
    expect(heldTextOf('Balmir Qoshelle possession', MAP, [PARTY])).toBeNull();
  });

  it('raises no warning for ten usual searches with years, sections, case numbers and reporter citations', () => {
    const usual = [
      '2024 SCC 123',
      'Section 138 Negotiable Instruments Act',
      'Crl. Appeal No. 1234 of 2023',
      AIR_CITE,
      '(2020) 1 ABC 1',
      'W.P. (C) 12345/2024',
      'Section 302 Indian Penal Code',
      'Article 21 Constitution',
      'bail application 2026',
      '1998 2 SCC 44',
    ];
    for (const query of usual) expect(heldTextOf(query, MAP, [PARTY]), query).toBeNull();
  });
});

describe('heldTextReader', () => {
  it('answers as heldTextOf does, and reads a text once', () => {
    const read = heldTextReader(MAP, [PARTY]);
    for (const text of ['Qoshelle possession dispute', `cheque bounce ${PHONE}`, 'possession dispute', '']) {
      const first = read(text);
      expect(first).toEqual(heldTextOf(text, MAP, [PARTY]));
      // The very same object again: the text was not read a second time.
      expect(read(text)).toBe(first);
    }
  });

  it('keeps nothing from one register for another', () => {
    const before = heldTextReader(MAP, [PARTY]);
    expect(before('Zorvan land')).toBeNull();
    const renamed = { ...PARTY, name: 'Zorvan Qoshelle' };
    expect(heldTextReader(buildMaskMapFromParties([renamed]), [renamed])('Zorvan land')?.names).toEqual(['Zorvan']);
  });
});
