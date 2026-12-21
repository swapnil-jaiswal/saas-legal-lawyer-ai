import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument } from '@arzi/core/document';
import { marginsForDocument, overrideToMm, withDocumentMargins } from '@arzi/core/margins';

// Made-up template: invented values only, no court facts.
const template = (): CourtTemplateV1 => ({
  kind: 'court-template', version: 1, id: 'made-up-margins', name: 'Made-up margins format', revision: 1,
  paper: { options: [{ size: 'A4', widthMm: 203, heightMm: 289 }], defaultSize: 'A4' },
  margins: { topMm: 31, bottomMm: 22, leftMm: 37.5, rightMm: 19, headerMm: 11, footerMm: 9 },
  body: { fontFamily: 'Quillface Serif', fontSizePt: 11.5, lineSpacingMultiple: 1.5, spaceAfterPt: 6,
    firstLineIndentMm: 12, alignment: 'justify' },
  headings: { fontSizePt: 14, align: 'center' },
  emphasis: { bold: [], italic: [], neverItalic: [] },
  header: null, footer: null,
  pageNumbers: { show: false, place: 'footer_center', startAt: 1, numberIndexPages: true },
  index: { title: 'Contents', pageSource: 'field', columns: [
    { key: 'serial', label: 'No', widthPct: 20, align: 'center' },
    { key: 'description', label: 'What', widthPct: 80, align: 'left' },
  ] },
  listOfDates: { title: 'Dates', columns: [] },
  annexures: { labelPattern: 'Exhibit {n}', style: 'upper-alpha', placement: 'top_right', separatePage: true },
  numbering: {}, sectionTitles: {},
  causeTitle: { courtLines: ['Made-up Court'], caseNumberLine: '{{case_number}}', versus: 'v.', petitionerLabel: 'A',
    respondentLabel: 'B', proformaLabel: 'C', align: 'center' },
  parts: { memoOfParties: { heading: null, lines: [], align: 'left' },
    earlierProceedings: { heading: null, lines: [], align: 'left' },
    alternativeRemedy: { heading: null, lines: [], align: 'left' },
    advocateBlock: { heading: null, lines: [], align: 'left' },
    verification: { heading: null, lines: [], align: 'left' },
    stayTitle: { heading: null, lines: [], align: 'left' } },
  components: { index: false, memoOfParties: false, listOfDates: false },
  provenance: {},
});

const doc = (margins?: CaseDocument['margins']): CaseDocument => ({
  kind: 'case-document', version: 1, document: 'petition', title: 'Invented test', templateId: 'made-up-margins',
  templateRevision: 1, paperSize: 'A4', builtAt: '2026-01-02T03:04:05Z', warnings: [], bookmarks: ['tbl_index'],
  ...(margins === undefined ? {} : { margins }),
  sections: [
    { id: 's1', sectionId: null, part: 'index', startOnNewPage: false, blocks: [
      { kind: 'table', id: 't1', bookmark: 'tbl_index',
        columns: [{ label: 'No', widthPct: 20, align: 'center' }, { label: 'What', widthPct: 80, align: 'left' }],
        rows: [{ header: true, cells: [{ value: { text: 'No' }, bold: true }, { value: { text: 'What' }, bold: true }] }] },
    ] },
  ],
});

const tw = (mm: number): number => Math.round((mm / 25.4) * 1440);
const pgMar = (parts: ReadonlyMap<string, string>): string => {
  const xml = parts.get('word/document.xml') ?? '';
  const match = /<w:pgMar[^/]*\/>/u.exec(xml);
  if (match === null) throw new Error('no pgMar');
  return match[0];
};
const gridTotal = (parts: ReadonlyMap<string, string>): number => {
  const xml = parts.get('word/document.xml') ?? '';
  return [...xml.matchAll(/<w:gridCol w:w="(\d+)"\/>/gu)].reduce((sum, m) => sum + Number(m[1]), 0);
};

describe('docxXml margin override', () => {
  it('writes the template margins exactly when the document carries no override', () => {
    const t = template();
    const xml = pgMar(buildDocxParts(doc(), t));
    expect(xml).toBe(`<w:pgMar w:top="${tw(31)}" w:right="${tw(19)}" w:bottom="${tw(22)}" w:left="${tw(37.5)}"`
      + ` w:header="${tw(11)}" w:footer="${tw(9)}" w:gutter="0"/>`);
    expect(gridTotal(buildDocxParts(doc(), t))).toBe(tw(203) - tw(37.5) - tw(19));
  });

  it('uses the document override for pgMar and for the text width of tables, keeping header and footer', () => {
    const t = template();
    const override = { topIn: 1.25, bottomIn: 1, leftIn: 1.5, rightIn: 0.75 };
    const mm = overrideToMm(override);
    const parts = buildDocxParts(doc(mm), t);
    expect(pgMar(parts)).toBe(`<w:pgMar w:top="${tw(31.75)}" w:right="${tw(19.05)}" w:bottom="${tw(25.4)}"`
      + ` w:left="${tw(38.1)}" w:header="${tw(11)}" w:footer="${tw(9)}" w:gutter="0"/>`);
    expect(gridTotal(parts)).toBe(tw(203) - tw(38.1) - tw(19.05));
  });

  it('keeps every other part byte-for-byte when no override is set', () => {
    const t = template();
    const plain = buildDocxParts(doc(), t);
    const explicit = buildDocxParts({ ...doc(), margins: undefined }, t);
    expect([...plain.keys()]).toEqual([...explicit.keys()]);
    for (const [name, xml] of plain) expect(explicit.get(name)).toBe(xml);
  });
  // Review n21 finding 5 (Sol): the writer is the last gate. Margins that leave less than the minimum text room on
  // the paper never reach pgMar; the template's own margins are written instead and the grid follows them.
  it('ignores a document margin that leaves too little text width and writes the template margins', () => {
    const t = template();
    // 76.2 mm on both sides of a 203 mm page leaves 50.6 mm, below the 60 mm minimum.
    const parts = buildDocxParts(doc({ topMm: 31, bottomMm: 22, leftMm: 76.2, rightMm: 76.2 }), t);
    expect(pgMar(parts)).toBe(`<w:pgMar w:top="${tw(31)}" w:right="${tw(19)}" w:bottom="${tw(22)}" w:left="${tw(37.5)}"`
      + ` w:header="${tw(11)}" w:footer="${tw(9)}" w:gutter="0"/>`);
    expect(gridTotal(parts)).toBe(tw(203) - tw(37.5) - tw(19));
  });

  it('ignores a document margin that leaves too little text height or is not a usable number', () => {
    const t = template();
    const plain = pgMar(buildDocxParts(doc(), t));
    expect(pgMar(buildDocxParts(doc({ topMm: 100, bottomMm: 100, leftMm: 37.5, rightMm: 19 }), t))).toBe(plain);
    expect(pgMar(buildDocxParts(doc({ topMm: Number.NaN, bottomMm: 22, leftMm: 37.5, rightMm: 19 }), t))).toBe(plain);
    expect(pgMar(buildDocxParts(doc({ topMm: -5, bottomMm: 22, leftMm: 37.5, rightMm: 19 }), t))).toBe(plain);
  });

  // Review n21, Sol 7: one petition draft, two papers. The Word XML of each carries only its own margins.
  it('writes each paper of one draft with its own margins, and an old shared value on both', () => {
    const t = template();
    const petition = { topIn: 1.25, bottomIn: 1, leftIn: 1.5, rightIn: 0.75 };
    const stay = { topIn: 2, bottomIn: 2, leftIn: 2, rightIn: 2 };
    const stored = withDocumentMargins(withDocumentMargins({}, 'petition', petition), 'stay', stay);
    const xmlFor = (store: Parameters<typeof marginsForDocument>[0], id: 'petition' | 'stay'): string => {
      const own = marginsForDocument(store, id);
      return pgMar(buildDocxParts(doc(own === null ? undefined : overrideToMm(own)), t));
    };
    expect(xmlFor(stored, 'petition')).toContain(`w:left="${tw(38.1)}"`);
    expect(xmlFor(stored, 'stay')).toContain(`w:left="${tw(50.8)}"`);
    expect(xmlFor(stored, 'stay')).toContain(`w:top="${tw(50.8)}"`);
    expect(xmlFor(stored, 'petition')).not.toBe(xmlFor(stored, 'stay'));
    const legacy = { margins: petition };
    expect(xmlFor(legacy, 'petition')).toBe(xmlFor(legacy, 'stay'));
    expect(xmlFor(legacy, 'stay')).toContain(`w:left="${tw(38.1)}"`);
  });
});
