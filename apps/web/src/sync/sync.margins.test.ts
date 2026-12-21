// Review n21, Sol 7: margins kept per document count as an edit of the draft, so a sync that sees two records
// differing only in one document's margins keeps both as different edits. Made-up values only.
import { describe, expect, it } from 'vitest';
import { record } from '../app/appFakes';
import { EDITABLE_FIELDS, editedKey } from './sync';

const SIDES = { topIn: 1, bottomIn: 1, leftIn: 1, rightIn: 1 };

describe('edited key and margins per document', () => {
  it('lists marginsByDoc beside the shared margins as an editable field', () => {
    expect(EDITABLE_FIELDS).toContain('margins');
    expect(EDITABLE_FIELDS).toContain('marginsByDoc');
  });

  it('tells apart two records that differ only in the stay application margins', () => {
    const plain = record({ id: 'd1' });
    const withStay = { ...plain, meta: { ...plain.meta, marginsByDoc: { stay: SIDES } } };
    expect(editedKey(withStay)).not.toBe(editedKey(plain));
    expect(editedKey(withStay)).toBe(editedKey({ ...plain, meta: { ...plain.meta, marginsByDoc: { stay: { ...SIDES } } } }));
  });
});
