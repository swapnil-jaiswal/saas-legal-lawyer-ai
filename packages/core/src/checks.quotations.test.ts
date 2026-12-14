// GX3 part B helpers: stored quotation findings are sanitized and read back, and the canonical quotation text folds
// quote marks and whitespace so the same wrong quotation matches its stored finding whatever mark the draft uses.
import { describe, expect, it } from 'vitest';
import {
  canonicalQuotationText, QUOTATION_FINDINGS_KEY, quotationDoubtOf, readQuotationFindings, sameQuotationFindings,
  withQuotationFindings,
} from './checks';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

describe('stored quotation findings', () => {
  it('keeps well-formed entries, dedupes them and drops damaged ones', () => {
    const body = { [QUOTATION_FINDINGS_KEY]: [
      { authorityId: 'a1', passageId: 'p1', quotationHash: HASH_A, firstDifferenceAt: 3 },
      { authorityId: 'a1', passageId: 'p1', quotationHash: HASH_A, firstDifferenceAt: 3 },
      { authorityId: 'a1', passageId: 'p1', quotationHash: HASH_B, firstDifferenceAt: null },
      { authorityId: '', passageId: 'p1', quotationHash: HASH_A, firstDifferenceAt: 1 },
      { authorityId: 'a1', passageId: 'p2', quotationHash: 'not-a-hash', firstDifferenceAt: 1 },
      { authorityId: 'a1', passageId: 'p2', quotationHash: HASH_A, firstDifferenceAt: -1 },
      { authorityId: 'a1', passageId: 'p2', quotationHash: HASH_A, firstDifferenceAt: 1.5 },
      null,
      'text',
    ] };
    expect(readQuotationFindings(body)).toEqual([
      { authorityId: 'a1', passageId: 'p1', quotationHash: HASH_A, firstDifferenceAt: 3 },
      { authorityId: 'a1', passageId: 'p1', quotationHash: HASH_B, firstDifferenceAt: null },
    ]);
  });

  it('never throws on a damaged or missing field and never mutates the body', () => {
    expect(readQuotationFindings(null)).toEqual([]);
    expect(readQuotationFindings({ [QUOTATION_FINDINGS_KEY]: 'broken' })).toEqual([]);
    const original = { kind: 'matter', other: 'kept' } as Record<string, unknown>;
    const written = withQuotationFindings(original, [{ authorityId: 'a1', passageId: 'p1', quotationHash: HASH_A, firstDifferenceAt: null }]);
    expect(original[QUOTATION_FINDINGS_KEY]).toBeUndefined();
    expect(written.other).toBe('kept');
    expect(readQuotationFindings(written)).toHaveLength(1);
    const cleared = withQuotationFindings(written, []);
    expect(cleared[QUOTATION_FINDINGS_KEY]).toBeUndefined();
    expect(cleared.other).toBe('kept');
  });

  it('compares findings whatever the order of their entries', () => {
    const one = [{ authorityId: 'a1', passageId: 'p1', quotationHash: HASH_A, firstDifferenceAt: null },
      { authorityId: 'a2', passageId: 'p2', quotationHash: HASH_B, firstDifferenceAt: 2 }];
    const two = [...one].reverse();
    expect(sameQuotationFindings(one, two)).toBe(true);
    expect(sameQuotationFindings(one, one.slice(0, 1))).toBe(false);
  });

  it('folds the mark style and spacing of the same quoted words to one canonical text', () => {
    expect(canonicalQuotationText('  the officer\u2019s  notice\u00a0was  not served '))
      .toBe(canonicalQuotationText("the officer's notice was not served"));
  });

  it('reads a doubt flag only when it is exactly true', () => {
    expect(quotationDoubtOf({ quotationDoubt: true })).toBe(true);
    expect(quotationDoubtOf({ quotationDoubt: false })).toBe(false);
    expect(quotationDoubtOf({ quotationDoubt: 'yes' })).toBe(false);
    expect(quotationDoubtOf(null)).toBe(false);
  });
});
