// XF1: the index pages a template can ask to carry no page number, checked against the section properties this file
// writes: no number on the index pages, the pages after it numbered as they were, the index's own page column
// untouched, and one section (byte for byte the old file) when the template keeps its number. Every name, number and
// font here is made up.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocBlock, DocCell } from '@arzi/core/document';

const template = (over: Partial<CourtTemplateV1> = {}): CourtTemplateV1 => ({
  kind: 'court-template', version: 1, id: 'made-up-index', name: 'Made-up index format', revision: 1,
  paper: { options: [{ size: 'A4', widthMm: 210, heightMm: 297 }], defaultSize: 'A4' },
  margins: { topMm: 25, bottomMm: 25, leftMm: 30, rightMm: 20, headerMm: 12, footerMm: 12 },
  body: { fontFamily: 'Made-up Serif', fontSizePt: 12, lineSpacingMultiple: 1.5, spaceAfterPt: 4, firstLineIndentMm: 10, alignment: 'justify' },
  headings: { fontSizePt: 14, align: 'center' },
  emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] },
  header: null, footer: null,
  pageNumbers: { show: true, place: 'footer_center', startAt: 3, numberIndexPages: true },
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

// The index page as the build writes it: a heading and the table whose last column is a page field.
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

const indexedDoc = (over: Partial<CaseDocument> = {}): CaseDocument => ({
  kind: 'case-document', version: 1, document: 'petition', title: 'Made-up draft', templateId: 'made-up-index',
  templateRevision: 1, paperSize: 'A4', builtAt: '2026-02-03T04:05:06Z', warnings: [], bookmarks: ['bm_index', 'bm_facts'],
  sections: [
    { id: 'i1', sectionId: null, part: 'index', startOnNewPage: false, blocks: indexBlocks() },
    { id: 's1', sectionId: 'facts', part: null, startOnNewPage: true, blocks: [
      { kind: 'paragraph', id: 'p1', label: null, runs: [{ text: 'Invented fact about the notice.', use: null, bold: false, italic: false }],
        align: 'justify', keepWithNext: false, bookmark: 'bm_facts' },
    ] },
  ],
  ...over,
});

const bodyOf = (parts: ReadonlyMap<string, string>): string => parts.get('word/document.xml') ?? '';
const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0);
  return d;
};
const els = (n: Document | Element, tag: string): Element[] => Array.from(n.getElementsByTagName(tag));
const bodyOfDoc = (d: Document): Element => els(d, 'w:body')[0] as Element;
const kids = (n: Element): Element[] => Array.from(n.children);
const hidden = (t: CourtTemplateV1): CourtTemplateV1 => template({ ...t,
  pageNumbers: { ...t.pageNumbers, numberIndexPages: false } });

// The order CT_SectPr fixes for its children (ECMA-376).
const SECT = ['w:headerReference|w:footerReference', 'w:footnotePr', 'w:endnotePr', 'w:type', 'w:pgSz', 'w:pgMar',
  'w:paperSrc', 'w:pgBorders', 'w:lnNumType', 'w:pgNumType', 'w:cols', 'w:formProt', 'w:vAlign', 'w:noEndnote',
  'w:titlePg', 'w:textDirection', 'w:bidi', 'w:rtlGutter', 'w:docGrid', 'w:printerSettings', 'w:sectPrChange'];
function checkOrder(parent: Element): void {
  const rank = (n: string): number => SECT.findIndex((o) => o.split('|').includes(n));
  const ranks = kids(parent).map((k) => rank(k.tagName));
  const shown = kids(parent).map((k) => k.tagName).join(',');
  expect(ranks, `w:sectPr: ${shown}`).not.toContain(-1);
  expect(ranks, `w:sectPr: ${shown}`).toEqual([...ranks].sort((a, b) => a - b));
}

describe('the section that keeps the page number off the index pages', () => {
  it('ends the index with a section of its own that carries no page number', () => {
    const t = hidden(template());
    const d = parse(bodyOf(buildDocxParts(indexedDoc(), t)));
    const sections = els(d, 'w:sectPr');
    expect(sections.length).toBe(2);
    const notes = sections[0] as Element;
    // The break lives in a paragraph of the index section, as Word writes one.
    expect(notes.parentElement?.tagName).toBe('w:pPr');
    expect(notes.parentElement?.parentElement?.tagName).toBe('w:p');
    expect(els(notes, 'w:footerReference').length).toBe(0);
    expect(els(notes, 'w:headerReference').length).toBe(0);
    // The body still prints its number: its section points at the footer that holds the PAGE field.
    const body = sections[1] as Element;
    expect(body.parentElement?.tagName).toBe('w:body');
    expect(kids(bodyOfDoc(d)).at(-1)?.tagName).toBe('w:sectPr');
    const ref = els(body, 'w:footerReference')[0] as Element;
    expect(bodyOf(buildDocxParts(indexedDoc(), t))).toContain(`r:id="${ref.getAttribute('r:id')}"`);
    const footer = buildDocxParts(indexedDoc(), t).get('word/footer1.xml') ?? '';
    expect(footer).toContain('w:instr=" PAGE "');
  });

  it('starts the numbering at the index, so the pages after it keep the numbers they had', () => {
    const d = parse(bodyOf(buildDocxParts(indexedDoc(), hidden(template()))));
    const sections = els(d, 'w:sectPr');
    const notes = sections[0] as Element;
    const start = els(notes, 'w:pgNumType')[0] as Element;
    expect(start.getAttribute('w:start')).toBe('3');
    // The body's section only continues: no second start, which would number it from 1 again.
    expect(els(sections[1] as Element, 'w:pgNumType')).toEqual([]);
  });

  it('leaves the page column of the index exactly as it was, field and target', () => {
    const on = buildDocxParts(indexedDoc(), template());
    const off = buildDocxParts(indexedDoc(), hidden(template()));
    const fields = (parts: ReadonlyMap<string, string>): string[] =>
      Array.from(bodyOf(parts).matchAll(/w:instr=" PAGEREF [^"]*"/g), (m) => m[0]);
    expect(fields(off)).toEqual(fields(on));
    expect(fields(off)).toEqual(['w:instr=" PAGEREF bm_facts \\h "']);
    // The index table itself is the same markup in both files: the break sits in the heading above it.
    const table = (parts: ReadonlyMap<string, string>): string =>
      (bodyOf(parts).match(/<w:tbl>[\s\S]*?<\/w:tbl>/) ?? [''])[0];
    expect(table(off)).toBe(table(on));
  });

  it('still prints the template footer lines on the index pages, without the number', () => {
    const t = hidden(template({ footer: { lines: ['Invented footer line'], align: 'center' } }));
    const parts = buildDocxParts(indexedDoc(), t);
    const notesFooter = parts.get('word/footer2.xml');
    expect(notesFooter, 'a footer part for the index pages').toBeTypeOf('string');
    expect(notesFooter).toContain('Invented footer line');
    expect(notesFooter).not.toContain('w:instr=" PAGE "');
    // The body's footer keeps the field, and the index section points at its own part.
    expect(parts.get('word/footer1.xml')).toContain('w:instr=" PAGE "');
    const d = parse(bodyOf(parts));
    const notes = els(d, 'w:sectPr')[0] as Element;
    const ref = els(notes, 'w:footerReference')[0] as Element;
    const rels = parts.get('word/_rels/document.xml.rels') ?? '';
    expect(rels).toContain(`Id="${ref.getAttribute('r:id')}"`);
    expect(rels).toContain('Target="footer2.xml"');
  });

  it('takes the number off the header instead, when the template puts it there', () => {
    const t = hidden(template({ header: { lines: ['Invented header line'], align: 'center' },
      pageNumbers: { show: true, place: 'header_right', startAt: 1, numberIndexPages: false } }));
    const parts = buildDocxParts(indexedDoc(), t);
    expect(parts.get('word/header2.xml')).toContain('Invented header line');
    expect(parts.get('word/header2.xml')).not.toContain('w:instr=" PAGE "');
    expect(parts.get('word/header1.xml')).toContain('w:instr=" PAGE "');
    // No footer part at all: neither the template nor the writer puts anything there.
    expect([...parts.keys()].filter((name) => name.includes('footer'))).toEqual([]);
  });

  it('writes no second section when the flag is true: one section, one header and footer part', () => {
    const parts = buildDocxParts(indexedDoc(), template());
    const d = parse(bodyOf(parts));
    expect(els(d, 'w:sectPr').length).toBe(1);
    expect(els(d, 'w:type').length).toBe(0);
    expect(els(d, 'w:headerReference').length + els(d, 'w:footerReference').length).toBe(1);
    expect([...parts.keys()].filter((name) => /header|footer/.test(name))).toEqual(['word/footer1.xml']);
  });

  it('writes no second section when the file prints no page number at all', () => {
    const t = hidden(template({ pageNumbers: { show: false, place: 'footer_center', startAt: 3, numberIndexPages: false } }));
    const d = parse(bodyOf(buildDocxParts(indexedDoc(), t)));
    expect(els(d, 'w:sectPr').length).toBe(1);
    expect(els(d, 'w:type').length).toBe(0);
  });

  it('keeps both sections in the schema order of section properties', () => {
    let seen = 0;
    for (const over of [{}, { footer: { lines: ['Invented footer line'], align: 'center' as const } },
      { header: { lines: ['Invented header line'], align: 'center' as const } }]) {
      const parts = buildDocxParts(indexedDoc(), hidden(template(over)));
      for (const [name, xml] of parts) {
        if (!/^word\/(document|header|footer)/.test(name)) continue;
        for (const e of els(parse(xml), 'w:sectPr')) { checkOrder(e); seen++; }
      }
    }
    expect(seen).toBe(2 * 3);
  });
});

describe('the column grid a table must carry', () => {
  const table = (columns: { label: string; widthPct: number; align: 'left' }[]): DocBlock =>
    ({ kind: 'table', id: 't1', bookmark: null, columns, rows: [{ header: false, cells: [textCell('Probe')] }] });

  it('writes an empty grid, and a file that parses, when there is no column to measure', () => {
    const parts = buildDocxParts(indexedDoc({ sections: [{ id: 's1', sectionId: 'facts', part: null,
      startOnNewPage: false, blocks: [table([])] }] }), template());
    expect(bodyOf(parts)).toContain('<w:tblGrid/>');
    parse(bodyOf(parts));
  });

  it('fills the grid to the text width exactly, with no negative or fractional column', () => {
    const parts = buildDocxParts(indexedDoc({ sections: [{ id: 's1', sectionId: 'facts', part: null,
      startOnNewPage: false, blocks: [table([{ label: 'One', widthPct: 33.3, align: 'left' },
        { label: 'Two', widthPct: 33.3, align: 'left' }, { label: 'Three', widthPct: 33.4, align: 'left' }])] }] }),
    template());
    const d = parse(bodyOf(parts));
    const widths = els(d, 'w:gridCol').map((c) => Number(c.getAttribute('w:w')));
    expect(widths.length).toBe(3);
    for (const w of widths) {
      expect(Number.isInteger(w), String(w)).toBe(true);
      expect(w).toBeGreaterThan(0);
    }
    // 210 mm less 30 mm and 20 mm of margin, in twips.
    expect(widths.reduce((sum, w) => sum + w, 0)).toBe(Math.round((160 / 25.4) * 1440));
  });
});
