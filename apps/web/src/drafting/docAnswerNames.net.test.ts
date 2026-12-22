import { describe, expect, it } from 'vitest';
import { mask, type MaskMap } from '@arzi/core/masking';
import { withAddedEntriesKept } from './docAnswerNames';

const mapOf = (pairs: readonly (readonly [string, string])[]): MaskMap =>
  ({ entries: pairs.map(([original, token]) => ({ original, token })) }) as MaskMap;
const originals = (map: MaskMap): string[] => map.entries.map((entry) => entry.original);

describe('withAddedEntriesKept: the added entries never undo what the base map hides', () => {
  it('drops an added entry that would leave readable a word the base map hides', () => {
    const text = 'Asha Devi Prasad signed the deed.';
    const base = mapOf([['Devi Prasad', '[[PARTY_1]]']]);
    const full = mapOf([['Devi Prasad', '[[PARTY_1]]'], ['Asha Devi', '[[PARTY_2]]']]);
    expect(mask(text, full)).toContain('Prasad');
    const kept = withAddedEntriesKept(base, full, [text], { text });
    expect(originals(kept)).toEqual(['Devi Prasad']);
    expect(mask(text, kept)).not.toContain('Prasad');
  });

  it('keeps an added entry that hides more and leaves every place the base map hides hidden', () => {
    const text = 'Mohan Lal and Lal Bahadur attended.';
    const base = mapOf([['Mohan Lal', '[[PARTY_1]]']]);
    const full = mapOf([['Mohan Lal', '[[PARTY_1]]'], ['Lal Bahadur', '[[PARTY_2]]']]);
    const kept = withAddedEntriesKept(base, full, [text], { text });
    expect(originals(kept)).toEqual(['Mohan Lal', 'Lal Bahadur']);
    expect(mask(text, kept)).toBe('[[PARTY_1]] and [[PARTY_2]] attended.');
  });

  it('keeps the other added entries when only one of them undoes a hidden place', () => {
    const texts = ['Asha Devi Prasad signed the deed.', 'Witness: Kiran Bedi Rao.'];
    const base = mapOf([['Devi Prasad', '[[PARTY_1]]']]);
    const full = mapOf([['Devi Prasad', '[[PARTY_1]]'], ['Asha Devi', '[[PARTY_2]]'], ['Kiran Bedi Rao', '[[PARTY_3]]']]);
    const kept = withAddedEntriesKept(base, full, texts, { texts });
    expect(originals(kept)).toEqual(['Devi Prasad', 'Kiran Bedi Rao']);
  });
});

describe('withAddedEntriesKept: the added entries never add a refusal of the final check', () => {
  it('drops an added entry the final check would find readable, and keeps the rest', () => {
    const text = 'Mohan Lal met Asha Devi; file 12345 67890 today.';
    const base = mapOf([['Mohan Lal', '[[PARTY_1]]']]);
    const full = mapOf([['Mohan Lal', '[[PARTY_1]]'], ['Asha Devi', '[[PARTY_2]]'], ['5 6789', '[[PARTY_3]]']]);
    const kept = withAddedEntriesKept(base, full, [text], { text });
    expect(originals(kept)).toEqual(['Mohan Lal', 'Asha Devi']);
    expect(mask(text, kept)).toBe('[[PARTY_1]] met [[PARTY_2]]; file 12345 67890 today.');
  });

  it('keeps the full map when the base map already refuses', () => {
    const text = 'file 12345 67890 and meet Asha Devi';
    const base = mapOf([['5 6789', '[[PARTY_1]]']]);
    const full = mapOf([['5 6789', '[[PARTY_1]]'], ['Asha Devi', '[[PARTY_2]]']]);
    expect(originals(withAddedEntriesKept(base, full, [text], { text }))).toEqual(['5 6789', 'Asha Devi']);
  });

  it('returns the full map itself when nothing is added', () => {
    const base = mapOf([['Mohan Lal', '[[PARTY_1]]']]);
    expect(withAddedEntriesKept(base, base, ['Mohan Lal'], { text: 'Mohan Lal' })).toBe(base);
  });
});
