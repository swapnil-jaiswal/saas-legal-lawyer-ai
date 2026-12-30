// The printed label of one paragraph, read by the context, the paper and the checks alike: a blank paragraph takes no
// label, so the paragraph after it prints the number the paper prints, whatever the document type, the style or the
// draft language.
import { describe, expect, it } from 'vitest';
import { printedLabelOf, paragraphLabels } from './paragraphLabels';
import { buildSectionRequest } from './sections';
import { emptyMatter } from './matterOps';
import { DEFAULT_TEMPLATE, type CourtTemplate } from './template';
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter';

const AT = '2099-01-01T00:00:00.000Z';
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' });
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
});
const matter = (sections: Partial<Record<SectionId, SectionDraft>>, over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
  ({ ...emptyMatter(), ...over, sections });

const ROMAN: Partial<CourtTemplate['numbering']> = {
  ...DEFAULT_TEMPLATE.numbering, grounds: { group: 'grounds', style: 'lower_roman' },
};
interface Case { name: string; document: DocumentId; section: SectionId; numbering: Partial<CourtTemplate['numbering']>;
  labels: readonly [string, string] }
const CASES: readonly Case[] = [
  { name: 'petition facts (arabic)', document: 'petition', section: 'facts', numbering: DEFAULT_TEMPLATE.numbering,
    labels: ['1', '2'] },
  { name: 'petition grounds (lettered)', document: 'petition', section: 'grounds', numbering: DEFAULT_TEMPLATE.numbering,
    labels: ['A', 'B'] },
  { name: 'petition grounds (roman)', document: 'petition', section: 'grounds', numbering: ROMAN,
    labels: ['i', 'ii'] },
  { name: 'injunction application', document: 'injunction_application', section: 'brief_facts',
    numbering: DEFAULT_TEMPLATE.numbering, labels: ['1', '2'] },
  { name: 'evidence affidavit', document: 'evidence_affidavit', section: 'statement_of_facts',
    numbering: DEFAULT_TEMPLATE.numbering, labels: ['1', '2'] },
  { name: 'notice', document: 'notice_tpa_106', section: 'notice_body', numbering: DEFAULT_TEMPLATE.numbering,
    labels: ['1', '2'] },
];
const BLANK = '   ';
const WHERE = ['start', 'middle', 'end'] as const;
const paragraphsWithBlank = (where: (typeof WHERE)[number]): Paragraph[] => {
  const blank = para('blank', BLANK);
  const a = para('a', 'Invented first paragraph.');
  const b = para('b', 'Invented second paragraph.');
  return where === 'start' ? [blank, a, b] : where === 'middle' ? [a, blank, b] : [a, b, blank];
};

describe('the printed label of one paragraph', () => {
  const rows = CASES.flatMap((one) => WHERE.map((where) => ({ ...one, where })));
  it.each(rows)('$name, blank at $where: the blank takes no label and the others keep their printed numbers', (one) => {
    const m = matter({ [one.section]: sec(one.section, paragraphsWithBlank(one.where)) });
    expect(printedLabelOf(m, one.document, one.numbering, 'blank')).toBeNull();
    expect(printedLabelOf(m, one.document, one.numbering, 'a')).toBe(one.labels[0]);
    expect(printedLabelOf(m, one.document, one.numbering, 'b')).toBe(one.labels[1]);
    expect(paragraphLabels(m, one.document, one.numbering).get('blank')).toBeUndefined();
  });

  it('gives the same label to the context a request sends, in English and in Hindi', () => {
    for (const draftLanguage of ['en', 'hi'] as const) {
      const facts = sec('facts', [para('blank', BLANK), para('f1', 'The first invented fact.'),
        para('f2', draftLanguage === 'hi' ? 'जैसा कि {{para:f1}} में है।' : 'As in paragraph {{para:f1}}, the fee was paid.')]);
      const m = matter({ facts }, { draftLanguage });
      const labels = paragraphLabels(m, 'petition', DEFAULT_TEMPLATE.numbering);
      expect(labels.get('f1')).toBe('1');
      expect(printedLabelOf(m, 'petition', DEFAULT_TEMPLATE.numbering, 'f1')).toBe(labels.get('f1'));
      const request = buildSectionRequest({ m, matterId: 'm1', sectionId: 'grounds', instruction: null, requestId: 'r1',
        passageText: () => null });
      expect(request.context[0]?.paragraphs[2]?.text).toBe(draftLanguage === 'hi'
        ? 'जैसा कि अनुच्छेद 1 में है।' : 'As in paragraph 1, the fee was paid.');
    }
  });
});
