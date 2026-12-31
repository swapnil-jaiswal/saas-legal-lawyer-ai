// A bare old name is carried when another party now holds its head with a place added; a corrected title, a side
// moved and a plain swap stay reported as they are now. Invented names only.
import { describe, expect, it } from 'vitest';
import type { Paragraph, Party } from '@arzi/core/matter';
import { saysAny, wrongNames } from './partyNames';

const party = (id: string, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role: 'petitioner', order: 1, name, aliases: [], description: '', ...over });
const para = (text: string): Paragraph => ({ id: 'p', text, factIds: [], basis: null });
const reported = (before: Party[], now: Party[], text: string): boolean =>
  saysAny([para(text)], wrongNames(before, now));

describe('a bare old name and another party with a place added', () => {
  it('is silent when a party is removed and added again with a place', () => {
    expect(reported([party('a', 'Mirel Tand')], [party('b', 'Mirel Tand, Zorland')], 'Mirel Tand came.'))
      .toBe(false);
  });

  it('is silent when two entries are merged', () => {
    const before = [party('a', 'Mirel Tand'), party('b', 'Zorland', { order: 2 })];
    expect(reported(before, [party('b', 'Mirel Tand, Zorland')], 'Mirel Tand came.')).toBe(false);
  });

  it('is silent when parties are swapped and a place is added', () => {
    const before = [party('a', 'Mirel Tand'), party('b', 'Zorvan Quill', { order: 2 })];
    const now = [party('a', 'Zorvan Quill'), party('b', 'Mirel Tand, Zorland', { order: 2 })];
    expect(reported(before, now, 'Mirel Tand came.')).toBe(false);
  });
});

describe('an old name that stands only as a relative of another person', () => {
  it('still marks a text that holds the old name as parentage, so the old name is never left unmarked', () => {
    expect(reported([party('a', 'Mohan Lal')], [party('a', 'Mirel Tand')], 'Sohan Lal s/o Mohan Lal came.')).toBe(true);
  });

  it('still reports the old name when the person is named apart from parentage', () => {
    expect(reported([party('a', 'Mohan Lal')], [party('a', 'Mirel Tand')], 'Mohan Lal came.')).toBe(true);
    expect(reported([party('a', 'Mohan Lal')], [party('a', 'Mirel Tand')], 'Mohan Lal s/o Ram Lal came.')).toBe(true);
  });
});

describe('what stays reported', () => {
  it('a corrected title', () => {
    expect(reported([party('a', 'Kumari Devi, Zorland')], [party('a', 'Mirel Tand')], 'Kumari Devi came.'))
      .toBe(true);
  });

  it('a side moved, even with a place added', () => {
    const before = [party('a', 'Mirel Tand')];
    const now = [party('a', 'Mirel Tand, Zorland', { role: 'respondent' })];
    expect(reported(before, now, 'Mirel Tand came.')).toBe(true);
  });

  it('a plain swap between the two sides', () => {
    const before = [party('a', 'Ilvar'), party('b', 'Mirel', { role: 'respondent', order: 2 })];
    const now = [party('a', 'Mirel'), party('b', 'Ilvar', { role: 'respondent', order: 2 })];
    expect(reported(before, now, 'Ilvar came.')).toBe(true);
  });
});
