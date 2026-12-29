// A paragraph reference inside a section sent along as context reads as the number that prints, never as the stored
// mark; with no number it reads as "an earlier paragraph". Nothing else in the request changes.
import { describe, expect, it } from 'vitest';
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
