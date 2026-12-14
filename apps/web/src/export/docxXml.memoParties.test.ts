// GX7 point A: a party line in the memo of parties is told by its number in the sequence and the form of the number,
// never by its first characters. Made-up names and template values only.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocBlock, DocParagraph } from '@arzi/core/document';

const block = { heading: null, lines: ['Ondra Vellwick'], align: 'left' as const };

function template(): CourtTemplateV1 {
  return {
    kind: 'court-template', version: 1, id: 'made-up-gx7', name: 'Made-up format', revision: 1,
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

const para = (id: string, text: string, align: 'left' | 'center' | 'right' | 'justify' = 'left'): DocParagraph => ({
  kind: 'paragraph', id, label: null, runs: [{ text, use: null, bold: false, italic: false }],
  align, keepWithNext: false, bookmark: null,
});

function doc(memoBlocks: DocBlock[], extraSections: CaseDocument['sections'] = []): CaseDocument {
  return {
    kind: 'case-document', version: 1, document: 'petition', title: 'Made-up draft', templateId: 'made-up-gx7',
    templateRevision: 1, paperSize: 'A4', builtAt: '2026-02-03T04:05:06Z', warnings: [], bookmarks: [],
    sections: [
      { id: 's-memo', sectionId: null, part: 'memo_of_parties', startOnNewPage: false, blocks: [
        { kind: 'heading', id: 'h-memo', label: null, runs: [{ text: 'MEMO OF PARTIES', use: 'heading', bold: true, italic: false }],
          align: 'center', keepWithNext: true, bookmark: null },
        ...memoBlocks,
      ] },
      ...extraSections,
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
const xmlOf = (d: CaseDocument): Document => parse(buildDocxParts(d, template()).get('word/document.xml') as string);
const expectHanging = (d: Document, text: string): number => {
  const ind = indOf(find(d, text));
  expect(ind, text).not.toBeNull();
  const left = Number(ind?.getAttribute('w:left'));
  expect(left, text).toBeGreaterThan(0);
  expect(Number(ind?.getAttribute('w:hanging')), text).toBe(left);
  return left;
};
const expectParticulars = (d: Document, text: string, ownerLeft: number): void => {
  const ind = indOf(find(d, text));
  expect(ind, text).not.toBeNull();
  expect(Number(ind?.getAttribute('w:left')), text).toBe(ownerLeft);
  expect(Number(ind?.getAttribute('w:firstLine')), text).toBe(0);
  expect(ind?.getAttribute('w:hanging'), text).toBeNull();
};

describe('buildDocxParts: memo of parties is read by number in the sequence', () => {
  it('keeps numbered address lines under their party and only the next party line gets a hanging indent', () => {
    const d = xmlOf(doc([
      para('p1', '1. Zorvan Quillfeather'),
      para('p1a', '12. Invented Market Road'),
      para('p1b', '1. Invented Lane'),
      para('p1c', '(1) Invented Close'),
      para('p1d', 'II. Invented Court Road'),
      para('p1e', 'A. Invented House'),
      para('p2', '2. Mirel Tandakar'),
      para('p2a', '1. Address of a made-up shop'),
      para('p2b', '12. Invented Market Yard'),
      para('p2c', '(2) Invented Block'),
      para('p2d', 'II. Invented Street'),
      para('side', '...Petitioner(s)', 'right'),
      para('vs', 'VERSUS', 'center'),
      para('p3', '1. Rovan Selk'),
      para('p3a', '1. Invented Office Road'),
      para('p3b', '12. Invented Office Lane'),
      para('side2', '...Respondent(s)', 'right'),
    ]));
    const p1Left = expectHanging(d, '1. Zorvan Quillfeather');
    const p2Left = expectHanging(d, '2. Mirel Tandakar');
    expectHanging(d, '1. Rovan Selk');
    for (const text of ['12. Invented Market Road', '1. Invented Lane', '(1) Invented Close', 'II. Invented Court Road',
      'A. Invented House', '1. Address of a made-up shop', '12. Invented Market Yard', '(2) Invented Block',
      'II. Invented Street', '1. Invented Office Road', '12. Invented Office Lane']) {
      const ind = indOf(find(d, text));
      expect(ind, text).not.toBeNull();
      expect(ind?.getAttribute('w:hanging'), text).toBeNull();
      expect(Number(ind?.getAttribute('w:firstLine')), text).toBe(0);
    }
    for (const text of ['12. Invented Market Road', '1. Invented Lane', '(1) Invented Close', 'II. Invented Court Road',
      'A. Invented House']) expectParticulars(d, text, p1Left);
    for (const text of ['1. Address of a made-up shop', '12. Invented Market Yard', '(2) Invented Block',
      'II. Invented Street']) expectParticulars(d, text, p2Left);
  });

  it('lets proforma respondents go on counting after the break', () => {
    const d = xmlOf(doc([para('b1', '1. Ondra Vellwick'), para('b2', '2. Sable Marrow'),
      para('b3', 'Answerer', 'right'), para('b4', '3. Pell Ardent'), para('b5', '12. Invented Market Road')]));
    expectHanging(d, '1. Ondra Vellwick');
    expectHanging(d, '2. Sable Marrow');
    expectParticulars(d, '12. Invented Market Road', expectHanging(d, '3. Pell Ardent'));
  });

  it('reads bracketed party numbers in sequence and keeps a bracketed address under its party', () => {
    const d = xmlOf(doc([
      para('p1', '(1) Zorvan Quillfeather'),
      para('p1a', '(1) Invented Lane'),
      para('p1b', '1. Invented Road'),
      para('p2', '(2) Mirel Tandakar'),
      para('p2a', '(1) Invented Court'),
      para('p2b', '2. Invented Close'),
      para('side', '...Petitioner(s)', 'right'),
      para('p3', '(1) Rovan Selk'),
    ]));
    const p1Left = expectHanging(d, '(1) Zorvan Quillfeather');
    const p2Left = expectHanging(d, '(2) Mirel Tandakar');
    expectHanging(d, '(1) Rovan Selk');
    expectParticulars(d, '(1) Invented Lane', p1Left);
    expectParticulars(d, '1. Invented Road', p1Left);
    expectParticulars(d, '(1) Invented Court', p2Left);
    expectParticulars(d, '2. Invented Close', p2Left);
  });

  it('reads Roman party numbers in sequence and keeps another form of number under its party', () => {
    const d = xmlOf(doc([
      para('p1', 'I. Zorvan Quillfeather'),
      para('p1a', 'I. Invented Lane'),
      para('p1b', '1. Invented Road'),
      para('p2', 'II. Mirel Tandakar'),
      para('p2a', 'II. Invented Court'),
      para('p2b', '3. Invented Close'),
      para('side', '...Petitioner(s)', 'right'),
      para('p3', 'I. Rovan Selk'),
    ]));
    const p1Left = expectHanging(d, 'I. Zorvan Quillfeather');
    const p2Left = expectHanging(d, 'II. Mirel Tandakar');
    expectHanging(d, 'I. Rovan Selk');
    expectParticulars(d, 'I. Invented Lane', p1Left);
    expectParticulars(d, '1. Invented Road', p1Left);
    expectParticulars(d, 'II. Invented Court', p2Left);
    expectParticulars(d, '3. Invented Close', p2Left);
  });

  it('reads square bracketed party numbers and a stop after the bracket', () => {
    const square = xmlOf(doc([
      para('p1', '[1] Zorvan Quillfeather'),
      para('p1a', '[1] Invented Lane'),
      para('p2', '[2] Mirel Tandakar'),
      para('p2a', '2. Invented Road'),
    ]));
    const left = expectHanging(square, '[1] Zorvan Quillfeather');
    expectHanging(square, '[2] Mirel Tandakar');
    expectParticulars(square, '[1] Invented Lane', left);
    expectParticulars(square, '2. Invented Road', left);
    const dotted = xmlOf(doc([
      para('d1', '(1). Zorvan Quillfeather'),
      para('d1a', '(1). Invented Lane'),
      para('d2', '(2). Mirel Tandakar'),
      para('d2a', '(2). Invented Road'),
    ]));
    const dottedLeft = expectHanging(dotted, '(1). Zorvan Quillfeather');
    expectHanging(dotted, '(2). Mirel Tandakar');
    expectParticulars(dotted, '(1). Invented Lane', dottedLeft);
    // Under party 2 the next number is 3, so a line numbered 2 is particulars.
    expectParticulars(dotted, '(2). Invented Road', dottedLeft);
  });

  it('reads a repeated number pattern such as "{n}) {n}."', () => {
    const d = xmlOf(doc([
      para('p1', '1) 1. Zorvan Quillfeather'),
      para('p1a', '1) 1. Invented Lane'),
      para('p2', '2) 2. Mirel Tandakar'),
      para('p2a', '2) 2. Invented Road'),
    ]));
    const p1Left = expectHanging(d, '1) 1. Zorvan Quillfeather');
    const p2Left = expectHanging(d, '2) 2. Mirel Tandakar');
    expectParticulars(d, '1) 1. Invented Lane', p1Left);
    // The same number as its owner, not the next one, is particulars too.
    expectParticulars(d, '2) 2. Invented Road', p2Left);
  });

  it('leaves a numbered line outside the memo and a numbered signature line alone', () => {
    const d = xmlOf(doc(
      [para('m1', '1. Zorvan Quillfeather')],
      [{ id: 's-adv', sectionId: null, part: 'advocate_block', startOnNewPage: false, blocks: [
        para('a1', '12. Invented Advocate Road'),
      ] }],
    ));
    expectHanging(d, '1. Zorvan Quillfeather');
    const adv = indOf(find(d, '12. Invented Advocate Road'));
    expect(adv?.getAttribute('w:hanging')).toBeNull();
  });
});
