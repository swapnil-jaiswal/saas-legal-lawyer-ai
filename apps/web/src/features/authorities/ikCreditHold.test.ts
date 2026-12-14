// What a draft on this device holds, as the Credits link asks: an authority from Indian Kanoon. Damaged or foreign
// bodies hold nothing and never throw.
import { describe, expect, it } from 'vitest';
import { anyDraftHoldsIkData, holdsIkData } from './ikCreditHold';

const bodyWithAuthority = {
  kind: 'matter',
  authorities: [{ source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found', passages: [],
    authority: { id: 'au1', ikDocId: '4242', title: 'Invented Board v. Invented Clerk', citation: 'Test citation',
      court: 'Invented High Court', date: '2001-01-01', fetchedAt: '2026-01-01T00:00:00.000Z' } }],
};

describe('holdsIkData', () => {
  it('is true for a draft that holds an authority from the service', () => {
    expect(holdsIkData(bodyWithAuthority)).toBe(true);
  });

  it('is false for an empty draft, a missing body and a list with no entry', () => {
    expect(holdsIkData({})).toBe(false);
    expect(holdsIkData(undefined)).toBe(false);
    expect(holdsIkData({ authorities: [] })).toBe(false);
  });

  it('is false for a damaged entry, and never throws on one', () => {
    for (const damaged of [null, 'text', 42, {}, { authority: null }, { authority: {} },
      { authority: { ikDocId: 7 } }, { authority: { ikDocId: '   ' } }]) {
      expect(holdsIkData({ authorities: [damaged] })).toBe(false);
    }
  });

  it('reads a list that holds one good entry after a damaged one', () => {
    expect(holdsIkData({ authorities: [null, bodyWithAuthority.authorities[0]] })).toBe(true);
  });
});

describe('anyDraftHoldsIkData', () => {
  it('is true when one of the drafts of this device holds theirs, and false when none does', () => {
    expect(anyDraftHoldsIkData([{}, undefined, bodyWithAuthority])).toBe(true);
    expect(anyDraftHoldsIkData([{}, undefined])).toBe(false);
    expect(anyDraftHoldsIkData([])).toBe(false);
  });
});
