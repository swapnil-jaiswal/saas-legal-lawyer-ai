import { describe, expect, it } from 'vitest';
import type { Party } from './matter';
import { buildMaskMapFromParties, findUnmasked, mask, unmask, visibleNameParts } from './masking';
import { buildMaskMapFromParties as oldBuildMaskMapFromParties } from '../test-support/masking.84da01af';

type MapParty = Pick<Party, 'id' | 'role' | 'order' | 'name' | 'aliases' | 'description' | 'signingFor' | 'signingAs' | 'hidden'>
  & { guard?: true };

const party = (signingFor: string, name = 'Ram Prasad', aliases: string[] = []): Party => ({
  id: 'd1', role: 'deponent', order: 1, name, aliases, description: '',
  signingAs: 'guardian', signingFor,
});

const signerWithRelativeAndHidden: MapParty[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Smt. Zorvan Quillfeather w/o Rovan Selk', aliases: [],
    description: '', signingAs: 'guardian', signingFor: 'Mira Thistleworth' },
  { id: 'h1', role: 'other_person', order: 2, name: 'Keshar Veyra', aliases: [], description: '', hidden: true },
  { id: 'g1', role: 'other_person', order: 3, name: 'Vidyapeeth Ram', aliases: [], description: '',
    hidden: true, guard: true },
];

const tokenOf = (map: ReturnType<typeof buildMaskMapFromParties>, original: string): string | undefined =>
  map.entries.find((entry) => entry.original === original)?.token;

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

  it('masks a relative named inside the signing name as well', () => {
    const map = buildMaskMapFromParties([party('Smt. Zorvan Quillfeather w/o Rovan Selk')]);
    const text = 'The minor Zorvan Quillfeather lives with Rovan Selk.';
    const masked = mask(text, map);
    expect(masked).not.toContain('Zorvan Quillfeather');
    expect(masked).not.toContain('Rovan Selk');
    expect(findUnmasked(masked, map)).toEqual([]);
    expect(unmask(masked, map)).toBe(text);
    expect(tokenOf(map, 'Zorvan Quillfeather')).toBe('[[PARTY_2]]');
    expect(tokenOf(map, 'Rovan Selk')).toBe('[[PARTY_3]]');
  });

  it('unmasks an old stored answer to the same words it held at 84da01af', () => {
    const oldMap = oldBuildMaskMapFromParties(signerWithRelativeAndHidden);
    expect(oldMap.entries.map((entry) => [entry.original, entry.token])).toEqual([
      ['Zorvan Quillfeather', '[[PARTY_1]]'],
      ['Rovan Selk', '[[PARTY_2]]'],
      ['Keshar Veyra', '[[PARTY_3]]'],
      ['Vidyapeeth Ram', '[[PARTY_4]]'],
    ]);
    const map = buildMaskMapFromParties(signerWithRelativeAndHidden);
    for (const entry of oldMap.entries) {
      const answer = `The words ${entry.token} stay in the text.`;
      expect(unmask(answer, oldMap)).toBe(`The words ${unmask(entry.token, oldMap)} stay in the text.`);
      expect(unmask(answer, map)).toBe(unmask(answer, oldMap));
    }
    expect(unmask('The address is [[PARTY_2]].', map)).toBe('The address is Rovan Selk.');
    expect(unmask('The address is [[PARTY_3]].', map)).toBe('The address is Keshar Veyra.');
    expect(unmask('The address is [[PARTY_4]].', map)).toBe('The address is Vidyapeeth Ram.');
    expect(map.entries.slice(0, oldMap.entries.length)).toEqual(oldMap.entries);
    expect(map.entries.length).toBeGreaterThan(oldMap.entries.length);
  });

  it('keeps every token of a paper without a signing name exactly as at 84da01af', () => {
    const parties: MapParty[] = [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Mirel Tandakar', aliases: ['Miru'], description: '' },
      { id: 'p2', role: 'respondent', order: 2, name: 'Smt. Zorvan Quillfeather w/o Rovan Selk',
        aliases: ['Z. Q.'], description: '' },
      { id: 'd1', role: 'deponent', order: 3, name: 'Ram Prasad', aliases: [], description: '',
        signingAs: 'guardian' },
      { id: 'h1', role: 'other_person', order: 4, name: 'Keshar Veyra', aliases: ['Keshar'], description: '',
        hidden: true },
      { id: 'g1', role: 'other_person', order: 5, name: 'Vidyapeeth Ram', aliases: [], description: '',
        hidden: true, guard: true },
    ];
    const map = buildMaskMapFromParties(parties);
    const oldMap = oldBuildMaskMapFromParties(parties);
    expect(map.entries).toEqual(oldMap.entries);
    expect(map.entries.map((entry) => entry.token).every(isToken)).toBe(true);
  });

  it('keeps the numbering of relatives when a hidden word is added after a signing name', () => {
    const base: MapParty[] = [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Smt. Mirel Tandakar w/o Rovan Selk', aliases: [],
        description: '', signingAs: 'guardian', signingFor: 'Mira Thistleworth' },
    ];
    const hiddenLater: MapParty[] = [
      ...base,
      { id: 'h1', role: 'other_person', order: 2, name: 'Keshar Veyra', aliases: [], description: '', hidden: true },
    ];
    const before = buildMaskMapFromParties(base);
    expect(tokenOf(before, 'Mirel Tandakar')).toBe('[[PARTY_1]]');
    expect(tokenOf(before, 'Rovan Selk')).toBe('[[PARTY_2]]');
    expect(tokenOf(before, 'Mira Thistleworth')).toBe('[[PARTY_3]]');
    const map = buildMaskMapFromParties(hiddenLater);
    const oldMap = oldBuildMaskMapFromParties(hiddenLater);
    expect(map.entries.slice(0, oldMap.entries.length)).toEqual(oldMap.entries);
    expect(tokenOf(map, 'Mirel Tandakar')).toBe('[[PARTY_1]]');
    expect(tokenOf(map, 'Rovan Selk')).toBe('[[PARTY_2]]');
    expect(tokenOf(map, 'Keshar Veyra')).toBe('[[PARTY_3]]');
    expect(tokenOf(map, 'Mira Thistleworth')).toBe('[[PARTY_4]]');
  });

  it('keeps the numbering of relatives when a party is added after a signing name', () => {
    const base: MapParty[] = [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Smt. Mirel Tandakar w/o Rovan Selk', aliases: [],
        description: '', signingAs: 'guardian', signingFor: 'Mira Thistleworth' },
    ];
    const partyLater: MapParty[] = [
      ...base,
      { id: 'p2', role: 'respondent', order: 2, name: 'Keshar Veyra', aliases: [], description: '' },
    ];
    const before = buildMaskMapFromParties(base);
    expect(tokenOf(before, 'Mirel Tandakar')).toBe('[[PARTY_1]]');
    expect(tokenOf(before, 'Rovan Selk')).toBe('[[PARTY_2]]');
    const map = buildMaskMapFromParties(partyLater);
    const oldMap = oldBuildMaskMapFromParties(partyLater);
    expect(map.entries.slice(0, oldMap.entries.length)).toEqual(oldMap.entries);
    expect(tokenOf(map, 'Mirel Tandakar')).toBe('[[PARTY_1]]');
    expect(tokenOf(map, 'Keshar Veyra')).toBe('[[PARTY_2]]');
    expect(tokenOf(map, 'Rovan Selk')).toBe('[[PARTY_3]]');
    expect(tokenOf(map, 'Mira Thistleworth')).toBe('[[PARTY_4]]');
  });
});
