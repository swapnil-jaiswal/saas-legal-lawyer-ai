import { describe, expect, it } from 'vitest';
import { buildDocxParts, escapeXml } from './docxXml';
import { writeDocx } from './docxPackage';
import { readZipEntry, writeZipStore } from './zip';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument, DocBlock } from '@arzi/core/document';
import type { PaperSize } from '@arzi/core/types';

// A made-up template: every value here is invented for the test, none is a court fact.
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
    paper: { options: [{ size: 'A4', widthMm: 203, heightMm: 289 }, { size: 'legal', widthMm: 217, heightMm: 351 }], defaultSize: 'A4' },
    margins: { topMm: 31, bottomMm: 22, leftMm: 37.5, rightMm: 19, headerMm: 11, footerMm: 9 },
    body: { fontFamily: 'Quillface Serif', fontSizePt: 11.5, lineSpacingMultiple: 1.5, spaceAfterPt: 6, firstLineIndentMm: 12, alignment: 'justify' },
    headings: { fontSizePt: 14, align: 'center' },
    emphasis: { bold: ['heading'], italic: ['extract'], neverItalic: [] },
    header: null,
    footer: null,
    pageNumbers: { show: false, place: 'footer_center', startAt: 1, numberIndexPages: true },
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

const RUN_TEXT = 'The petitioner Zorvan Quillfeather & Sons <Ltd> said "yes" and it\'s done';
function doc(o: { paperSize?: PaperSize; pageRef?: boolean; pageTarget?: string; extraBlocks?: DocBlock[];
  confirmed?: readonly { citation: string; confirmedAt: string }[] } = {}): CaseDocument {
  const pageRef = o.pageRef ?? true;
  const pageTarget = o.pageTarget ?? 'para_4';
  return {
    kind: 'case-document', version: 1, document: 'petition', title: 'Test draft', templateId: 'test-made-up', templateRevision: 7,
    paperSize: o.paperSize ?? 'A4', builtAt: '2026-01-02T03:04:05Z', warnings: [],
    bookmarks: ['sec_facts', 'para_4', 'tbl_index'],
    ...(o.confirmed === undefined ? {} : { confirmedCitations: o.confirmed }),
    sections: [
      { id: 's1', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [
        { kind: 'heading', id: 'h1', label: null, runs: [{ text: 'FACTS', use: 'heading', bold: true, italic: false }],
          align: 'center', keepWithNext: true, bookmark: 'sec_facts' },
        { kind: 'paragraph', id: 'p4', label: '4.', runs: [
          { text: RUN_TEXT, use: null, bold: false, italic: false },
          { text: ' extract words ', use: 'extract', bold: true, italic: true },
        ], align: 'justify', keepWithNext: false, bookmark: 'para_4' },
        { kind: 'pageBreak', id: 'b1' },
        ...(o.extraBlocks ?? []),
      ] },
      { id: 's2', sectionId: null, part: 'index', startOnNewPage: true, blocks: [
        { kind: 'table', id: 't1', bookmark: 'tbl_index', columns: cols.map(({ label, widthPct, align }) => ({ label, widthPct, align })),
          rows: [
            { header: true, cells: cols.map((c) => ({ value: { text: c.label }, bold: true })) },
            { header: false, cells: [
              { value: { text: '1' }, bold: false }, { value: { text: 'Memo of parties' }, bold: false },
              { value: { text: '01-02-2020' }, bold: false }, { value: { text: 'Exhibit B' }, bold: false },
              { value: pageRef ? { pageRef: pageTarget } : { text: '' }, bold: false },
            ] },
          ] },
      ] },
    ],
  };
}

const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0);
  return d;
};
const els = (n: Document | Element, tag: string): Element[] => Array.from(n.getElementsByTagName(tag));
const at = <T,>(a: readonly T[], i: number): T => { expect(a.length, `item ${i}`).toBeGreaterThan(i); return a[i] as T; };
const kids = (n: Element): Element[] => Array.from(n.children);
const tw = (mm: number) => Math.round((mm / 25.4) * 1440);
const part = (p: ReadonlyMap<string, string>, name: string): Document => {
  const x = p.get(name);
  expect(x, name).toBeTypeOf('string');
  return parse(x as string);
};
const text = (n: Element): string => els(n, 'w:t').map((t) => t.textContent ?? '').join('');
const REQUIRED = ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/settings.xml', 'word/_rels/document.xml.rels'];

// Schema (ECMA-376) child order of the property elements we may meet.
const PPR = ['w:pStyle', 'w:keepNext', 'w:keepLines', 'w:pageBreakBefore', 'w:framePr', 'w:widowControl', 'w:numPr',
  'w:suppressLineNumbers', 'w:pBdr', 'w:shd', 'w:tabs', 'w:suppressAutoHyphens', 'w:kinsoku', 'w:wordWrap', 'w:overflowPunct',
  'w:topLinePunct', 'w:autoSpaceDE', 'w:autoSpaceDN', 'w:bidi', 'w:adjustRightInd', 'w:snapToGrid', 'w:spacing', 'w:ind',
  'w:contextualSpacing', 'w:mirrorIndents', 'w:suppressOverlap', 'w:jc', 'w:textDirection', 'w:textAlignment',
  'w:textboxTightWrap', 'w:outlineLvl', 'w:divId', 'w:cnfStyle', 'w:rPr', 'w:sectPr', 'w:pPrChange'];
const RPR = ['w:rStyle', 'w:rFonts', 'w:b', 'w:bCs', 'w:i', 'w:iCs', 'w:caps', 'w:smallCaps', 'w:strike', 'w:dstrike', 'w:outline',
  'w:shadow', 'w:emboss', 'w:imprint', 'w:noProof', 'w:snapToGrid', 'w:vanish', 'w:webHidden', 'w:color', 'w:spacing', 'w:w',
  'w:kern', 'w:position', 'w:sz', 'w:szCs', 'w:highlight', 'w:u', 'w:effect', 'w:bdr', 'w:shd', 'w:fitText', 'w:vertAlign',
  'w:rtl', 'w:cs', 'w:em', 'w:lang', 'w:eastAsianLayout', 'w:specVanish', 'w:oMath', 'w:rPrChange'];
const SECT = ['w:headerReference|w:footerReference', 'w:footnotePr', 'w:endnotePr', 'w:type', 'w:pgSz', 'w:pgMar', 'w:paperSrc',
  'w:pgBorders', 'w:lnNumType', 'w:pgNumType', 'w:cols', 'w:formProt', 'w:vAlign', 'w:noEndnote', 'w:titlePg', 'w:textDirection',
  'w:bidi', 'w:rtlGutter', 'w:docGrid', 'w:printerSettings', 'w:sectPrChange'];
function checkOrder(parent: Element, order: string[]) {
  const rank = (n: string) => order.findIndex((o) => o.split('|').includes(n));
  const ranks = kids(parent).map((k) => rank(k.tagName));
  expect(ranks, `${parent.tagName}: ${kids(parent).map((k) => k.tagName).join(',')}`).not.toContain(-1);
  expect(ranks, `${parent.tagName}: ${kids(parent).map((k) => k.tagName).join(',')}`).toEqual([...ranks].sort((a, b) => a - b));
}

describe('buildDocxParts: package parts', () => {
  it('has every required part, [Content_Types].xml first, and every part is well-formed XML', () => {
    const p = buildDocxParts(doc(), template());
    expect([...p.keys()][0]).toBe('[Content_Types].xml');
    for (const r of REQUIRED) expect(p.has(r), r).toBe(true);
    for (const [name, xml] of p) {
      expect(name.startsWith('/'), name).toBe(false);
      parse(xml);
    }
  });

  it('adds no header or footer part when the template has none and page numbers are hidden', () => {
    const p = buildDocxParts(doc(), template());
    expect([...p.keys()].filter((k) => /header|footer/i.test(k))).toEqual([]);
    const d = part(p, 'word/document.xml');
    expect(els(d, 'w:headerReference').length + els(d, 'w:footerReference').length).toBe(0);
  });

  it('content types cover every part and document rels point at parts that exist', () => {
    const p = buildDocxParts(doc(), template({ footer: { lines: ['Mirel Tandakar footer'], align: 'left' },
      pageNumbers: { show: true, place: 'footer_center', startAt: 1, numberIndexPages: true } }));
    const ct = part(p, '[Content_Types].xml');
    const overrides = els(ct, 'Override').map((o) => o.getAttribute('PartName'));
    const defaults = els(ct, 'Default').map((o) => o.getAttribute('Extension'));
    for (const name of [...p.keys()].filter((k) => k !== '[Content_Types].xml')) {
      const ext = name.split('.').pop() ?? '';
      expect(overrides.includes(`/${name}`) || defaults.includes(ext), name).toBe(true);
    }
    expect(overrides).toContain('/word/document.xml');
    const root = part(p, '_rels/.rels');
    expect(els(root, 'Relationship').map((r) => r.getAttribute('Target')?.replace(/^\//, ''))).toContain('word/document.xml');
    const rels = els(part(p, 'word/_rels/document.xml.rels'), 'Relationship');
    const ids = rels.map((r) => r.getAttribute('Id'));
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of rels) {
      if (r.getAttribute('TargetMode') === 'External') continue;
      expect(p.has(`word/${r.getAttribute('Target')}`), String(r.getAttribute('Target'))).toBe(true);
    }
    const d = part(p, 'word/document.xml');
    const refs = [...els(d, 'w:headerReference'), ...els(d, 'w:footerReference')];
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) expect(ids).toContain(ref.getAttribute('r:id'));
  });
});

describe('buildDocxParts: page setup', () => {
  for (const size of ['A4', 'legal'] as const) {
    it(`page size and margins in twips from the template for ${size}`, () => {
      const t = template();
      const spec = t.paper.options.find((o) => o.size === size)!;
      const d = part(buildDocxParts(doc({ paperSize: size }), t), 'word/document.xml');
      const sect = els(d, 'w:sectPr');
      expect(sect.length).toBe(1);
      const pgSz = at(els(at(sect, 0), 'w:pgSz'), 0);
      expect(Number(pgSz.getAttribute('w:w'))).toBe(tw(spec.widthMm));
      expect(Number(pgSz.getAttribute('w:h'))).toBe(tw(spec.heightMm));
      const m = at(els(at(sect, 0), 'w:pgMar'), 0);
      expect(Number(m.getAttribute('w:top'))).toBe(tw(t.margins.topMm));
      expect(Number(m.getAttribute('w:bottom'))).toBe(tw(t.margins.bottomMm));
      expect(Number(m.getAttribute('w:left'))).toBe(tw(t.margins.leftMm));
      expect(Number(m.getAttribute('w:right'))).toBe(tw(t.margins.rightMm));
      expect(Number(m.getAttribute('w:header'))).toBe(tw(t.margins.headerMm));
      expect(Number(m.getAttribute('w:footer'))).toBe(tw(t.margins.footerMm));
    });
  }

  it('keeps a document with no stored paper size on A4, never the template default', () => {
    const t = template({
      paper: {
        options: [{ size: 'A4', widthMm: 203, heightMm: 289 }, { size: 'legal', widthMm: 217, heightMm: 351 }],
        defaultSize: 'legal',
      },
    });
    const legacy = { ...doc(), paperSize: undefined } as unknown as CaseDocument;
    const d = part(buildDocxParts(legacy, t), 'word/document.xml');
    const sect = els(d, 'w:sectPr');
    const pgSz = at(els(at(sect, 0), 'w:pgSz'), 0);
    const a4 = t.paper.options.find((o) => o.size === 'A4')!;
    expect(Number(pgSz.getAttribute('w:w'))).toBe(tw(a4.widthMm));
    expect(Number(pgSz.getAttribute('w:h'))).toBe(tw(a4.heightMm));
  });

  it('exactly one sectPr, the last child of the body', () => {
    const d = part(buildDocxParts(doc(), template()), 'word/document.xml');
    const body = at(els(d, 'w:body'), 0);
    expect(els(d, 'w:sectPr').length).toBe(1);
    expect(kids(body).at(-1)?.tagName).toBe('w:sectPr');
  });

  it('font family and size (half-points) come from the template', () => {
    const t = template();
    const p = buildDocxParts(doc(), t);
    const all = [part(p, 'word/styles.xml'), part(p, 'word/document.xml')];
    const fonts = all.flatMap((d) => els(d, 'w:rFonts')).map((f) => f.getAttribute('w:ascii'));
    expect(fonts).toContain(t.body.fontFamily);
    const sizes = all.flatMap((d) => els(d, 'w:sz')).map((s) => s.getAttribute('w:val'));
    expect(sizes).toContain(String(t.body.fontSizePt * 2));
    expect(sizes).toContain(String(t.headings.fontSizePt * 2));
    const other = template({ body: { ...t.body, fontFamily: 'Tandakar Mono', fontSizePt: 13 } });
    const s2 = buildDocxParts(doc(), other);
    const all2 = [part(s2, 'word/styles.xml'), part(s2, 'word/document.xml')];
    expect(all2.flatMap((d) => els(d, 'w:rFonts')).map((f) => f.getAttribute('w:ascii'))).toContain('Tandakar Mono');
    expect(all2.flatMap((d) => els(d, 'w:sz')).map((s) => s.getAttribute('w:val'))).toContain('26');
  });

  it('pPr, rPr and sectPr children follow the schema order in document and styles', () => {
    const p = buildDocxParts(doc(), template({ footer: { lines: ['Mirel Tandakar footer'], align: 'left' },
      pageNumbers: { show: true, place: 'footer_right', startAt: 3, numberIndexPages: true } }));
    let seen = 0;
    for (const name of [...p.keys()].filter((k) => k.startsWith('word/') && k.endsWith('.xml') && !k.includes('_rels'))) {
      const d = part(p, name);
      for (const e of els(d, 'w:pPr')) { checkOrder(e, PPR); seen++; }
      for (const e of els(d, 'w:rPr')) { checkOrder(e, RPR); seen++; }
      for (const e of els(d, 'w:sectPr')) { checkOrder(e, SECT); seen++; }
    }
    expect(seen).toBeGreaterThan(3);
  });
});

describe('buildDocxParts: content', () => {
  it('keeps the run text whole, escaped in the XML and with spaces preserved', () => {
    const xml = buildDocxParts(doc(), template()).get('word/document.xml') as string;
    expect(xml).toContain('Zorvan Quillfeather &amp; Sons &lt;Ltd&gt;');
    const d = parse(xml);
    const body = text(at(els(d, 'w:body'), 0));
    expect(body).toContain(RUN_TEXT + ' extract words ');
    for (const t of els(d, 'w:t')) {
      const s = t.textContent ?? '';
      if (s !== s.trim()) expect(t.getAttribute('xml:space'), JSON.stringify(s)).toBe('preserve');
    }
  });

  it('golden paragraph: the label is literal text before the runs, never Word numbering', () => {
    const d = part(buildDocxParts(doc(), template()), 'word/document.xml');
    const para = els(d, 'w:p').find((p) => text(p).includes('Zorvan'))!;
    expect(text(para).replace(/^4\.\s*/, '')).toBe(RUN_TEXT + ' extract words ');
    expect(text(para).startsWith('4.')).toBe(true);
    expect(els(d, 'w:numPr').length).toBe(0);
    expect(els(d, 'w:jc').map((j) => j.getAttribute('w:val'))).not.toContain('justify');
    expect(at(els(para, 'w:jc'), 0)?.getAttribute('w:val')).toBe('both');
  });

  it('golden table row: cells in order, widths in fiftieths of a percent summing to 5000', () => {
    const d = part(buildDocxParts(doc({ pageRef: false }), template()), 'word/document.xml');
    const tbl = els(d, 'w:tbl');
    expect(tbl.length).toBe(1);
    const rows = els(at(tbl, 0), 'w:tr');
    expect(rows.length).toBe(2);
    expect(els(at(rows, 0), 'w:tc').map(text)).toEqual(['No', 'What', 'When', 'Mark', 'Leaf']);
    expect(els(at(rows, 1), 'w:tc').map(text)).toEqual(['1', 'Memo of parties', '01-02-2020', 'Exhibit B', '']);
    const pct = els(at(rows, 1), 'w:tcW').filter((w) => w.getAttribute('w:type') === 'pct').map((w) => Number(w.getAttribute('w:w')));
    const widths = pct.length ? pct : els(at(tbl, 0), 'w:gridCol').map((g) => Number(g.getAttribute('w:w')));
    expect(widths.reduce((a, b) => a + b, 0)).toBe(5000);
    expect(widths[1]).toBe(Math.round(45.5 * 50));
  });

  it('a run marked bold for a use the template does not allow is written not bold; allowed emphasis stays', () => {
    const d = part(buildDocxParts(doc(), template()), 'word/document.xml');
    const runs = els(d, 'w:r');
    const extract = runs.find((r) => text(r).includes('extract words'))!;
    expect(els(extract, 'w:b').filter((b) => b.getAttribute('w:val') !== 'false' && b.getAttribute('w:val') !== '0').length).toBe(0);
    expect(els(extract, 'w:i').length).toBe(1);
    const heading = runs.find((r) => text(r) === 'FACTS')!;
    expect(els(heading, 'w:b').length).toBe(1);
    const plain = runs.find((r) => text(r).includes('Zorvan'))!;
    expect(els(plain, 'w:b').length + els(plain, 'w:i').length).toBe(0);
  });

  it('bookmarks: every document bookmark once, unique ids, each start closed by its end', () => {
    const d = part(buildDocxParts(doc(), template()), 'word/document.xml');
    const starts = els(d, 'w:bookmarkStart');
    const ends = els(d, 'w:bookmarkEnd');
    expect(starts.map((s) => s.getAttribute('w:name')).sort()).toEqual(['para_4', 'sec_facts', 'tbl_index']);
    const ids = starts.map((s) => s.getAttribute('w:id'));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ends.map((e) => e.getAttribute('w:id')).sort()).toEqual([...ids].sort());
  });

  it('a pageRef cell is a w:fldSimple PAGEREF to the bookmark with \\h, and settings never ask Word to update fields', () => {
    const p = buildDocxParts(doc(), template());
    const d = part(p, 'word/document.xml');
    const f = els(d, 'w:fldSimple').map((x) => (x.getAttribute('w:instr') ?? '').trim());
    expect(f.some((i) => /^PAGEREF\s+para_4\b.*\\h/.test(i))).toBe(true);
    const row = at(els(d, 'w:tr'), 1);
    expect(els(at(els(row, 'w:tc'), 4), 'w:fldSimple').length).toBe(1);
    // No updateFields: Word must not ask on opening whether to update the fields. The field keeps a blank result and
    // the advocate fills it with Ctrl+A and then F9.
    expect(els(part(p, 'word/settings.xml'), 'w:updateFields').length).toBe(0);
    expect(p.get('word/settings.xml')).not.toContain('updateFields');
    expect(p.get('word/settings.xml')).not.toContain('dirty');
  });

  it('no PAGEREF means no updateFields in settings either', () => {
    const p = buildDocxParts(doc({ pageRef: false }), template());
    expect(p.get('word/document.xml')).not.toContain('PAGEREF');
    const upd = els(part(p, 'word/settings.xml'), 'w:updateFields');
    expect(upd.length).toBe(0);
  });

  it('page breaks are written as Word page breaks', () => {
    const d = part(buildDocxParts(doc(), template()), 'word/document.xml');
    const brs = els(d, 'w:br').filter((b) => b.getAttribute('w:type') === 'page');
    const before = els(d, 'w:pageBreakBefore');
    expect(brs.length + before.length).toBeGreaterThanOrEqual(2);   // the pageBreak block and the new-page section
    expect(brs.length).toBeGreaterThanOrEqual(1);
  });
});

describe('buildDocxParts: header, footer, page numbers', () => {
  const instrs = (d: Document) => [...els(d, 'w:fldSimple').map((f) => f.getAttribute('w:instr') ?? ''),
    ...els(d, 'w:instrText').map((f) => f.textContent ?? '')].map((s) => s.trim());

  it('page numbers in the footer give a footer part with a PAGE field, referenced from the sectPr', () => {
    const p = buildDocxParts(doc(), template({ pageNumbers: { show: true, place: 'footer_center', startAt: 1, numberIndexPages: true } }));
    const footers = [...p.keys()].filter((k) => /^word\/footer\d*\.xml$/.test(k));
    expect(footers.length).toBeGreaterThanOrEqual(1);
    expect(footers.some((f) => instrs(part(p, f)).some((i) => /^PAGE\b/.test(i)))).toBe(true);
    expect([...p.keys()].filter((k) => /^word\/header/.test(k))).toEqual([]);
    expect(els(part(p, 'word/document.xml'), 'w:footerReference').length).toBeGreaterThanOrEqual(1);
  });

  it('page numbers in the header put PAGE in a header part', () => {
    const p = buildDocxParts(doc(), template({ pageNumbers: { show: true, place: 'header_right', startAt: 1, numberIndexPages: true } }));
    const headers = [...p.keys()].filter((k) => /^word\/header\d*\.xml$/.test(k));
    expect(headers.some((h) => instrs(part(p, h)).some((i) => /^PAGE\b/.test(i)))).toBe(true);
  });

  it('template header lines appear in a header part even without page numbers', () => {
    const p = buildDocxParts(doc(), template({ header: { lines: ['Mirel Tandakar & co'], align: 'right' } }));
    const headers = [...p.keys()].filter((k) => /^word\/header\d*\.xml$/.test(k));
    expect(headers.length).toBe(1);
    expect(text(part(p, at(headers, 0)).documentElement)).toBe('Mirel Tandakar & co');
  });
});

describe('buildDocxParts: required attributes and child order (ECMA-376)', () => {
  // Every element the writer may emit, with the attributes the schema requires. An empty list means the element
  // takes none, which is a decision, not an omission.
  const REQUIRED_ATTRS: Readonly<Record<string, readonly string[]>> = {
    Types: [], Default: ['Extension', 'ContentType'], Override: ['PartName', 'ContentType'],
    Relationships: [], Relationship: ['Id', 'Type', 'Target'],
    'w:document': [], 'w:body': [], 'w:p': [], 'w:pPr': [], 'w:pStyle': ['w:val'], 'w:keepNext': [],
    'w:pageBreakBefore': [], 'w:spacing': ['w:after', 'w:line', 'w:lineRule'], 'w:ind': ['w:firstLine'],
    'w:jc': ['w:val'], 'w:r': [], 'w:rPr': [], 'w:b': [], 'w:bCs': [], 'w:i': [], 'w:iCs': [], 'w:t': [],
    'w:bookmarkStart': ['w:id', 'w:name'], 'w:bookmarkEnd': ['w:id'],
    'w:tbl': [], 'w:tblPr': [], 'w:tblW': ['w:w', 'w:type'], 'w:tblLayout': ['w:type'], 'w:tblGrid': [],
    'w:gridCol': ['w:w'], 'w:tr': [], 'w:trPr': [], 'w:cantSplit': [], 'w:tblHeader': [], 'w:tc': [], 'w:tcPr': [],
    'w:tcW': ['w:w', 'w:type'], 'w:fldSimple': ['w:instr'], 'w:br': [],
    'w:sectPr': [], 'w:headerReference': ['w:type', 'r:id'], 'w:footerReference': ['w:type', 'r:id'],
    'w:pgSz': ['w:w', 'w:h'], 'w:pgMar': ['w:top', 'w:right', 'w:bottom', 'w:left', 'w:header', 'w:footer', 'w:gutter'],
    'w:pgNumType': ['w:start'],
    'w:styles': [], 'w:docDefaults': [], 'w:rPrDefault': [], 'w:pPrDefault': [],
    'w:style': ['w:type', 'w:styleId'], 'w:name': ['w:val'], 'w:basedOn': ['w:val'], 'w:next': ['w:val'],
    'w:qFormat': [], 'w:rFonts': ['w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'], 'w:sz': ['w:val'],
    'w:szCs': ['w:val'], 'w:color': ['w:val'], 'w:settings': [], 'w:updateFields': ['w:val'], 'w:compat': [], 'w:doNotExpandShiftReturn': [],
    'w:compatSetting': ['w:name', 'w:uri', 'w:val'], 'w:keepLines': [], 'w:widowControl': [],
    'w:hdr': [], 'w:ftr': [], 'w:lang': ['w:bidi'],
    'w:outlineLvl': ['w:val'], 'w:pBdr': [], 'w:bottom': ['w:val', 'w:sz', 'w:space', 'w:color'],
    'w:tblBorders': [], 'w:top': ['w:val', 'w:sz', 'w:space', 'w:color'], 'w:left': ['w:val', 'w:sz', 'w:space', 'w:color'],
    'w:right': ['w:val', 'w:sz', 'w:space', 'w:color'], 'w:insideH': ['w:val', 'w:sz', 'w:space', 'w:color'],
    'w:insideV': ['w:val', 'w:sz', 'w:space', 'w:color'],
    'cp:coreProperties': [], 'dc:title': [], 'dc:creator': [], 'dc:language': [],
    'dcterms:created': ['xsi:type'], 'dcterms:modified': ['xsi:type'],
    Properties: [], Application: [], DocSecurity: [], ScaleCrop: [], LinksUpToDate: [], SharedDoc: [],
    HyperlinksChanged: [], AppVersion: [],
  };
  const TBLPR = ['w:tblStyle', 'w:tblpPr', 'w:tblOverlap', 'w:bidiVisual', 'w:tblStyleRowBandSize',
    'w:tblStyleColBandSize', 'w:tblW', 'w:jc', 'w:tblCellSpacing', 'w:tblInd', 'w:tblBorders', 'w:shd',
    'w:tblLayout', 'w:tblCellMar', 'w:tblLook', 'w:tblCaption', 'w:tblDescription'];
  const TCPR = ['w:cnfStyle', 'w:tcW', 'w:gridSpan', 'w:hMerge', 'w:vMerge', 'w:tcBorders', 'w:shd', 'w:noWrap',
    'w:tcMar', 'w:textDirection', 'w:tcFitText', 'w:vAlign', 'w:hideMark'];
  const TRPR = ['w:cnfStyle', 'w:divId', 'w:gridBefore', 'w:gridAfter', 'w:wBefore', 'w:wAfter', 'w:cantSplit',
    'w:trHeight', 'w:tblHeader', 'w:tblCellSpacing', 'w:jc', 'w:hidden'];
  const STYLE = ['w:name', 'w:aliases', 'w:basedOn', 'w:next', 'w:link', 'w:autoRedefine', 'w:hidden',
    'w:uiPriority', 'w:semiHidden', 'w:unhideWhenUsed', 'w:qFormat', 'w:locked', 'w:uiPriority',
    'w:rsid', 'w:pPr', 'w:rPr', 'w:tblPr', 'w:trPr', 'w:tcPr'];

  const full = () => template({ footer: { lines: ['Mirel Tandakar footer'], align: 'left' },
    pageNumbers: { show: true, place: 'footer_right', startAt: 3, numberIndexPages: true } });

  it('every element we write carries every attribute the schema requires, and none is missing', () => {
    const p = buildDocxParts(doc(), full());
    for (const [name, xml] of p) {
      const d = parse(xml);
      const all = [d.documentElement, ...Array.from(d.getElementsByTagName('*'))];
      for (const el of all) {
        const tag = el.tagName;
        expect(Object.prototype.hasOwnProperty.call(REQUIRED_ATTRS, tag), `${name}: ${tag} is not in the checked list`).toBe(true);
        for (const a of REQUIRED_ATTRS[tag] ?? []) {
          expect(el.getAttribute(a), `${name}: ${tag}@${a}`).not.toBeNull();
          expect(String(el.getAttribute(a)).trim(), `${name}: ${tag}@${a} is empty`).not.toBe('');
        }
      }
    }
    const main = parse(p.get('word/document.xml') as string).documentElement;
    expect(main.getAttribute('xmlns:w')).toBe('http://schemas.openxmlformats.org/wordprocessingml/2006/main');
  });

  it('the margin element writes the required gutter, zero when the template carries none', () => {
    const sect = at(els(part(buildDocxParts(doc(), full()), 'word/document.xml'), 'w:sectPr'), 0);
    expect(at(els(sect, 'w:pgMar'), 0).getAttribute('w:gutter')).toBe('0');
  });

  it('a template that carries a gutter value has it written in twips', () => {
    const t = template({ margins: { ...template().margins, gutterMm: 5 } as CourtTemplateV1['margins'] });
    const sect = at(els(part(buildDocxParts(doc(), t), 'word/document.xml'), 'w:sectPr'), 0);
    expect(at(els(sect, 'w:pgMar'), 0).getAttribute('w:gutter')).toBe(String(tw(5)));
  });

  it('w:tblPr, w:trPr, w:tcPr and w:style children follow the schema order', () => {
    const p = buildDocxParts(doc(), full());
    let seen = 0;
    for (const name of [...p.keys()].filter((k) => k.startsWith('word/') && k.endsWith('.xml') && !k.includes('_rels'))) {
      const d = part(p, name);
      for (const e of els(d, 'w:tblPr')) { checkOrder(e, TBLPR); seen++; }
      for (const e of els(d, 'w:trPr')) { checkOrder(e, TRPR); seen++; }
      for (const e of els(d, 'w:tcPr')) { checkOrder(e, TCPR); seen++; }
      for (const e of els(d, 'w:style')) { checkOrder(e, STYLE); seen++; }
    }
    expect(seen).toBeGreaterThan(5);
  });
});

describe('buildDocxParts: emphasis and styles', () => {
  const styleOf = (t: CourtTemplateV1, id: string): Element =>
    at(els(part(buildDocxParts(doc(), t), 'word/styles.xml'), 'w:style').filter((s) => s.getAttribute('w:styleId') === id), 0);

  it('the heading style adds no bold when the template does not allow it, and the heading prints plain', () => {
    const noBold = template({ emphasis: { bold: ['index'], italic: ['extract'], neverItalic: [] } });
    const b = els(styleOf(noBold, 'Heading1'), 'w:b');
    expect(b.length, 'the style states its bold value').toBe(1);
    expect(['0', 'false']).toContain(at(b, 0).getAttribute('w:val'));
    const h = els(part(buildDocxParts(doc(), noBold), 'word/document.xml'), 'w:r').find((r) => text(r) === 'FACTS');
    expect(h, 'the heading run').toBeDefined();
    expect(els(h as Element, 'w:b').length, 'no bold on the heading run').toBe(0);
  });

  it('the heading style is bold exactly when the template allows bold headings', () => {
    const yes = template({ emphasis: { bold: ['heading', 'index'], italic: ['extract'], neverItalic: [] } });
    const b = els(styleOf(yes, 'Heading1'), 'w:b');
    expect(b.length).toBe(1);
    expect([null, '1', 'true']).toContain(at(b, 0).getAttribute('w:val'));
  });

  it('every style we use is defined here and in full: fonts, size, colour and an explicit bold and italic', () => {
    const s = part(buildDocxParts(doc(), template()), 'word/styles.xml');
    const expectedName: Record<string, string> = { Heading1: 'heading 1' };
    for (const id of ['Body', 'Heading1', 'Cell', 'HeaderFooter']) {
      const st = at(els(s, 'w:style').filter((x) => x.getAttribute('w:styleId') === id), 0);
      expect(st.getAttribute('w:type'), id).toBe('paragraph');
      expect(at(els(st, 'w:name'), 0).getAttribute('w:val'), id).toBe(expectedName[id] ?? id);
      const rPr = at(els(st, 'w:rPr'), 0);
      for (const tag of ['w:rFonts', 'w:sz', 'w:szCs', 'w:color', 'w:b', 'w:i']) {
        expect(els(rPr, tag).length, `${id} ${tag}`).toBe(1);
      }
    }
    // The heading is the built-in heading 1 style with its outline level, but its look is stated in full above:
    // no other built-in style is defined or named, so no other built-in look can leak in.
    const ids = els(s, 'w:style').map((x) => String(x.getAttribute('w:styleId')));
    expect(ids.filter((i) => /^Heading[1-9]$/.test(i))).toEqual(['Heading1']);
    expect(ids.filter((i) => i === 'Title' || i === 'Subtitle')).toEqual([]);
    const names = els(s, 'w:name').map((x) => String(x.getAttribute('w:val')).toLowerCase());
    expect(names.filter((n) => /^heading \d/.test(n))).toEqual(['heading 1']);
    const headingStyle = at(els(s, 'w:style').filter((x) => x.getAttribute('w:styleId') === 'Heading1'), 0);
    expect(at(els(at(els(headingStyle, 'w:pPr'), 0), 'w:outlineLvl'), 0).getAttribute('w:val')).toBe('0');
  });

  it('the heading style does not carry a first-line indent from the body style it is based on', () => {
    const st = styleOf(template(), 'Heading1');
    const pPr = at(els(st, 'w:pPr'), 0);
    const ind = els(pPr, 'w:ind');
    expect(ind.length, 'the heading states its own indent').toBe(1);
    expect(Number(at(ind, 0).getAttribute('w:firstLine'))).toBe(0);
  });
});

describe('buildDocxParts: table grid and page fields', () => {
  for (const size of ['A4', 'legal'] as const) {
    it(`table grid columns are twips from the page width less the margins for ${size}`, () => {
      const t = template();
      const spec = t.paper.options.find((o) => o.size === size)!;
      const d = part(buildDocxParts(doc({ paperSize: size }), t), 'word/document.xml');
      const textWidth = tw(spec.widthMm) - tw(t.margins.leftMm) - tw(t.margins.rightMm);
      const grid = els(at(els(d, 'w:tbl'), 0), 'w:gridCol').map((g) => Number(g.getAttribute('w:w')));
      expect(grid.length).toBe(5);
      expect(grid.reduce((a, b) => a + b, 0)).toBe(textWidth);
      expect(grid[1], 'the widest column stays the widest').toBeGreaterThan(grid[0] as number);
      expect(grid[1] as number).toBeGreaterThan(grid[2] as number);
      expect(grid.every((w) => Number.isInteger(w) && w > 0)).toBe(true);
    });
  }

  it('a grid whose column percentages do not add to one hundred still fills the text width', () => {
    const t = template();
    const cols99 = [
      { label: 'No', widthPct: 10, align: 'center' as const },
      { label: 'What', widthPct: 44, align: 'left' as const },
      { label: 'When', widthPct: 14, align: 'left' as const },
      { label: 'Mark', widthPct: 16, align: 'center' as const },
      { label: 'Leaf', widthPct: 15, align: 'right' as const },
    ];
    const d0 = doc();
    const d = part(buildDocxParts({ ...d0, sections: d0.sections.map((s, i) => (i === 1 ? {
      ...s, blocks: s.blocks.map((b) => (b.kind === 'table' ? { ...b, columns: cols99 } : b)),
    } : s)) }, t), 'word/document.xml');
    const spec = t.paper.options.find((o) => o.size === 'A4')!;
    const textWidth = tw(spec.widthMm) - tw(t.margins.leftMm) - tw(t.margins.rightMm);
    const grid = els(at(els(d, 'w:tbl'), 0), 'w:gridCol').map((g) => Number(g.getAttribute('w:w')));
    expect(grid.reduce((a, b) => a + b, 0)).toBe(textWidth);
  });

  it('a page field holds a blank result, never a number and never error text', () => {
    const d = part(buildDocxParts(doc(), template()), 'word/document.xml');
    const f = at(els(d, 'w:fldSimple'), 0);
    expect((f.textContent ?? '').trim()).toBe('');
  });

  it('a page field is written only for a bookmark the document places; a made-up target gets a blank cell', () => {
    const p = buildDocxParts(doc({ pageTarget: 'section_made_up' }), template());
    const d = part(p, 'word/document.xml');
    expect(els(d, 'w:fldSimple').length).toBe(0);
    const row = at(els(d, 'w:tr'), 1);
    expect(text(at(els(row, 'w:tc'), 4))).toBe('');
    expect(els(part(p, 'word/settings.xml'), 'w:updateFields').length).toBe(0);
  });
});

describe('buildDocxParts: the time of each confirmation, in the file and nowhere else', () => {
  const CUSTOM = 'docProps/custom.xml';
  const CUSTOM_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/custom-properties';
  const VT_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes';
  const CUSTOM_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties';
  const CT_CUSTOM = 'application/vnd.openxmlformats-officedocument.custom-properties+xml';
  const FMTID = '{D5CDD505-2E9C-101B-9397-08002B2CF9AE}';
  const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
  const CITE_LATER = ['(2032)', '1', 'ZQX', '77'].join(' ');
  const AT = '2030-01-05T06:07:08.000Z';
  const AT_LATER = '2030-01-06T00:00:00.000Z';

  it('writes one text property per confirmed citation, numbered in printing order, pid from 2', () => {
    const p = buildDocxParts(doc({ confirmed: [
      { citation: CITE, confirmedAt: AT }, { citation: CITE_LATER, confirmedAt: AT_LATER },
    ] }), template());
    expect(p.has(CUSTOM)).toBe(true);
    const props = els(part(p, CUSTOM), 'property');
    expect(props.map((x) => x.getAttribute('name'))).toEqual(['Citation 1', 'Citation 2']);
    expect(props.map((x) => x.getAttribute('pid'))).toEqual(['2', '3']);
    for (const prop of props) {
      expect(prop.getAttribute('fmtid')).toBe(FMTID);
      // The value element the standard defines for a string, and nothing beside it.
      expect(kids(prop).map((k) => k.tagName)).toEqual(['vt:lpwstr']);
    }
    expect(at(props, 0).textContent).toBe(`${CITE} confirmed ${AT}`);
    expect(at(props, 1).textContent).toBe(`${CITE_LATER} confirmed ${AT_LATER}`);
  });

  it('declares the custom-properties namespace and the value-type namespace the standard names', () => {
    const root = part(buildDocxParts(doc({ confirmed: [{ citation: CITE, confirmedAt: AT }] }), template()), CUSTOM)
      .documentElement;
    expect(root.tagName).toBe('Properties');
    expect(root.getAttribute('xmlns')).toBe(CUSTOM_NS);
    expect(root.getAttribute('xmlns:vt')).toBe(VT_NS);
    // Every child of the root is a property: nothing else travels in this part.
    for (const child of kids(root)) expect(child.tagName).toBe('property');
  });

  it('gives the part its content type and its own relationship in _rels/.rels', () => {
    const p = buildDocxParts(doc({ confirmed: [{ citation: CITE, confirmedAt: AT }] }), template());
    const override = els(part(p, '[Content_Types].xml'), 'Override')
      .find((o) => o.getAttribute('PartName') === '/docProps/custom.xml');
    expect(override?.getAttribute('ContentType')).toBe(CT_CUSTOM);
    const rels = els(part(p, '_rels/.rels'), 'Relationship');
    const custom = rels.find((r) => r.getAttribute('Target') === 'docProps/custom.xml');
    expect(custom?.getAttribute('Type')).toBe(CUSTOM_REL);
    expect(custom?.getAttribute('TargetMode')).toBeNull();
    expect(new Set(rels.map((r) => r.getAttribute('Id'))).size).toBe(rels.length);
    for (const r of rels) expect(p.has(r.getAttribute('Target') ?? ''), String(r.getAttribute('Target'))).toBe(true);
  });

  it('leaves every part exactly as it was when nothing is confirmed', () => {
    const plain = buildDocxParts(doc(), template());
    expect([...plain.keys()]).not.toContain(CUSTOM);
    for (const confirmed of [undefined, [] as const]) {
      const p = buildDocxParts(doc(confirmed === undefined ? {} : { confirmed }), template());
      expect([...p.keys()], String(confirmed)).toEqual([...plain.keys()]);
      for (const [name, xml] of p) expect(xml, name).toBe(plain.get(name));
    }
  });

  it('escapes the value, keeps a forbidden character out and carries no name of a party', () => {
    const raw = `A & B <C> "q" 'r' नमस्ते 🌱 ${String.fromCharCode(1)}`;
    const p = buildDocxParts(doc({ confirmed: [{ citation: raw, confirmedAt: AT }] }), template());
    const prop = at(els(part(p, CUSTOM), 'property'), 0);
    expect(kids(prop).map((k) => k.tagName)).toEqual(['vt:lpwstr']);
    expect(at(kids(prop), 0).textContent).toBe(`A & B <C> "q" 'r' नमस्ते 🌱  confirmed ${AT}`);
    const xml = p.get(CUSTOM) as string;
    expect(xml).toContain('A &amp; B &lt;C&gt; &quot;q&quot; &apos;r&apos; नमस्ते 🌱');
    expect(xml).not.toContain('Zorvan');
    expect(xml).not.toContain('Mirel');
  });

  it('writes no part when the field is missing or not a list, as a document from an older build has it', () => {
    const plain = buildDocxParts(doc(), template());
    for (const broken of [null, {}, 'two', 7] as unknown[]) {
      const d0 = { ...doc() } as Record<string, unknown>;
      d0.confirmedCitations = broken;
      const p = buildDocxParts(d0 as unknown as CaseDocument, template());
      expect([...p.keys()], String(broken)).toEqual([...plain.keys()]);
      for (const [name, xml] of p) expect(xml, name).toBe(plain.get(name));
    }
  });

  it('keeps the citations in the order the document lists them, whatever the citation looks like', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ citation: `Made-up report ${i + 1}`,
      confirmedAt: `2030-02-${String(i + 1).padStart(2, '0')}T00:00:00.000Z` }));
    const p = buildDocxParts(doc({ confirmed: many }), template());
    const props = els(part(p, CUSTOM), 'property');
    expect(props.map((x) => x.getAttribute('name'))).toEqual(many.map((_, i) => `Citation ${i + 1}`));
    expect(props.map((x) => x.getAttribute('pid'))).toEqual(many.map((_, i) => String(i + 2)));
    expect(props.map((x) => x.textContent)).toEqual(many.map((c) => `${c.citation} confirmed ${c.confirmedAt}`));
  });

  it('changes no part of the document itself, only the package index and the new part', () => {
    const plain = buildDocxParts(doc(), template());
    const withTimes = buildDocxParts(doc({ confirmed: [{ citation: CITE, confirmedAt: AT }] }), template());
    expect([...withTimes.keys()]).toEqual([...plain.keys(), CUSTOM]);
    for (const [name, xml] of plain) {
      if (name === '[Content_Types].xml' || name === '_rels/.rels') continue;
      expect(withTimes.get(name), name).toBe(xml);
    }
  });

  it('reaches a real ZIP with a valid CRC, read back exactly', async () => {
    const parts = buildDocxParts(doc({ confirmed: [{ citation: CITE, confirmedAt: AT }] }), template());
    const bytes = writeDocx(parts, { zip: writeZipStore });
    // A stored entry is never inflated, so the reader is handed a stub that would fail if it were asked.
    const got = await readZipEntry(bytes, CUSTOM, async () => null);
    expect(got).not.toBeNull();
    expect(new TextDecoder().decode(got as Uint8Array)).toBe(parts.get(CUSTOM));
  });
});

describe('buildDocxParts: the settings part', () => {
  const settings = () => part(buildDocxParts(doc(), template()), 'word/settings.xml');

  it('states the compatibility mode of Word 2013 and later, after the shift-return setting', () => {
    const compat = at(els(settings(), 'w:compat'), 0);
    expect(kids(compat).map((k) => k.tagName)).toEqual(['w:doNotExpandShiftReturn', 'w:compatSetting']);
    const mode = at(kids(compat), 1);
    expect(mode.getAttribute('w:name')).toBe('compatibilityMode');
    expect(mode.getAttribute('w:uri')).toBe('http://schemas.microsoft.com/office/word');
    expect(mode.getAttribute('w:val')).toBe('15');
  });

  it('keeps the file free of updateFields, with one compat element and nothing else in settings', () => {
    const xml = buildDocxParts(doc(), template()).get('word/settings.xml') as string;
    expect(xml).not.toContain('updateFields');
    expect(els(settings(), 'w:compat').length).toBe(1);
    expect(at(els(settings(), 'w:compatSetting'), 0).parentElement?.tagName).toBe('w:compat');
  });
});

describe('buildDocxParts: the signature block is kept on one page', () => {
  const run = (held: string): { text: string; use: null; bold: boolean; italic: boolean } =>
    ({ text: held, use: null, bold: false, italic: false });

  // A section that closes with template lines after the paragraph the matter wrote: the shape of every signature.
  const withClosingLines = (lines: readonly string[]): CaseDocument => {
    const blocks: DocBlock[] = [
      { kind: 'heading', id: 'h1', label: null, runs: [run('Mirel Tandakar heading')], align: 'center',
        keepWithNext: true, bookmark: 'sec_heading' },
      { kind: 'paragraph', id: 'p1', label: null, runs: [run('Mirel Tandakar closing paragraph.')], align: 'justify',
        keepWithNext: false, bookmark: 'sec_para' },
      ...lines.map((line, at) => ({ kind: 'paragraph' as const, id: `c${at}`, label: null, runs: [run(line)],
        align: 'left' as const, keepWithNext: false, bookmark: null })),
    ];
    const base = doc();
    return { ...base, sections: [{ id: 's1', sectionId: 'verification', part: 'verification_block',
      startOnNewPage: false, blocks }] };
  };
  // The same, in the shape a template that gives the section no heading makes: the matter's one paragraph, then the
  // template's closing lines, and nothing else in the section.
  const withoutHeading = (part: string | null, lines: readonly string[]): CaseDocument => {
    const base = doc();
    return { ...base, sections: [{ id: 's1', sectionId: 'verification', part, startOnNewPage: false, blocks: [
      { kind: 'paragraph', id: 'p1', label: null, runs: [run('Mirel Tandakar verification paragraph.')],
        align: 'justify', keepWithNext: false, bookmark: 'verification_p1' },
      ...lines.map((line, at) => ({ kind: 'paragraph' as const, id: `c${at}`, label: null, runs: [run(line)],
        align: 'left' as const, keepWithNext: false, bookmark: null })),
    ] }] };
  };
  const flagsIn = (built: CaseDocument, of: CourtTemplateV1): { tag: string; on: boolean }[][] => {
    const d = part(buildDocxParts(built, of), 'word/document.xml');
    return els(d, 'w:p').map((p) => {
      const pPr = Array.from(p.children).find((k) => k.tagName === 'w:pPr');
      const inside = pPr === undefined ? [] : kids(pPr).map((k) => k.tagName);
      return inside.map((tag) => ({ tag, on: true }));
    });
  };
  const flagsOf = (built: CaseDocument): { tag: string; on: boolean }[][] => flagsIn(built, template());
  const has = (flags: { tag: string }[], tag: string): boolean => flags.some((flag) => flag.tag === tag);

  it('puts keepLines on every line of it and keepNext on every line but the last', () => {
    const flags = flagsOf(withClosingLines(['Place: Lucknow', 'Date: 01-02-2099', 'MADAN TANDAKAR']));
    // heading, the paragraph before, then the three lines of the block
    expect(flags.map((f) => has(f, 'w:keepLines'))).toEqual([false, false, true, true, true]);
    expect(flags.map((f) => has(f, 'w:keepNext'))).toEqual([true, true, true, true, false]);
  });

  it('leaves at least two lines of the paragraph before it on the same page', () => {
    const flags = flagsOf(withClosingLines(['Place: Lucknow', 'Date: 01-02-2099']));
    expect(flags.map((f) => has(f, 'w:widowControl'))).toEqual([false, true, false, false]);
  });

  it('never lets the advocate block go to a page without the lines before it', () => {
    // widowControl only splits a paragraph well. Without keepNext the block moves to the next page by itself.
    const base = doc();
    const line = (id: string, text: string, align: 'justify' | 'right'): DocBlock =>
      ({ kind: 'paragraph', id, label: null, runs: [run(text)], align, keepWithNext: false, bookmark: null });
    const d = part(buildDocxParts({ ...base, sections: [
      { id: 's1', sectionId: 'facts', part: null, startOnNewPage: false,
        blocks: [line('p1', 'Mirel Tandakar last paragraph.', 'justify')] },
      { id: 's2', sectionId: null, part: 'advocate_block', startOnNewPage: false,
        blocks: [line('a1', 'Zorvan Quillfeather', 'right'), line('a2', 'Place: Lucknow', 'right')] },
    ] }, template()), 'word/document.xml');
    const [before, first, last] = els(d, 'w:p') as [Element, Element, Element];
    expect([before, first, last].map((p) => els(p, 'w:keepNext').length)).toEqual([1, 1, 0]);
    // One that would take most of its page along keeps nothing.
    const long = part(buildDocxParts({ ...base, sections: [
      { id: 's1', sectionId: 'facts', part: null, startOnNewPage: false,
        blocks: [line('p1', 'Mirel Tandakar was heard. '.repeat(60), 'justify')] },
      { id: 's2', sectionId: null, part: 'advocate_block', startOnNewPage: false, blocks: [line('a1', 'Zorvan Quillfeather', 'right')] },
    ] }, template()), 'word/document.xml');
    expect(els(at(els(long, 'w:p'), 0), 'w:keepNext')).toHaveLength(0);
    // The paragraph before stays a body paragraph: its own spacing and first-line indent.
    expect(at(els(before, 'w:spacing'), 0).getAttribute('w:line')).not.toBe(at(els(first, 'w:spacing'), 0).getAttribute('w:line'));
    expect(at(els(before, 'w:ind'), 0).getAttribute('w:firstLine')).not.toBe('0');
  });

  it('keeps the signature of a section the template gives no heading', () => {
    // A verification the template prints no heading for, with one paragraph drafted: the block begins right after the
    // matter's own paragraph, and the place, the date and the deponent's line still stay with it.
    const lines = ['Place: Lucknow', 'Date: 01-02-2099', 'DEPONENT'];
    for (const where of ['verification_block', null]) {
      const flags = flagsOf(withoutHeading(where, lines));
      expect(flags.map((f) => has(f, 'w:keepLines')), String(where)).toEqual([false, true, true, true]);
      expect(flags.map((f) => has(f, 'w:keepNext')), String(where)).toEqual([true, true, true, false]);
      expect(flags.map((f) => has(f, 'w:widowControl')), String(where)).toEqual([true, false, false, false]);
    }
  });

  it('keeps a block that fits the text height of one page, even when it is more than half of it', () => {
    // Four lines of three hundred characters take about 7680 twips of the 13380 the A4 text frame holds: well past half
    // of it, and inside one page, so the block is kept whole.
    const long = Array.from({ length: 4 }, (_, at) => `Mirel Tandakar line ${at + 1} ` + 'and '.repeat(74));
    const flags = flagsOf(withClosingLines(long));
    expect(flags.filter((f) => has(f, 'w:keepLines')).length).toBe(4);
    expect(flags.filter((f) => has(f, 'w:widowControl')).length).toBe(1);
  });

  it('keeps the flags of a block longer than a page too, for Word breaks it where the page ends', () => {
    // Ninety paragraphs are more than any page holds. The block is not measured, so no block that fits can be refused.
    const long = Array.from({ length: 90 }, (_, at) => `Mirel Tandakar line ${at + 1}`);
    const flags = flagsOf(withClosingLines(long));
    expect(flags.filter((f) => has(f, 'w:keepLines')).length).toBe(90);
    expect(flags.filter((f) => has(f, 'w:widowControl')).length).toBe(1);
  });

  it('keeps the block whatever its font, for the width of its letters is not guessed', () => {
    // The page of the last review: 190 x 150 mm, side margins of 54 mm, a narrow font of 24 pt and 25 pt after each
    // line. Five lines fit the page although a guess at the width of the long name made it two lines.
    const narrow = template({
      paper: { options: [{ size: 'A4', widthMm: 190, heightMm: 150 }], defaultSize: 'A4' },
      margins: { topMm: 25, bottomMm: 25, leftMm: 54, rightMm: 54, headerMm: 10, footerMm: 10 },
      body: { fontFamily: 'Quillface Narrow', fontSizePt: 24, lineSpacingMultiple: 1, spaceAfterPt: 25,
        firstLineIndentMm: 0, alignment: 'left' },
    });
    const flags = flagsIn(withClosingLines(['Lilli Hill III Lilli Hill III Lilli', 'Enrolment 41', 'Petitioners',
      'Place: Made-up city', 'Date: 01-02-2099']), narrow);
    expect(flags.filter((f) => has(f, 'w:keepLines')).length).toBe(5);
  });

  it('keeps a five-line block on a paper 190 mm by 150 mm', () => {
    // The paper of the review: 190 x 150 mm, 25 mm at the top and the bottom, 12 pt type and 30 pt after each line.
    // The text frame is 100 mm, 5670 twips, and the five lines are about 4440 of them: the block fits a page, so it is
    // kept, though it is longer than half of the frame.
    const small = template({
      paper: { options: [{ size: 'A4', widthMm: 190, heightMm: 150 }], defaultSize: 'A4' },
      margins: { topMm: 25, bottomMm: 25, leftMm: 37.5, rightMm: 19, headerMm: 10, footerMm: 10 },
      body: { fontFamily: 'Quillface Serif', fontSizePt: 12, lineSpacingMultiple: 1, spaceAfterPt: 30,
        firstLineIndentMm: 12, alignment: 'justify' },
    });
    const flags = flagsIn(withClosingLines(['Place: Lucknow', 'Date: 01-02-2099', 'Signature', 'DEPONENT',
      'Through counsel']), small);
    expect(flags.filter((f) => has(f, 'w:keepLines')).length).toBe(5);
    // The heading keeps with what follows it, as do the paragraph before the block and its first four lines.
    expect(flags.filter((f) => has(f, 'w:keepNext')).length).toBe(6);
    expect(flags.filter((f) => has(f, 'w:widowControl')).length).toBe(1);
  });

  it('keeps a titled signature as one block: the place, the date, the heading and the deponent', () => {
    // The template of the review: Place and Date, then a heading of the template's own and the line the deponent
    // signs. Every line before the heading is template wording too, so the walk back crosses the heading and the
    // block runs from the place to the deponent.
    const base = doc();
    const built: CaseDocument = { ...base, sections: [{ id: 's1', sectionId: 'verification',
      part: 'verification_block', startOnNewPage: false, blocks: [
        { kind: 'paragraph', id: 'p1', label: null, runs: [run('Mirel Tandakar verification paragraph.')],
          align: 'justify', keepWithNext: false, bookmark: 'verification_p1' },
        { kind: 'paragraph', id: 'pl', label: null, runs: [run('Place: Lucknow')], align: 'left',
          keepWithNext: false, bookmark: null },
        { kind: 'paragraph', id: 'dt', label: null, runs: [run('Date: 01-02-2099')], align: 'left',
          keepWithNext: false, bookmark: null },
        { kind: 'heading', id: 'sg', label: null, runs: [run('Signature of the deponent')], align: 'left',
          keepWithNext: false, bookmark: null },
        { kind: 'paragraph', id: 'dp', label: null, runs: [run('DEPONENT')], align: 'left', keepWithNext: false,
          bookmark: null },
      ] }] };
    const flags = flagsOf(built);
    expect(flags.map((f) => has(f, 'w:keepLines'))).toEqual([false, true, true, true, true]);
    expect(flags.map((f) => has(f, 'w:keepNext'))).toEqual([true, true, true, true, false]);
    expect(flags.map((f) => has(f, 'w:widowControl'))).toEqual([true, false, false, false, false]);
  });

  it('never takes the heading a section opens with into the block', () => {
    // The opening heading carries the bookmark the index points at, so the walk back stops at it: the block is the
    // template's closing lines only and the heading stays where the section prints it.
    const base = doc();
    const built: CaseDocument = { ...base, sections: [{ id: 's1', sectionId: 'verification',
      part: 'verification_block', startOnNewPage: false, blocks: [
        { kind: 'heading', id: 'h0', label: null, runs: [run('VERIFICATION')], align: 'center',
          keepWithNext: true, bookmark: 'verification_heading' },
        { kind: 'paragraph', id: 'p1', label: null, runs: [run('Mirel Tandakar verification paragraph.')],
          align: 'justify', keepWithNext: false, bookmark: 'verification_p1' },
        { kind: 'paragraph', id: 'pl', label: null, runs: [run('Place: Lucknow')], align: 'left',
          keepWithNext: false, bookmark: null },
        { kind: 'paragraph', id: 'dt', label: null, runs: [run('Date: 01-02-2099')], align: 'left',
          keepWithNext: false, bookmark: null },
      ] }] };
    const flags = flagsOf(built);
    expect(flags.map((f) => has(f, 'w:keepLines'))).toEqual([false, false, true, true]);
    expect(flags.map((f) => has(f, 'w:widowControl'))).toEqual([false, true, false, false]);
  });

  it('keeps five right-aligned initials lines on the paper of the review, which fit a page', () => {
    // 190 mm by 150 mm paper, 25 mm at the top and the bottom: a text frame of 5670 twips. Five initials lines of 12 pt
    // with 30 pt after them take about 4440 of it, so the block is kept. The estimate errs low on purpose, so a block
    // that is only just shorter than the page is never left to split.
    const small = template({
      paper: { options: [{ size: 'A4', widthMm: 190, heightMm: 150 }], defaultSize: 'A4' },
      margins: { topMm: 25, bottomMm: 25, leftMm: 37.5, rightMm: 19, headerMm: 10, footerMm: 10 },
      body: { fontFamily: 'Quillface Serif', fontSizePt: 12, lineSpacingMultiple: 1, spaceAfterPt: 30,
        firstLineIndentMm: 12, alignment: 'justify' },
    });
    const base = doc();
    const lines = Array.from({ length: 5 }, (_, at) => `Witness initials ${at + 1} ` + 'S. J. S. '.repeat(7));
    const built: CaseDocument = { ...base, sections: [{ id: 's1', sectionId: 'verification',
      part: 'verification_block', startOnNewPage: false, blocks: [
        { kind: 'paragraph', id: 'p1', label: null, runs: [run('Mirel Tandakar verification paragraph.')],
          align: 'justify', keepWithNext: false, bookmark: 'verification_p1' },
        ...lines.map((line, at) => ({ kind: 'paragraph' as const, id: `c${at}`, label: null, runs: [run(line)],
          align: 'right' as const, keepWithNext: false, bookmark: null })),
      ] }] };
    const flags = flagsIn(built, small);
    expect(flags.filter((f) => has(f, 'w:keepLines')).length).toBe(5);
    expect(flags.filter((f) => has(f, 'w:widowControl')).length).toBe(1);
  });

  it('keeps no line with a page break or a table that stands between them', () => {
    // The advocate's own block is a part of its own, so a page break or a table inside it is no reason to give up its
    // lines: every line keeps its own lines, and a line keeps with the next only when that next line is a paragraph.
    const base = doc();
    const table: DocBlock = { kind: 'table', id: 't9', bookmark: null,
      columns: [{ label: 'What', widthPct: 100, align: 'left' }],
      rows: [{ header: false, cells: [{ value: { text: 'Invented paper' }, bold: false }] }] };
    const advocated: CaseDocument = { ...base, sections: [{ id: 's1', sectionId: null, part: 'advocate_block',
      startOnNewPage: false, blocks: [
        { kind: 'paragraph', id: 'a1', label: null, runs: [run('Mirel Tandakar, Advocate')], align: 'right',
          keepWithNext: false, bookmark: 'advocate_block_start' },
        { kind: 'pageBreak', id: 'b9' },
        { kind: 'paragraph', id: 'a2', label: null, runs: [run('Enrolment 0000')], align: 'right',
          keepWithNext: false, bookmark: null },
        table,
      ] }] };
    const flags = flagsOf(advocated);
    // The page break holds no property: the lines are the two paragraphs, and only the first of them has a line after
    // it that can carry keepNext.
    expect(flags.map((f) => has(f, 'w:keepLines'))).toEqual([true, false, true, false]);
    expect(flags.map((f) => has(f, 'w:keepNext'))).toEqual([false, false, false, false]);

    // A closing run that follows a table: the table cannot carry a paragraph property, so the run's own lines carry
    // the flags and nothing asks the table for one.
    const closing: CaseDocument = { ...base, sections: [{ id: 's1', sectionId: 'verification',
      part: 'verification_block', startOnNewPage: false, blocks: [
        { kind: 'paragraph', id: 'p1', label: null, runs: [run('Mirel Tandakar verification paragraph.')],
          align: 'justify', keepWithNext: false, bookmark: 'verification_p1' },
        table,
        { kind: 'paragraph', id: 'pl', label: null, runs: [run('Place: Lucknow')], align: 'left',
          keepWithNext: false, bookmark: null },
        { kind: 'paragraph', id: 'dt', label: null, runs: [run('Date: 01-02-2099')], align: 'left',
          keepWithNext: false, bookmark: null },
        { kind: 'paragraph', id: 'dp', label: null, runs: [run('DEPONENT')], align: 'left', keepWithNext: false,
          bookmark: null },
      ] }] };
    const closingFlags = flagsOf(closing);
    expect(closingFlags.filter((f) => has(f, 'w:keepLines')).length).toBe(3);
    expect(closingFlags.filter((f) => has(f, 'w:widowControl'))).toEqual([]);
  });

  it('finds no block when the section ends with the paragraph the matter wrote', () => {
    const base = doc();
    const built: CaseDocument = { ...base, sections: [{ id: 's1', sectionId: 'facts', part: null,
      startOnNewPage: false, blocks: [
        { kind: 'heading', id: 'h1', label: null, runs: [run('FACTS')], align: 'center', keepWithNext: true,
          bookmark: 'sec_heading' },
        { kind: 'paragraph', id: 'p1', label: null, runs: [run('Mirel Tandakar last words.')], align: 'justify',
          keepWithNext: false, bookmark: 'sec_para' },
      ] }] };
    const flags = flagsOf(built);
    expect(flags.filter((f) => has(f, 'w:keepLines'))).toEqual([]);
    expect(flags.filter((f) => has(f, 'w:widowControl'))).toEqual([]);
  });

  it('finds no block in a memo of parties, and keeps the advocate\'s own block whole', () => {
    const base = doc();
    // The shape a stay title, a memo of parties and an advocate block have: the section's opening line carries the
    // bookmark its index row points at, and every line after it is template wording.
    const standing = (part: string): CaseDocument => ({ ...base, sections: [{ id: 's1', sectionId: null, part,
      startOnNewPage: false, blocks: [
        { kind: 'paragraph', id: 'a1', label: null, runs: [run('Mirel Tandakar, Advocate')], align: 'right',
          keepWithNext: false, bookmark: 'advocate_block_start' },
        { kind: 'paragraph', id: 'a2', label: null, runs: [run('Enrolment 0000')], align: 'right',
          keepWithNext: false, bookmark: null },
      ] }] });
    const memo = flagsOf(standing('memo_of_parties'));
    expect(memo.filter((f) => has(f, 'w:keepLines'))).toEqual([]);
    expect(memo.filter((f) => has(f, 'w:widowControl'))).toEqual([]);
    // The advocate's name never parts from the enrolment number below it; nothing stands before the block here.
    const own = flagsOf(standing('advocate_block'));
    expect(own.filter((f) => has(f, 'w:keepLines')).length).toBe(2);
    expect(own.filter((f) => has(f, 'w:keepNext')).length).toBe(1);
    expect(own.filter((f) => has(f, 'w:widowControl'))).toEqual([]);
  });
});

describe('escapeXml', () => {
  it('escapes the five XML characters', () => {
    const out = escapeXml(`a & b < c > d " e ' f`);
    expect(out.replace(/&apos;|&#39;|&#x27;/g, 'APOS')).toBe('a &amp; b &lt; c &gt; d &quot; e APOS f');
  });

  it('escapes & first, so existing entities are not left raw', () => {
    expect(escapeXml('&lt;')).toBe('&amp;lt;');
  });

  it('drops characters XML 1.0 forbids and keeps tab, newline, carriage return and other text', () => {
    const bad = [0, 1, 8, 11, 12, 31].map((c) => String.fromCharCode(c)).join('') + '\uFFFE\uFFFF';
    expect(escapeXml(`x${bad}y\tz\n\r`)).toBe('x' + 'y\tz\n\r');
    expect(escapeXml('Mirel ₹ नमस्ते')).toBe('Mirel ₹ नमस्ते');
  });

  it('a document with forbidden characters in a run still parses, with the text kept', () => {
    const d0 = doc({ extraBlocks: [{ kind: 'paragraph', id: 'px', label: null, align: 'left', keepWithNext: false, bookmark: null,
      runs: [{ text: `Tandakar${String.fromCharCode(1)} kept`, use: null, bold: false, italic: false }] }] });
    const d = part(buildDocxParts(d0, template()), 'word/document.xml');
    expect(text(at(els(d, 'w:body'), 0))).toContain('Tandakar kept');
  });
});
