// Typed entries: one more spelling of a number that another entry of the map hides. They choose the token of a place
// that is hidden already and do nothing else. Invented numbers only, put together from pieces.
import { describe, expect, it } from 'vitest';
import { findUnmasked, hiddenPlaces, mask, maskDeep, previewMask, unmask } from './masking';
import type { MaskEntry, MaskMap } from './masking';

const NUMBER = ['98123', '45670'].join('');
const SPACED = ['98123', '45670'].join('  ');
const BRACKETS = `(91) ${['98123', '45670'].join(' ')}`;
const plain: MaskEntry = { original: NUMBER, token: '[[PARTY_1]]', hidden: true };
const typedOf = (original: string, n: number): MaskEntry => ({ original, token: `[[PARTY_${String(n)}]]`, hidden: true, typed: true });
const mapOf = (...entries: MaskEntry[]): MaskMap => ({ entries });

describe('typed entries of a mask map', () => {
  const text = `Account ${NUMBER}. See ${SPACED} and (${BRACKETS}).`;

  it('bring every spelling back as it stands in the text', () => {
    const map = mapOf(plain, typedOf(SPACED, 2), typedOf(BRACKETS, 3));
    const masked = mask(text, map);
    expect(masked).toBe('Account [[PARTY_1]]. See [[PARTY_2]] and ([[PARTY_3]]).');
    expect(unmask(masked, map)).toBe(text);
  });

  it('never move a hidden place', () => {
    const with_ = mapOf(plain, typedOf(SPACED, 2), typedOf(BRACKETS, 3), typedOf('See', 4));
    const placesOf = (map: MaskMap): number[][] => (hiddenPlaces([text], map)[0] ?? []).map(({ start, end }) => [start, end]);
    expect(placesOf(with_)).toEqual(placesOf(mapOf(plain)));
    expect(placesOf(with_).map(([start, end]) => text.slice(start, end))).toEqual([NUMBER, SPACED, BRACKETS]);
  });

  it('hide nothing alone, and a readable number is still refused beside them', () => {
    expect(mask(text, mapOf(typedOf(NUMBER, 2)))).toBe(text);
    const map = mapOf(plain, typedOf(SPACED, 2));
    expect(findUnmasked(text, map)).toEqual([NUMBER]);
    expect(findUnmasked(`See ${SPACED}.`, map)).toEqual([NUMBER]);
    expect(findUnmasked(mask(text, map), map)).toEqual([]);
  });

  it('add no name to the final check and no warning to the preview', () => {
    const landline = ['1123', '456789'].join('');
    const map = mapOf(plain, typedOf(`0${landline}`, 2));
    const other = `Reference ${landline.slice(2)} was read.`;
    expect(findUnmasked(other, map)).toEqual([]);
    expect(previewMask(other, map)).toEqual(previewMask(other, mapOf(plain)));
  });

  it('give the places of several texts in order, and none for a map that hides nothing', () => {
    const map = mapOf(plain);
    expect(hiddenPlaces(['', `a ${NUMBER} b ${NUMBER}`], map).map((places) => places.length)).toEqual([0, 2]);
    expect(hiddenPlaces([text], mapOf())).toEqual([[]]);
    expect(maskDeep({ text }, mapOf(typedOf(NUMBER, 2)))).toEqual({ text });
  });
});
