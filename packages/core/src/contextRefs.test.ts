// A paragraph reference inside a section sent along as context reads as the number that prints, never as the stored
// mark; with no number it reads as "an earlier paragraph". Nothing else in the request changes.
import { describe, expect, it } from 'vitest';
import { resolveContextText } from './contextRefs';
import { buildSectionRequest } from './sections';
import { emptyMatter } from './matterOps';
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter';

const NOW = '2030-02-01T10:00:00Z';
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null });
const draft = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), ...over });
const req = (m: MatterBodyV1, sectionId: 'grounds' | 'facts', instruction: string | null = null) =>
  buildSectionRequest({ m, matterId: 'm1', sectionId, instruction, requestId: 'r1', passageText: () => null });

describe('a paragraph reference sent as context', () => {
  const facts = draft('facts', [
    para('f1', 'The first invented fact.'),
    para('f2', 'As in paragraph {{para:f1}}, the fee was paid.'),
    para('f3', 'See {{para:f2}} for the notice.'),
    para('f4', 'The paper is at {{para:gone}}.'),
  ]);

  it('reads as the printed number, or an earlier paragraph when there is none', () => {
    const r = req(matter({ sections: { facts } }), 'grounds');
    const texts = r.context[0]?.paragraphs.map((p) => p.text) ?? [];
    expect(texts).toEqual([
      'The first invented fact.',
      'As in paragraph 1, the fee was paid.',
      'See paragraph 2 for the notice.',
      'The paper is at an earlier paragraph.',
    ]);
    expect(JSON.stringify(r.context)).not.toContain('{{para:');
  });

  it('says the words in Hindi for a Hindi draft', () => {
    const hindi = draft('facts', [para('f1', 'पहला तथ्य।'), para('f2', 'जैसा कि {{para:f1}} में है।'),
      para('f3', 'देखें {{para:gone}}।')]);
    const r = req(matter({ draftLanguage: 'hi', sections: { facts: hindi } }), 'grounds');
    const texts = r.context[0]?.paragraphs.map((p) => p.text) ?? [];
    expect(texts).toEqual(['पहला तथ्य।', 'जैसा कि अनुच्छेद 1 में है।', 'देखें पिछला अनुच्छेद।']);
  });

  it('prints a plural list as the paper does, the word once, in both languages', () => {
    const labels = new Map([['a', '1'], ['b', '2']]);
    expect(resolveContextText('As stated in paragraphs {{para:a}} and {{para:b}}.', labels, 'en'))
      .toBe('As stated in paragraphs 1 and 2.');
    expect(resolveContextText('अनुच्छेदों {{para:a}} और {{para:b}} में।', labels, 'hi'))
      .toBe('अनुच्छेदों 1 और 2 में।');
    expect(resolveContextText('Paragraphs {{para:a}} and {{para:b}}', labels, 'en'))
      .toBe('Paragraphs 1 and 2');
    expect(resolveContextText('See paragraph {{para:a}}.', labels, 'en')).toBe('See paragraph 1.');
  });

  it('prints a range in a plural list with the word once', () => {
    const labels = new Map([['a', '1'], ['b', '2']]);
    expect(resolveContextText('See paragraphs {{para:a}} to {{para:b}}.', labels, 'en'))
      .toBe('See paragraphs 1 to 2.');
    expect(resolveContextText('See paragraphs {{para:a}}-{{para:b}}.', labels, 'en'))
      .toBe('See paragraphs 1-2.');
    expect(resolveContextText('अनुच्छेदों {{para:a}} से {{para:b}} तक।', labels, 'hi'))
      .toBe('अनुच्छेदों 1 से 2 तक।');
  });

  it('keeps the word on the later item when the first is unknown', () => {
    const labels = new Map([['b', '2']]);
    expect(resolveContextText('See paragraphs {{para:x}} and {{para:b}}.', labels, 'en'))
      .toBe('See an earlier paragraph and paragraph 2.');
  });

  it('reads the plural पैराग्राफ़ो with its nukta and final vowel', () => {
    const labels = new Map([['a', '1'], ['b', '2']]);
    expect(resolveContextText('पैराग्राफ़ो {{para:a}} और {{para:b}} में।', labels, 'hi'))
      .toBe('पैराग्राफ़ो 1 और 2 में।');
  });

  it('reads para and paras as the English paragraph word', () => {
    const labels = new Map([['a', '1'], ['b', '2']]);
    expect(resolveContextText('See paras {{para:a}} and {{para:b}}.', labels, 'en')).toBe('See paras 1 and 2.');
    expect(resolveContextText('See para {{para:a}}.', labels, 'en')).toBe('See para 1.');
  });

  it('reads the plural अनुच्छेदो with its final vowel', () => {
    const labels = new Map([['a', '1'], ['b', '2']]);
    expect(resolveContextText('अनुच्छेदो {{para:a}} और {{para:b}} में।', labels, 'hi'))
      .toBe('अनुच्छेदो 1 और 2 में।');
  });

  it('reads the plural पैराग्राफो with its final vowel (no nukta)', () => {
    const labels = new Map([['a', '1'], ['b', '2']]);
    expect(resolveContextText('पैराग्राफो {{para:a}} और {{para:b}} में।', labels, 'hi'))
      .toBe('पैराग्राफो 1 और 2 में।');
  });

  it('keeps the singular Hindi word written before the mark', () => {
    const labels = new Map([['a', '1']]);
    expect(resolveContextText('पैराग्राफ़ {{para:a}} में।', labels, 'hi')).toBe('पैराग्राफ़ 1 में।');
  });

  it('leaves the matter and the section being revised as they are', () => {
    const own = draft('grounds', [para('g1', 'A ground naming {{para:f1}} still.')]);
    const m = matter({ sections: { facts, grounds: own }, facts: [
      { id: 'c1', text: 'A fact at {{para:f1}}.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW },
    ] });
    const r = req(m, 'grounds', 'Make it shorter.');
    expect(r.context[0]?.paragraphs[1]?.text).toBe('As in paragraph 1, the fee was paid.');
    expect(r.matter.facts[0]?.text).toBe('A fact at {{para:f1}}.');
    if (r.task === 'revise_section') {
      expect(r.current.paragraphs[0]?.text).toBe('A ground naming {{para:f1}} still.');
    } else throw new Error('expected a revise request');
  });
});
