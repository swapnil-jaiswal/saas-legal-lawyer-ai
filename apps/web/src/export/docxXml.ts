// P4-WEB-DOCX-XML: the OOXML parts we own, as strings. Pure functions: no I/O, no DOM, no clock, nothing logged.
// Every layout value (paper, margins, font, spacing, emphasis, column widths, block wording) is read from the
// document or from CourtTemplateV1; this file holds only what the OOXML schema itself asks for.
import type { BuildDocxPartsFn, DocxParts, EscapeXmlFn } from '../contract45';
import type { BlockAlign, CourtTemplateV1, PageNumberPlace, PaperSpec } from '@arzi/core/courtFormat';
import type { CaseDocument, DocCell, DocParagraph, DocRun, DocTable } from '@arzi/core/document';
import type { DraftLanguageSettings } from '@arzi/core/signaturesNext';
import { styleFonts } from '@arzi/core/draftLanguage';

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const DOC_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
// Custom document properties: their own namespace and the namespace of the primitive value types, plus the format id
// the standard fixes for a property written by an application. The first property takes pid 2; pid 1 is reserved.
const CUSTOM_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/custom-properties';
const VT_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes';
const CUSTOM_FMTID = '{D5CDD505-2E9C-101B-9397-08002B2CF9AE}';
const FIRST_CUSTOM_PID = 2;

const CT_RELS = 'application/vnd.openxmlformats-package.relationships+xml';
const CT_XML = 'application/xml';
const CT_MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const CT_STYLES = 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml';
const CT_SETTINGS = 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml';
const CT_HEADER = 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml';
const CT_FOOTER = 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml';
const CT_CUSTOM = 'application/vnd.openxmlformats-officedocument.custom-properties+xml';

// Style ids this writer uses; the values they carry come from the template.
const STYLE_BODY = 'Body';
const STYLE_HEADING = 'Heading';
const STYLE_CELL = 'Cell';

// One inch is 2.54 cm and ten millimetres to a centimetre. Word measures length in twips (1440 to the inch),
// font size in half-points, spacing in twentieths of a point and a line in 240ths of a line.
const MM_PER_INCH = 10 * 2.54;
const TWIPS_PER_INCH = 1440;
const TWENTIETHS_PER_POINT = 20;
const TWIPS_PER_LINE = 240;
const HALF_POINTS_PER_POINT = 2;
// Column and table widths are written in fiftieths of a percent, so a whole table is 100 × 50.
const PCT_PER_WHOLE = 50;

const twips = (mm: number): number => Math.round((mm / MM_PER_INCH) * TWIPS_PER_INCH);
const halfPoints = (pt: number): number => Math.round(pt * HALF_POINTS_PER_POINT);
const just = (align: BlockAlign): string => (align === 'justify' ? 'both' : align);
const attr = (name: string, value: string | number): string => ` ${name}="${escapeXml(String(value))}"`;

const TEXT_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
};

// Escapes the five XML characters (& first) and drops characters XML 1.0 forbids: everything below 0x20 except
// tab, newline and carriage return, the surrogate range, and the two noncharacters at the end of the BMP.
export const escapeXml: EscapeXmlFn = (s) => {
  let out = '';
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    const allowed = code === 0x9 || code === 0xa || code === 0xd
      || (code >= 0x20 && code <= 0xd7ff)
      || (code >= 0xe000 && code <= 0xfffd)
      || (code >= 0x10000 && code <= 0x10ffff);
    if (!allowed) continue;
    out += TEXT_ESCAPES[ch] ?? ch;
  }
  return out;
};

interface Ctx {
  readonly t: CourtTemplateV1;
  readonly bookmarks: ReadonlySet<string>;   // the bookmark names the body places, so a page field always has a target
  readonly textWidth: number;                // page width less the margins, in twips; 0 when the template names no paper
  nextBookmarkId: number;
  hasPageRef: boolean;
}

const allowsBold = (t: CourtTemplateV1, use: DocRun['use']): boolean =>
  use !== null && t.emphasis.bold.includes(use);
const allowsItalic = (t: CourtTemplateV1, use: DocRun['use']): boolean =>
  use !== null && t.emphasis.italic.includes(use);

function bookmarkStart(name: string, id: number): string {
  return `<w:bookmarkStart${attr('w:id', id)}${attr('w:name', name)}/>`;
}

function bookmarkEnd(id: number): string {
  return `<w:bookmarkEnd${attr('w:id', id)}/>`;
}

function textRun(text: string, bold: boolean, italic: boolean): string {
  if (text === '') return '';
  const props = bold || italic ? `<w:rPr>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}</w:rPr>` : '';
  // Word shows a line break or a tab inside w:t as a space, so an address of three lines would come out as one.
  const content = text.split(/(\r\n|[\r\n\t\u2028])/u).map((piece) => {
    if (piece === '') return '';
    if (piece === '\t') return '<w:tab/>';
    if (/^[\r\n\u2028]+$/u.test(piece)) return '<w:br/>';
    return `<w:t${piece !== piece.trim() ? ' xml:space="preserve"' : ''}>${escapeXml(piece)}</w:t>`;
  }).join('');
  return `<w:r>${props}${content}</w:r>`;
}

function docRun(run: DocRun, t: CourtTemplateV1): string {
  return textRun(run.text, run.bold && allowsBold(t, run.use), run.italic && allowsItalic(t, run.use));
}

function bodySpacing(t: CourtTemplateV1): string {
  const after = Math.round(t.body.spaceAfterPt * TWENTIETHS_PER_POINT);
  const line = Math.round(t.body.lineSpacingMultiple * TWIPS_PER_LINE);
  return `<w:spacing${attr('w:after', after)}${attr('w:line', line)} w:lineRule="auto"/>`;
}

// pPr children in schema order: pStyle, keepNext, pageBreakBefore, spacing, ind, jc.
function paragraphXml(p: DocParagraph, ctx: Ctx, pageBreakBefore: boolean): string {
  const heading = p.kind === 'heading';
  const props = `<w:pStyle${attr('w:val', heading ? STYLE_HEADING : STYLE_BODY)}/>`
    + (p.keepWithNext ? '<w:keepNext/>' : '')
    + (pageBreakBefore ? '<w:pageBreakBefore/>' : '')
    + bodySpacing(ctx.t)
    + (heading ? '' : `<w:ind${attr('w:firstLine', twips(ctx.t.body.firstLineIndentMm))}/>`)
    + `<w:jc${attr('w:val', just(p.align))}/>`;

  const bookmark = p.bookmark;
  const id = bookmark === null ? null : ctx.nextBookmarkId;
  if (id !== null) ctx.nextBookmarkId += 1;

  let content = '';
  if (id !== null && bookmark !== null) content += bookmarkStart(bookmark, id);
  if (p.label !== null && p.label !== '') content += textRun(labelText(p.label), false, false);
  for (const run of p.runs) content += docRun(run, ctx.t);
  if (id !== null) content += bookmarkEnd(id);
  return `<w:p><w:pPr>${props}</w:pPr>${content}</w:p>`;
}

// The label is literal text taken from the document model; nothing here numbers a paragraph.
const labelText = (label: string): string => (/\s$/.test(label) ? label : `${label} `);

function cellXml(cell: DocCell, align: BlockAlign, widthPct: number, ctx: Ctx): string {
  const value = cell.value;
  let content: string;
  if ('pageRef' in value && !ctx.bookmarks.has(value.pageRef)) {
    // A page column that points at a bookmark this document does not place prints blank: a field with no target would
    // make Word show an error in the index, and a guessed number would be worse.
    content = '';
  } else if ('pageRef' in value) {
    ctx.hasPageRef = true;
    // The field carries a blank result, never a number and never error text; Word fills the page in on open.
    content = `<w:fldSimple w:instr=" PAGEREF ${escapeXml(value.pageRef)} \\h ">`
      + '<w:r><w:t xml:space="preserve"> </w:t></w:r></w:fldSimple>';
  } else {
    content = textRun(value.text, cell.bold, false);
  }
  const props = `<w:pStyle${attr('w:val', STYLE_CELL)}/><w:jc${attr('w:val', just(align))}/>`;
  return `<w:tc><w:tcPr><w:tcW${attr('w:w', widthPct)} w:type="pct"/></w:tcPr>`
    + `<w:p><w:pPr>${props}</w:pPr>${content}</w:p></w:tc>`;
}

// A table grid is measured in twips: each column takes its share of the text width, and the last column takes the
// rounding difference so the grid adds up to the table width exactly.
function gridWidths(widthPct: readonly number[], textWidth: number): number[] {
  if (textWidth <= 0 || widthPct.length === 0) return [];
  const stated = widthPct.reduce((sum, pct) => sum + pct, 0);
  const share = (pct: number): number => (stated > 0 ? pct : 1);
  const total = stated > 0 ? stated : widthPct.length;
  const widths = widthPct.map((pct) => Math.round((textWidth * share(pct)) / total));
  const last = widths.length - 1;
  widths[last] = (widths[last] ?? 0) + (textWidth - widths.reduce((sum, width) => sum + width, 0));
  return widths;
}

function tableXml(tbl: DocTable, ctx: Ctx): string {
  const widths = tbl.columns.map((column) => Math.round(column.widthPct * PCT_PER_WHOLE));
  const twipWidths = gridWidths(tbl.columns.map((column) => column.widthPct), ctx.textWidth);
  const grid = twipWidths.length === 0 ? ''
    : `<w:tblGrid>${twipWidths.map((width) => `<w:gridCol${attr('w:w', width)}/>`).join('')}</w:tblGrid>`;
  const rows = tbl.rows.map((row) => {
    const rowProps = row.header ? '<w:trPr><w:tblHeader/></w:trPr>' : '';
    const cells = row.cells.map((cell, index) => {
      const column = tbl.columns[index];
      return cellXml(cell, column === undefined ? 'left' : column.align, widths[index] ?? 0, ctx);
    }).join('');
    return `<w:tr>${rowProps}${cells}</w:tr>`;
  }).join('');
  const tableProps = `<w:tblPr><w:tblW${attr('w:w', widths.reduce((sum, width) => sum + width, 0))} w:type="pct"/>`
    + '<w:tblLayout w:type="fixed"/></w:tblPr>';

  const bookmark = tbl.bookmark;
  const id = bookmark === null ? null : ctx.nextBookmarkId;
  if (id !== null) ctx.nextBookmarkId += 1;
  const start = id !== null && bookmark !== null ? bookmarkStart(bookmark, id) : '';
  const end = id !== null ? bookmarkEnd(id) : '';
  return `${start}<w:tbl>${tableProps}${grid}${rows}</w:tbl>${end}`;
}

const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const BREAK_BEFORE = '<w:p><w:pPr><w:pageBreakBefore/></w:pPr></w:p>';

const isHeaderPlace = (place: PageNumberPlace): boolean => place.startsWith('header');
const placeAlign = (place: PageNumberPlace): BlockAlign =>
  (place.endsWith('left') ? 'left' : place.endsWith('right') ? 'right' : 'center');

function linesXml(lines: readonly string[], align: BlockAlign): string {
  return lines.map((line) => `<w:p><w:pPr><w:jc${attr('w:val', just(align))}/></w:pPr>`
    + `${textRun(line, false, false)}</w:p>`).join('');
}

function pageFieldXml(place: PageNumberPlace): string {
  return `<w:p><w:pPr><w:jc${attr('w:val', placeAlign(place))}/></w:pPr>`
    + '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p>';
}

function partXml(root: 'w:hdr' | 'w:ftr', content: string): string {
  return `${XML_DECL}<${root} xmlns:w="${W_NS}" xmlns:r="${R_NS}">${content}</${root}>`;
}

function headerPartXml(t: CourtTemplateV1): string {
  const lines = t.header === null ? '' : linesXml(t.header.lines, t.header.align);
  const page = t.pageNumbers.show && isHeaderPlace(t.pageNumbers.place) ? pageFieldXml(t.pageNumbers.place) : '';
  return partXml('w:hdr', lines + page);
}

function footerPartXml(t: CourtTemplateV1): string {
  const lines = t.footer === null ? '' : linesXml(t.footer.lines, t.footer.align);
  const page = t.pageNumbers.show && !isHeaderPlace(t.pageNumbers.place) ? pageFieldXml(t.pageNumbers.place) : '';
  return partXml('w:ftr', lines + page);
}

// The paper the file is set on: what the document asks for, else the template's default, else its first option.
function paperSpec(doc: CaseDocument, t: CourtTemplateV1): PaperSpec | null {
  const options = t.paper.options;
  return options.find((option) => option.size === doc.paperSize)
    ?? options.find((option) => option.size === t.paper.defaultSize)
    ?? options[0]
    ?? null;
}

// ECMA-376 asks every page margin element for a gutter, whether or not the template sets one. The template as shipped
// carries no gutter, so the value is zero; a template that does carry one has it written in twips.
function gutterTwips(m: CourtTemplateV1['margins']): number {
  const value = (m as { gutterMm?: unknown }).gutterMm;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? twips(value) : 0;
}

// sectPr children in schema order: the header and footer references, pgSz, pgMar, pgNumType.
function sectPrXml(doc: CaseDocument, t: CourtTemplateV1, references: readonly string[]): string {
  const spec = paperSpec(doc, t);
  const pgSz = spec === null ? '' : `<w:pgSz${attr('w:w', twips(spec.widthMm))}${attr('w:h', twips(spec.heightMm))}`
    + `${spec.widthMm > spec.heightMm ? ' w:orient="landscape"' : ''}/>`;
  const m = t.margins;
  const pgMar = `<w:pgMar${attr('w:top', twips(m.topMm))}${attr('w:right', twips(m.rightMm))}`
    + `${attr('w:bottom', twips(m.bottomMm))}${attr('w:left', twips(m.leftMm))}`
    + `${attr('w:header', twips(m.headerMm))}${attr('w:footer', twips(m.footerMm))}`
    + `${attr('w:gutter', gutterTwips(m))}/>`;
  const pgNumType = t.pageNumbers.show ? `<w:pgNumType${attr('w:start', t.pageNumbers.startAt)}/>` : '';
  return `<w:sectPr>${references.join('')}${pgSz}${pgMar}${pgNumType}</w:sectPr>`;
}

// Every style this file uses is defined here in full: fonts, size, colour, bold and italic stated outright, and the
// paragraph properties that matter. Nothing is left to a Word built-in style, so a built-in heading look (colour or
// size) cannot leak in. Bold and italic follow the template's emphasis rules and nothing else.
function stylesXml(t: CourtTemplateV1, language: DraftLanguageSettings | null): string {
  const font = t.body.fontFamily;
  const bodySize = halfPoints(t.body.fontSizePt);
  const headingSize = halfPoints(t.headings.fontSizePt);
  const boldHeading = t.emphasis.bold.includes('heading');
  const italicHeading = t.emphasis.italic.includes('heading');
  // The template's body font stays the Latin font. A Hindi draft sets the complex-script (Devanagari) font and the
  // bidi language; with no settings, or English, both are what v1 wrote and the XML is byte for byte the same.
  const script = styleFonts(language, font);
  const fonts = `<w:rFonts${attr('w:ascii', script.ascii)}${attr('w:hAnsi', script.hAnsi)}` +
    `${attr('w:cs', script.cs)}${attr('w:eastAsia', script.eastAsia)}/>`;
  const langMark = script.bidiLang === null ? '' : `<w:lang${attr('w:bidi', script.bidiLang)}/>`;
  const onOff = (tag: 'w:b' | 'w:i', on: boolean): string => (on ? `<${tag}/>` : `<${tag} w:val="0"/>`);
  // rPr children in schema order: rFonts, b, i, color, sz, szCs, lang.
  const runProps = (size: number, bold: boolean, italic: boolean): string => `<w:rPr>${fonts}${onOff('w:b', bold)}`
    + `${onOff('w:i', italic)}<w:color w:val="auto"/><w:sz${attr('w:val', size)}/><w:szCs${attr('w:val', size)}/>`
    + `${langMark}</w:rPr>`;
  const defaults = '<w:docDefaults><w:rPrDefault><w:rPr>'
    + `${fonts}<w:sz${attr('w:val', bodySize)}/><w:szCs${attr('w:val', bodySize)}/>${langMark}`
    + `</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>${bodySpacing(t)}</w:pPr></w:pPrDefault></w:docDefaults>`;
  const body = `<w:style${attr('w:type', 'paragraph')}${attr('w:default', '1')}${attr('w:styleId', STYLE_BODY)}>`
    + `<w:name${attr('w:val', STYLE_BODY)}/><w:qFormat/><w:pPr>`
    + `<w:ind${attr('w:firstLine', twips(t.body.firstLineIndentMm))}/>`
    + `<w:jc${attr('w:val', just(t.body.alignment))}/></w:pPr>`
    + `${runProps(bodySize, false, false)}</w:style>`;
  // A heading takes the body indent only if the template asks for one: basedOn alone would carry it in.
  const heading = `<w:style${attr('w:type', 'paragraph')}${attr('w:styleId', STYLE_HEADING)}>`
    + `<w:name${attr('w:val', STYLE_HEADING)}/><w:basedOn${attr('w:val', STYLE_BODY)}/>`
    + `<w:next${attr('w:val', STYLE_BODY)}/><w:qFormat/><w:pPr><w:keepNext/>`
    + `<w:ind${attr('w:firstLine', 0)}/>`
    + `<w:jc${attr('w:val', just(t.headings.align))}/></w:pPr>`
    + `${runProps(headingSize, boldHeading, italicHeading)}</w:style>`;
  const cell = `<w:style${attr('w:type', 'paragraph')}${attr('w:styleId', STYLE_CELL)}>`
    + `<w:name${attr('w:val', STYLE_CELL)}/><w:basedOn${attr('w:val', STYLE_BODY)}/><w:pPr>`
    + `<w:spacing${attr('w:after', 0)}${attr('w:line', TWIPS_PER_LINE)} w:lineRule="auto"/>`
    + `<w:ind${attr('w:firstLine', 0)}/></w:pPr>`
    + `${runProps(bodySize, false, false)}</w:style>`;
  return `${XML_DECL}<w:styles xmlns:w="${W_NS}">${defaults}${body}${heading}${cell}</w:styles>`;
}

function settingsXml(updateFields: boolean): string {
  const update = updateFields ? '<w:updateFields w:val="true"/>' : '';
  // Without this setting Word stretches a justified line that ends in a line break across the page.
  return `${XML_DECL}<w:settings xmlns:w="${W_NS}">${update}<w:compat><w:doNotExpandShiftReturn/></w:compat></w:settings>`;
}

function contentTypesXml(header: boolean, footer: boolean, custom: boolean): string {
  const overrides = [
    `<Override PartName="/word/document.xml" ContentType="${CT_MAIN}"/>`,
    `<Override PartName="/word/styles.xml" ContentType="${CT_STYLES}"/>`,
    `<Override PartName="/word/settings.xml" ContentType="${CT_SETTINGS}"/>`,
  ];
  if (header) overrides.push(`<Override PartName="/word/header1.xml" ContentType="${CT_HEADER}"/>`);
  if (footer) overrides.push(`<Override PartName="/word/footer1.xml" ContentType="${CT_FOOTER}"/>`);
  // A part under docProps/ carries no extension of its own kind, so it is named by an Override as the package asks.
  if (custom) overrides.push(`<Override PartName="/docProps/custom.xml" ContentType="${CT_CUSTOM}"/>`);
  return `${XML_DECL}<Types xmlns="${CT_NS}">`
    + `<Default Extension="rels" ContentType="${CT_RELS}"/>`
    + `<Default Extension="xml" ContentType="${CT_XML}"/>`
    + `${overrides.join('')}</Types>`;
}

function rootRelsXml(custom: boolean): string {
  // The package's own relationships: the main document, and the custom properties when the file carries any.
  const customRel = custom
    ? `<Relationship Id="rId2" Type="${DOC_REL}/custom-properties" Target="docProps/custom.xml"/>`
    : '';
  return `${XML_DECL}<Relationships xmlns="${PKG_REL_NS}">`
    + `<Relationship Id="rId1" Type="${DOC_REL}/officeDocument" Target="word/document.xml"/>${customRel}`
    + '</Relationships>';
}

// docProps/custom.xml, in the shape OPC and ECMA-376 give it: one property per confirmation, from pid 2 (pid 1 is
// reserved), the format id every custom property carries, and a string value. The value is the citation as the file
// prints it, the word confirmed, and the stored ISO time, and nothing else: no name of a party, no account, no
// identifier of the service. The part exists only when there is something to record.
function customPropsXml(items: readonly { citation: string; confirmedAt: string }[]): string {
  const rows = items.map((item, at) => `<property${attr('fmtid', CUSTOM_FMTID)}${attr('pid', FIRST_CUSTOM_PID + at)}`
    + `${attr('name', `Citation ${at + 1}`)}>`
    + `<vt:lpwstr>${escapeXml(`${item.citation} confirmed ${item.confirmedAt}`)}</vt:lpwstr></property>`).join('');
  return `${XML_DECL}<Properties xmlns="${CUSTOM_NS}" xmlns:vt="${VT_NS}">${rows}</Properties>`;
}

interface Rel { readonly id: string; readonly type: string; readonly target: string }

function documentRelsXml(rels: readonly Rel[]): string {
  const rows = rels.map((rel) => `<Relationship${attr('Id', rel.id)}${attr('Type', rel.type)}`
    + `${attr('Target', rel.target)}/>`).join('');
  return `${XML_DECL}<Relationships xmlns="${PKG_REL_NS}">${rows}</Relationships>`;
}

/** The parts writer with optional draft-language settings. With none, or 'en', the output is what v1 wrote. */
export type BuildDocxPartsWithLanguageFn = (
  doc: CaseDocument, t: CourtTemplateV1, language?: DraftLanguageSettings | null) => DocxParts;

function buildDocxPartsFor(doc: CaseDocument, t: CourtTemplateV1,
  language: DraftLanguageSettings | null = null): DocxParts {
  // The bookmarks the file itself places, so a page field can only be written where it has a target.
  const placed = new Set<string>();
  for (const section of doc.sections) {
    for (const block of section.blocks) {
      if (block.kind !== 'pageBreak' && block.bookmark !== null) placed.add(block.bookmark);
    }
  }
  const spec = paperSpec(doc, t);
  const textWidth = spec === null ? 0 : twips(spec.widthMm) - twips(t.margins.leftMm) - twips(t.margins.rightMm);
  const ctx: Ctx = { t, bookmarks: placed, textWidth, nextBookmarkId: 1, hasPageRef: false };

  let body = '';
  for (const section of doc.sections) {
    const first = section.blocks[0];
    // A section that starts on a new page breaks before its first block; a page-break block brings its own break.
    const needsBreak = section.startOnNewPage && first !== undefined && first.kind !== 'pageBreak';
    let breakPlaced = false;
    for (const block of section.blocks) {
      if (block.kind === 'paragraph' || block.kind === 'heading') {
        const atStart = needsBreak && !breakPlaced;
        if (atStart) breakPlaced = true;
        body += paragraphXml(block, ctx, atStart);
        continue;
      }
      if (needsBreak && !breakPlaced) {
        body += BREAK_BEFORE;
        breakPlaced = true;
      }
      body += block.kind === 'table' ? tableXml(block, ctx) : PAGE_BREAK;
    }
  }

  const headerPart = t.header !== null || (t.pageNumbers.show && isHeaderPlace(t.pageNumbers.place));
  const footerPart = t.footer !== null || (t.pageNumbers.show && !isHeaderPlace(t.pageNumbers.place));
  const rels: Rel[] = [
    { id: 'rId1', type: `${DOC_REL}/styles`, target: 'styles.xml' },
    { id: 'rId2', type: `${DOC_REL}/settings`, target: 'settings.xml' },
  ];
  const references: string[] = [];
  if (headerPart) {
    rels.push({ id: 'rId3', type: `${DOC_REL}/header`, target: 'header1.xml' });
    references.push('<w:headerReference w:type="default" r:id="rId3"/>');
  }
  if (footerPart) {
    const id = headerPart ? 'rId4' : 'rId3';
    rels.push({ id, type: `${DOC_REL}/footer`, target: 'footer1.xml' });
    references.push(`<w:footerReference w:type="default" r:id="${id}"/>`);
  }

  const documentXml = `${XML_DECL}<w:document xmlns:w="${W_NS}" xmlns:r="${R_NS}"><w:body>`
    + `${body}${sectPrXml(doc, t, references)}</w:body></w:document>`;

  const parts = new Map<string, string>();
  // The confirmation times the document carries, and nothing when it carries none: then this part is absent, the
  // package relationships and content types are written as before, and every other part is byte for byte the same.
  const confirmed = Array.isArray(doc.confirmedCitations) ? doc.confirmedCitations : [];
  const carriesCustom = confirmed.length > 0;
  parts.set('[Content_Types].xml', contentTypesXml(headerPart, footerPart, carriesCustom));
  parts.set('_rels/.rels', rootRelsXml(carriesCustom));
  parts.set('word/document.xml', documentXml);
  parts.set('word/styles.xml', stylesXml(t, language));
  parts.set('word/settings.xml', settingsXml(ctx.hasPageRef));
  parts.set('word/_rels/document.xml.rels', documentRelsXml(rels));
  if (headerPart) parts.set('word/header1.xml', headerPartXml(t));
  if (footerPart) parts.set('word/footer1.xml', footerPartXml(t));
  if (carriesCustom) parts.set('docProps/custom.xml', customPropsXml(confirmed));
  return parts;
}

export const buildDocxParts: BuildDocxPartsFn & BuildDocxPartsWithLanguageFn = buildDocxPartsFor;