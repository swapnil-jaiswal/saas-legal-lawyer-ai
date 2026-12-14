// FX8 point B: in the memo of parties the particulars of a party stand under the party's name: the left indent
// of the numbered line, with no first-line indent. Made-up names and template values only.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocParagraph } from '@arzi/core/document';

const block = { heading: null, lines: ['Ondra Vellwick'], align: 'left' as const };

function template(): CourtTemplateV1 {
  return {
    kind: 'court-template', version: 1, id: 'made-up-fx8', name: 'Made-up format', revision: 1,
    paper: { options: [{ size: 'A4', widthMm: 203, heightMm: 289 }], defaultSize: 'A4' },
    margins: { topMm: 31, bottomMm: 22, leftMm: 37.5, rightMm: 19, headerMm: 11, footerMm: 9 },
    body: { fontFamily: 'Quillface Serif', fontSizePt: 11.5, lineSpacingMultiple: 1.5, spaceAfterPt: 6, firstLineIndentMm: 12, alignment: 'justify' },
    headings: { fontSizePt: 14, align: 'center' },
    emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] },
    header: null,
    footer: null,
    pageNumbers: { show: false, place: 'footer_center', startAt: 1, numberIndexPages: true },
    index: { title: 'Contents', columns: [{ key: 'serial', label: 'No', widthPct: 20, align: 'center' }], pageSource: 'field' },
    listOfDates: { title: 'Dates', columns: [{ key: 'serial', label: 'No', widthPct: 20, align: 'center' }] },
    annexures: { labelPattern: 'Exhibit {n}', style: 'upper-alpha', placement: 'top_right', separatePage: true },
    numbering: {}, sectionTitles: {},
    causeTitle: { courtLines: ['Made-up Court'], caseNumberLine: '{{case_number}}', versus: 'v.', petitionerLabel: 'Asker',
      respondentLabel: 'Answerer', proformaLabel: 'Proforma', align: 'center' },
    parts: { memoOfParties: block, earlierProceedings: block, alternativeRemedy: block, advocateBlock: block,
      verification: block, stayTitle: block },
    components: { index: true, memoOfParties: true, listOfDates: true },
    provenance: {},
  };
}

const para = (id: string, text: string, align: 'left' | 'center' | 'right' | 'justify'): DocParagraph => ({
  kind: 'paragraph', id, label: null, runs: [{ text, use: null, bold: false, italic: false }],
  align, keepWithNext: false, bookmark: null,
});

function doc(): CaseDocument {
  return {
    kind: 'case-document', version: 1, document: 'petition', title: 'Made-up draft', templateId: 'made-up-fx8',
    templateRevision: 1, paperSize: 'A4', builtAt: '2026-02-03T04:05:06Z', warnings: [], bookmarks: [],
    sections: [
      { id: 's-memo', sectionId: null, part: 'memo_of_parties', startOnNewPage: false, blocks: [
        { kind: 'heading', id: 'h-memo', label: null, runs: [{ text: 'MEMO OF PARTIES', use: 'heading', bold: true, italic: false }],
          align: 'center', keepWithNext: true, bookmark: null },
        para('p1', '1. Zorvan Quillfeather', 'left'),
        para('p1a', 'Holder of a made-up licence', 'left'),
        para('p1b', 'Address of a made-up shop', 'left'),
        para('p2', '2. Mirel Tandakar', 'left'),
        para('p2a', 'Helper at the made-up shop', 'left'),
        para('side', '…Petitioner(s)', 'right'),
        para('vs', 'VERSUS', 'center'),
        para('p3', '1. Rovan Selk', 'left'),
        para('p3a', 'Officer of a made-up office', 'left'),
        para('side2', '…Respondent(s)', 'right'),
      ] },
      { id: 's-facts', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [
        { kind: 'heading', id: 'h-facts', label: null, runs: [{ text: 'FACTS', use: 'heading', bold: true, italic: false }],
          align: 'center', keepWithNext: true, bookmark: null },
        para('f1', 'A made-up paragraph of facts.', 'justify'),
      ] },
    ],
  };
}

const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0);
  return d;
};
const paragraphs = (d: Document): Element[] => Array.from(d.getElementsByTagName('w:p'));
const textOf = (p: Element): string => Array.from(p.getElementsByTagName('w:t'))
  .map((t) => t.textContent ?? '').join('');
const indOf = (p: Element): Element | null => {
  const pPr = p.getElementsByTagName('w:pPr')[0];
  return pPr === null || pPr === undefined ? null : pPr.getElementsByTagName('w:ind')[0] ?? null;
};
const find = (d: Document, text: string): Element => {
  const found = paragraphs(d).find((p) => textOf(p) === text);
  expect(found, text).toBeDefined();
  return found as Element;
};

describe('buildDocxParts: particulars under the party line in the memo of parties', () => {
  it('gives every particulars line the left indent of its numbered party and no first-line indent', () => {
    const parts = buildDocxParts(doc(), template());
    const d = parse(parts.get('word/document.xml') as string);
    const owner = find(d, '1. Zorvan Quillfeather');
    const ownerInd = indOf(owner);
    expect(ownerInd, 'the numbered line carries an indent').not.toBeNull();
    const left = Number(ownerInd?.getAttribute('w:left'));
    expect(left).toBeGreaterThan(0);
    expect(Number(ownerInd?.getAttribute('w:hanging'))).toBe(left);

    // Both lines of the particulars stand at the party's left indent, with no first-line indent and no hanging indent.
    for (const text of ['Holder of a made-up licence', 'Address of a made-up shop']) {
      const ind = indOf(find(d, text));
      expect(ind, text).not.toBeNull();
      expect(Number(ind?.getAttribute('w:left')), text).toBe(left);
      expect(Number(ind?.getAttribute('w:firstLine')), text).toBe(0);
      expect(ind?.getAttribute('w:hanging'), text).toBeNull();
    }
    // A second party line keeps the width its own number takes, and its particulars follow that party's own indent.
    const p2Left = Number(indOf(find(d, '2. Mirel Tandakar'))?.getAttribute('w:left'));
    const p2Ind = indOf(find(d, 'Helper at the made-up shop'));
    expect(p2Left).toBeGreaterThan(0);
    expect(Number(p2Ind?.getAttribute('w:left'))).toBe(p2Left);
    expect(Number(p2Ind?.getAttribute('w:firstLine'))).toBe(0);
  });

  it('leaves an ordinary body paragraph on the page set first-line indent', () => {
    const parts = buildDocxParts(doc(), template());
    const d = parse(parts.get('word/document.xml') as string);
    const ind = indOf(find(d, 'A made-up paragraph of facts.'));
    expect(Number(ind?.getAttribute('w:firstLine'))).toBe(680);
    expect(ind?.getAttribute('w:left')).toBeNull();
  });
});
