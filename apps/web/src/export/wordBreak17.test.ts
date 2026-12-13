// Piece X1 of the break-the-code pass: the Word file. These tests run the real writer (docxXml) on input an
// advocate's own matter can produce, and compare with what the file must do: valid OOXML, nothing lost, the page the
// template asks for. Every name, number and font here is made up.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocBlock, DocCell } from '@arzi/core/document';

function template(over: Partial<CourtTemplateV1> = {}): CourtTemplateV1 {
  return {
    kind: 'court-template', version: 1, id: 'made-up-break', name: 'Made-up break format', revision: 1,
    paper: { options: [{ size: 'A4', widthMm: 210, heightMm: 297 }], defaultSize: 'A4' },
    margins: { topMm: 25, bottomMm: 25, leftMm: 30, rightMm: 20, headerMm: 12, footerMm: 12 },
    body: { fontFamily: 'Made-up Serif', fontSizePt: 12, lineSpacingMultiple: 1.5, spaceAfterPt: 4, firstLineIndentMm: 10, alignment: 'justify' },
    headings: { fontSizePt: 14, align: 'center' },
    emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] },
    header: null, footer: null,
    pageNumbers: { show: true, place: 'footer_center', startAt: 1, numberIndexPages: true },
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
  };
}

function doc(blocks: DocBlock[], over: Partial<CaseDocument> = {}): CaseDocument {
  return {
    kind: 'case-document', version: 1, document: 'petition', title: 'Made-up draft', templateId: 'made-up-break',
    templateRevision: 1, paperSize: 'A4', builtAt: '2026-02-03T04:05:06Z', warnings: [], bookmarks: [],
    sections: [{ id: 's1', sectionId: 'facts', part: null, startOnNewPage: false, blocks }],
    ...over,
  };
}

const table = (columns: { label: string; widthPct: number; align: 'left' }[], rows: { header: boolean; cells: DocCell[] }[]): DocBlock =>
  ({ kind: 'table', id: 't1', columns, rows, bookmark: null });

const textCell = (text: string): DocCell => ({ value: { text }, bold: false });
const bodyOf = (parts: ReadonlyMap<string, string>): string => parts.get('word/document.xml') ?? '';

describe('a table the page cannot measure', () => {
  // Input: a table whose columns the document model holds as an empty list (a template part with no column spec
  // reaches the writer as one), on an A4 page.
  // Result: <w:tbl> comes out with tblPr and the row but no <w:tblGrid> at all.
  // Expected: a w:tblGrid child, empty when there is nothing to measure: ECMA-376 CT_Tbl makes tblGrid a required
  // child, and Word repairs a table that has none. A file for a court must not need repairing.
  it('writes the required column grid even when no column can be measured', () => {
    const parts = buildDocxParts(doc([table([], [{ header: false, cells: [textCell('Probe')] }])]), template());
    const body = bodyOf(parts);
    expect(body).toContain('<w:tbl>');
    expect(body).toMatch(/<w:tbl><w:tblPr>[\s\S]*<\/w:tblPr><w:tblGrid/);
  });

  // Input: margins an advocate can type at their widest (105 mm each side of a 210 mm page) with a one-column table.
  // Result: the text width is 0, gridWidths returns no widths, and the table is written with no <w:tblGrid>.
  // Expected: the same required w:tblGrid, empty, so the table is still a table Word can open.
  it('writes the column grid when the margins leave no text width at all', () => {
    const parts = buildDocxParts(
      doc([table([{ label: 'No', widthPct: 100, align: 'left' }], [{ header: false, cells: [textCell('Probe')] }])]),
      template({ margins: { topMm: 25, bottomMm: 25, leftMm: 105, rightMm: 105, headerMm: 12, footerMm: 12 } }));
    expect(bodyOf(parts)).toMatch(/<w:tbl><w:tblPr>[\s\S]*<\/w:tblPr><w:tblGrid/);
  });
});

describe('the template flag that numbers the index pages', () => {
  // Input: the same document and template twice, once with pageNumbers.numberIndexPages true and once false.
  // Result: every part is byte-identical; the flag reaches no reader in the writer.
  // Expected: a template that says the index pages carry no page number must produce a different file from one that
  // says they do (the flag is in the template data, saved, and shown to the advocate). Today the advocate's choice
  // changes nothing and the index pages print a number either way.
  it('changes the file, because the advocate chose it', () => {
    // The input carries the page the flag is about. A document with no index section has no index page at all, so no
    // difference could show there: the flag is about a run of pages, and this document holds one.
    const indexed = (): CaseDocument => doc([], {
      bookmarks: ['bm_index', 'bm_facts'],
      sections: [
        { id: 'i1', sectionId: null, part: 'index', startOnNewPage: false, blocks: [
          { kind: 'heading', id: 'i1h', label: null, runs: [{ text: 'Contents', use: 'heading', bold: false, italic: false }],
            align: 'center', keepWithNext: true, bookmark: 'bm_index' },
        ] },
        { id: 's1', sectionId: 'facts', part: null, startOnNewPage: true, blocks: [
          { kind: 'paragraph', id: 'p1', label: null, runs: [{ text: 'Invented fact.', use: null, bold: false, italic: false }],
            align: 'justify', keepWithNext: false, bookmark: 'bm_facts' },
        ] },
      ],
    });
    const on = buildDocxParts(indexed(), template({ pageNumbers: { show: true, place: 'footer_center', startAt: 1, numberIndexPages: true } }));
    const off = buildDocxParts(indexed(), template({ pageNumbers: { show: true, place: 'footer_center', startAt: 1, numberIndexPages: false } }));
    expect([...off.entries()]).not.toEqual([...on.entries()]);
  });
});
