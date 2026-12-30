// The sample mark in the Word file: large and grey in every section's header (first pages included) and as the first
// line of the body; an ordinary draft has neither. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import { withSampleHeader, SAMPLE_HEADER_EN, SAMPLE_HEADER_HI } from '@arzi/core/sampleCase';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument } from '@arzi/core/document';

const block = { heading: null, lines: ['Mirel Tandakar'], align: 'left' as const };
const cols = [
  { key: 'serial' as const, label: 'No', widthPct: 10, align: 'center' as const },
  { key: 'description' as const, label: 'What', widthPct: 45.5, align: 'left' as const },
  { key: 'date' as const, label: 'When', widthPct: 14.5, align: 'left' as const },
  { key: 'annexure' as const, label: 'Mark', widthPct: 15, align: 'center' as const },
  { key: 'page' as const, label: 'Leaf', widthPct: 15, align: 'right' as const },
];
function template(over: Partial<CourtTemplateV1> = {}): CourtTemplateV1 {
  return {
    kind: 'court-template', version: 1, id: 'test-made-up', name: 'Made-up test format', revision: 7,
    paper: { options: [{ size: 'A4', widthMm: 203, heightMm: 289 }], defaultSize: 'A4' },
    margins: { topMm: 31, bottomMm: 22, leftMm: 37.5, rightMm: 19, headerMm: 11, footerMm: 9 },
    body: { fontFamily: 'Quillface Serif', fontSizePt: 11.5, lineSpacingMultiple: 1.5, spaceAfterPt: 6, firstLineIndentMm: 12, alignment: 'justify' },
    headings: { fontSizePt: 14, align: 'center' },
    emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] },
    header: { lines: ['Made-up Court', 'Zentapur Bench'], align: 'center' },
    footer: null,
    pageNumbers: { show: true, place: 'header_center', startAt: 1, numberIndexPages: false },
    index: { title: 'Contents', columns: cols, pageSource: 'field' },
    listOfDates: { title: 'Dates', columns: cols },
    annexures: { labelPattern: 'Exhibit {n}', style: 'upper-alpha', placement: 'top_right', separatePage: true },
    numbering: {}, sectionTitles: {},
    causeTitle: { courtLines: ['Made-up Court'], caseNumberLine: '{{case_number}}', versus: 'v.', petitionerLabel: 'Asker',
      respondentLabel: 'Answerer', proformaLabel: 'Proforma', align: 'center' },
    parts: { memoOfParties: block, earlierProceedings: block, alternativeRemedy: block, advocateBlock: block, verification: block, stayTitle: block },
    components: { index: true, memoOfParties: true, listOfDates: true },
    provenance: {},
    ...over,
  };
}

const doc = (): CaseDocument => ({
  kind: 'case-document', version: 1, document: 'petition', title: 'Sample draft', templateId: 'test-made-up', templateRevision: 7,
  paperSize: 'A4', builtAt: '2031-03-01T10:00:00Z', warnings: [], bookmarks: ['sec_facts'],
  sections: [
    { id: 's1', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [
      { kind: 'heading', id: 'h1', label: null, runs: [{ text: 'FACTS', use: 'heading', bold: true, italic: false }],
        align: 'center', keepWithNext: true, bookmark: 'sec_facts' },
      { kind: 'paragraph', id: 'p1', label: '1.', runs: [{ text: 'An invented fact.', use: null, bold: false, italic: false }],
        align: 'justify', keepWithNext: false, bookmark: null },
    ] },
    { id: 's2', sectionId: null, part: 'index', startOnNewPage: true, blocks: [
      { kind: 'table', id: 't1', bookmark: null, columns: cols.map(({ label, widthPct, align }) => ({ label, widthPct, align })),
        rows: [{ header: true, cells: cols.map((c) => ({ value: { text: c.label }, bold: true })) }] },
    ] },
  ],
});

const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0);
  return d;
};
const els = (n: Document | Element, tag: string): Element[] => Array.from(n.getElementsByTagName(tag));
const part = (p: ReadonlyMap<string, string>, name: string): Document => {
  const x = p.get(name);
  expect(x, name).toBeTypeOf('string');
  return parse(x as string);
};

describe('the sample mark in the Word file', () => {
  it('prints the sample line large and grey in every section header, over the ordinary header lines', () => {
    const parts = buildDocxParts(doc(), withSampleHeader(template(), 'en'));
    // The index pages' own header and the body's own header both exist for this paper.
    for (const name of ['word/header1.xml', 'word/header2.xml']) {
      const header = part(parts, name);
      const paragraphs = els(header, 'w:p');
      // The sample mark is the first line of the header, above the template's own lines.
      const first = paragraphs[0]!;
      expect(first.textContent, name).toContain(SAMPLE_HEADER_EN);
      const firstRun = els(first, 'w:r')[0]!;
      expect(els(firstRun, 'w:color')[0]?.getAttribute('w:val'), name).toBe('808080');
      const size = Number(els(firstRun, 'w:sz')[0]?.getAttribute('w:val'));
      expect(size, name).toBeGreaterThan(29);
      // The template's own header lines follow it in the ordinary colour and size.
      const normal = paragraphs[1]!;
      expect(normal.textContent, name).toBe('Made-up Court');
      const normalRun = els(normal, 'w:r')[0]!;
      expect(els(normalRun, 'w:color'), name).toHaveLength(0);
      expect(els(normalRun, 'w:sz'), name).toHaveLength(0);
    }
  });

  it('prints the sample line as the first line of the body too, large and grey', () => {
    const parts = buildDocxParts(doc(), withSampleHeader(template(), 'en'));
    const body = els(part(parts, 'word/document.xml'), 'w:body')[0]!;
    const first = Array.from(body.children).find((child) => child.tagName === 'w:p')!;
    expect(first.textContent).toBe(SAMPLE_HEADER_EN);
    const run = els(first, 'w:r')[0]!;
    expect(els(run, 'w:color')[0]?.getAttribute('w:val')).toBe('808080');
    expect(Number(els(run, 'w:sz')[0]?.getAttribute('w:val'))).toBeGreaterThan(29);
  });

  it('prints the Hindi sample mark for a Hindi sample', () => {
    const parts = buildDocxParts(doc(), withSampleHeader(template(), 'hi'));
    const header = part(parts, 'word/header1.xml');
    expect(els(header, 'w:p')[0]!.textContent).toBe(SAMPLE_HEADER_HI);
    const body = els(part(parts, 'word/document.xml'), 'w:body')[0]!;
    expect(Array.from(body.children).find((child) => child.tagName === 'w:p')!.textContent).toBe(SAMPLE_HEADER_HI);
  });

  it('gives every section a header reference that holds the sample mark, first pages included', () => {
    const parts = buildDocxParts(doc(), withSampleHeader(template(), 'en'));
    const documentXml = part(parts, 'word/document.xml');
    const rels = part(parts, 'word/_rels/document.xml.rels');
    const targets = new Map(els(rels, 'Relationship').map((rel) => [rel.getAttribute('Id'), rel.getAttribute('Target')]));
    const sections = els(documentXml, 'w:sectPr');
    expect(sections.length).toBeGreaterThan(1);
    for (const section of sections) {
      const reference = els(section, 'w:headerReference').find((ref) => ref.getAttribute('w:type') === 'default');
      expect(reference, 'default header reference').toBeDefined();
      const target = targets.get(reference!.getAttribute('r:id') ?? '');
      expect(target, 'header target').toBeTypeOf('string');
      const header = part(parts, `word/${target}`);
      expect(els(header, 'w:p')[0]!.textContent).toContain(SAMPLE_HEADER_EN);
    }
    // No first-page header switch exists, so the default header is printed on each section's first page as well.
    expect(els(documentXml, 'w:titlePg')).toHaveLength(0);
  });

  it('never marks an ordinary draft: its header and first line are the template\'s own', () => {
    const parts = buildDocxParts(doc(), template());
    for (const [, text] of parts) expect(text).not.toContain(SAMPLE_HEADER_EN);
    const header = part(parts, 'word/header1.xml');
    expect(els(header, 'w:p')[0]!.textContent).toBe('Made-up Court');
    const body = els(part(parts, 'word/document.xml'), 'w:body')[0]!;
    expect(Array.from(body.children).find((child) => child.tagName === 'w:p')!.textContent).toBe('FACTS');
  });
});
