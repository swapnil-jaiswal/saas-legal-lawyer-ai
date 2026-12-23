// A spelling the final check reads must be hidden by the mask as well: the regex flags "iu" fold the final sigma
// with the plain sigma and the long s with the plain s, so the mask reads those spellings too and replaces them.
// The unmasked reply puts back the registered spelling exactly as it was typed in the register.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmask } from '@arzi/core/masking';
import type { Party } from '@arzi/core/matter';
import type { MaskMap } from '@arzi/core/masking';
import { withRequestHidden } from './docAnswerNames';

const requestWith = (text: string): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', matter: {}, context: [],
  authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p-1', text, factIds: [], basis: null }] },
  instruction: 'Repeat the point plainly.',
});

const partyNamed = (name: string): Party =>
  ({ id: 'p-1', role: 'respondent', order: 1, name, aliases: [], description: '' });

const throughOutgoing = (entry: string, text: string):
  { maskedText: string; readable: string[]; restored: string; map: MaskMap } => {
  const request = requestWith(text);
  const map = withRequestHidden(buildMaskMapFromParties([partyNamed(entry)]), null, emptyMatter(), request);
  const masked = maskDeep(request, map);
  const maskedText = (masked as { current: { paragraphs: { text: string }[] } }).current.paragraphs[0]!.text;
  return { maskedText, readable: findUnmasked(JSON.stringify(masked), map), restored: unmask(maskedText, map), map };
};

describe('a name the final check reads in another spelling is hidden by the mask', () => {
  const cases: [id: string, entry: string, text: string, masked: string, restored: string][] = [
    ['21', 'νικος', 'ΝΙΚΟΣ νικοσ νικος', '[[PARTY_1]] [[PARTY_1]] [[PARTY_1]]', 'νικος νικος νικος'],
    ['22', 'Smith', 'met ſmith today', 'met [[PARTY_1]] today', 'met Smith today'],
    ['24', 'Σας', 'σασ and Σας', '[[PARTY_1]] and [[PARTY_1]]', 'Σας and Σας'],
  ];

  it.each(cases)('hides every spelling of case %s through the outgoing request', (_id, _entry, text, masked, restored) => {
    const result = throughOutgoing(_entry, text);
    expect(result.maskedText).toBe(masked);
    expect(result.readable).toEqual([]);
    expect(result.restored).toBe(restored);
  });

  const pairs: [entry: string, typed: string][] = [
    ['νικος', 'νικοσ'], ['νικοσ', 'νικος'],
    ['ΝΙΚΟΣ', 'νικοσ'], ['νικοσ', 'ΝΙΚΟΣ'],
    ['Νικος', 'ΝΙΚΟΣ'], ['νΙΚΟΣ', 'Νικος'],
    ['Σας', 'σασ'], ['σασ', 'Σας'],
    ['ΣΑΣ', 'σασ'], ['σασ', 'ΣΑΣ'],
    ['Smith', 'ſmith'], ['ſmith', 'Smith'],
    ['SMITH', 'ſmith'], ['ſmith', 'SMITH'],
    ['sMiTh', 'ſMiTh'], ['ſMiTh', 'sMiTh'],
    ['ſmith', 'ſMITH'], ['ſMITH', 'ſmith'],
  ];

  it.each(pairs)('hides the entry %s when the text spells it %s', (entry, typed) => {
    const text = `The paper names ${typed} here.`;
    const result = throughOutgoing(entry, text);
    expect(result.readable).toEqual([]);
    expect(result.maskedText).toMatch(/^The paper names \[\[PARTY_\d+\]\] here\.$/u);
    expect(unmask(result.maskedText, result.map)).toBe(`The paper names ${entry} here.`);
  });
});
