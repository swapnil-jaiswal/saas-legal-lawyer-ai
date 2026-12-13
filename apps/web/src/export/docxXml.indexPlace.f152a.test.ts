// F152A: the index part is found wherever it stands in the file, not only as the first section. Where the paper prints
// a title above the index, the pages before it keep the body's own footer and the number the file starts at, the index
// pages print the template's lines without a number, and the pages after the index carry on from where the file's
// numbering had reached. Invented names, numbers and lines only.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocBlock, DocCell } from '@arzi/core/document';

const template = (over: Partial<CourtTemplateV1> = {}): CourtTemplateV1 => ({
  kind: 'court-template', version: 1, id: 'made-up-index-place', name: 'Made-up index format', revision: 1,
  paper: { options: [{ size: 'A4', widthMm: 210, heightMm: 297 }], defaultSize: 'A4' },
  margins: { topMm: 25, bottomMm: 25, leftMm: 30, rightMm: 20, headerMm: 12, footerMm: 12 },
  body: { fontFamily: 'Made-up Serif', fontSizePt: 12, lineSpacingMultiple: 1.5, spaceAfterPt: 4, firstLineIndentMm: 10, alignment: 'justify' },
  headings: { fontSizePt: 14, align: 'center' },
  emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] },
  header: null, footer: { lines: ['Invented footer line'], align: 'center' },
  pageNumbers: { show: true, place: 'footer_center', startAt: 3, numberIndexPages: false },
  index: { title: 'Contents', columns: [{ key: 'serial', label: 'No', widthPct: 20, align: 'center' }], pageSource: 'field' },
  listOfDates: { title: 'Dates', columns: [{ key: 'serial', label: 'No', widthPct: 20, align: 'center' }] },
  annexures: { labelPattern: 'Exhibit {n}', style: 'upper-alpha', placement: 'top_right', separatePage: true },
  numbering: {}, sectionTitles: {},
  causeTitle: { courtLines: ['Made-up Court'], caseNumberLine: 'Matter 1 of 2031', versus: 'v.', petitionerLabel: 'Asker',
    respondentLabel: 'Answerer', proformaLabel: 'Proforma', align: 'center' },
  parts: {
    memoOfParties: { heading: null, lines: ['Ondra Vellwick'], align: 'left' },
    earlierProceedings: { heading: null, lines: ['Ondra Vellwick'], align: 'left' },
    alternativeRemedy: { heading: null, lines: ['Ondra Vellwick'], align: 'left' },
    advocateBlock: { heading: null, lines: ['Ondra Vellwick'], align: 'left' },
    verification: { heading: null, lines: ['Ondra Vellwick'], align: 'left' },
    stayTitle: { heading: null, lines: ['Ondra Vellwick'], align: 'left' },
  },
  components: { index: true, memoOfParties: true, listOfDates: true },
  provenance: {},
  ...over,
});

const textCell = (text: string, bold = false): DocCell => ({ value: { text }, bold });

const titleBlock = (): DocBlock =>
  ({ kind: 'heading', id: 'ct1', label: null, runs: [{ text: 'Invented Court', use: 'heading', bold: false, italic: false }],
    align: 'center', keepWithNext: true, bookmark: 'bm_title' });

const indexBlocks = (): DocBlock[] => [
  { kind: 'heading', id: 'i1h', label: null, runs: [{ text: 'Contents', use: 'heading', bold: false, italic: false }],
    align: 'center', keepWithNext: true, bookmark: 'bm_index' },
  { kind: 'table', id: 'i1t', bookmark: null,
    columns: [{ label: 'Particulars', widthPct: 80, align: 'left' }, { label: 'Page No.', widthPct: 20, align: 'center' }],
    rows: [
      { header: true, cells: [textCell('Particulars', true), textCell('Page No.', true)] },
      { header: false, cells: [textCell('FACTS'), { value: { pageRef: 'bm_facts' }, bold: false }] },
    ] },
];

// The cause title above the index, then the index, then the body: the index is the second run of the file.
const titledDoc = (): CaseDocument => ({
  kind: 'case-document', version: 1, document: 'petition', title: 'Made-up draft', templateId: 'made-up-index-place',
  templateRevision: 1, paperSize: 'A4', builtAt: '2026-02-03T04:05:06Z', warnings: [],
  bookmarks: ['bm_title', 'bm_index', 'bm_facts'],
  sections: [
    { id: 'ct', sectionId: 'cause_title', part: 'cause_title', startOnNewPage: false, blocks: [titleBlock()] },
    { id: 'i1', sectionId: null, part: 'index', startOnNewPage: true, blocks: indexBlocks() },
    { id: 's1', sectionId: 'facts', part: null, startOnNewPage: true, blocks: [
      { kind: 'paragraph', id: 'p1', label: null, runs: [{ text: 'Invented fact about the notice.', use: null, bold: false, italic: false }],
        align: 'justify', keepWithNext: false, bookmark: 'bm_facts' },
    ] },
  ],
});

const bodyOf = (parts: ReadonlyMap<string, string>): string => parts.get('word/document.xml') ?? '';
const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0);
  return d;
};
const els = (n: Document | Element, tag: string): Element[] => Array.from(n.getElementsByTagName(tag));

describe('the index part is found wherever it stands', () => {
  it('keeps the body footer and the numbering on the pages before the index', () => {
    const parts = buildDocxParts(titledDoc(), template());
    const sections = els(parse(bodyOf(parts)), 'w:sectPr');
    // Three runs: the pages before the index, the index pages, the pages after them.
    expect(sections.length).toBe(3);
    const before = sections[0] as Element;
    expect(before.parentElement?.tagName).toBe('w:pPr');
    const beforeRef = els(before, 'w:footerReference')[0] as Element;
    const rels = parts.get('word/_rels/document.xml.rels') ?? '';
    expect(rels).toContain(`Id="${beforeRef.getAttribute('r:id')}"`);
    expect(rels).toContain('Target="footer1.xml"');
    expect(parts.get('word/footer1.xml')).toContain('w:instr=" PAGE "');
    // The file's numbering starts at the top, so the pages before the index print the numbers they always did.
    expect(els(before, 'w:pgNumType')[0]?.getAttribute('w:start')).toBe('3');
  });

  it('prints the template lines on the index pages, with no number, and no second start after them', () => {
    const parts = buildDocxParts(titledDoc(), template());
    const sections = els(parse(bodyOf(parts)), 'w:sectPr');
    const notes = sections[1] as Element;
    const ref = els(notes, 'w:footerReference')[0] as Element;
    const rels = parts.get('word/_rels/document.xml.rels') ?? '';
    expect(rels).toContain(`Id="${ref.getAttribute('r:id')}"`);
    expect(rels).toContain('Target="footer2.xml"');
    expect(parts.get('word/footer2.xml')).toContain('Invented footer line');
    expect(parts.get('word/footer2.xml')).not.toContain('w:instr=" PAGE "');
    // The index pages do not start the numbering again: they stand inside the file's one count of pages.
    expect(els(notes, 'w:pgNumType')).toEqual([]);
    const body = sections[2] as Element;
    expect(body.parentElement?.tagName).toBe('w:body');
    expect(els(body, 'w:pgNumType')).toEqual([]);
  });

  it('keeps the index page column exactly as it is, field and target', () => {
    const parts = buildDocxParts(titledDoc(), template());
    const fields = Array.from(bodyOf(parts).matchAll(/w:instr=" PAGEREF [^"]*"/g), (m) => m[0]);
    expect(fields).toEqual(['w:instr=" PAGEREF bm_facts \\h "']);
  });

  it('writes no second section when the template keeps the number on the index pages', () => {
    const parts = buildDocxParts(titledDoc(), template({
      pageNumbers: { show: true, place: 'footer_center', startAt: 3, numberIndexPages: true } }));
    const d = parse(bodyOf(parts));
    expect(els(d, 'w:sectPr').length).toBe(1);
    expect(els(d, 'w:type').length).toBe(0);
  });

  it('leaves a file with no index part exactly as it was', () => {
    const doc = titledDoc();
    const sections = els(parse(bodyOf(buildDocxParts(
      { ...doc, sections: doc.sections.filter((s) => s.part !== 'index') }, template()))), 'w:sectPr');
    expect(sections.length).toBe(1);
  });
});
