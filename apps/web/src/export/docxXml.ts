// P4-WEB-DOCX-XML: the OOXML parts we own, as strings. Pure functions: no I/O, no DOM, no clock, nothing logged.
// Every layout value (paper, margins, font, spacing, emphasis, column widths, block wording) is read from the
// document or from CourtTemplateV1; this file holds only what the OOXML schema itself asks for.
import type { BuildDocxPartsFn, DocxParts, EscapeXmlFn } from '../contract45';
import type { BlockAlign, CourtTemplateV1, PageNumberPlace, PaperSpec } from '@arzi/core/courtFormat';
import type { CaseDocument, DocBlock, DocCell, DocParagraph, DocRun, DocTable } from '@arzi/core/document';
import type { DraftLanguageSettings } from '@arzi/core/signaturesNext';
import { HINDI_SETTINGS_DATA, parseLanguageSettings } from '@arzi/core/draftLanguage';
import { definitionFor } from '@arzi/core/buildDocument';
import { MIN_TEXT_HEIGHT_MM, MIN_TEXT_WIDTH_MM } from '@arzi/core/pageFormat';
import { isSampleHeaderLine } from '@arzi/core/sampleCase';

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
// The namespace the compatibility mode is named in: the one Word writes for a compatible document.
const COMPAT_URI = 'http://schemas.microsoft.com/office/word';

const CT_RELS = 'application/vnd.openxmlformats-package.relationships+xml';
const CT_XML = 'application/xml';
const CT_MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const CT_STYLES = 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml';
const CT_SETTINGS = 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml';
const CT_NUMBERING = 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml';
const CT_HEADER = 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml';
const CT_FOOTER = 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml';
const CT_CUSTOM = 'application/vnd.openxmlformats-officedocument.custom-properties+xml';
const CT_CORE = 'application/vnd.openxmlformats-package.core-properties+xml';
const CT_APP = 'application/vnd.openxmlformats-officedocument.extended-properties+xml';

// The two document-properties parts every Word file carries. Their namespaces are fixed by OPC and ECMA-376; the core
// part holds the title, the language and the times, and the application part names the app and no person or model.
const CORE_NS = 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties';
const DC_NS = 'http://purl.org/dc/elements/1.1/';
const DCTERMS_NS = 'http://purl.org/dc/terms/';
const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance';
const APP_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties';
const CORE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties';
const APP_REL = `${DOC_REL}/extended-properties`;

// Style ids this writer uses; the values they carry come from the template.
const STYLE_BODY = 'Body';
const STYLE_HEADING = 'Heading1';
const STYLE_HEADING_NAME = 'heading 1';
const STYLE_CELL = 'Cell';
// A header, a footer and the page number are lines of their own: centred by default, at the margin and single-spaced,
// never part of a justified body paragraph and never carrying its first-line indent.
const STYLE_PAGE = 'HeaderFooter';
// The sample mark is printed large and grey, both in the page header of every part and as the first line of the body.
const SAMPLE_MARK_COLOR = '808080';
const SAMPLE_MARK_SIZE_PT = 20;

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

// The shipped complex-script font is the one a Hindi draft asks for. It is set in every file, English ones too, so a
// Hindi name in an English draft still prints in a font that has the glyphs; the Latin font is never touched by it.
const SHIPPED_HINDI = parseLanguageSettings(HINDI_SETTINGS_DATA);
const SHIPPED_COMPLEX_SCRIPT_FONT = SHIPPED_HINDI.ok ? SHIPPED_HINDI.settings.complexScriptFont : null;
const BIDI_LANGUAGE = 'hi-IN';
// Word's single line spacing is 240 twentieths of a line and no space after the paragraph.
const SINGLE_SPACING = `<w:spacing w:after="0" w:line="${TWIPS_PER_LINE}" w:lineRule="auto"/>`;
// A typed separator is a line of underscores; the app's own blank for a missing detail is exactly ten underscores and
// stays a blank to fill in, not a rule. Three is the shortest line an advocate would type as a separator.
const RULE_MIN_UNDERSCORES = 3;
const APP_BLANK = '__________';
const RULE_TEXT = /^[_\s]+$/u;
// One thin single line under the paragraph, the border Word draws for a separator.
const RULE_BORDER = '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="auto"/></w:pBdr>';
const TABLE_BORDER = (side: string): string => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`;
const TABLE_BORDERS = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
  .map(TABLE_BORDER).join('')}</w:tblBorders>`;
// The parties of the cause title, the memo of parties and the stay title are typed as a number and a name. A second
// line of such a party stands under the name, so the paragraph gets a hanging indent of the number's own width.
const PARTY_PARTS: ReadonlySet<string> = new Set(['cause_title', 'memo_of_parties', 'stay_title']);
const PARTY_LINE = /^(\d{1,3}\.\s+)\S/u;
// A party number in the memo of parties: an Arabic or Roman number, bare or bracketed, then a stop or bracket and a
// space before the name. The form of the number is read with the number, so a Roman or bracketed line in a decimal
// list is not mistaken for the next party.
const PARTY_TOKEN = /^(\(|\[)?(\d{1,3}|[ivxlcdm]{1,15})([.)\]])(\.?\s+)(?=\S)/iu;
const ROMAN_VALUES: Readonly<Record<string, number>> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
const romanValue = (text: string): number | null => {
  const lower = text.toLowerCase();
  let total = 0;
  for (let at = 0; at < lower.length; at += 1) {
    const value = ROMAN_VALUES[lower[at] ?? ''] ?? 0;
    const next = ROMAN_VALUES[lower[at + 1] ?? ''] ?? 0;
    if (value === 0) return null;
    total += value < next ? -value : value;
  }
  if (total < 1) return null;
  let back = '';
  let left = total;
  for (const [letter, value] of [['m', 1000], ['cm', 900], ['d', 500], ['cd', 400], ['c', 100], ['xc', 90],
    ['l', 50], ['xl', 40], ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]] as const) {
    while (left >= value) {
      back += letter;
      left -= value;
    }
  }
  return back === lower ? total : null;
};
interface PartyPrefix { readonly value: number; readonly prefix: string; readonly shape: string }
const parsePartyPrefix = (text: string): PartyPrefix | null => {
  let at = 0;
  let prefix = '';
  let shape = '';
  let value: number | null = null;
  // A template may repeat the number in its pattern (for example "{n}) {n}."); up to two tokens of the same value.
  for (let tokens = 0; tokens < 2; tokens += 1) {
    const match = PARTY_TOKEN.exec(text.slice(at));
    if (match === null) break;
    const open = match[1] ?? '';
    const number = match[2] ?? '';
    const close = match[3] ?? '';
    const trailing = match[4] ?? '';
    if ((open === '(' && close !== ')') || (open === '[' && close !== ']')) break;
    const kind = /^\d+$/u.test(number) ? 'a' : 'r';
    const parsed = kind === 'a' ? Number(number) : romanValue(number);
    if (parsed === null || !Number.isSafeInteger(parsed) || parsed < 1) break;
    if (value !== null && parsed !== value) break;
    value = parsed;
    const token = `${open}#${kind}${close}${trailing.trim()}`;
    shape = shape === '' ? token : `${shape} ${token}`;
    prefix += match[0];
    at += match[0].length;
    if (tokens === 1) break;
  }
  return value === null || prefix === '' ? null : { value, prefix, shape };
};
// An average digit is half an em wide in a serif face, a full stop and a space about a quarter each.
const DIGIT_EM = 0.5;
const PUNCTUATION_EM = 0.25;

const TEXT_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
};

// Characters XML 1.0 forbids: everything below 0x20 except tab, newline and carriage return, the surrogate range,
// and the two noncharacters at the end of the BMP. Word never sees them, so they are dropped before text is measured.
const allowedXml = (code: number): boolean => code === 0x9 || code === 0xa || code === 0xd
  || (code >= 0x20 && code <= 0xd7ff)
  || (code >= 0xe000 && code <= 0xfffd)
  || (code >= 0x10000 && code <= 0x10ffff);

const stripForbidden = (s: string): string => {
  let out = '';
  for (const ch of s) if (allowedXml(ch.codePointAt(0) ?? 0)) out += ch;
  return out;
};

// Escapes the five XML characters (& first) and drops characters XML 1.0 forbids.
export const escapeXml: EscapeXmlFn = (s) => {
  let out = '';
  for (const ch of stripForbidden(s)) out += TEXT_ESCAPES[ch] ?? ch;
  return out;
};

interface Ctx {
  readonly t: CourtTemplateV1;
  readonly bookmarks: ReadonlySet<string>;   // the bookmark names the body places, so a page field always has a target
  readonly textWidth: number;                // page width less the margins, in twips; 0 when the template names no paper
  readonly textHeight: number;               // page height less the margins, in twips; 0 when the template names no paper
  readonly keep: KeepPlan;                   // the signature blocks, kept whole (see below)
  readonly party: ReadonlySet<DocParagraph>; // the numbered party lines that take a hanging indent
  readonly partyPrefix: ReadonlyMap<DocParagraph, string>; // the number and its stop as typed on a memo party line
  readonly particulars: ReadonlyMap<DocParagraph, DocParagraph>; // memo particulars under their party line
  readonly numbering: ReadonlyMap<DocParagraph, number>; // a new draft's paragraphs that carry Word numbering
  nextBookmarkId: number;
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

const DEVANAGARI = /\p{Script_Extensions=Devanagari}/u;

// Word's own list bullets, as text pasted from a Word list carries them: private-use characters that only the Symbol
// and Wingdings fonts draw, so they print as empty boxes in the paper's font. No other private-use character is touched.
const WORD_BULLET = /[\uF076\uF0A7\uF0B7\uF0D8\uF0FC]/g;

function textRun(text: string, bold: boolean, italic: boolean): string {
  if (text === '') return '';
  text = text.replace(WORD_BULLET, '•');
  // Word takes the weight and slant of Devanagari from the complex-script marks; w:b and w:i alone leave it plain.
  const complex = DEVANAGARI.test(text);
  const props = bold || italic
    ? `<w:rPr>${bold ? `<w:b/>${complex ? '<w:bCs/>' : ''}` : ''}${italic ? `<w:i/>${complex ? '<w:iCs/>' : ''}` : ''}</w:rPr>`
    : '';
  // Word shows a line break or a tab inside w:t as a space, so an address of three lines would come out as one.
  const content = text.split(/(\r\n|[\r\n\t\u2028])/u).map((piece) => {
    if (piece === '') return '';
    if (piece === '\t') return '<w:tab/>';
    if (/^[\r\n\u2028]+$/u.test(piece)) return '<w:br/>';
    // A forbidden character Word would never see is dropped first: only the text Word is given decides whether a
    // leading or trailing space needs keeping.
    const shown = stripForbidden(piece);
    if (shown === '') return '';
    return `<w:t${shown !== shown.trim() ? ' xml:space="preserve"' : ''}>${escapeXml(shown)}</w:t>`;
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

// The label is literal text taken from the document model; nothing here numbers a paragraph.
const labelText = (label: string): string => (/\s$/.test(label) ? label : `${label} `);

const paragraphText = (p: DocParagraph): string => p.runs.map((run) => run.text).join('');

// True for the line of underscores an advocate types to separate parts. The app's own blank for a missing detail is
// exactly ten underscores: that is a place to sign or fill in, never a rule.
const isRuleParagraph = (p: DocParagraph): boolean => {
  if (p.kind !== 'paragraph' || p.label !== null) return false;
  const text = paragraphText(p).trim();
  if (text === APP_BLANK) return false;
  return RULE_TEXT.test(text) && (text.match(/_/gu)?.length ?? 0) >= RULE_MIN_UNDERSCORES;
};

// The memo of parties is read by the number in the sequence, not by the first characters of a line: each party line
// is the next number of its side (1, 2, 3), in the form the side's first party line used, and every other left line
// standing under it is that party's particulars. A line such as "12. Invented Market Road" or "1. Invented Lane"
// under party 1 is therefore a particulars line and never a new party. A heading, a side label, a separator or a
// break ends the group: the next one starts again at 1, or goes on counting as proforma respondents do.
interface MemoParties {
  readonly party: ReadonlySet<DocParagraph>;
  readonly prefixes: ReadonlyMap<DocParagraph, string>;
  readonly particulars: ReadonlyMap<DocParagraph, DocParagraph>;
}
function classifyMemoParties(doc: CaseDocument): MemoParties {
  const party = new Set<DocParagraph>();
  const prefixes = new Map<DocParagraph, string>();
  const particulars = new Map<DocParagraph, DocParagraph>();
  for (const section of doc.sections) {
    if (section.part !== 'memo_of_parties') continue;
    // A document built now gives each line of the memo its role, so an address that begins with a number and stands
    // directly above the next party is that party's particulars and the next numbered line is the next party. The
    // number in the sequence is read only for a document built before the role existed.
    const hasRoles = section.blocks.some((block) => block.kind === 'paragraph' && block.role !== undefined);
    if (hasRoles) {
      let owner: DocParagraph | null = null;
      for (const block of section.blocks) {
        if (block.kind !== 'paragraph' || block.align !== 'left') {
          owner = null;
          continue;
        }
        if (block.role === 'party') {
          const parsed = parsePartyPrefix(paragraphText(block));
          party.add(block);
          if (parsed !== null) prefixes.set(block, parsed.prefix);
          owner = block;
          continue;
        }
        if (owner !== null) particulars.set(block, owner);
      }
      continue;
    }
    let owner: DocParagraph | null = null;
    let expected = 1;
    let style: string | null = null;
    for (const block of section.blocks) {
      if (block.kind !== 'paragraph' || block.align !== 'left') {
        owner = null;
        continue;
      }
      const parsed = parsePartyPrefix(paragraphText(block));
      const fits = parsed !== null && (parsed.value === expected || (owner === null && parsed.value === 1));
      if (parsed !== null && fits && (style === null || parsed.shape === style)) {
        style = parsed.shape;
        party.add(block);
        prefixes.set(block, parsed.prefix);
        owner = block;
        expected = parsed.value + 1;
        continue;
      }
      if (owner !== null) particulars.set(block, owner);
    }
  }
  return { party, prefixes, particulars };
}

// The numbered party lines the model holds: number + name, in a section that prints parties and at the left margin.
function partyParagraphs(doc: CaseDocument, memo: MemoParties): ReadonlySet<DocParagraph> {
  const out = new Set<DocParagraph>();
  for (const section of doc.sections) {
    if (section.part === null || !PARTY_PARTS.has(section.part) || section.part === 'memo_of_parties') continue;
    for (const block of section.blocks) {
      if (block.kind !== 'paragraph' || block.align !== 'left') continue;
      if (PARTY_LINE.test(paragraphText(block))) out.add(block);
    }
  }
  for (const block of memo.party) out.add(block);
  return out;
}

// The particulars lines of a party in the memo of parties, each mapped to the numbered party line above it. The
// memo prints the address and description under the party's own line, at the party alignment; a heading, a side
// label, a separator or a break ends the run, so only a line standing directly under a numbered party is taken.
const partyParticulars = (memo: MemoParties): ReadonlyMap<DocParagraph, DocParagraph> => memo.particulars;

// The width the number and its stop take on the line: digits at half an em, the stop and the space at a quarter each.
const partyIndentTwips = (prefix: string, t: CourtTemplateV1): number => {
  let em = 0;
  for (const ch of prefix) em += /\d/u.test(ch) ? DIGIT_EM : PUNCTUATION_EM;
  return Math.round(em * t.body.fontSizePt * TWENTIETHS_PER_POINT);
};

// A centred or right-aligned paragraph takes no first-line indent: the body style would bring one back in, so the
// paragraph states zero outright. Every other paragraph takes the body indent the page set names. Five lines are set
// apart: a numbered party (a hanging indent), the particulars of a party in the memo (under the name at the party's
// left indent, with no first-line indent), a typed separator (the border is the line), a signature line (the place
// and date stand at the margin) and a rule or heading (no indent to state).
const paragraphIndent = (p: DocParagraph, ctx: Ctx): string => {
  const firstLineZero = `<w:ind${attr('w:firstLine', 0)}/>`;
  if (p.kind === 'heading') return '';
  const partyPrefixOf = (p: DocParagraph): string =>
    ctx.partyPrefix.get(p) ?? PARTY_LINE.exec(paragraphText(p))?.[1] ?? '';
  if (ctx.party.has(p)) {
    const width = partyIndentTwips(partyPrefixOf(p), ctx.t);
    return width > 0 ? `<w:ind${attr('w:left', width)}${attr('w:hanging', width)}/>` : firstLineZero;
  }
  const owner = ctx.particulars.get(p);
  if (owner !== undefined) {
    const width = partyIndentTwips(partyPrefixOf(owner), ctx.t);
    return width > 0 ? `<w:ind${attr('w:left', width)}${attr('w:firstLine', 0)}/>` : firstLineZero;
  }
  if (isRuleParagraph(p)) return '';
  if (ctx.keep.lines.has(p) || ctx.keep.next.has(p)) return firstLineZero;
  return p.align === 'center' || p.align === 'right'
    ? firstLineZero
    : `<w:ind${attr('w:firstLine', twips(ctx.t.body.firstLineIndentMm))}/>`;
};

// ---- keeping the signature block on one page ---------------------------------------------------------------
// The signature block is the run of template lines a section ends with, after the last paragraph the matter wrote: the
// place and date lines of the verification, the deponent's line, and whatever else the template closes with there. It
// is found by where it sits in the document model, never by its words, so a template translated into Hindi is found
// the same way an English one is, and rewording a template never moves the block.
interface KeepPlan {
  readonly lines: ReadonlySet<DocParagraph>;   // keepLines: the paragraph's own lines stay on one page
  readonly next: ReadonlySet<DocParagraph>;    // keepNext: the paragraph stays on the page of the one after it
  readonly widow: ReadonlySet<DocParagraph>;   // widowControl: two lines of it stay with what follows
  // The paragraph before a block that also carries keepNext, so a signature never stands alone on a page. It keeps its
  // own spacing and indent, so it is not one of `next`.
  readonly lead: ReadonlySet<DocParagraph>;
}

// A block line is a paragraph or a heading of the template: both carry paragraph properties, a table and a page break
// carry none.
const isBlockLine = (block: DocBlock): block is DocParagraph =>
  block.kind === 'paragraph' || block.kind === 'heading';

// The blocks the file keeps whole: every line of a block carries keepLines, every line that has another line right
// after it carries keepNext, and the paragraph before the block carries widowControl, so at least two of its lines
// stay with the block. A block is never measured: Word breaks one that is longer than a page where the page ends, so the
// flags do no harm there, and a size worked out here could only be wrong for some font. Nothing is asked of a table or of
// a page break, which carry no paragraph property of their own.
// The longest paragraph that keeps with the block after it. A longer one would take too much of its page along, and one
// longer than a page would tear the block apart.
const LEAD_MAX_CHARS = 1_200;
const lengthOf = (p: DocParagraph): number => p.runs.reduce((sum, one) => sum + one.text.length, 0);

function keepPlan(doc: CaseDocument): KeepPlan {
  const lines = new Set<DocParagraph>();
  const next = new Set<DocParagraph>();
  const widow = new Set<DocParagraph>();
  const lead = new Set<DocParagraph>();
  const keep = (block: readonly DocBlock[], precedes: DocBlock | null): void => {
    if (block.length === 0) return;
    for (const [at, item] of block.entries()) {
      if (!isBlockLine(item)) continue;
      lines.add(item);
      // keepNext holds a line to the line that follows it on the page. A table or a page break between them cannot
      // carry a paragraph property, so the paragraph before one keeps nothing.
      const following = block[at + 1];
      if (following !== undefined && isBlockLine(following)) next.add(item);
    }
    if (precedes === null || !isBlockLine(precedes)) return;
    widow.add(precedes);
    // The last line of another block, the deponent's before the advocate's, does not hold the two blocks together: the
    // chain could grow longer than a page.
    if (!lines.has(precedes) && lengthOf(precedes) <= LEAD_MAX_CHARS) lead.add(precedes);
  };
  let lastPrinted: DocParagraph | null = null;   // the last paragraph of the section before this one
  for (const section of doc.sections) {
    const blocks = section.blocks;
    // The template's line that leads into the advocate's paragraphs, the deponent's "state as under:" or the prayer's
    // "may be pleased to:", stays on the page of the first of them, never left with its heading at the foot of a page.
    // It stands before the first bookmarked paragraph of its section; a shared opening is a section of its own.
    const drafted = section.part === null && section.sectionId !== null
      ? blocks.findIndex((block) => block.kind === 'paragraph' && block.bookmark !== null) : -1;
    for (const block of section.part === 'affidavit_opening' ? blocks : blocks.slice(0, Math.max(drafted, 0))) {
      // A shared opening holds the section's start bookmark, so every paragraph of it leads in.
      if (block.kind === 'paragraph' && (section.part === 'affidavit_opening' || block.bookmark === null)) lead.add(block);
    }
    const last = blocks[blocks.length - 1];
    const before: DocParagraph | null = lastPrinted;
    lastPrinted = last !== undefined && last.kind === 'paragraph' ? last : null;
    // The advocate's own block at the end of a filing is a part of its own: name, enrolment, place and date stay on
    // one page, whatever stands before them, and a table or a page break inside the part splits no line from its own.
    if (section.part === 'advocate_block') {
      keep(blocks, before);
      continue;
    }
    if (last === undefined || (last.kind !== 'paragraph' && last.kind !== 'heading')) continue;
    // Walk back over the template lines that close the section; the matter's own paragraph stops the walk. A heading of
    // the template inside the closing run is one of its lines: a titled signature — the place, the date, a heading of
    // its own and the line the deponent signs — is one block. A heading that opens a section carries the bookmark the
    // index points at, so the walk stops at it, and a heading the matter's own text follows is never reached.
    let start = blocks.length - 1;
    while (start > 0) {
      const previous = blocks[start - 1];
      if (previous === undefined || !isBlockLine(previous) || previous.bookmark !== null) break;
      start -= 1;
    }
    const first = blocks[start];
    const precedes = start === 0 ? undefined : blocks[start - 1];
    if (first === undefined || !isBlockLine(first) || first.bookmark !== null) continue;
    if (precedes === undefined) continue;
    // Every section opens with a bookmark the index points at, so template lines that begin right after a part's own
    // first block are that part's opening lines, not a signature closing the matter's text: a stay title, a memo of
    // parties or an advocate block is printed there and is left where it stands. A section of the matter is different:
    // where the template gives it no heading, its one drafted paragraph can be the only block before the closing run,
    // and the place, the date and the deponent's line must still be kept with it. The verification part is the one part
    // that carries drafted text, so it is read the same way.
    // A section with no part and no section of the matter (the typed particulars of an appeal) is all body text: its
    // later lines are no signature block.
    const draftedInto = (section.part === null && section.sectionId !== null) || section.part === 'verification_block';
    const opensAfterMatter = draftedInto && start === 1 && precedes.kind === 'paragraph' && precedes.bookmark !== null;
    if (start < 2 && !opensAfterMatter) continue;
    keep(blocks.slice(start), precedes);
  }
  return { lines, next, widow, lead };
}

// pPr children in schema order: pStyle, keepNext, keepLines, pageBreakBefore, widowControl, pBdr, spacing, ind, jc,
// sectPr. The section break a section ends with lives in its last paragraph, so it is passed in here as that
// paragraph's sectPr.
function paragraphXml(p: DocParagraph, ctx: Ctx, pageBreakBefore: boolean, sect: string = ''): string {
  const heading = p.kind === 'heading';
  const rule = isRuleParagraph(p);
  // The signature block is set single-spaced: its lines are signed, not spaced out like the body text.
  const kept = ctx.keep.lines.has(p) || ctx.keep.next.has(p);
  const numId = ctx.numbering.get(p);
  const props = `<w:pStyle${attr('w:val', heading ? STYLE_HEADING : STYLE_BODY)}/>`
    + (p.keepWithNext || ctx.keep.next.has(p) || ctx.keep.lead.has(p) ? '<w:keepNext/>' : '')
    + (ctx.keep.lines.has(p) ? '<w:keepLines/>' : '')
    + (pageBreakBefore ? '<w:pageBreakBefore/>' : '')
    + (ctx.keep.widow.has(p) ? '<w:widowControl/>' : '')
    + (numId === undefined ? '' : `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>`)
    + (rule ? RULE_BORDER : '')
    + (kept ? SINGLE_SPACING : bodySpacing(ctx.t))
    + paragraphIndent(p, ctx)
    + `<w:jc${attr('w:val', just(p.align))}/>`
    + sect;

  const bookmark = p.bookmark;
  const id = bookmark === null ? null : ctx.nextBookmarkId;
  if (id !== null) ctx.nextBookmarkId += 1;

  let content = '';
  if (id !== null && bookmark !== null) content += bookmarkStart(bookmark, id);
  // The underscores are the line: the border draws it, so no underscore text is printed under the border.
  if (!rule && numId === undefined && p.label !== null && p.label !== '') content += textRun(labelText(p.label), false, false);
  if (!rule) for (const run of p.runs) content += docRun(run, ctx.t);
  if (id !== null) content += bookmarkEnd(id);
  return `<w:p><w:pPr>${props}</w:pPr>${content}</w:p>`;
}

function cellXml(cell: DocCell, align: BlockAlign, widthPct: number, ctx: Ctx, keepNext: boolean): string {
  const value = cell.value;
  let content: string;
  if ('pageRef' in value && !ctx.bookmarks.has(value.pageRef)) {
    // A page column that points at a bookmark this document does not place prints blank: a field with no target would
    // make Word show an error in the index, and a guessed number would be worse.
    content = '';
  } else if ('pageRef' in value) {
    // The field carries a blank result, never a number and never error text. Word does not fill it in on open (the
    // file never sets w:updateFields): the advocate fills it with Ctrl+A and then F9 after the last change.
    content = `<w:fldSimple w:instr=" PAGEREF ${escapeXml(value.pageRef)} \\h ">`
      + '<w:r><w:t xml:space="preserve"> </w:t></w:r></w:fldSimple>';
  } else {
    content = textRun(value.text, cell.bold, false);
  }
  const props = `<w:pStyle${attr('w:val', STYLE_CELL)}/>${keepNext ? '<w:keepNext/>' : ''}<w:jc${attr('w:val', just(align))}/>`;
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

// The lines around a table are a setting, and it is off until the lawyer confirms them: a template that names it turns
// it on for every table it prints. The value is optional, so a template written before the choice opens unchanged and
// prints the tables exactly as today.
interface TableSettings { readonly borders?: boolean }
const tableBordersOn = (t: CourtTemplateV1): boolean =>
  (t as CourtTemplateV1 & { tables?: TableSettings }).tables?.borders === true;

// A row is kept on one page only while it is sure to fit: Word cuts off what runs past the page in a row that may not
// break. Its height is reckoned high, from the page, the margins, the letter size and the width of each column, and it
// may take half the page at most, which leaves room for capitals, short lines and a header row printed again above it.
const CELL_SIDE_MARGINS = 216;       // Word's own space beside the text of a cell, left and right, in twips
const LETTER_WIDTH_EM = 0.55;
const LINE_HEIGHT_EM = 1.5;          // a line of Devanagari stands higher than one of Latin letters
const NARROW_LETTERS_PER_LINE = 8;   // below this most words end their line, so every word is counted as one more
// The text as wide as it can print: a tab reaches to the next stop, and a few letters are twice as wide as the rest.
const reckoned = (line: string): string => line.replace(/\t/g, 'x'.repeat(10)).replace(/[mwMW@%—]/g, 'xx');
const keepsRowWhole = (row: DocTable['rows'][number], columnTwips: readonly number[], ctx: Ctx): boolean => {
  const em = ctx.t.body.fontSizePt * TWENTIETHS_PER_POINT;
  const linesThatFit = Math.floor(ctx.textHeight / 2 / (em * LINE_HEIGHT_EM));
  return row.cells.every((cell, at) => {
    if (!('text' in cell.value) || cell.value.text === '') return linesThatFit >= 1;
    const perLine = Math.max(1, Math.floor(((columnTwips[at] ?? 0) - CELL_SIDE_MARGINS) / (em * LETTER_WIDTH_EM)));
    const lines = cell.value.text.split(/\r\n|[\r\n\u2028\u2029]/).map(reckoned).reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine))
      + (perLine < NARROW_LETTERS_PER_LINE ? line.split(' ').length : 0), 0);
    return lines <= linesThatFit;
  });
};

// A heading inside a table: a bold first cell and nothing beside it. It keeps with the row under it, so it never
// stands alone at the foot of a page.
const isGroupRow = (row: DocTable['rows'][number]): boolean => row.cells.length > 1 && row.cells.every((cell, at) =>
  'text' in cell.value && (at === 0 ? cell.bold && cell.value.text !== '' : !cell.bold && cell.value.text === ''));

function tableXml(tbl: DocTable, ctx: Ctx): string {
  const widths = tbl.columns.map((column) => Math.round(column.widthPct * PCT_PER_WHOLE));
  const twipWidths = gridWidths(tbl.columns.map((column) => column.widthPct), ctx.textWidth);
  // ECMA-376 makes w:tblGrid a required child of w:tbl, so it is written even when no column can be measured: an
  // empty grid is a table Word opens, while a table with no grid at all is one Word has to repair.
  const grid = twipWidths.length === 0 ? '<w:tblGrid/>'
    : `<w:tblGrid>${twipWidths.map((width) => `<w:gridCol${attr('w:w', width)}/>`).join('')}</w:tblGrid>`;
  const rows = tbl.rows.map((row) => {
    const flags = (keepsRowWhole(row, twipWidths, ctx) ? '<w:cantSplit/>' : '') + (row.header ? '<w:tblHeader/>' : '');
    const rowProps = flags === '' ? '' : `<w:trPr>${flags}</w:trPr>`;
    const cells = row.cells.map((cell, index) => {
      const column = tbl.columns[index];
      return cellXml(cell, column === undefined ? 'left' : column.align, widths[index] ?? 0, ctx, isGroupRow(row));
    }).join('');
    return `<w:tr>${rowProps}${cells}</w:tr>`;
  }).join('');
  // tblBorders follows tblInd in the schema's order and comes before tblLayout.
  const tableProps = `<w:tblPr><w:tblW${attr('w:w', widths.reduce((sum, width) => sum + width, 0))} w:type="pct"/>`
    + (tableBordersOn(ctx.t) ? TABLE_BORDERS : '')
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

// The sample mark: the ordinary run with a direct colour and size, so it prints large and grey over the header style.
function sampleMarkRun(text: string): string {
  const run = textRun(text, false, false);
  if (run === '') return '';
  const size = halfPoints(SAMPLE_MARK_SIZE_PT);
  return run.replace('<w:r>', `<w:r><w:rPr><w:color w:val="${SAMPLE_MARK_COLOR}"/>`
    + `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>`);
}

// A header or footer line takes the page style: centred by default, at the margin, single-spaced and never justified.
// The template's own alignment is stated direct where it is not the centre the style carries. The sample's own mark
// is set large and grey; every other line is the template's ordinary line.
function linesXml(lines: readonly string[], align: BlockAlign): string {
  return lines.map((line) => `<w:p><w:pPr><w:pStyle${attr('w:val', STYLE_PAGE)}/>` +
    `<w:jc${attr('w:val', just(align))}/></w:pPr>${isSampleHeaderLine(line) ? sampleMarkRun(line) : textRun(line, false, false)}</w:p>`).join('');
}

function pageFieldXml(place: PageNumberPlace): string {
  return `<w:p><w:pPr><w:pStyle${attr('w:val', STYLE_PAGE)}/>` +
    `<w:jc${attr('w:val', placeAlign(place))}/></w:pPr>` +
    '<w:fldSimple w:instr=" PAGE "><w:r><w:t xml:space="preserve"> </w:t></w:r></w:fldSimple></w:p>';
}

function partXml(root: 'w:hdr' | 'w:ftr', content: string): string {
  return `${XML_DECL}<${root} xmlns:w="${W_NS}" xmlns:r="${R_NS}">${content}</${root}>`;
}

// The part the header or the footer of the body prints. A part written for the index pages carries the template's
// lines and no number, so the same function writes both with the page field asked for or left out.
function headerPartXml(t: CourtTemplateV1, withPageField = true): string {
  const lines = t.header === null ? '' : linesXml(t.header.lines, t.header.align);
  const page = withPageField && t.pageNumbers.show && isHeaderPlace(t.pageNumbers.place) ? pageFieldXml(t.pageNumbers.place) : '';
  return partXml('w:hdr', lines + page);
}

function footerPartXml(t: CourtTemplateV1, withPageField = true): string {
  const lines = t.footer === null ? '' : linesXml(t.footer.lines, t.footer.align);
  const page = withPageField && t.pageNumbers.show && !isHeaderPlace(t.pageNumbers.place) ? pageFieldXml(t.pageNumbers.place) : '';
  return partXml('w:ftr', lines + page);
}

/** True when a header or footer block carries a line worth printing: an empty part prints nothing either way. */
const printsLines = (block: CourtTemplateV1['header']): boolean =>
  block !== null && block.lines.some((line) => line !== '');

// The paper the file is set on: what the document asks for. A document with no stored paper size stays on A4, never
// the template's default (which is for new documents); else the template's default, else its first option.
function paperSpec(doc: CaseDocument, t: CourtTemplateV1): PaperSpec | null {
  const options = t.paper.options;
  return options.find((option) => option.size === doc.paperSize)
    ?? options.find((option) => option.size === 'A4')
    ?? options.find((option) => option.size === t.paper.defaultSize)
    ?? options[0]
    ?? null;
}

// The margins this file prints with: the document's own override (in mm) when it carries one and the text still has
// room on the paper, else the template's. The page screen already drops an override that leaves too little room, so
// this is the last gate: whatever reaches here that fails the same room rule is ignored rather than written, so the
// file never disagrees with the page note. With no override the template's object is returned untouched.
function pageMargins(doc: CaseDocument, t: CourtTemplateV1, spec: PaperSpec | null): CourtTemplateV1['margins'] {
  if (doc.margins === undefined) return t.margins;
  const merged = { ...t.margins, ...doc.margins };
  const sides = [merged.topMm, merged.bottomMm, merged.leftMm, merged.rightMm];
  if (!sides.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)) return t.margins;
  if (spec !== null) {
    const round2 = (n: number): number => Math.round(n * 100) / 100;
    if (round2(spec.widthMm - merged.leftMm - merged.rightMm) < MIN_TEXT_WIDTH_MM) return t.margins;
    if (round2(spec.heightMm - merged.topMm - merged.bottomMm) < MIN_TEXT_HEIGHT_MM) return t.margins;
  }
  return merged;
}

// ECMA-376 asks every page margin element for a gutter, whether or not the template sets one. The template as shipped
// carries no gutter, so the value is zero; a template that does carry one has it written in twips.
function gutterTwips(m: CourtTemplateV1['margins']): number {
  const value = (m as { gutterMm?: unknown }).gutterMm;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? twips(value) : 0;
}

// sectPr children in schema order: the header and footer references, the section type, pgSz, pgMar, pgNumType.
// `restarts` writes the page number the template starts the file at, and `continuous` keeps this break from starting
// a page of its own: the section after the index begins on a new page already, by its own pageBreakBefore or by its
// own page-break block, so the numbering of the pages after it does not move.
function sectPrXml(doc: CaseDocument, t: CourtTemplateV1, references: readonly string[],
  settings: { restarts: boolean; continuous: boolean } = { restarts: true, continuous: false }): string {
  const spec = paperSpec(doc, t);
  const type = settings.continuous ? '<w:type w:val="continuous"/>' : '';
  const pgSz = spec === null ? '' : `<w:pgSz${attr('w:w', twips(spec.widthMm))}${attr('w:h', twips(spec.heightMm))}`
    + `${spec.widthMm > spec.heightMm ? ' w:orient="landscape"' : ''}/>`;
  const m = pageMargins(doc, t, spec);
  const pgMar = `<w:pgMar${attr('w:top', twips(m.topMm))}${attr('w:right', twips(m.rightMm))}`
    + `${attr('w:bottom', twips(m.bottomMm))}${attr('w:left', twips(m.leftMm))}`
    + `${attr('w:header', twips(m.headerMm))}${attr('w:footer', twips(m.footerMm))}`
    + `${attr('w:gutter', gutterTwips(m))}/>`;
  const pgNumType = settings.restarts && t.pageNumbers.show ? `<w:pgNumType${attr('w:start', t.pageNumbers.startAt)}/>` : '';
  return `<w:sectPr>${references.join('')}${type}${pgSz}${pgMar}${pgNumType}</w:sectPr>`;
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
  // The template's body font stays the Latin font. A Hindi draft's complex-script font is set here as well; an
  // English draft takes the shipped one too, so a Hindi name in an English file prints in a font that has the glyphs,
  // and the bidi language marks the complex-script runs while the Latin text keeps its own font and size.
  const script = language !== null && language.complexScriptFont !== ''
    ? language.complexScriptFont : SHIPPED_COMPLEX_SCRIPT_FONT ?? font;
  const fonts = `<w:rFonts${attr('w:ascii', font)}${attr('w:hAnsi', font)}` +
    `${attr('w:cs', script)}${attr('w:eastAsia', font)}/>`;
  // w:lang sits after w:szCs in the schema order; bidi only describes the complex-script runs.
  const langMark = `<w:lang${attr('w:bidi', BIDI_LANGUAGE)}/>`;
  // A style that is bold or slanted says so for Devanagari too: a heading's runs carry no marks of their own.
  const onOff = (tag: 'w:b' | 'w:i', on: boolean): string => (on ? `<${tag}/><${tag}Cs/>` : `<${tag} w:val="0"/>`);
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
    + `<w:name${attr('w:val', STYLE_HEADING_NAME)}/><w:basedOn${attr('w:val', STYLE_BODY)}/>`
    + `<w:next${attr('w:val', STYLE_BODY)}/><w:qFormat/><w:pPr><w:keepNext/>`
    + `<w:ind${attr('w:firstLine', 0)}/>`
    + `<w:jc${attr('w:val', just(t.headings.align))}/><w:outlineLvl${attr('w:val', 0)}/></w:pPr>`
    + `${runProps(headingSize, boldHeading, italicHeading)}</w:style>`;
  // A table cell is never spaced out like the body: it stays single-spaced with no space after it, whatever the page
  // set asks for the body. This is what keeps a row of the index on one line.
  const cell = `<w:style${attr('w:type', 'paragraph')}${attr('w:styleId', STYLE_CELL)}>`
    + `<w:name${attr('w:val', STYLE_CELL)}/><w:basedOn${attr('w:val', STYLE_BODY)}/><w:pPr>`
    + SINGLE_SPACING
    + `<w:ind${attr('w:firstLine', 0)}/></w:pPr>`
    + `${runProps(bodySize, false, false)}</w:style>`;
  // The header, footer and page-number lines: the body font and size, centred, at the margin, single-spaced and not
  // justified. A page set can still align a line left or right; the paragraph states that alignment itself.
  const pageLine = `<w:style${attr('w:type', 'paragraph')}${attr('w:styleId', STYLE_PAGE)}>`
    + `<w:name${attr('w:val', STYLE_PAGE)}/><w:basedOn${attr('w:val', STYLE_BODY)}/><w:pPr>`
    + SINGLE_SPACING
    + `<w:ind${attr('w:firstLine', 0)}/>`
    + `<w:jc${attr('w:val', 'center')}/></w:pPr>`
    + `${runProps(bodySize, false, false)}</w:style>`;
  return `${XML_DECL}<w:styles xmlns:w="${W_NS}">${defaults}${body}${heading}${cell}${pageLine}</w:styles>`;
}

// Word asks "This document contains fields that may refer to other files. Do you want to update the fields?" whenever
// settings carries w:updateFields. It is never written: the page fields keep their blank stored result, and the
// advocate fills them with Ctrl+A and then F9 when the draft is final. No field is marked dirty either.
function settingsXml(): string {
  // doNotExpandShiftReturn: without it Word stretches a justified line that ends in a line break across the page.
  // compatibilityMode 15: the mode Word 2013 and later write into every file they save, so this file opens as a Word
  // document and not in Compatibility Mode. The schema puts a compatSetting after the individual settings of w:compat.
  return `${XML_DECL}<w:settings xmlns:w="${W_NS}"><w:compat><w:doNotExpandShiftReturn/>`
    + `<w:compatSetting${attr('w:name', 'compatibilityMode')}${attr('w:uri', COMPAT_URI)}${attr('w:val', '15')}/>`
    + '</w:compat></w:settings>';
}

// A new draft's numbered paragraphs carry Word's own numbering: a numbering part defines one abstract list per
// label shape and one list instance per run that restarts, and each paragraph points at it with w:numPr. The label
// text is then written by Word, not typed into the paragraph. An old draft has no numbering part and keeps its
// labels as text, exactly as before.
type NumFormat = 'decimal' | 'hindiNumbers' | 'upperLetter' | 'lowerLetter' | 'lowerRoman';
interface NumLabel { readonly format: NumFormat; readonly value: number; readonly prefix: string; readonly suffix: string }
interface NumberingPlan { readonly ids: ReadonlyMap<DocParagraph, number>; readonly xml: string }
const EMPTY_NUMBERING: NumberingPlan = { ids: new Map(), xml: '' };

const LOWER_ROMAN_DIGITS: Readonly<Record<string, number>> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
const romanCount = (text: string): number | null => {
  if (!/^[ivxlcdm]+$/u.test(text)) return null;
  let total = 0;
  for (let at = 0; at < text.length; at += 1) {
    const value = LOWER_ROMAN_DIGITS[text[at] ?? ''] ?? 0;
    const next = LOWER_ROMAN_DIGITS[text[at + 1] ?? ''] ?? 0;
    total += value < next ? -value : value;
  }
  return total >= 1 ? total : null;
};
const alphaCount = (text: string, base: number): number => {
  let total = 0;
  for (const ch of text) total = total * 26 + (ch.charCodeAt(0) - base + 1);
  return total;
};
// A Devanagari draft rewrites its digits to U+0966..U+096F; Word's hindiNumbers format prints the same digits.
const DEVANAGARI_DIGITS = /^[\u0966-\u096F]+$/u;
const devanagariCount = (text: string): number => {
  let total = 0;
  for (const ch of text) total = total * 10 + (ch.charCodeAt(0) - 0x0966);
  return total;
};
const labelCandidates = (core: string): NumLabel[] => {
  const shape = { prefix: '', suffix: '' };
  if (DEVANAGARI_DIGITS.test(core)) return [{ ...shape, format: 'hindiNumbers', value: devanagariCount(core) }];
  if (/^\d+$/u.test(core)) return [{ ...shape, format: 'decimal', value: Number(core) }];
  if (/^[A-Z]+$/u.test(core)) return [{ ...shape, format: 'upperLetter', value: alphaCount(core, 65) }];
  if (!/^[a-z]+$/u.test(core)) return [];
  const out: NumLabel[] = [];
  const roman = romanCount(core);
  if (roman !== null) out.push({ ...shape, format: 'lowerRoman', value: roman });
  out.push({ ...shape, format: 'lowerLetter', value: alphaCount(core, 97) });
  return out;
};
const candidatesWithShape = (label: string): NumLabel[] => {
  const m = /^([^0-9A-Za-z\u0966-\u096F]*)([0-9A-Za-z\u0966-\u096F]+)([^0-9A-Za-z\u0966-\u096F]*)$/u.exec(label.trim());
  if (m === null) return [];
  const prefix = m[1] ?? '';
  const core = m[2] ?? '';
  const suffix = m[3] ?? '';
  return labelCandidates(core).map((c) => ({ ...c, prefix, suffix }));
};
const numberingPlanOf = (doc: CaseDocument): NumberingPlan => {
  if (doc.paperLayout !== 2) return EMPTY_NUMBERING;
  const abstractIds = new Map<string, number>();
  const abstractXml: string[] = [];
  const numXml: string[] = [];
  const ids = new Map<DocParagraph, number>();
  let numId = 0;
  let run: { readonly last: NumLabel; readonly numId: number } | null = null;
  const abstractFor = (label: NumLabel): number => {
    const key = `${label.format}|${label.prefix}|${label.suffix}`;
    const found = abstractIds.get(key);
    if (found !== undefined) return found;
    const id = abstractIds.size;
    abstractIds.set(key, id);
    const lvlText = `${label.prefix}%1${label.suffix}`;
    abstractXml.push(`<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="singleLevel"/>`
      + `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${label.format}"/>`
      + `<w:suff w:val="space"/><w:lvlText w:val="${escapeXml(lvlText)}"/><w:lvlJc w:val="left"/></w:lvl>`
      + '</w:abstractNum>');
    return id;
  };
  // Word's upperLetter and lowerLetter repeat a letter after Z (AA, BB, CC..), while the app's labels are bijective
  // (AA, AB, AC..). A label past Z therefore gets its own literal lvlText, which prints the app's label exactly.
  const isLetter = (format: NumFormat): boolean => format === 'upperLetter' || format === 'lowerLetter';
  const alphaText = (value: number, upper: boolean): string => {
    let rest = value;
    let text = '';
    while (rest > 0) {
      const digit = (rest - 1) % 26;
      text = String.fromCharCode((upper ? 65 : 97) + digit) + text;
      rest = Math.floor((rest - 1) / 26);
    }
    return text;
  };
  const literalFor = (label: NumLabel): number => {
    const key = `literal|${label.format}|${label.prefix}|${label.suffix}|${label.value}`;
    const found = abstractIds.get(key);
    if (found !== undefined) return found;
    const id = abstractIds.size;
    abstractIds.set(key, id);
    const lvlText = `${label.prefix}${alphaText(label.value, label.format === 'upperLetter')}${label.suffix}`;
    abstractXml.push(`<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="singleLevel"/>`
      + `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/>`
      + `<w:suff w:val="space"/><w:lvlText w:val="${escapeXml(lvlText)}"/><w:lvlJc w:val="left"/></w:lvl>`
      + '</w:abstractNum>');
    return id;
  };
  const addNum = (label: NumLabel, start: number): number => {
    numId += 1;
    const abstractId = abstractFor(label);
    numXml.push(`<w:num w:numId="${numId}"><w:abstractNumId w:val="${abstractId}"/>`
      + `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`);
    return numId;
  };
  for (const section of doc.sections) {
    for (const block of section.blocks) {
      if (block.kind !== 'paragraph' || block.label === null || block.label.trim() === '') continue;
      const candidates = candidatesWithShape(block.label);
      if (candidates.length === 0) continue;
      const shape = candidates[0] as NumLabel;
      let chosen: NumLabel | undefined;
      if (run !== null && run.last.prefix === shape.prefix && run.last.suffix === shape.suffix) {
        chosen = candidates.find((c) => c.format === run?.last.format && c.value === (run?.last.value ?? 0) + 1);
      }
      if (chosen !== undefined && run !== null && !(isLetter(chosen.format) && chosen.value > 26)) {
        ids.set(block, run.numId);
        run = { last: chosen, numId: run.numId };
        continue;
      }
      const previous: NumFormat | undefined = run !== null && run.last.prefix === shape.prefix
        && run.last.suffix === shape.suffix ? run.last.format : undefined;
      const sameFormat: NumLabel | undefined = previous === undefined
        ? undefined : candidates.find((c) => c.format === previous);
      const restarted: NumLabel | undefined = candidates.find((c) => c.value === 1
        && (previous === undefined || c.format === previous));
      const pick: NumLabel = (chosen !== undefined && run !== null ? chosen : undefined)
        ?? restarted ?? sameFormat ?? candidates.find((c) => c.value === 1) ?? shape;
      if (isLetter(pick.format) && pick.value > 26) {
        const literalNum = (() => {
          numId += 1;
          const abstractId = literalFor(pick);
          numXml.push(`<w:num w:numId=\"${numId}\"><w:abstractNumId w:val=\"${abstractId}\"/>`
            + `<w:lvlOverride w:ilvl=\"0\"><w:startOverride w:val=\"1\"/></w:lvlOverride></w:num>`);
          return numId;
        })();
        ids.set(block, literalNum);
        run = null;
        continue;
      }
      const id = addNum(pick, pick.value);
      ids.set(block, id);
      run = { last: pick, numId: id };
    }
  }
  if (ids.size === 0) return EMPTY_NUMBERING;
  const xml = `${XML_DECL}<w:numbering xmlns:w="${W_NS}">${abstractXml.join('')}${numXml.join('')}</w:numbering>`;
  return { ids, xml };
};

function contentTypesXml(headers: readonly string[], footers: readonly string[], custom: boolean, numbering: boolean): string {
  const overrides = [
    `<Override PartName="/word/document.xml" ContentType="${CT_MAIN}"/>`,
    `<Override PartName="/word/styles.xml" ContentType="${CT_STYLES}"/>`,
    `<Override PartName="/word/settings.xml" ContentType="${CT_SETTINGS}"/>`,
    ...(numbering ? [`<Override PartName="/word/numbering.xml" ContentType="${CT_NUMBERING}"/>`] : []),
    // Every file carries its two document-properties parts: the title, the language and the time in core.xml, and the
    // application part with no person or model named in it.
    `<Override PartName="/docProps/core.xml" ContentType="${CT_CORE}"/>`,
    `<Override PartName="/docProps/app.xml" ContentType="${CT_APP}"/>`,
  ];
  for (const name of headers) overrides.push(`<Override PartName="/word/${name}" ContentType="${CT_HEADER}"/>`);
  for (const name of footers) overrides.push(`<Override PartName="/word/${name}" ContentType="${CT_FOOTER}"/>`);
  // A part under docProps/ carries no extension of its own kind, so it is named by an Override as the package asks.
  if (custom) overrides.push(`<Override PartName="/docProps/custom.xml" ContentType="${CT_CUSTOM}"/>`);
  return `${XML_DECL}<Types xmlns="${CT_NS}">`
    + `<Default Extension="rels" ContentType="${CT_RELS}"/>`
    + `<Default Extension="xml" ContentType="${CT_XML}"/>`
    + `${overrides.join('')}</Types>`;
}

function rootRelsXml(custom: boolean): string {
  // The package's own relationships: the main document, the two document-properties parts, and the custom properties
  // when the file carries any.
  const customRel = custom
    ? `<Relationship Id="rId4" Type="${DOC_REL}/custom-properties" Target="docProps/custom.xml"/>`
    : '';
  return `${XML_DECL}<Relationships xmlns="${PKG_REL_NS}">`
    + `<Relationship Id="rId1" Type="${DOC_REL}/officeDocument" Target="word/document.xml"/>`
    + `<Relationship Id="rId2" Type="${CORE_REL}" Target="docProps/core.xml"/>`
    + `<Relationship Id="rId3" Type="${APP_REL}" Target="docProps/app.xml"/>${customRel}`
    + '</Relationships>';
}

// docProps/core.xml: the title is the type of document and nothing else (never a party or a draft title the advocate
// typed), the language is the file's own, and created and modified are the time the file was built. The author stays
// empty: no person's name and no model's name is written here or anywhere else in the package.
function corePropsXml(doc: CaseDocument, language: DraftLanguageSettings | null): string {
  const title = doc.documentTitle ?? definitionFor(doc.document)?.title ?? doc.document;
  const lang = language !== null && language.language === 'hi' ? 'hi-IN' : 'en-IN';
  const time = escapeXml(doc.builtAt);
  return `${XML_DECL}<cp:coreProperties xmlns:cp="${CORE_NS}" xmlns:dc="${DC_NS}" xmlns:dcterms="${DCTERMS_NS}"`
    + ` xmlns:xsi="${XSI_NS}">`
    + `<dc:title>${escapeXml(title)}</dc:title><dc:creator></dc:creator><dc:language>${lang}</dc:language>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${time}</dcterms:created>`
    + `<dcterms:modified xsi:type="dcterms:W3CDTF">${time}</dcterms:modified>`
    + '</cp:coreProperties>';
}

// docProps/app.xml: the application that wrote the file, and no model or person. Word opens a file without this part,
// but it is the part the desktop's properties dialog reads, so it is written with the settings every Word file has.
function appPropsXml(): string {
  return `${XML_DECL}<Properties xmlns="${APP_NS}" xmlns:vt="${VT_NS}">`
    + '<Application>Arzi</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop>'
    + '<LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc>'
    + '<HyperlinksChanged>false</HyperlinksChanged><AppVersion>1.0</AppVersion></Properties>';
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

/**
 * The parts writer with optional draft-language settings. With none, or with 'en', the core language is en-IN and
 * the parts are as written today; the styles always mark the bidi language and carry a complex-script font, the
 * shipped one when the setting names none, so the output is not the first version's. A 'hi' setting writes hi-IN
 * there and may name its own complex-script font.
 */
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
  const pageMar = pageMargins(doc, t, spec);
  const textWidth = spec === null ? 0 : twips(spec.widthMm) - twips(pageMar.leftMm) - twips(pageMar.rightMm);
  const textHeight = spec === null ? 0 : twips(spec.heightMm) - twips(pageMar.topMm) - twips(pageMar.bottomMm);
  const memo = classifyMemoParties(doc);
  const numbering = numberingPlanOf(doc);
  const ctx: Ctx = { t, bookmarks: placed, textWidth, textHeight, keep: keepPlan(doc),
    party: partyParagraphs(doc, memo), partyPrefix: memo.prefixes, particulars: partyParticulars(memo),
    numbering: numbering.ids, nextBookmarkId: 1 };

  // The index part, wherever it stands: a run of sections the document marks as the index. A template can ask that its
  // pages carry no page number, and Word prints a run of pages without a number only by making that run a section of
  // its own: the index then ends with a section break whose header and footer hold the template's lines and no PAGE
  // field, and the numbering is started at the top of the file, so the pages after the index keep the numbers they had.
  // Where the file prints something before the index, the run before it ends with a break of its own carrying the
  // body's own header and footer: without it those pages would take the index's lines and its missing number. With the
  // shipped flag the file is what it always was: one section, one header part, one footer part.
  const indexStart = doc.sections.findIndex((section) => section.part === 'index');
  let indexEnd = indexStart < 0 ? 0 : indexStart;
  while (indexEnd < doc.sections.length && doc.sections[indexEnd]?.part === 'index') indexEnd += 1;
  const hasIndex = indexStart >= 0 && indexEnd > indexStart;
  const hidesIndexNumbers = t.pageNumbers.show && !t.pageNumbers.numberIndexPages && hasIndex;
  const numberInHeader = t.pageNumbers.show && isHeaderPlace(t.pageNumbers.place);

  const headerPart = t.header !== null || numberInHeader;
  const footerPart = t.footer !== null || (t.pageNumbers.show && !isHeaderPlace(t.pageNumbers.place));
  const headers: string[] = headerPart ? ['header1.xml'] : [];
  const footers: string[] = footerPart ? ['footer1.xml'] : [];
  const rels: Rel[] = [
    { id: 'rId1', type: `${DOC_REL}/styles`, target: 'styles.xml' },
    { id: 'rId2', type: `${DOC_REL}/settings`, target: 'settings.xml' },
  ];
  let lastRel = 2;
  const addRel = (type: string, target: string): string => {
    lastRel += 1;
    const id = `rId${lastRel}`;
    rels.push({ id, type: `${DOC_REL}/${type}`, target });
    return id;
  };
  const references: string[] = [];
  const indexReferences: string[] = [];
  let headerRel: string | null = null;
  if (headerPart) {
    headerRel = addRel('header', 'header1.xml');
    references.push(`<w:headerReference w:type="default" r:id="${headerRel}"/>`);
  }
  let footerRel: string | null = null;
  if (footerPart) {
    footerRel = addRel('footer', 'footer1.xml');
    references.push(`<w:footerReference w:type="default" r:id="${footerRel}"/>`);
  }
  if (numbering.xml !== '') addRel('numbering', 'numbering.xml');
  if (hidesIndexNumbers) {
    // The index pages print the template's own lines and no number. A part the body prints no number in either is
    // referenced as it stands; a part that would print the number is written again beside it, with the lines and no
    // field. Where the template has no lines there is nothing to reference: the index section prints no header or
    // footer at all, which is what the flag asks for. A section after another section inherits its header and footer
    // when it names none of its own, so an index that does not stand first still gets an empty part to stop it
    // inheriting the previous section's number.
    const needsHeader = printsLines(t.header) || (indexStart > 0 && headerRel !== null);
    const needsFooter = printsLines(t.footer) || (indexStart > 0 && footerRel !== null);
    if (needsHeader) {
      if (headerRel !== null && !numberInHeader) {
        indexReferences.push(`<w:headerReference w:type="default" r:id="${headerRel}"/>`);
      } else {
        const id = addRel('header', 'header2.xml');
        headers.push('header2.xml');
        indexReferences.push(`<w:headerReference w:type="default" r:id="${id}"/>`);
      }
    }
    if (needsFooter) {
      if (footerRel !== null && numberInHeader) {
        indexReferences.push(`<w:footerReference w:type="default" r:id="${footerRel}"/>`);
      } else {
        const id = addRel('footer', 'footer2.xml');
        footers.push('footer2.xml');
        indexReferences.push(`<w:footerReference w:type="default" r:id="${id}"/>`);
      }
    }
  }
  const indexSectPr = hidesIndexNumbers
    ? sectPrXml(doc, t, indexReferences, { restarts: indexStart === 0, continuous: true }) : '';
  // The run that ends where the index begins keeps the body's own header and footer, and starts the numbering: the
  // index pages then neither repeat a number the pages before them already printed nor take their lines.
  const beforeIndexSectPr = hidesIndexNumbers && indexStart > 0
    ? sectPrXml(doc, t, references, { restarts: true, continuous: false }) : '';

  let body = '';
  for (let at = 0; at < doc.sections.length; at += 1) {
    const section = doc.sections[at];
    if (section === undefined) continue;
    // The section that ends a run carries its break; no other section does. A run ends at the last section of the
    // index, with the index pages' own lines and no number, or — where the index does not stand first — at the section
    // just before it, with the body's own lines and the number the file starts at.
    const closingSectPr = !hidesIndexNumbers ? ''
      : at === indexEnd - 1 ? indexSectPr
        : indexStart > 0 && at === indexStart - 1 ? beforeIndexSectPr : '';
    const closesRun = closingSectPr !== '';
    const first = section.blocks[0];
    // A section that starts on a new page breaks before its first block; a page-break block brings its own break.
    const needsBreak = section.startOnNewPage && first !== undefined && first.kind !== 'pageBreak';
    let breakPlaced = false;
    let seen = 0;
    for (const block of section.blocks) {
      seen += 1;
      const endsSection = closesRun && seen === section.blocks.length;
      if (block.kind === 'paragraph' || block.kind === 'heading') {
        const atStart = needsBreak && !breakPlaced;
        if (atStart) breakPlaced = true;
        body += paragraphXml(block, ctx, atStart, endsSection ? closingSectPr : '');
        continue;
      }
      if (needsBreak && !breakPlaced) {
        body += BREAK_BEFORE;
        breakPlaced = true;
      }
      body += block.kind === 'table' ? tableXml(block, ctx) : PAGE_BREAK;
      // A section break lives in a paragraph and a table cannot hold one, so a table that ends a run is followed
      // by the paragraph that ends the section: the pages of that run finish on the page the table ends on.
      if (endsSection) body += `<w:p><w:pPr>${closingSectPr}</w:pPr></w:p>`;
    }
    if (closesRun && section.blocks.length === 0) body += `<w:p><w:pPr>${closingSectPr}</w:pPr></w:p>`;
  }

  // The sample's own mark stands as the first line of the body too: a copy that loses its header still says SAMPLE.
  const sampleLine = t.header?.lines.find(isSampleHeaderLine) ?? null;
  const sampleFirst = sampleLine === null ? '' : `<w:p><w:pPr><w:pStyle${attr('w:val', STYLE_PAGE)}/>`
    + `<w:jc w:val="center"/></w:pPr>${sampleMarkRun(sampleLine)}</w:p>`;

  // The body's own section ends the file. When the index carries the page numbers' start, this one only continues:
  // the numbers of the pages after the index are the numbers they were.
  const documentXml = `${XML_DECL}<w:document xmlns:w="${W_NS}" xmlns:r="${R_NS}"><w:body>`
    + `${sampleFirst}${body}${sectPrXml(doc, t, references, { restarts: !hidesIndexNumbers, continuous: false })}`
    + '</w:body></w:document>';

  const parts = new Map<string, string>();
  // The confirmation times the document carries, and nothing when it carries none: then this part is absent, the
  // package relationships and content types are written as before, and every other part is byte for byte the same.
  const confirmed = Array.isArray(doc.confirmedCitations) ? doc.confirmedCitations : [];
  const carriesCustom = confirmed.length > 0;
  parts.set('[Content_Types].xml', contentTypesXml(headers, footers, carriesCustom, numbering.xml !== ''));
  parts.set('_rels/.rels', rootRelsXml(carriesCustom));
  parts.set('word/document.xml', documentXml);
  parts.set('word/styles.xml', stylesXml(t, language));
  parts.set('word/settings.xml', settingsXml());
  parts.set('word/_rels/document.xml.rels', documentRelsXml(rels));
  parts.set('docProps/core.xml', corePropsXml(doc, language));
  parts.set('docProps/app.xml', appPropsXml());
  if (numbering.xml !== '') parts.set('word/numbering.xml', numbering.xml);
  if (headerPart) parts.set('word/header1.xml', headerPartXml(t));
  if (footerPart) parts.set('word/footer1.xml', footerPartXml(t));
  // The index pages' own parts, when the template's flag needed them.
  if (headers.includes('header2.xml')) parts.set('word/header2.xml', headerPartXml(t, false));
  if (footers.includes('footer2.xml')) parts.set('word/footer2.xml', footerPartXml(t, false));
  if (carriesCustom) parts.set('docProps/custom.xml', customPropsXml(confirmed));
  return parts;
}

export const buildDocxParts: BuildDocxPartsFn & BuildDocxPartsWithLanguageFn = buildDocxPartsFor;