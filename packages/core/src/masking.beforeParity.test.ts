// A paper without the case register's guard entries must mask, unmask and refuse exactly as masking.ts did at
// 1c58e15f: same masked text, same tokens, same places refused. Compared with a copy of that module kept in
// test-support on 3,000 seeded texts in both scripts. Invented names only.
import { describe, expect, it } from 'vitest';
import type { Party } from './matter';
import { addGuardEntries } from './hiddenWords';
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking';
import { buildMaskMapFromParties as oldBuildMaskMapFromParties, findUnmasked as oldFindUnmasked,
  mask as oldMask, unmask as oldUnmask } from '../test-support/masking.before';

const party = (id: string, order: number, name: string, hidden = false): Party =>
  ({ id, role: hidden ? 'other_person' : 'petitioner', order, name, aliases: [], description: '',
    ...(hidden ? { hidden: true } : {}) }) as Party;

const EN_VISIBLE = ['Mirel Tandakar', 'Zorvan Quillfeather', 'Tavrin Zentapur', 'Kesar Veyra'];
const EN_HIDDEN = ['Sarkar', 'Ram', 'Keshar Veyra', 'Kamal Sarkar', 'KAMAL SARKAR', 'Kamal  Sarkar', 'लाल'];
const HI_VISIBLE = ['मिरेल टंडाकर', 'ज़ोरवन कुमार वर्मा', 'तवरीन ज़ेंटापुर'];
const HI_HIDDEN = ['सागर', 'जान', 'राम', 'कमल सरकार', 'कमल। सरकार', 'लाल'];

const EN_PIECES = ['Sarkar', 'Sarkarji', 'Sarkar\u0928\u0947', 'Ram', 'Ramji', 'Ramesh', 'Tandakar', 'Mirel Tandakar',
  'Mirel. Tandakar', 'MirelTandakar.pdf', `mirel.tandakar${String.fromCharCode(64)}example.com`, 'KAMAL SARKAR', 'Kamal Sarkar', 'Kamal  Sarkar',
  'Keshar Veyra', 'Keshar Veyra-ji', 'the', 'accused', 'said', 'met', 'notice', 'court', '1234', '2033', 'Sarkar2'];
const HI_PIECES = ['सागर', 'सागरने', 'सागरजी', 'सागरकी', 'जान', 'जानकी', 'जानने', 'राम', 'रामसा', 'मिरेल टंडाकर',
  'ज़ोरवन कुमार वर्मा', 'कमल सरकार', 'कमल। सरकार', 'कहा', 'गया', 'नोटिस', 'न्यायालय', 'आया', 'और', '।', '२०३३'];
const SEPARATORS = [' ', ', ', '. ', '\n', '  ', ' - ', '; ', '। '];

const rng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const textOf = (r: () => number, pieces: readonly string[]): string => {
  const count = 4 + Math.floor(r() * 12);
  let text = r() < 0.3 ? '' : (SEPARATORS[Math.floor(r() * SEPARATORS.length)] as string);
  for (let i = 0; i < count; i += 1) {
    text += `${pieces[Math.floor(r() * pieces.length)] as string}${SEPARATORS[Math.floor(r() * SEPARATORS.length)] as string}`;
  }
  return text;
};

describe('masking.ts at 1c58e15f: a paper without guard entries is unchanged', () => {
  it('masks, unmasks and refuses 3,000 seeded texts in both scripts exactly as the old module', () => {
    for (let seed = 1; seed <= 3000; seed += 1) {
      const r = rng(seed * 7919);
      const visibleCount = 1 + Math.floor(r() * 3);
      const hiddenCount = Math.floor(r() * 4);
      const parties: Party[] = [];
      for (let i = 0; i < visibleCount; i += 1) parties.push(party(`p${String(i)}`, i + 1, EN_VISIBLE[Math.floor(r() * EN_VISIBLE.length)] as string));
      for (let i = 0; i < hiddenCount; i += 1) parties.push(party(`h${String(i)}`, visibleCount + i + 1, EN_HIDDEN[Math.floor(r() * EN_HIDDEN.length)] as string, true));
      const map = buildMaskMapFromParties(parties);
      const oldMap = oldBuildMaskMapFromParties(parties);
      for (const pieces of [EN_PIECES, HI_PIECES]) {
        const text = textOf(r, pieces);
        const masked = mask(text, map);
        const oldMasked = oldMask(text, oldMap);
        expect(masked, `seed ${String(seed)}: ${text}`).toBe(oldMasked);
        expect(unmask(masked, map), `unmask seed ${String(seed)}`).toBe(oldUnmask(oldMasked, oldMap));
        expect(findUnmasked(masked, map), `refused seed ${String(seed)}`).toEqual(oldFindUnmasked(oldMasked, oldMap));
      }
      // A Devanagari register too.
      const hindi: Party[] = [party('hp', 1, HI_VISIBLE[Math.floor(r() * HI_VISIBLE.length)] as string)];
      for (let i = 0; i < hiddenCount; i += 1) hindi.push(party(`hh${String(i)}`, i + 2, HI_HIDDEN[Math.floor(r() * HI_HIDDEN.length)] as string, true));
      const hiMap = buildMaskMapFromParties(hindi);
      const oldHiMap = oldBuildMaskMapFromParties(hindi);
      for (const pieces of [HI_PIECES, EN_PIECES]) {
        const text = textOf(r, pieces);
        const masked = mask(text, hiMap);
        const oldMasked = oldMask(text, oldHiMap);
        expect(masked, `hindi seed ${String(seed)}: ${text}`).toBe(oldMasked);
        expect(unmask(masked, hiMap), `hindi unmask seed ${String(seed)}`).toBe(oldUnmask(oldMasked, oldHiMap));
        expect(findUnmasked(masked, hiMap), `hindi refused seed ${String(seed)}`).toEqual(oldFindUnmasked(oldMasked, oldHiMap));
      }
    }
  }, 60_000);

  it('keeps an old hidden word readable inside a longer word as 1c58e15f did', () => {
    const hindi = buildMaskMapFromParties([party('p1', 1, 'मिरेल टंडाकर'), party('h1', 2, 'सागर', true)]);
    expect(mask('सागरने कहा', hindi)).toBe('सागरने कहा');
    expect(findUnmasked('सागरने कहा', hindi)).toEqual(oldFindUnmasked('सागरने कहा', oldBuildMaskMapFromParties([
      party('p1', 1, 'मिरेल टंडाकर'), party('h1', 2, 'सागर', true)])));
    expect(mask('सागर ने कहा', hindi)).toBe('[[PARTY_2]] ने कहा');
    const roman = buildMaskMapFromParties([party('p1', 1, 'Mirel Tandakar'), party('h1', 2, 'Ram', true)]);
    expect(mask('Ramji came', roman)).toBe('Ramji came');
    const dev = buildMaskMapFromParties([party('p1', 1, 'Mirel Tandakar'), party('h1', 2, 'जान', true)]);
    expect(mask('जानकी आई।', dev)).toBe('जानकी आई।');
    expect(mask('जान आई।', dev)).toBe('[[PARTY_2]] आई।');
  });

  it('still applies the joined ending and the separate tokens where the map holds a guard entry', () => {
    const guarded = addGuardEntries({ parties: [party('p1', 1, 'Mirel Tandakar')] }, ['सागर']);
    const map = buildMaskMapFromParties(guarded.parties);
    expect(mask('सागरने कहा', map)).toBe('[[PARTY_2]]ने कहा');
    expect(unmask('[[PARTY_2]]ने कहा', map)).toBe('सागरने कहा');
    const two = addGuardEntries({ parties: [] as Party[] }, ['KAMAL SARKAR', 'Kamal Sarkar']);
    const twoMap = buildMaskMapFromParties(two.parties);
    const text = 'KAMAL SARKAR met Kamal Sarkar.';
    expect(mask(text, twoMap)).toBe('[[PARTY_1]] met [[PARTY_2]].');
    expect(unmask(mask(text, twoMap), twoMap)).toBe(text);
  });
});
