// H7-WORD: the .docx at its edges. Every case here runs the real writer (docxXml, docxPackage, zip) on a hostile
// document model: two hundred dates with long cells, Hindi and mixed text, one word of four hundred letters, sixty
// annexures with long titles, A4 and legal, empty sections, line breaks, tabs, quotes, "&", "<", emoji, control
// characters, numbers and cross references to paragraphs that were removed, and more than twenty-seven lettered
// items. Nothing is mocked except the clock in the document model, which is a fixed date.
// All names, numbers and citations are made up (Zorvan Quillfeather, Mirel Tandakar, Rovan Selk).
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import { writeDocx } from './docxPackage';
import { readZipEntry, writeZipStore } from './zip';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocBlock, DocCell, DocParagraph, DocSection, DocTable } from '@arzi/core/document';

type DocRow = { header: boolean; cells: readonly DocCell[] };
import type { DocumentId } from '@arzi/core/matter';
import type { PaperSize } from '@arzi/core/types';

const RUN_TEXT = 'Zorvan Quillfeather';

function template(over: Partial<CourtTemplateV1> = {}): CourtTemplateV1 {
  return {
    kind: 'court-template', version: 1, id: 'edges-made-up', name: 'Edges made-up format', revision: 2,
    paper: { options: [{ size: 'A4', widthMm: 210, heightMm: 297 }, { size: 'legal', widthMm: 215.9, heightMm: 355.6 }], defaultSize: 'A4' },
    margins: { topMm: 25, bottomMm: 25, leftMm: 30, rightMm: 20, headerMm: 12, footerMm: 12 },
    body: { fontFamily: 'Zorvan Serif', fontSizePt: 12, lineSpacingMultiple: 2, spaceAfterPt: 4, firstLineIndentMm: 10, alignment: 'justify' },
    headings: { fontSizePt: 14, align: 'center' },
    emphasis: { bold: ['heading', 'annexure_marking'], italic: ['extract'], neverItalic: ['prayer'] },
    header: { lines: ['Made-up Court, Quillfeather Nagar'], align: 'center' },
    footer: null,
    pageNumbers: { show: true, place: 'footer_center', startAt: 1, numberIndexPages: true },
    index: {
      title: 'Contents',
      columns: [
        { key: 'serial', label: 'No', widthPct: 8, align: 'center' },
        { key: 'description', label: 'What', widthPct: 47, align: 'left' },
        { key: 'date', label: 'When', widthPct: 15, align: 'left' },
        { key: 'annexure', label: 'Mark', widthPct: 15, align: 'center' },
        { key: 'page', label: 'Leaf', widthPct: 15, align: 'right' },
      ],
      pageSource: 'field',
    },
    listOfDates: {
      title: 'Dates',
      columns: [
        { key: 'serial', label: 'No', widthPct: 8, align: 'center' },
        { key: 'description', label: 'What', widthPct: 47, align: 'left' },
        { key: 'date', label: 'When', widthPct: 15, align: 'left' },
        { key: 'annexure', label: 'Mark', widthPct: 15, align: 'center' },
        { key: 'page', label: 'Leaf', widthPct: 15, align: 'right' },
      ],
    },
    annexures: { labelPattern: 'Exhibit {n}', style: 'upper-alpha', placement: 'top_right', separatePage: true },
    numbering: {}, sectionTitles: {},
    causeTitle: { courtLines: ['Made-up Court'], caseNumberLine: 'Matter 1 of 2031', versus: 'v.',
      petitionerLabel: 'Asker', respondentLabel: 'Answerer', proformaLabel: 'Proforma', align: 'center' },
    parts: {
      memoOfParties: { heading: null, lines: ['Rovan Selk'], align: 'left' },
      earlierProceedings: { heading: null, lines: ['Rovan Selk'], align: 'left' },
      alternativeRemedy: { heading: null, lines: ['Rovan Selk'], align: 'left' },
      advocateBlock: { heading: null, lines: ['Rovan Selk'], align: 'left' },
      verification: { heading: null, lines: ['Rovan Selk'], align: 'left' },
      stayTitle: { heading: null, lines: ['Rovan Selk'], align: 'left' },
    },
    components: { index: true, memoOfParties: true, listOfDates: true },
    provenance: {},
    ...over,
  };
}

// Hostile text, all invented. The four-hundred-letter word is one run of "Q"; the Hindi is a made-up caption.
const WORD_400 = 'Q'.repeat(400);
const HINDI = 'मुकदमा संख्या ४२/२०३१ का निर्णय नमस्ते दुनिया';
const MIXED = 'Rovan Selk (रोवन सेल्क) v. Mirel Tandakar & Sons <Pvt> "quoted" and \'single\'';
const EMOJI = 'order 🙂 ⚖️ done';
const CONTROLS = `Zorvan${String.fromCharCode(1)}${String.fromCharCode(7)}${String.fromCharCode(31)}Quillfeather`;
const LONG_TITLE = 'Annexure with a very long title that keeps going and going, mentioning Zorvan Quillfeather, '
  + 'Mirel Tandakar and Rovan Selk, with an ampersand & a lesser sign < and a quote " inside it';

const COLUMNS = [
  { label: 'No', widthPct: 8, align: 'center' as const },
  { label: 'What', widthPct: 47, align: 'left' as const },
  { label: 'When', widthPct: 15, align: 'left' as const },
  { label: 'Mark', widthPct: 15, align: 'center' as const },
  { label: 'Leaf', widthPct: 15, align: 'right' as const },
];

const cell = (text: string, bold = false): DocCell => ({ value: { text }, bold });

function datesRow(n: number, page: { pageRef: string } | { text: string }): DocRow {
  return { header: false, cells: [
    cell(String(n)),
    cell(`Date ${n}: ${LONG_TITLE} ${WORD_400}`),
    cell(`0${(n % 9) + 1}-02-2031`),
    cell(`${HINDI} ${MIXED}`, true),
    { value: page, bold: false },
  ] };
}

function datesTable(rows: readonly DocRow[], bookmark: string | null): DocTable {
  const header: DocRow = { header: true, cells: COLUMNS.map((c) => cell(c.label, true)) };
  return { kind: 'table', id: 'dates', columns: COLUMNS, rows: [header, ...rows], bookmark };
}

function section(id: string, blocks: readonly DocBlock[], startOnNewPage = false, part: string | null = null): DocSection {
  return { id, sectionId: null, part, startOnNewPage, blocks };
}

const para = (o: Partial<DocParagraph> & { id: string }): DocParagraph => ({
  kind: 'paragraph', label: null, runs: [{ text: RUN_TEXT, use: null, bold: false, italic: false }],
  align: 'justify', keepWithNext: false, bookmark: null, ...o,
});

// Sixty lettered items, so the run passes Z and keeps counting the way the numbering code does.
const LETTERS = Array.from({ length: 60 }, (_, i) => {
  const letter = String.fromCharCode(65 + (i % 26));
  return `${letter}${i >= 26 ? String.fromCharCode(65 + (i % 26)) : ''}.`;
});

// A document of the hostile kind: an empty section, a page of two hundred dates with long cells, sixty annexures
// with long titles and lettered labels, a paragraph with line breaks and tabs, control characters and emoji, and
// page fields that point at paragraphs which no longer exist.
function hostileDoc(o: { document?: DocumentId; paperSize?: PaperSize; livePageRefs?: boolean } = {}): CaseDocument {
  const live = o.livePageRefs ?? true;
  const factsParagraph = para({ id: 'p1', label: '1.', bookmark: 'facts_p1',
    runs: [{ text: MIXED, use: null, bold: false, italic: false }] });
  const dates = Array.from({ length: 200 }, (_, i) => datesRow(i + 1,
    i < 5
      ? (live ? { pageRef: 'facts_p1' } : { pageRef: `gone_para_${i + 1}` })
      : (live && i === 5 ? { pageRef: 'facts_p1' } : { pageRef: `gone_para_${i + 1}` })));
  const annexureRows: DocRow[] = [
    ...Array.from({ length: 60 }, (_, i) => ({ header: false, cells: [
      cell(String(i + 1)),
      cell(`Annexure ${i + 1}: ${LONG_TITLE}`),
      cell('01-02-2031'),
      cell(`Exhibit ${String.fromCharCode(65 + (i % 26))}`),
      cell(String(i + 2)),
    ] })),
  ];
  const lettered: DocParagraph[] = LETTERS.map((label, i) => para({
    id: `a${i}`, label, bookmark: i === 0 ? 'annex_start' : null,
    runs: [{ text: `Ground ${label} ${HINDI} ${EMOJI}`, use: 'annexure_marking', bold: true, italic: false }],
  }));
  return {
    kind: 'case-document', version: 1, document: o.document ?? 'petition', title: 'Edges draft',
    templateId: 'edges-made-up', templateRevision: 2, paperSize: o.paperSize ?? 'A4',
    builtAt: '2031-02-03T04:05:06Z', warnings: [],
    bookmarks: ['facts_p1', 'annex_start', 'dates_tbl'],
    sections: [
      section('s0', [], true),
      section('s1', [
        { kind: 'heading', id: 'h1', label: null, runs: [{ text: 'FACTS', use: 'heading', bold: true, italic: false }],
          align: 'center', keepWithNext: true, bookmark: 'facts_head' },
        factsParagraph,
        para({ id: 'p2', label: '2.', runs: [{ text: `${HINDI} ${EMOJI} ${WORD_400}`, use: null, bold: false, italic: false }] }),
        para({ id: 'p3', label: '3.', runs: [{ text: CONTROLS, use: null, bold: false, italic: false }] }),
        { kind: 'pageBreak', id: 'b1' },
        ...lettered,
      ]),
      section('s2', [datesTable(dates, 'dates_tbl')], true, 'dates'),
      section('s3', [datesTable(annexureRows, null)], true, 'annexures'),
    ],
  };
}

const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  const errors = d.getElementsByTagName('parsererror');
  expect(errors.length, `well-formed XML: ${errors[0]?.textContent ?? ''}`).toBe(0);
  return d;
};
const els = (n: Document | Element, tag: string): Element[] => Array.from(n.getElementsByTagName(tag));
const kids = (n: Element): Element[] => Array.from(n.children);
const tw = (mm: number): number => Math.round((mm / 25.4) * 1440);
const text = (n: Element): string => els(n, 'w:t').map((t) => t.textContent ?? '').join('');
const kinds: readonly DocumentId[] = ['petition', 'stay'];
const papers: readonly PaperSize[] = ['A4', 'legal'];

// Every part of a built document, parsed.
function partsOf(doc: CaseDocument, t: CourtTemplateV1): Map<string, Document> {
  const parts = buildDocxParts(doc, t);
  const out = new Map<string, Document>();
  for (const [name, xml] of parts) {
    expect(xml.length, `${name} is not empty`).toBeGreaterThan(0);
    out.set(name, parse(xml));
  }
  return out;
}

describe('the .docx at its edges: package and page setup', () => {
  it('every part parses, for both documents and both papers, with [Content_Types].xml first', () => {
    for (const document of kinds) {
      for (const paperSize of papers) {
        const parts = buildDocxParts(hostileDoc({ document, paperSize }), template());
        expect([...parts.keys()][0], `${document}/${paperSize}`).toBe('[Content_Types].xml');
        expect(parts.size, `${document}/${paperSize}`).toBeGreaterThanOrEqual(6);
        for (const [name, xml] of parts) {
          expect(name.startsWith('/'), name).toBe(false);
          parse(xml);
        }
      }
    }
  });

  it('the packed file is a real zip: every part comes back and parses', async () => {
    const parts = buildDocxParts(hostileDoc(), template());
    const bytes = writeDocx(parts, { zip: writeZipStore });
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(1000);
    const decoder = new TextDecoder();
    const noInflate = async (): Promise<Uint8Array | null> => null;   // every entry is stored, so none is inflated
    for (const [name, xml] of parts) {
      const raw = await readZipEntry(bytes, name, noInflate);
      expect(raw, `${name} is in the zip`).not.toBeNull();
      const back = decoder.decode(raw as Uint8Array);
      expect(back, `${name} comes back byte for byte`).toBe(xml);
      parse(back);
    }
  });

  it('page size and margins come from the template for A4 and legal, in twips', () => {
    for (const paperSize of papers) {
      const t = template();
      const spec = t.paper.options.find((o) => o.size === paperSize)!;
      const d = new Map(partsOf(hostileDoc({ paperSize }), t)).get('word/document.xml') as Document;
      const sect = els(d, 'w:sectPr');
      expect(sect.length, 'one section properties element').toBe(1);
      const pgSz = (els(sect[0] as Element, 'w:pgSz')[0] as Element);
      expect(Number(pgSz.getAttribute('w:w')), paperSize).toBe(tw(spec.widthMm));
      expect(Number(pgSz.getAttribute('w:h')), paperSize).toBe(tw(spec.heightMm));
      expect(pgSz.getAttribute('w:orient'), 'neither paper is landscape').toBeNull();
      const m = els(sect[0] as Element, 'w:pgMar')[0] as Element;
      expect(Number(m.getAttribute('w:top'))).toBe(tw(t.margins.topMm));
      expect(Number(m.getAttribute('w:right'))).toBe(tw(t.margins.rightMm));
      expect(Number(m.getAttribute('w:bottom'))).toBe(tw(t.margins.bottomMm));
      expect(Number(m.getAttribute('w:left'))).toBe(tw(t.margins.leftMm));
      expect(Number(m.getAttribute('w:header'))).toBe(tw(t.margins.headerMm));
      expect(Number(m.getAttribute('w:footer'))).toBe(tw(t.margins.footerMm));
    }
  });

  it('an empty section and a section of sixty items still leave one sectPr, last in the body', () => {
    const d = new Map(partsOf(hostileDoc(), template())).get('word/document.xml') as Document;
    const body = els(d, 'w:body')[0] as Element;
    expect(els(d, 'w:sectPr').length).toBe(1);
    expect(kids(body).at(-1)?.tagName).toBe('w:sectPr');
    // The empty section opens on a new page but has no block to carry the break: it writes nothing at all, so the
    // body holds exactly the blocks the sections carry and no invented empty paragraph.
    const allowed = ['w:p', 'w:tbl', 'w:bookmarkStart', 'w:bookmarkEnd', 'w:sectPr'];
    expect(kids(body).filter((k) => !allowed.includes(k.tagName)), 'only blocks and bookmark marks').toEqual([]);
    expect(kids(body).filter((k) => k.tagName === 'w:tbl').length, 'two tables').toBe(2);
    for (const p of kids(body).filter((k) => k.tagName === 'w:p')) {
      const carries = text(p) !== '' || els(p, 'w:br').length > 0 || els(p, 'w:pageBreakBefore').length > 0;
      expect(carries, 'a paragraph is only written when it carries text or a break').toBe(true);
    }
  });

  it('a document with no sections at all still writes one well-formed part', () => {
    const doc: CaseDocument = { ...hostileDoc(), sections: [] };
    const parts = buildDocxParts(doc, template());
    const d = parse(parts.get('word/document.xml') as string);
    const body = els(d, 'w:body')[0] as Element;
    expect(els(d, 'w:sectPr').length).toBe(1);
    expect(kids(body).length).toBe(1);
  });
});

describe('the .docx at its edges: OOXML shape', () => {
  it('pPr and rPr come first in w:p and w:r, and tblPr, tblGrid, tr keep their order in w:tbl', () => {
    const parts = partsOf(hostileDoc(), template());
    let seenP = 0;
    let seenR = 0;
    let seenT = 0;
    for (const [name, d] of parts) {
      for (const p of els(d, 'w:p')) {
        // A paragraph may carry no properties at all (a bare page break); when it carries them they come first.
        if (kids(p).some((k) => k.tagName === 'w:pPr')) {
          expect(kids(p)[0]?.tagName, `${name}: w:pPr first in w:p`).toBe('w:pPr');
          seenP += 1;
        }
      }
      for (const r of els(d, 'w:r')) {
        if (kids(r).length === 0) continue;
        const first = kids(r)[0]?.tagName;
        if (first === 'w:rPr') seenR += 1;
        else expect(kids(r).some((k) => k.tagName === 'w:rPr'), `${name}: w:rPr after content`).toBe(false);
      }
      for (const tbl of els(d, 'w:tbl')) {
        const order = kids(tbl).map((k) => k.tagName);
        expect(order[0], `${name}: w:tblPr first`).toBe('w:tblPr');
        expect(order[1], `${name}: w:tblGrid second`).toBe('w:tblGrid');
        expect(order.slice(2).every((k) => k === 'w:tr'), `${name}: only rows after the grid`).toBe(true);
        for (const tr of els(tbl, 'w:tr')) {
          const trKids = kids(tr).map((k) => k.tagName);
          if (trKids.includes('w:trPr')) expect(trKids[0], `${name}: w:trPr first in w:tr`).toBe('w:trPr');
          expect(trKids.filter((k) => k === 'w:tc').length, `${name}: cells in the row`).toBeGreaterThan(0);
          for (const tc of els(tr, 'w:tc')) {
            expect(kids(tc)[0]?.tagName, `${name}: w:tcPr first in w:tc`).toBe('w:tcPr');
          }
        }
        seenT += 1;
      }
    }
    expect(seenP).toBeGreaterThan(200);
    expect(seenR).toBeGreaterThan(200);
    expect(seenT).toBe(2);
  });

  it('table widths stay inside the page: the grid adds up to the text width and no cell asks for more', () => {
    for (const paperSize of papers) {
      const t = template();
      const spec = t.paper.options.find((o) => o.size === paperSize)!;
      const textWidth = tw(spec.widthMm) - tw(t.margins.leftMm) - tw(t.margins.rightMm);
      const d = new Map(partsOf(hostileDoc({ paperSize }), t)).get('word/document.xml') as Document;
      for (const tbl of els(d, 'w:tbl')) {
        const grid = els(tbl, 'w:gridCol').map((g) => Number(g.getAttribute('w:w')));
        expect(grid.length, paperSize).toBe(5);
        expect(grid.reduce((a, b) => a + b, 0), `${paperSize}: the grid fills the text width`).toBe(textWidth);
        expect(grid.every((w) => Number.isInteger(w) && w > 0), 'every column has a width').toBe(true);
        const tblW = els(tbl, 'w:tblW')[0] as Element;
        expect(tblW.getAttribute('w:type')).toBe('pct');
        expect(Number(tblW.getAttribute('w:w')), 'the table asks for no more than the whole width').toBeLessThanOrEqual(5000);
        for (const tcW of els(tbl, 'w:tcW')) {
          expect(tcW.getAttribute('w:type')).toBe('pct');
          expect(Number(tcW.getAttribute('w:w')), 'one cell is never wider than the page').toBeLessThanOrEqual(5000);
        }
        const perRow = els(els(tbl, 'w:tr')[1] as Element, 'w:tcW').map((w) => Number(w.getAttribute('w:w')));
        expect(perRow.reduce((a, b) => a + b, 0), `${paperSize}: a row asks for the whole width`).toBe(5000);
      }
    }
  });

  it('the header row repeats and only the header row carries tblHeader', () => {
    const d = new Map(partsOf(hostileDoc(), template())).get('word/document.xml') as Document;
    const annexures = els(d, 'w:tbl').find((tbl) => text(tbl).includes('Annexure 1:')) as Element;
    const rows = els(annexures, 'w:tr');
    expect(rows.length).toBe(61);
    const flagged = rows.filter((r) => els(r, 'w:tblHeader').length > 0);
    expect(flagged.length, 'one repeating row').toBe(1);
    expect(els(rows[0] as Element, 'w:tblHeader').length, 'the first row repeats').toBe(1);
    expect(els(rows[1] as Element, 'w:tblHeader').length).toBe(0);
    // The repeat mark sits in trPr, which is the first child of the row.
    expect(kids(rows[0] as Element)[0]?.tagName).toBe('w:trPr');
  });

  it('Hindi keeps the template\'s complex-script font, and every rFonts names it for w:cs too', () => {
    const t = template();
    const parts = partsOf(hostileDoc(), t);
    const styles = parts.get('word/styles.xml') as Document;
    const defaults = els(styles, 'w:rPrDefault').flatMap((r) => els(r, 'w:rFonts'));
    expect(defaults.length, 'the document defaults name fonts').toBeGreaterThan(0);
    for (const f of defaults) {
      expect(f.getAttribute('w:cs'), 'complex-script font in the defaults').toBe(t.body.fontFamily);
      expect(f.getAttribute('w:ascii')).toBe(t.body.fontFamily);
    }
    for (const [name, d] of parts) {
      for (const f of els(d, 'w:rFonts')) {
        const cs = f.getAttribute('w:cs');
        expect(cs, `${name}: w:cs is written`).not.toBeNull();
        expect(cs, `${name}: the complex-script font is the template's`).toBe(t.body.fontFamily);
      }
    }
    // A run that carries its own rPr does not drop the font for complex script text.
    const doc = parts.get('word/document.xml') as Document;
    for (const r of els(doc, 'w:r')) {
      const own = els(r, 'w:rFonts');
      if (own.length === 0) continue;
      expect((own[0] as Element).getAttribute('w:cs')).toBe(t.body.fontFamily);
    }
    // The Devanagari arrives untouched, in a paragraph and in a table cell.
    const body = els(doc, 'w:body')[0] as Element;
    expect(text(body)).toContain(HINDI);
    expect(text(els(doc, 'w:tbl')[0] as Element).length, 'the table kept its text').toBeGreaterThan(1000);
  });

  it('bookmark ids are unique, and bookmark names are unique and at most forty characters', () => {
    // Names shaped the way buildDocument shapes them: a letter first, then letters, digits and underscores.
    const long = `facts_${'p'.repeat(40)}`.slice(0, 36);
    const base = hostileDoc();
    const withLong = { ...base, sections: base.sections.map((s) => s.id === 's1'
      ? { ...s, blocks: s.blocks.map((b) => (b.kind === 'paragraph' && b.id === 'p2' ? { ...b, bookmark: long } : b)) }
      : s) };
    const d = new Map(partsOf(withLong, template())).get('word/document.xml') as Document;
    const starts = els(d, 'w:bookmarkStart');
    const names = starts.map((s) => String(s.getAttribute('w:name')));
    const ids = starts.map((s) => String(s.getAttribute('w:id')));
    expect(names.length).toBeGreaterThanOrEqual(3);
    expect(new Set(names).size, 'no two bookmarks share a name').toBe(names.length);
    expect(new Set(ids).size, 'no two bookmarks share an id').toBe(ids.length);
    expect(names.filter((n) => n.length > 40), 'Word refuses a name past forty characters').toEqual([]);
    expect(names.filter((n) => !/^[A-Za-z][A-Za-z0-9_]*$/.test(n)), 'a name Word accepts').toEqual([]);
    const ends = els(d, 'w:bookmarkEnd').map((e) => String(e.getAttribute('w:id')));
    expect([...ends].sort(), 'every start is closed by its own end').toEqual([...ids].sort());
  });

  it('no table cell is left without a paragraph, even where the cell prints nothing', () => {
    const doc = hostileDoc({ livePageRefs: false });
    const d = new Map(partsOf(doc, template())).get('word/document.xml') as Document;
    const cells = els(d, 'w:tc');
    expect(cells.length).toBeGreaterThan(1000);
    for (const tc of cells) {
      expect(els(tc, 'w:p').length, 'a cell holds at least one paragraph').toBeGreaterThan(0);
      expect(kids(tc).filter((k) => k.tagName !== 'w:tcPr' && k.tagName !== 'w:p'), 'cells hold paragraphs only').toEqual([]);
    }
  });
});

describe('the .docx at its edges: content', () => {
  it('two hundred dates keep every row, every cell and the exact text', () => {
    const d = new Map(partsOf(hostileDoc(), template())).get('word/document.xml') as Document;
    const dates = els(d, 'w:tbl').find((tbl) => text(tbl).includes('Date 1:')) as Element;
    const rows = els(dates, 'w:tr');
    expect(rows.length).toBe(201);
    for (const row of rows) expect(els(row, 'w:tc').length, 'five cells in every row').toBe(5);
    const second = els(rows[1] as Element, 'w:tc').map(text);
    expect(second[0]).toBe('1');
    expect(second[1]).toBe(`Date 1: ${LONG_TITLE} ${WORD_400}`);
    expect(second[3]).toBe(`${HINDI} ${MIXED}`);
    const last = els(rows.at(-1) as Element, 'w:tc').map(text);
    expect(last[0]).toBe('200');
    expect(last[1]?.startsWith('Date 200:')).toBe(true);
  });

  it('one word of four hundred letters is written whole and unbroken', () => {
    const xml = buildDocxParts(hostileDoc(), template()).get('word/document.xml') as string;
    expect(xml).toContain(WORD_400);
    const d = parse(xml);
    const found = els(d, 'w:t').filter((t) => (t.textContent ?? '').includes(WORD_400));
    expect(found.length, 'the long word sits in one text node').toBeGreaterThan(0);
    for (const t of found) expect((t.textContent ?? '').includes('Q'.repeat(401))).toBe(false);
  });

  it('sixty annexures with long titles and more than twenty-seven lettered items all arrive', () => {
    const d = new Map(partsOf(hostileDoc(), template())).get('word/document.xml') as Document;
    const annexures = els(d, 'w:tbl').find((tbl) => text(tbl).includes('Annexure 1:')) as Element;
    const rows = els(annexures, 'w:tr');
    expect(rows.length, 'a header row and sixty rows').toBe(61);
    for (const [i, row] of rows.slice(1).entries()) {
      const cells = els(row, 'w:tc').map(text);
      expect(cells[0]).toBe(String(i + 1));
      // "&" and "<" come back as themselves: what was escaped in the XML is the character in the document.
      expect(cells[1]).toBe(`Annexure ${i + 1}: ${LONG_TITLE}`);
    }
    const body = text(els(d, 'w:body')[0] as Element);
    const lettered = LETTERS.filter((label) => body.includes(`${label} `));
    expect(lettered.length, 'every lettered label is printed as text').toBe(60);
    expect(body).toContain('ZZ.');
    expect(body, 'a label past Z is one word, not two letters apart').not.toContain('Z Z.');
  });

  it('quotes, "&", "<", emoji and control characters leave a part that still parses', () => {
    const xml = buildDocxParts(hostileDoc(), template()).get('word/document.xml') as string;
    expect(xml).toContain('&amp;');
    expect(xml).toContain('&lt;');
    expect(xml).toContain('&quot;');
    expect(xml).not.toContain(String.fromCharCode(1));
    expect(xml).not.toContain(String.fromCharCode(7));
    const d = parse(xml);
    const body = text(els(d, 'w:body')[0] as Element);
    expect(body).toContain(MIXED);
    expect(body).toContain(EMOJI);
    expect(body, 'the control characters are dropped, the words they sat between stay').toContain('ZorvanQuillfeather');
  });

  it('page fields pointing at removed paragraphs print blank, and Word is not asked to refresh', () => {
    const d = new Map(partsOf(hostileDoc({ livePageRefs: false }), template())).get('word/document.xml') as Document;
    expect(els(d, 'w:fldSimple').length, 'no field without a target').toBe(0);
    const dates = els(d, 'w:tbl').find((tbl) => text(tbl).includes('Date 1:')) as Element;
    for (const row of els(dates, 'w:tr').slice(1)) {
      expect(text(els(row, 'w:tc')[4] as Element), 'the leaf column is blank').toBe('');
    }
  });

  it('a live page field is a PAGEREF with \\h, and settings ask Word to refresh it', () => {
    const p = buildDocxParts(hostileDoc({ livePageRefs: true }), template());
    const d = parse(p.get('word/document.xml') as string);
    const instrs = els(d, 'w:fldSimple').map((f) => (f.getAttribute('w:instr') ?? '').trim());
    expect(instrs.length).toBeGreaterThan(0);
    for (const i of instrs) expect(i).toMatch(/^PAGEREF facts_p1\b.*\\h$/);
    const upd = els(parse(p.get('word/settings.xml') as string), 'w:updateFields');
    expect(upd.length).toBe(1);
    expect(['true', '1', null]).toContain(upd[0]?.getAttribute('w:val'));
  });
});

describe('the .docx at its edges: text the writer must not flatten', () => {
  it.fails('DEFECT: a line break or a tab inside a run survives as a break and a tab', () => {
    // Input: one run whose text holds a newline and a tab, as pasted from a party's address.
    // Now: both are written into w:t as raw whitespace, which Word prints as a space, so three lines of an address
    // come out on one line.
    const doc = hostileDoc();
    const withBreak = { ...doc, sections: doc.sections.map((s) => s.id === 's1'
      ? { ...s, blocks: s.blocks.map((b) => (b.kind === 'paragraph' && b.id === 'p2'
        ? { ...b, runs: [{ text: `Line one\nLine two\tLine three`, use: null, bold: false, italic: false }] } : b)) }
      : s) };
    const d = new Map(partsOf(withBreak, template())).get('word/document.xml') as Document;
    const run = els(d, 'w:r').find((r) => text(r).startsWith('Line one')) as Element;
    expect(run, 'the run is written').toBeDefined();
    expect(els(run, 'w:br').length, 'the newline is a Word line break').toBe(1);
    expect(els(run, 'w:tab').length, 'the tab is a Word tab').toBe(1);
  });
});
