import { describe, expect, it } from 'vitest';
import type { Party } from './matter';
import { buildMaskMapFromParties, findUnmasked, mask, unmask, visibleNameParts } from './masking';
import { buildMaskMapFromParties as oldBuildMaskMapFromParties } from '../test-support/masking.before';

const party = (signingFor: string): Party => ({
  id: 'd1', role: 'deponent', order: 1, name: 'Ram Prasad', aliases: [], description: '',
  signingAs: 'guardian', signingFor,
});

const isToken = (value: string): boolean => /^\[\[PARTY_\d+\]\]$/.test(value);

describe('Signing name follows the party name', () => {
  it.each(['Zorvan Quillfeather', 'झोरवन क्विलपंख'])('masks %s and restores it', (name) => {
    const map = buildMaskMapFromParties([party(name)]);
    const text = `The minor ${name} lives at the address.`;
    const masked = mask(text, map);
    expect(masked).not.toContain(name);
    expect(findUnmasked(masked, map)).toEqual([]);
    const token = masked.match(/\[\[PARTY_\d+\]\]/)?.[0] ?? '';
    expect(token).not.toBe('');
    expect(token).not.toBe('[[PARTY_1]]');
    expect(unmask(token, map)).toBe(name);
  });

  it('offers the signing name and its words to the visible-parts check', () => {
    const name = 'Zorvan Quillfeather';
    const map = buildMaskMapFromParties([party(name)]);
    const masked = mask(`The minor ${name} lives at the address.`, map);
    expect(visibleNameParts(masked, [party(name)])).toEqual([]);
    expect(visibleNameParts('The minor Quillfeather lives at the address.',
      [{ id: 'd1', name: 'Ram Prasad', aliases: [], signingFor: name }]))
      .toEqual([{ partyId: 'd1', word: 'Quillfeather' }]);
  });

  it('unmasks an old stored answer to the same words as before', () => {
    const name = 'Zorvan Quillfeather';
    const p = party(name);
    const oldMap = oldBuildMaskMapFromParties([p]);
    let oldNext = 0;
    for (const entry of oldMap.entries) {
      const match = /^\[\[PARTY_(\d+)\]\]$/.exec(entry.token);
      if (match !== null) oldNext = Math.max(oldNext, Number(match[1]));
    }
    const oldToken = `[[PARTY_${String(oldNext + 1)}]]`;
    expect(oldToken).toBe('[[PARTY_2]]');
    const oldAnswer = `The minor ${oldToken} lives at the address.`;
    const map = buildMaskMapFromParties([p]);
    expect(unmask(oldAnswer, map)).toBe(`The minor ${name} lives at the address.`);
  });

  it('keeps every token of a paper without a signing name exactly as at 84da01af', () => {
    const parties: Party[] = [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Mirel Tandakar', aliases: ['Miru'], description: '' },
      { id: 'p2', role: 'respondent', order: 2, name: 'Smt. Zorvan Quillfeather w/o Rovan Selk', aliases: ['Z. Q.'], description: '' },
      { id: 'd1', role: 'deponent', order: 3, name: 'Ram Prasad', aliases: [], description: '', signingAs: 'guardian' },
      { id: 'h1', role: 'other_person', order: 4, name: 'Keshar Veyra', aliases: ['Keshar'], description: '', hidden: true },
    ];
    const map = buildMaskMapFromParties(parties);
    const oldMap = oldBuildMaskMapFromParties(parties);
    expect(map.entries).toEqual(oldMap.entries);
    expect(map.entries.map((entry) => entry.token).every(isToken)).toBe(true);
  });
});
