// A title that is also a name before a comma keeps its title, and a head held by another party is no carry: both stay
// old names. Invented names only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Paragraph, Party, SectionDraft } from '@arzi/core/matter';
import { PARTY_NAME_REASON } from '@arzi/core/staleReasons';
import { saysAny, withPartyMarkEnded, wrongNames } from './partyNames';

const AT = '2030-01-15T12:00:00Z';
const party = (id: string, name: string): Party =>
  ({ id, role: 'petitioner', order: 1, name, aliases: [], description: '' });
const para = (text: string): Paragraph => ({ id: 'p', text, factIds: [], basis: null });
const section = (text: string): SectionDraft => ({
  sectionId: 'facts', status: 'stale', staleBecause: PARTY_NAME_REASON, currentRev: 1,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [para(text)], instruction: null, model: null, promptVersion: null }],
});
const matter = (parties: Party[], text: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [], interview: [],
  sections: { facts: section(text) }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});

describe('a title that is also a name, before a comma', () => {
  it.each([
    ['Kumari Devi, Zorland', 'Mirel Tand', 'Kumari Devi came.'],
    ['Justice Quill, Zorland', 'Mirel Tand', 'Justice Quill came.'],
    ['कुमारी देवी, ज़ोरलैंड', 'मीरेल तंद', 'कुमारी देवी आई।'],
  ])('keeps the title of %s', (old, now, text) => {
    expect(saysAny([para(text)], wrongNames([party('a', old)], [party('a', now)]))).toBe(true);
  });

  it('does not name the head alone when the title is kept', () => {
    const wrong = wrongNames([party('a', 'Kumari Devi, Zorland')], [party('a', 'Mirel Tand')]);
    expect(saysAny([para('Devi came.')], wrong)).toBe(false);
  });

  it('still reads the title past when two words remain before the comma', () => {
    expect(wrongNames([party('a', 'Kumari Mirel Tand, Zorland')], [party('a', 'Mirel Tand')])).toEqual([]);
  });
});

describe('a head held by another party', () => {
  const before = [party('a', 'District Magistrate, Zorland'), party('b', 'Mirel Tand')];
  const now = [party('a', 'Zorvan Quill'), party('b', 'District Magistrate')];

  it('keeps an old full name that no party holds any more', () => {
    expect(saysAny([para('The District Magistrate, Zorland came.')], wrongNames(before, now))).toBe(true);
  });

  it('does not end a party mark for it', () => {
    const m = matter(now, 'The District Magistrate, Zorland came.');
    expect(withPartyMarkEnded(m, 'facts', before).sections.facts!.staleBecause).toBe(PARTY_NAME_REASON);
  });

  it('still carries a name whose own party keeps the same head', () => {
    const single = [party('a', 'District Magistrate, Zorland')];
    expect(wrongNames(single, [party('a', 'District Magistrate')])).toEqual([]);
    const kept = matter([party('a', 'District Magistrate')], 'The District Magistrate, Zorland came.');
    expect(withPartyMarkEnded(kept, 'facts', single).sections.facts!.staleBecause).toBeNull();
  });
});
