// Piece N9: one check that opens the real ZIP of every document type, on every page set, in English and Hindi, and
// reads every paragraph the way Word reads it (direct format over style over the defaults). It names the document
// type, the page set, the paragraph and the value in every failure. Every name, court and fact below is invented.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import { writeDocx } from './docxPackage';
import { readZipEntry, writeZipStore } from './zip';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { applyPageValues } from '@arzi/core/pageSettings';
import { languageSettingsFor } from '@arzi/core/draftLanguage';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { PageValues } from '@arzi/core/pageFormat';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import type { CaseDocument, DocParagraph } from '@arzi/core/document';
import type { PartValues } from '@arzi/core/export';
import type { PaperSize } from '@arzi/core/types';
import type { DocxParts } from '../contract45';

const NOW = '2031-04-05T09:00:00.000Z';
const LANGUAGES = ['en', 'hi'] as const;

// A page set as the app stores one: a full set of page values, laid over the shipped template by applyPageValues.
// The five sets between them carry every paper, every margin, the font, the size, the line spacing, the space after,
// the first-line indent, both body alignments, the page numbers on and off, and the index pages numbered and not.
interface PageSet { readonly name: string; readonly values: PageValues; readonly numberIndexPages?: boolean }
const PAGE_SETS: readonly PageSet[] = [
  { name: 'shipped', values: {} },
  {
    name: 'legal, left aligned, page number in the header',
    values: { paper: { size: 'legal' }, topMm: 30, bottomMm: 20, leftMm: 35, rightMm: 15, headerMm: 10,
      footerMm: 10, fontFamily: 'Arial', fontSizePt: 12, lineSpacingMultiple: 1.5, spaceAfterPt: 6,
      firstLineIndentMm: 10, alignment: 'left', pageNumbers: true, pageNumberPlace: 'header_right' },
  },
  {
    name: 'A4, no first-line indent, no page numbers',
    values: { paper: { size: 'A4' }, topMm: 25, bottomMm: 25, leftMm: 25, rightMm: 25, headerMm: 12, footerMm: 12,
      fontFamily: 'Georgia', fontSizePt: 13, lineSpacingMultiple: 1.15, spaceAfterPt: 3,
      firstLineIndentMm: 0, alignment: 'justify', pageNumbers: false, pageNumberPlace: 'footer_center' },
  },
  {
    name: 'own paper, wide indent, page number in the footer',
    values: { paper: { size: 'custom', widthMm: 210, heightMm: 330 }, topMm: 35, bottomMm: 25, leftMm: 40,
      rightMm: 20, headerMm: 12, footerMm: 12, fontFamily: 'Cambria', fontSizePt: 16, lineSpacingMultiple: 1.8,
      spaceAfterPt: 8, firstLineIndentMm: 20, alignment: 'left', pageNumbers: true, pageNumberPlace: 'footer_left' },
  },
  {
    // The index pages carry no page number: the file makes the index a run of its own, so the check reads the last
    // section break, the one the body prints on, and the index's own header and footer beside the body's.
    name: 'A4, page number in the footer, index pages unnumbered',
    values: { paper: { size: 'A4' }, topMm: 25, bottomMm: 25, leftMm: 30, rightMm: 20, headerMm: 12, footerMm: 12,
      fontFamily: 'Cambria', fontSizePt: 12, lineSpacingMultiple: 1.5, spaceAfterPt: 6, firstLineIndentMm: 12,
      alignment: 'justify', pageNumbers: true, pageNumberPlace: 'footer_center' },
    numberIndexPages: false,
  },
];

const twips = (mm: number): number => Math.round((mm / 25.4) * 1440);
const halfPoints = (pt: number): number => Math.round(pt * 2);

const PARTIES = [
  { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'p2', role: 'petitioner' as const, order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  { id: 'r1', role: 'respondent' as const, order: 1, name: 'Ondra Vellwick', aliases: [], description: '' },
  { id: 'r2', role: 'respondent' as const, order: 2, name: 'Sable Marrow', aliases: [], description: '' },
  { id: 'pf1', role: 'proforma_respondent' as const, order: 1, name: 'Pell Ardent', aliases: [], description: '' },
  { id: 'dep', role: 'deponent' as const, order: 1, name: 'Mardan Vellwick', aliases: [], description: '',
    age: '41', parentage: 'son of Tovan Vellwick', address: '12 Invented Lane, Lucknow' },
];

const VALUES: PartValues = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
  place: 'Lucknow', date: null, caseNumber: 'W.P. No. 0000 of 2099', deponent: 'Mardan Vellwick' };

const draft = (sectionId: SectionId): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [
    { id: `${sectionId}-p1`, text: `Invented ${sectionId} paragraph one.`, factIds: [], basis: 'personal_knowledge' },
    { id: `${sectionId}-p2`, text: `Invented ${sectionId} paragraph two.`, factIds: [], basis: 'personal_knowledge' },
  ] }],
});

// A matter with every section of the definition written, a full party register and made-up case details.
function matterFor(definition: DocTypeDefinition, language: 'en' | 'hi'): MatterBodyV1 {
  const sections: Partial<Record<SectionId, SectionDraft>> = {};
  for (const section of definition.sections) sections[section.key] = draft(section.key);
  return {
    ...emptyMatter(), docTypeId: definition.id, sections, parties: PARTIES,
    draftLanguage: language, draftNumerals: 'latin',
    caseDetails: { court: 'Made-up Court', bench: 'Made-up Bench', caseNumber: 'W.P. No. 0000 of 2099',
      applicationNumber: 'M.A. No. 0000 of 2099', advocateName: 'Zorvan Quillfeather',
      advocateEnrolment: 'UP/0000/2099', counselFor: 'Petitioner', deponent: 'Mardan Vellwick',
      place: 'Lucknow', date: '01-02-2099', earlierPetition: 'none_filed' },
    chronology: [
      { id: 'c1', date: null, dateText: '01-02-2099', event: 'Invented event one.', factIds: [], annexureId: null,
        quote: null, status: 'confirmed' },
      { id: 'c2', date: null, dateText: '02-03-2099', event: 'Invented event two.', factIds: [], annexureId: null,
        quote: null, status: 'confirmed' },
    ],
    annexures: [{ id: 'ann-1', label: 'Annexure A', description: 'Invented paper', date: null, attached: true,
      scanned: false }],
  };
}

function build(documentId: DocTypeDefinition['id'], pageSet: PageSet, language: 'en' | 'hi'): {
  parts: DocxParts; template: CourtTemplateV1; paperSize: PaperSize; doc: CaseDocument
} {
  const definition = ALL_DEFINITIONS.find((candidate) => candidate.id === documentId);
  if (definition === undefined) throw new Error(`no definition ${documentId}`);
  const shipped = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
  const applied = applyPageValues(shipped, pageSet.values, 'A4');
  // The page-number flag a set may name on its own: whether the index pages print a number.
  const template = pageSet.numberIndexPages === undefined ? applied.template
    : { ...applied.template, pageNumbers: { ...applied.template.pageNumbers, numberIndexPages: pageSet.numberIndexPages } };
  const matter = matterFor(definition, language);
  let n = 0;
  const doc: CaseDocument = buildCaseDocument({
    matter, document: documentId, template, usedFallback: false, unconfirmed: [],
    paperSize: applied.paperSize, title: 'Invented filing', now: NOW,
    labels: new Map(Object.values(matter.sections).flatMap((value) =>
      (value?.revisions[0]?.paragraphs ?? []).map((paragraph, at) => [paragraph.id, String(at + 1)] as const))),
    values: VALUES, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  return {
    parts: buildDocxParts(doc, template, languageSettingsFor(matter)),
    template, paperSize: applied.paperSize, doc,
  };
}

// ---- the signature block, found from the matter's own text, not by the writer's rule ------------------------------
// The run of paragraphs a section ends with after the last paragraph the matter wrote. The fixture's matter writes
// every drafted paragraph, and each of them begins with the same invented opening, so the block is found by the text
// the model holds and never by where keepPlan looks: a locator wrong the same way in both would prove nothing.
const MATTER_OPENING = 'Invented ';

function signatureBlocks(of: CaseDocument): DocParagraph[][] {
  const out: DocParagraph[][] = [];
  for (const section of of.sections) {
    const blocks = section.blocks;
    // The advocate's own block at the end of a filing is a part of its own: the whole part is the block.
    if (section.part === 'advocate_block') {
      const own = blocks.flatMap((block) => (block.kind === 'paragraph' || block.kind === 'heading' ? [block] : []));
      if (own.length > 0) out.push(own);
      continue;
    }
    let lastWritten = -1;
    blocks.forEach((block, at) => {
      if (block.kind === 'paragraph' && block.runs.map((run) => run.text).join('').startsWith(MATTER_OPENING)) {
        lastWritten = at;
      }
    });
    if (lastWritten < 0) continue;
    const after = blocks.slice(lastWritten + 1);
    // A part of the template that opens with its own lines has no drafted paragraph before its tail, so it is no
    // block; a tail with a table or a break in it is not the closing run either. A heading of the template inside the
    // tail is a line of the block: a titled signature is kept whole, heading and all.
    if (after.length === 0) continue;
    if (!after.every((block) => (block.kind === 'paragraph' || block.kind === 'heading')
      && block.bookmark === null)) continue;
    out.push(after as DocParagraph[]);
  }
  return out;
}

// ---- the closing verification of an affidavit, found the same way ------------------------------------------------
// A stay, an application and a rejoinder close with a verification of their own (0b5baa52): a part of the document
// with no drafted verification section of the matter's (sectionId null). Its clause is the paragraph the builder wrote
// from the affidavit the matter holds — it opens "I, the deponent above named" — and the template lines after it
// (Place, Date and the line the deponent signs) are the block kept whole with that clause. They are named here beside
// the signature block so that keepLines on them is counted for what it is, not merely absorbed into a wider number:
// keepLines anywhere else still fails the count below. A petition's verification is the matter's own section, so its
// closing lines are already found by signatureBlocks above and are not counted twice.
function closingVerificationBlocks(of: CaseDocument): DocParagraph[][] {
  const out: DocParagraph[][] = [];
  for (const section of of.sections) {
    if (section.part !== 'verification_block' || section.sectionId !== null) continue;
    const at = section.blocks.findIndex((block) => block.kind === 'paragraph'
      && block.runs.map((run) => run.text).join('').startsWith('I, the deponent above named'));
    if (at < 0) continue;
    const after = section.blocks.slice(at + 1);
    if (after.length === 0) continue;
    if (!after.every((block) => (block.kind === 'paragraph' || block.kind === 'heading')
      && block.bookmark === null)) continue;
    out.push(after as DocParagraph[]);
  }
  return out;
}

// Every printed paragraph of the model, in the order the file writes them.
const printedParagraphs = (of: CaseDocument): DocParagraph[] => of.sections.flatMap((section) =>
  section.blocks.flatMap((block) => (block.kind === 'paragraph' || block.kind === 'heading' ? [block] : [])));

// The body's own paragraphs. A break paragraph holds no text; every paragraph of the model holds some.
const bodyParagraphs = (of: Document): Element[] => {
  const body = els(of, 'w:body')[0];
  return body === undefined ? [] : Array.from(body.children).filter((el) => el.tagName === 'w:p');
};

const parse = (xml: string): Document => {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.getElementsByTagName('parsererror').length, 'well-formed XML').toBe(0);
  return d;
};
const els = (n: Document | Element, tag: string): Element[] => Array.from(n.getElementsByTagName(tag));
const child = (n: Element, tag: string): Element | null =>
  Array.from(n.children).find((c) => c.tagName === tag) ?? null;
const text = (n: Element): string => els(n, 'w:t').map((t) => t.textContent ?? '').join('');
const inTable = (p: Element): boolean => {
  let at = p.parentElement;
  while (at !== null) {
    if (at.tagName === 'w:tbl') return true;
    at = at.parentElement;
  }
  return false;
};

// ---- styles: direct format over style over defaults, as Word resolves it --------------------------------------

interface Resolved { readonly left: number; readonly right: number; readonly firstLine: number; readonly hanging: number }

interface StyleSheet {
  readonly defaultPPr: Element | null;
  readonly defaultRPr: Element | null;
  readonly defaultStyleId: string | null;
  readonly style: (id: string) => Element | null;
  readonly chain: (id: string | null) => readonly Element[];
}

function styleSheet(stylesXml: string): StyleSheet {
  const d = parse(stylesXml);
  const styles = els(d, 'w:style').filter((s) => s.getAttribute('w:type') === 'paragraph');
  const byId = new Map<string, Element>();
  for (const style of styles) {
    const id = style.getAttribute('w:styleId');
    if (id !== null) byId.set(id, style);
  }
  const defaults = child(d.documentElement, 'w:docDefaults');
  const style = (id: string): Element | null => byId.get(id) ?? null;
  const chain = (id: string | null): readonly Element[] => {
    const out: Element[] = [];
    let current = id;
    while (current !== null && out.length < 12) {
      const found = style(current);
      if (found === null || out.includes(found)) break;
      out.push(found);
      current = child(found, 'w:basedOn')?.getAttribute('w:val') ?? null;
    }
    return out;
  };
  return {
    defaultPPr: defaults === null ? null : child(defaults, 'w:pPrDefault') === null
      ? null : child(child(defaults, 'w:pPrDefault') as Element, 'w:pPr') ?? null,
    defaultRPr: defaults === null ? null : child(defaults, 'w:rPrDefault') === null
      ? null : child(child(defaults, 'w:rPrDefault') as Element, 'w:rPr') ?? null,
    defaultStyleId: styles.find((s) => s.getAttribute('w:default') === '1')?.getAttribute('w:styleId') ?? null,
    style, chain,
  };
}

const IND_KEYS = { 'w:left': 'left', 'w:right': 'right', 'w:firstLine': 'firstLine', 'w:hanging': 'hanging' } as const;
const IND_ATTRS = ['w:left', 'w:right', 'w:firstLine', 'w:hanging'] as const;

/** The nearest value of one indent attribute: the paragraph's own, else its style chain, else the defaults. */
function indentAttr(pPr: Element | null, sheet: StyleSheet, id: string | null, attr: string): number {
  const sources: (Element | null)[] = [pPr];
  for (const style of sheet.chain(id)) sources.push(child(style, 'w:pPr'));
  sources.push(sheet.defaultPPr);
  for (const source of sources) {
    if (source === null) continue;
    const ind = child(source, 'w:ind');
    const value = ind?.getAttribute(attr);
    if (value !== null && value !== undefined) return Number(value);
  }
  return 0;
}

function jcOf(pPr: Element | null, sheet: StyleSheet, id: string | null): string {
  const sources: (Element | null)[] = [pPr];
  for (const style of sheet.chain(id)) sources.push(child(style, 'w:pPr'));
  sources.push(sheet.defaultPPr);
  for (const source of sources) {
    if (source === null) continue;
    const value = child(source, 'w:jc')?.getAttribute('w:val');
    if (value !== null && value !== undefined) return value;
  }
  return 'left';
}

function spacingOf(pPr: Element | null, sheet: StyleSheet, id: string | null, attr: 'w:line' | 'w:after'): number {
  const sources: (Element | null)[] = [pPr];
  for (const style of sheet.chain(id)) sources.push(child(style, 'w:pPr'));
  sources.push(sheet.defaultPPr);
  for (const source of sources) {
    if (source === null) continue;
    const value = child(source, 'w:spacing')?.getAttribute(attr);
    if (value !== null && value !== undefined) return Number(value);
  }
  return 0;
}

/** The run property of one attribute: the run's own rPr, else its paragraph style chain, else the defaults. */
function runAttr(rPr: Element | null, pPr: Element | null, sheet: StyleSheet, id: string | null,
  tag: 'w:rFonts' | 'w:sz' | 'w:szCs', attr: string): string | null {
  const own = rPr === null ? null : child(rPr, tag);
  if (own?.getAttribute(attr) !== null && own?.getAttribute(attr) !== undefined) return own.getAttribute(attr);
  for (const style of sheet.chain(id)) {
    const found = child(style, 'w:rPr');
    const value = found === null ? null : child(found, tag)?.getAttribute(attr);
    if (value !== null && value !== undefined) return value;
  }
  const fallback = sheet.defaultRPr === null ? null : child(sheet.defaultRPr, tag)?.getAttribute(attr);
  return fallback ?? null;
}

interface Para { readonly part: string; readonly p: Element; readonly pPr: Element | null; readonly styleId: string | null;
  readonly jc: string; readonly ind: Resolved; readonly directInd: number }

function paragraphsOf(part: string, xml: string, sheet: StyleSheet): Para[] {
  const d = parse(xml);
  return els(d, 'w:p').map((p) => {
    const pPr = child(p, 'w:pPr');
    const styleId = pPr === null ? null : child(pPr, 'w:pStyle')?.getAttribute('w:val') ?? sheet.defaultStyleId;
    const ind: Resolved = {
      left: indentAttr(pPr, sheet, styleId, 'w:left'), right: indentAttr(pPr, sheet, styleId, 'w:right'),
      firstLine: indentAttr(pPr, sheet, styleId, 'w:firstLine'), hanging: indentAttr(pPr, sheet, styleId, 'w:hanging'),
    };
    return { part, p, pPr, styleId, jc: jcOf(pPr, sheet, styleId), ind,
      directInd: pPr === null ? 0 : els(pPr, 'w:ind').length };
  });
}

const labelOf = (document: string, pageSet: string, language: string, para: Para): string => {
  const words = text(para.p).trim().replace(/\s+/g, ' ').slice(0, 70);
  return `${document} / ${pageSet} / ${language} / ${para.part} / "${words}"`;
};

// The bidi language a run resolves to: its own lang, else its paragraph style, else the document defaults.
function langBidi(rPr: Element | null, pPr: Element | null, sheet: StyleSheet, id: string | null): string | null {
  const own = rPr === null ? null : child(rPr, 'w:lang')?.getAttribute('w:bidi');
  if (own !== null && own !== undefined) return own;
  for (const style of sheet.chain(id)) {
    const found = child(style, 'w:rPr');
    const value = found === null ? null : child(found, 'w:lang')?.getAttribute('w:bidi');
    if (value !== null && value !== undefined) return value;
  }
  const fallback = sheet.defaultRPr === null ? null : child(sheet.defaultRPr, 'w:lang')?.getAttribute('w:bidi');
  return fallback ?? null;
}

// The whole check for one document type on one page set in one language.
async function checkDocument(document: DocTypeDefinition['id'], pageSet: PageSet, language: 'en' | 'hi'): Promise<void> {
  const built = build(document, pageSet, language);
  const { parts, template } = built;
  const tag = `${document} / ${pageSet.name} / ${language}`;

  // Every part comes back out of a real ZIP, byte for byte, and parses.
  const bytes = writeDocx(parts, { zip: writeZipStore });
  const noInflate = async (): Promise<Uint8Array | null> => null;   // every entry is stored, so none is inflated
  const read = new Map<string, string>();
  for (const [name, xml] of parts) {
    const raw = await readZipEntry(bytes, name, noInflate);
    expect(raw, `${tag}: ${name} is in the zip`).not.toBeNull();
    const back = new TextDecoder().decode(raw as Uint8Array);
    expect(back, `${tag}: ${name} comes back byte for byte`).toBe(xml);
    parse(back);
    read.set(name, back);
  }

  // No field is ever marked for update, and nothing is dirty: Word must open the file without a question.
  const settings = read.get('word/settings.xml') ?? '';
  expect(settings, `${tag}: settings never asks Word to update fields`).not.toContain('updateFields');

  // Word opens the file as a Word document: the compatibility mode is stated, and the shift-return setting stays.
  const settingsDoc = parse(settings);
  const compat = els(settingsDoc, 'w:compat');
  expect(compat.length, `${tag}: settings carries one w:compat`).toBe(1);
  expect(Array.from((compat[0] as Element).children).map((node) => node.tagName),
    `${tag}: w:compat children, in the schema's order`).toEqual(['w:doNotExpandShiftReturn', 'w:compatSetting']);
  const mode = els(settingsDoc, 'w:compatSetting')[0];
  expect(mode?.getAttribute('w:name'), `${tag}: the setting is the compatibility mode`).toBe('compatibilityMode');
  expect(mode?.getAttribute('w:uri'), `${tag}: the compatibility mode's uri`)
    .toBe('http://schemas.microsoft.com/office/word');
  expect(mode?.getAttribute('w:val'), `${tag}: the compatibility mode of Word 2013 and later`).toBe('15');
  for (const [name, xml] of read) {
    const d = parse(xml);
    for (const el of [d.documentElement, ...Array.from(d.getElementsByTagName('*'))]) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.localName, `${tag}: ${name}: ${el.tagName} is not dirty`).not.toBe('dirty');
      }
    }
  }

  // No external relationship: every target is a part of this package.
  for (const rels of ['_rels/.rels', 'word/_rels/document.xml.rels']) {
    const xml = read.get(rels) ?? '';
    for (const rel of els(parse(xml), 'Relationship')) {
      const target = rel.getAttribute('Target') ?? '';
      expect(rel.getAttribute('TargetMode'), `${tag}: ${rels} ${target} is not external`).not.toBe('External');
      expect(target, `${tag}: ${rels} ${target} stays in the package`).not.toMatch(/^[a-z][a-z0-9+.-]*:/i);
      expect(target.startsWith('/'), `${tag}: ${rels} ${target} stays in the package`).toBe(false);
    }
  }

  // A field is PAGE, NUMPAGES, or PAGEREF to a bookmark this file really places.
  const placed = new Set<string>();
  for (const [name, xml] of read) {
    if (!name.endsWith('.xml')) continue;
    for (const start of els(parse(xml), 'w:bookmarkStart')) placed.add(start.getAttribute('w:name') ?? '');
  }
  for (const [name, xml] of read) {
    if (!name.endsWith('.xml')) continue;
    const d = parse(xml);
    const instrs = [...els(d, 'w:fldSimple').map((f) => f.getAttribute('w:instr') ?? ''),
      ...els(d, 'w:instrText').map((f) => f.textContent ?? '')];
    for (const instr of instrs) {
      const words = instr.trim().split(/\s+/);
      const field = words[0] ?? '';
      expect(['PAGE', 'NUMPAGES', 'PAGEREF'], `${tag}: ${name}: field "${instr}" is allowed`).toContain(field);
      if (field === 'PAGEREF') {
        expect(placed.has(words[1] ?? ''), `${tag}: ${name}: PAGEREF target "${words[1] ?? ''}" exists`).toBe(true);
      }
    }
  }

  // The page the set names: size, margins and the section properties. A template that leaves the index pages
  // unnumbered makes the index a run of its own, so the file states exactly two sections there — the index's own break
  // and the body's — and exactly one anywhere else. A third would move the numbering; a missing one would print the
  // index inside the body's section.
  const doc = parse(read.get('word/document.xml') ?? '');
  const sect = els(doc, 'w:sectPr');
  const indexSections = built.doc.sections.filter((section) => section.part === 'index');
  const hidesIndexNumbers = template.pageNumbers.show && !template.pageNumbers.numberIndexPages
    && indexSections.length > 0;
  expect(sect.length, hidesIndexNumbers
    ? `${tag}: the index break of its own and the body's own section, and no third`
    : `${tag}: exactly one section`).toBe(hidesIndexNumbers ? 2 : 1);
  const bodySect = sect[sect.length - 1] as Element;
  const spec = template.paper.options.find((option) => option.size === built.paperSize);
  expect(spec, `${tag}: the paper the set names`).toBeDefined();
  const pgSz = child(bodySect, 'w:pgSz') as Element;
  expect(Number(pgSz.getAttribute('w:w')), `${tag}: page width`).toBe(twips(spec?.widthMm ?? 0));
  expect(Number(pgSz.getAttribute('w:h')), `${tag}: page height`).toBe(twips(spec?.heightMm ?? 0));
  const pgMar = child(bodySect, 'w:pgMar') as Element;
  const margin = template.margins;
  for (const [name, mm] of [['w:top', margin.topMm], ['w:right', margin.rightMm], ['w:bottom', margin.bottomMm],
    ['w:left', margin.leftMm], ['w:header', margin.headerMm], ['w:footer', margin.footerMm]] as const) {
    expect(Number(pgMar.getAttribute(name)), `${tag}: margin ${name}`).toBe(twips(mm));
  }
  const textWidth = twips(spec?.widthMm ?? 0) - twips(margin.leftMm) - twips(margin.rightMm);

  // Every paragraph, the way Word lays it out.
  const sheet = styleSheet(read.get('word/styles.xml') ?? '');
  const wantedIndent = twips(template.body.firstLineIndentMm);
  const wantedLine = Math.round(template.body.lineSpacingMultiple * 240);
  const wantedAfter = Math.round(template.body.spaceAfterPt * 20);
  const bodySize = halfPoints(template.body.fontSizePt);
  const headingSize = halfPoints(template.headings.fontSizePt);

  const paragraphs = [
    ...paragraphsOf('word/document.xml', read.get('word/document.xml') ?? '', sheet),
    ...(read.has('word/header1.xml')
      ? paragraphsOf('word/header1.xml', read.get('word/header1.xml') as string, sheet) : []),
    ...(read.has('word/footer1.xml')
      ? paragraphsOf('word/footer1.xml', read.get('word/footer1.xml') as string, sheet) : []),
  ];
  const hasFlag = (p: Element, name: string): boolean => {
    const pPr = child(p, 'w:pPr');
    return pPr !== null && els(pPr, name).length > 0;
  };
  const singleLine = 240;

  for (const para of paragraphs) {
    const where = labelOf(document, pageSet.name, language, para);
    // A centred or right-aligned paragraph states no indent of any kind.
    if (para.jc === 'center' || para.jc === 'right') {
      for (const attr of IND_ATTRS) {
        expect(para.ind[IND_KEYS[attr]], `${where}: ${attr} is zero`).toBe(0);
      }
    }
    // A header or footer line stands at the margin.
    if (para.part === 'word/header1.xml' || para.part === 'word/footer1.xml') {
      for (const value of Object.values(para.ind)) expect(value, `${where}: no header or footer indent`).toBe(0);
    }
    if (inTable(para.p)) {
      // A cell paragraph: the body font and size, no indent, and the single spacing the cell style states.
      for (const run of els(para.p, 'w:r')) {
        const rPr = child(run, 'w:rPr');
        expect(runAttr(rPr, para.pPr, sheet, para.styleId, 'w:rFonts', 'w:ascii'), `${where}: cell font`)
          .toBe(template.body.fontFamily);
        expect(runAttr(rPr, para.pPr, sheet, para.styleId, 'w:sz', 'w:val'), `${where}: cell size`)
          .toBe(String(bodySize));
      }
      for (const value of Object.values(para.ind)) expect(value, `${where}: no cell indent`).toBe(0);
      // A table cell stays single-spaced whatever the page set asks for the body.
      expect(spacingOf(para.pPr, sheet, para.styleId, 'w:line'), `${where}: cell line spacing`).toBe(singleLine);
      expect(spacingOf(para.pPr, sheet, para.styleId, 'w:after'), `${where}: cell space after`).toBe(0);
      continue;
    }
    // A body paragraph: exactly the indent the set names, stated once, and the set's spacing and font.
    const heading = para.styleId === 'Heading1';
    const pageLine = para.styleId === 'HeaderFooter';
    const signature = hasFlag(para.p, 'w:keepLines');
    if (!heading) {
      // A header or footer line is not a body paragraph: it takes no indent at all, which is checked above.
      if (para.part === 'word/document.xml') {
        // A paragraph that carries text states its indent exactly once; a bare break paragraph states none.
        expect(para.directInd, `${where}: the indent is written once`)
          .toBe(text(para.p).trim() === '' ? 0 : 1);
        if (para.ind.hanging > 0) {
          // A numbered party line: the second line stands under the name, so the first line starts at the margin and
          // the rest at the width of the number.
          expect(para.ind.left, `${where}: the hanging indent matches the left indent`).toBe(para.ind.hanging);
          expect(para.ind.left, `${where}: the hanging indent has a width`).toBeGreaterThan(0);
        } else if (para.jc === 'left' || para.jc === 'both') {
          // A signature line stands at the margin; every other body line takes the page set's first-line indent.
          expect(para.ind.firstLine, `${where}: first-line indent ${para.ind.firstLine} is not ${signature ? 0 : wantedIndent}`)
            .toBe(signature ? 0 : wantedIndent);
          expect(para.ind.left + para.ind.right + para.ind.hanging, `${where}: no other indent`).toBe(0);
        }
      }
      if (pageLine || signature) {
        // The page line and the signature block are single-spaced, whatever the page set asks for the body.
        expect(spacingOf(para.pPr, sheet, para.styleId, 'w:line'), `${where}: single line spacing`).toBe(singleLine);
        expect(spacingOf(para.pPr, sheet, para.styleId, 'w:after'), `${where}: no space after`).toBe(0);
      } else {
        expect(spacingOf(para.pPr, sheet, para.styleId, 'w:line'), `${where}: line spacing`)
          .toBe(wantedLine);
        expect(spacingOf(para.pPr, sheet, para.styleId, 'w:after'), `${where}: space after`)
          .toBe(wantedAfter);
      }
    } else {
      expect(spacingOf(para.pPr, sheet, para.styleId, 'w:line'), `${where}: heading line spacing`)
        .toBe(wantedLine);
      expect(spacingOf(para.pPr, sheet, para.styleId, 'w:after'), `${where}: heading space after`)
        .toBe(wantedAfter);
    }
    for (const run of els(para.p, 'w:r')) {
      const rPr = child(run, 'w:rPr');
      expect(runAttr(rPr, para.pPr, sheet, para.styleId, 'w:rFonts', 'w:ascii'), `${where}: font`)
        .toBe(template.body.fontFamily);
      expect(runAttr(rPr, para.pPr, sheet, para.styleId, 'w:rFonts', 'w:hAnsi'), `${where}: hAnsi font`)
        .toBe(template.body.fontFamily);
      expect(runAttr(rPr, para.pPr, sheet, para.styleId, 'w:sz', 'w:val'), `${where}: size`)
        .toBe(String(heading ? headingSize : bodySize));
      // The complex-script font, its size and the bidi language are set in an English file too, so a Hindi name in
      // an English draft prints in a font that has the glyphs. The Latin font above is unchanged by any of it.
      expect(runAttr(rPr, para.pPr, sheet, para.styleId, 'w:rFonts', 'w:cs'), `${where}: Devanagari font`)
        .toBe('Mangal');
      expect(runAttr(rPr, para.pPr, sheet, para.styleId, 'w:szCs', 'w:val'), `${where}: Devanagari size`)
        .toBe(String(heading ? headingSize : bodySize));
      expect(langBidi(rPr, para.pPr, sheet, para.styleId), `${where}: bidi language`).toBe('hi-IN');
    }
  }

  // Each printed paragraph of the model finds its own element in the file, and the words it holds are the same: a flag
  // written on the wrong paragraph is seen, and so is a paragraph whose text changed between the model and the file.
  // A break paragraph holds no text and every paragraph of the model holds some, so it is no paragraph of the model.
  const model = printedParagraphs(built.doc);
  const elementOf = new Map<DocParagraph, Element>();
  const words = (value: string): string => value.replace(/\s+/g, ' ').trim();
  const printedText = (paragraph: DocParagraph): string => {
    const label = paragraph.label === null ? '' : (/\s$/.test(paragraph.label) ? paragraph.label : `${paragraph.label} `);
    return words(label + paragraph.runs.map((run) => run.text).join(''));
  };
  let paired = 0;
  for (const p of bodyParagraphs(doc)) {
    // A typed separator is a paragraph of the model that prints no text: its border is the line. Every other
    // paragraph with no text is a break, and a break is no paragraph of the model.
    const bordered = els(p, 'w:pBdr').length > 0;
    if (els(p, 'w:t').length === 0 && !bordered) {
      expect(els(p, 'w:br').length + els(p, 'w:pageBreakBefore').length + els(p, 'w:sectPr').length,
        `${tag}: a paragraph with no text is a break`).toBeGreaterThan(0);
      continue;
    }
    const paragraph = model[paired];
    expect(paragraph, `${tag}: the file prints no paragraph the model does not hold`).toBeDefined();
    if (bordered) {
      // A typed separator prints no underscore text: its border is the line.
      expect(text(p).trim(), `${tag}: a separator prints no text`).toBe('');
    }
    if (paragraph !== undefined) {
      // Every other paragraph of the model prints its own words, and only those: a separator is the one exception.
      if (!bordered) {
        const wanted = printedText(paragraph);
        expect(words(text(p)), `${tag}: paragraph ${paired + 1} of the model prints its own words, "${wanted.slice(0, 60)}"`)
          .toBe(wanted);
      }
      elementOf.set(paragraph, p);
    }
    paired += 1;
  }
  expect(paired, `${tag}: every paragraph of the model reaches the file`).toBe(model.length);

  // The index break stands after the index and before the body's own section, in a paragraph of its own: an index that
  // borrowed the body's break would print inside the body's section and take its number.
  if (hidesIndexNumbers) {
    const indexBreak = sect[0] as Element;
    // A section break lives in a paragraph, as its pPr's child; the body's own stands as the last child of w:body.
    const owner = indexBreak.parentElement?.parentElement ?? null;
    expect(owner?.tagName, `${tag}: the index break lives in a paragraph`).toBe('w:p');
    expect(words(text(owner as Element)), `${tag}: the index break holds no text of its own`).toBe('');
    const order = Array.from(doc.getElementsByTagName('*'));
    const indexLabel = template.index.columns[0]?.label ?? '';
    const indexTable = els(doc, 'w:tbl').find((table) => words(text(table)).startsWith(indexLabel));
    expect(indexTable, `${tag}: the index prints its table`).toBeDefined();
    expect(order.indexOf(owner as Element), `${tag}: the index break comes after the index`)
      .toBeGreaterThan(order.indexOf(indexTable as Element));
  }

  // Every page break of the file is one the model holds: a break inside a section's paragraphs would split a run the
  // model prints whole, and a section that starts a page breaks before its first block exactly once.
  const breaks = built.doc.sections.flatMap((section) => section.blocks)
    .filter((block) => block.kind === 'pageBreak').length;
  expect(els(doc, 'w:br').filter((br) => br.getAttribute('w:type') === 'page').length,
    `${tag}: one page break for each break of the model, and no other`).toBe(breaks);
  const startsPage = built.doc.sections.filter((section) => section.startOnNewPage
    && section.blocks[0] !== undefined && section.blocks[0].kind !== 'pageBreak').length;
  expect(els(doc, 'w:pageBreakBefore').length, `${tag}: a section that starts a page breaks before its first block`)
    .toBe(startsPage);

  // The signature block stays on one page: keepLines on every paragraph of it, keepNext on every one but the last, and
  // the paragraph before it keeps at least two lines with it.
  const keepLines = (p: Element): boolean => {
    const pPr = child(p, 'w:pPr');
    return pPr !== null && els(pPr, 'w:keepLines').length > 0;
  };
  const hasIn = (p: Element, name: string): boolean => {
    const pPr = child(p, 'w:pPr');
    return pPr !== null && els(pPr, name).length > 0;
  };
  const blocks = signatureBlocks(built.doc);
  const closing = closingVerificationBlocks(built.doc);
  // The paragraph before a block keeps with it, so a signature never stands alone on a page. The last line of
  // another block does not hold the two together: the deponent's block and the advocate's could outgrow a page.
  const blockLines = new Set([...blocks, ...closing].flat());
  const leads = new Set([...blocks, ...closing].flatMap((block) => {
    const at = model.indexOf(block[0] as DocParagraph);
    const lead = at > 0 ? model[at - 1] as DocParagraph : undefined;
    return lead === undefined || blockLines.has(lead) ? [] : [lead];
  }));
  for (const block of blocks) {
    const elements = block.map((paragraph) => elementOf.get(paragraph));
    const words = block.map((paragraph) => paragraph.runs.map((run) => run.text).join('')).join(' ');
    const where = `${tag} / signature block "${words.trim().replace(/\s+/g, ' ').slice(0, 60)}"`;
    for (const [at, element] of elements.entries()) {
      expect(element, `${where}: paragraph ${at + 1} of ${elements.length} is in the file`).toBeDefined();
      const p = element as Element;
      expect(keepLines(p), `${where}: line ${at + 1} keeps its own lines together`).toBe(true);
      expect(hasIn(p, 'w:keepNext'), `${where}: line ${at + 1} keeps with the line after it`)
        .toBe(at < elements.length - 1);
    }
    // The paragraph before the block keeps at least two of its lines with the block.
    const first = block[0] as DocParagraph;
    const before = model[model.indexOf(first) - 1];
    const beforeElement = before === undefined ? undefined : elementOf.get(before);
    expect(beforeElement, `${where}: the paragraph before it is in the file`).toBeDefined();
    expect(hasIn(beforeElement as Element, 'w:widowControl'),
      `${where}: the paragraph before it keeps two lines with it`).toBe(true);
    expect(hasIn(beforeElement as Element, 'w:keepNext'), `${where}: the paragraph before it goes where it goes`)
      .toBe(leads.has(before as DocParagraph));
  }
  // Nothing else carries these flags, so a block cannot be half-flagged and the check cannot pass on an empty find.
  // A heading that is a line of a block is counted with the block, not with the section headings. The closing
  // verification of an affidavit is counted beside the signature block, by the name closingVerificationBlocks gives
  // its lines: the drafted clause keeps with the run and every line of the run keeps its own lines together.
  const inBlock = new Set<DocParagraph>(blocks.flat());
  const closingLines = closing.reduce((sum, block) => sum + block.length, 0);
  expect(els(doc, 'w:keepLines').length,
    `${tag}: keepLines on the signature block and on the verification block's closing lines (Place, Date and the deponent's line), and nowhere else`)
    .toBe(blocks.reduce((sum, block) => sum + block.length, 0) + closingLines);
  expect(els(doc, 'w:widowControl').length, `${tag}: widowControl before a block and nowhere else`)
    .toBe(blocks.length + closing.length);
  const kept = new Set<DocParagraph>([
    ...model.filter((paragraph) => (paragraph.kind === 'heading' && !inBlock.has(paragraph)) || paragraph.keepWithNext),
    ...[...blocks, ...closing].flatMap((block) => block.slice(0, -1)),
    ...leads,
    // The template's line that leads into the drafted paragraphs keeps with the first of them.
    // A notice has no cause title, so its UNDER line stands above the first drafted paragraph and keeps with it too.
    ...model.filter((paragraph) => (document.startsWith('notice_') ? /(state as under|may be pleased to):$|^UNDER / : /(state as under|may be pleased to):$/)
      .test(paragraph.runs.map((run) => run.text).join(''))),
  ]);
  // A table cell keeps with the next row only for a heading inside the table: nothing stands beside the heading.
  const keptInCells = (n: Element): Element[] => els(n, 'w:tc').flatMap((cell) => els(cell, 'w:p'))
    .filter((p) => hasIn(p, 'w:keepNext'));
  const keptCells = els(doc, 'w:tbl').flatMap(keptInCells);
  for (const row of els(doc, 'w:tr').filter((one) => keptInCells(one).length > 0)) {
    const [first, ...rest] = els(row, 'w:tc').map((cell) => text(cell));
    expect([first !== '', rest.join('')], `${tag}: only a heading row keeps with the next`).toEqual([true, '']);
  }
  expect(els(doc, 'w:keepNext').length - keptCells.length,
    `${tag}: keepNext on headings, inside the block and on the paragraph kept with it`).toBe(kept.size);

  // Every table starts at the margin and stays inside the text width.
  for (const table of els(doc, 'w:tbl')) {
    const tableAt = text(table).trim().replace(/\s+/g, ' ').slice(0, 45);
    const where = `${document} / ${pageSet.name} / ${language} / table "${tableAt}"`;
    const tblPr = child(table, 'w:tblPr') as Element;
    const tblW = child(tblPr, 'w:tblW') as Element;
    const stated = Number(tblW.getAttribute('w:w'));
    const pct = Number(tblW.getAttribute('w:type') === 'pct' ? (stated / 5000) * textWidth : stated);
    expect(pct, `${where}: width ${pct} twips is not wider than ${textWidth}`).toBeLessThanOrEqual(textWidth);
    const grid = els(table, 'w:gridCol').reduce((sum, col) => sum + Number(col.getAttribute('w:w')), 0);
    expect(grid, `${where}: grid ${grid} twips is not wider than ${textWidth}`).toBeLessThanOrEqual(textWidth);
    const ind = child(tblPr, 'w:tblInd');
    expect(Number(ind?.getAttribute('w:w') ?? 0), `${where}: starts at the margin`).toBe(0);
  }
}

// The stored zip reader is async; the check awaits it part by part.

// A locator that found nothing would pass every count above without checking anything, so the block is named here for
// one document type the app ships: the verification of a petition, in both languages.
describe('the signature block the check looks for', () => {
  it('is also the advocate\'s own block at the end of a petition, so a name never parts from its place and date', () => {
    for (const language of LANGUAGES) {
      const set = PAGE_SETS[0];
      if (set === undefined) throw new Error('no page set');
      const built = build('petition', set, language);
      const own = built.doc.sections.filter((section) => section.part === 'advocate_block')
        .flatMap((section) => section.blocks.flatMap((block) => (block.kind === 'paragraph' ? [block] : [])));
      expect(own.length, `${language}: lines of the advocate's block`).toBeGreaterThanOrEqual(2);
      const found = signatureBlocks(built.doc).find((block) => block[0] === own[0]);
      expect(found, `${language}: the block is found whole`).toEqual(own);
    }
  });

  it('closes the verification of a petition, in English and in Hindi', () => {
    for (const language of LANGUAGES) {
      const set = PAGE_SETS[0];
      if (set === undefined) throw new Error('no page set');
      const built = build('petition', set, language);
      const blocks = signatureBlocks(built.doc);
      const lines = blocks.flat().map((paragraph) => paragraph.runs.map((run) => run.text).join(''));
      // The place and the date the template prints, then the line the deponent signs.
      expect(lines.length, `${language}: the block's lines`).toBeGreaterThanOrEqual(3);
      const xml = built.parts.get('word/document.xml') ?? '';
      expect(xml.match(/<w:keepLines\/>/g)?.length, `${language}: keepLines in the file`).toBe(lines.length);
      expect(xml.match(/<w:widowControl\/>/g)?.length, `${language}: widowControl in the file`).toBe(blocks.length);
    }
  });
});

// ---- the look of the file, N11 a to h -------------------------------------------------------------------------
// Every check below reads the parts a real document builds, and every name, court and fact is invented.
describe('the look of the Word file', () => {
  const shipped = (): { built: ReturnType<typeof build> } => ({ built: build('petition', PAGE_SETS[0] as PageSet, 'en') });
  const withDocument = (doc: CaseDocument, template: CourtTemplateV1): ReadonlyMap<string, string> =>
    buildDocxParts(doc, template);
  const first = <T,>(items: readonly T[]): T => {
    const item = items[0];
    if (item === undefined) throw new Error('nothing to read');
    return item;
  };

  it('a: a page number and a header or footer line take the one page style, centred, at the margin, single-spaced', () => {
    const { built } = shipped();
    const sheet = styleSheet(built.parts.get('word/styles.xml') ?? '');
    const style = sheet.style('HeaderFooter');
    expect(style, 'the HeaderFooter style is defined').not.toBeNull();
    const pPr = child(style as Element, 'w:pPr') as Element;
    expect(child(pPr, 'w:jc')?.getAttribute('w:val'), 'the style is centred').toBe('center');
    expect(Number(child(pPr, 'w:ind')?.getAttribute('w:firstLine')), 'no indent').toBe(0);
    expect(Number(child(pPr, 'w:spacing')?.getAttribute('w:line')), 'single spacing').toBe(240);
    expect(Number(child(pPr, 'w:spacing')?.getAttribute('w:after')), 'no space after').toBe(0);
    // A footer page number (the shipped place) and a header line (a page set with a header) both use it.
    const footer = built.parts.get('word/footer1.xml');
    expect(footer, 'the shipped page number is in the footer').toBeDefined();
    for (const para of paragraphsOf('word/footer1.xml', footer as string, sheet)) {
      expect(para.styleId, 'the footer paragraph takes the page style').toBe('HeaderFooter');
      expect(para.jc, 'a page number is never justified').not.toBe('both');
    }
    const headerTemplate: CourtTemplateV1 = { ...built.template, header: { lines: ['Made-up header line'], align: 'left' } };
    const header = withDocument(built.doc, headerTemplate).get('word/header1.xml');
    expect(header, 'the header part is written').toBeDefined();
    for (const para of paragraphsOf('word/header1.xml', header as string, sheet)) {
      expect(para.styleId, 'the header paragraph takes the page style').toBe('HeaderFooter');
      expect(para.jc).not.toBe('both');
      for (const value of Object.values(para.ind)) expect(value, 'the line stands at the margin').toBe(0);
      expect(spacingOf(para.pPr, sheet, para.styleId, 'w:line')).toBe(240);
      expect(spacingOf(para.pPr, sheet, para.styleId, 'w:after')).toBe(0);
    }
  });

  it('b: the lines around a table are off by default and thin single lines when a template asks for them', () => {
    const { built } = shipped();
    const plain = parse(built.parts.get('word/document.xml') ?? '');
    expect(els(plain, 'w:tbl').length, 'the index and the list of dates are tables').toBeGreaterThan(0);
    expect(els(plain, 'w:tblBorders').length, 'no table lines by default').toBe(0);
    // The change keeps today's header row: the writer prints each cell's bold as the document model holds it.
    const index = built.doc.sections.find((section) => section.part === 'index');
    const table = index?.blocks.find((block) => block.kind === 'table');
    if (table === undefined || table.kind !== 'table') throw new Error('no index table');
    const headerRow = table.rows[0] as { cells: readonly { bold: boolean }[] };
    const indexTable = first(els(plain, 'w:tbl'));
    const firstRow = first(els(indexTable, 'w:tr'));
    const fileBold = els(firstRow, 'w:tc').map((cell) => els(cell, 'w:b').length > 0);
    expect(fileBold, "today's header row, as the model holds it").toEqual(headerRow.cells.map((cell) => cell.bold));

    const ruled: CourtTemplateV1 = { ...built.template, tables: { borders: true } } as unknown as CourtTemplateV1;
    const lines = parse(withDocument(built.doc, ruled).get('word/document.xml') ?? '');
    const tables = els(lines, 'w:tbl');
    expect(tables.length).toBeGreaterThan(0);
    for (const each of tables) {
      const borders = child(child(each, 'w:tblPr') as Element, 'w:tblBorders');
      expect(borders, 'every table carries the setting').not.toBeNull();
      const sides = Array.from((borders as Element).children);
      expect(sides.map((side) => side.tagName)).toEqual(['w:top', 'w:left', 'w:bottom', 'w:right', 'w:insideH', 'w:insideV']);
      for (const side of sides) {
        expect(side.getAttribute('w:val'), 'a single line').toBe('single');
        expect(side.getAttribute('w:sz'), 'a thin line').toBe('4');
      }
    }
  });

  it('c: a typed line of underscores becomes the bottom border of its paragraph', () => {
    const { built } = shipped();
    const at = built.doc.sections.findIndex((section) => section.sectionId === 'facts');
    expect(at, 'the facts section is in the file').toBeGreaterThanOrEqual(0);
    const separator: DocParagraph = { kind: 'paragraph', id: 'rule-1', label: null,
      runs: [{ text: '________________________', use: null, bold: false, italic: false }],
      align: 'left', keepWithNext: false, bookmark: null };
    // The app's own blank is a place to fill in, not a separator: it stays ten underscores of text.
    const blank: DocParagraph = { ...separator, id: 'blank-1', runs: [{ text: '__________', use: null, bold: false, italic: false }] };
    const document: CaseDocument = { ...built.doc, sections: built.doc.sections.map((section, i) => i === at
      ? { ...section, blocks: [...section.blocks, separator, blank] } : section) };
    const xml = withDocument(document, built.template).get('word/document.xml') ?? '';
    expect(xml).not.toContain('________________________');
    const d = parse(xml);
    const ruled = els(d, 'w:p').filter((p) => els(p, 'w:pBdr').length > 0);
    expect(ruled.length, 'one separator became one border').toBe(1);
    const bottom = child(child(first(ruled), 'w:pPr') as Element, 'w:pBdr') === null ? null
      : child(child(child(first(ruled), 'w:pPr') as Element, 'w:pBdr') as Element, 'w:bottom');
    expect(bottom?.getAttribute('w:val')).toBe('single');
    expect(text(first(ruled)).trim(), 'the underscores are not printed under the border').toBe('');
    // The blank is still the text the advocate fills in.
    const blanks = els(d, 'w:p').filter((p) => text(p).trim() === '__________');
    expect(blanks.length, 'the app blank stays a blank').toBeGreaterThan(0);
    expect(els(first(blanks), 'w:pBdr').length).toBe(0);
  });

  it('d: a party line typed "1. " gets a hanging indent, so a second line stands under the name', () => {
    const { built } = shipped();
    const partyLines = built.doc.sections.filter((section) => section.part === 'memo_of_parties' || section.part === 'cause_title')
      .flatMap((section) => section.blocks)
      .filter((block): block is DocParagraph => block.kind === 'paragraph' && /^\d{1,3}\.\s+\S/u.test(block.runs.map((r) => r.text).join('')));
    expect(partyLines.length, 'the parties are numbered in the model').toBeGreaterThan(1);
    const d = parse(built.parts.get('word/document.xml') ?? '');
    const hanging = els(d, 'w:ind').filter((ind) => Number(ind.getAttribute('w:hanging') ?? 0) > 0);
    expect(hanging.length, 'every party line takes the indent').toBe(partyLines.length);
    for (const ind of hanging) {
      const left = Number(ind.getAttribute('w:left'));
      const hang = Number(ind.getAttribute('w:hanging'));
      expect(left, 'the second line starts at the left indent').toBe(hang);
      expect(left, 'the indent has the width of the number').toBeGreaterThan(0);
      expect(ind.getAttribute('w:firstLine'), 'the first line starts at the margin').toBeNull();
    }
  });

  it('e: the signature block is single-spaced and its place and date stand at the left margin', () => {
    const { built } = shipped();
    const d = parse(built.parts.get('word/document.xml') ?? '');
    const kept = els(d, 'w:p').filter((p) => els(p, 'w:keepLines').length > 0);
    expect(kept.length, 'the signature block is found').toBeGreaterThan(2);
    for (const p of kept) {
      const spacing = child(child(p, 'w:pPr') as Element, 'w:spacing');
      expect(spacing?.getAttribute('w:line'), 'a signature line is single-spaced').toBe('240');
      expect(spacing?.getAttribute('w:after'), 'a signature line has no space after').toBe('0');
    }
    // The verification's own place and date stand at the left margin; the advocate's block keeps the right alignment
    // the template gives it.
    const verification = built.doc.sections.find((section) => section.part === 'verification_block' || section.sectionId === 'verification');
    const verificationParagraphs = new Set((verification?.blocks ?? [])
      .flatMap((block) => (block.kind === 'paragraph' ? [block] : [])));
    const model = printedParagraphs(built.doc);
    const elements = bodyParagraphs(d);
    let paired = 0;
    const verificationElements: Element[] = [];
    for (const element of elements) {
      if (els(element, 'w:t').length === 0 && els(element, 'w:pBdr').length === 0) continue;
      const paragraph = model[paired];
      paired += 1;
      if (paragraph !== undefined && verificationParagraphs.has(paragraph)) verificationElements.push(element);
    }
    for (const p of verificationElements) {
      const words = text(p).trim();
      if (!words.startsWith('Place:') && !words.startsWith('Date:')) continue;
      const jc = child(child(p, 'w:pPr') as Element, 'w:jc')?.getAttribute('w:val');
      expect(jc, 'place and date stay at the left margin').toBe('left');
      const ind = child(child(p, 'w:pPr') as Element, 'w:ind');
      expect(Number(ind?.getAttribute('w:firstLine') ?? 0), 'no first-line indent').toBe(0);
    }
    // The advocate's own block keeps the alignment the template gives it: the lines are set right.
    const own = built.doc.sections.find((section) => section.part === 'advocate_block');
    const ownParagraphs = (own?.blocks ?? []).flatMap((block) => (block.kind === 'paragraph' ? [block] : []));
    const elementOf = new Map<DocParagraph, Element>();
    let at = 0;
    for (const element of elements) {
      if (els(element, 'w:t').length === 0 && els(element, 'w:pBdr').length === 0) continue;
      const paragraph = model[at];
      at += 1;
      if (paragraph !== undefined) elementOf.set(paragraph, element);
    }
    for (const paragraph of ownParagraphs) {
      const element = elementOf.get(paragraph);
      expect(element, 'the advocate line is in the file').toBeDefined();
      expect(child(child(element as Element, 'w:pPr') as Element, 'w:jc')?.getAttribute('w:val'),
        "where the template puts the advocate's lines").toBe('right');
    }
  });

  it('f: the Devanagari font, its size and bidi hi-IN are set in an English file, and Latin text is unchanged', () => {
    const { built } = shipped();
    const styles = parse(built.parts.get('word/styles.xml') ?? '');
    for (const font of els(styles, 'w:rFonts')) {
      expect(font.getAttribute('w:cs'), 'the complex-script font').toBe('Mangal');
      expect(font.getAttribute('w:ascii'), 'the Latin font is the template body font').toBe('Times New Roman');
    }
    for (const rPr of els(styles, 'w:rPr')) {
      expect(els(rPr, 'w:szCs').length, 'the complex-script size is stated').toBe(1);
      expect(els(rPr, 'w:lang')[0]?.getAttribute('w:bidi'), 'the bidi language').toBe('hi-IN');
    }
    // A Hindi name in an English draft is printed as it stands, and the English text beside it is untouched.
    const hindiName = 'ज़ोरवन';
    const at = built.doc.sections.findIndex((section) => section.sectionId === 'facts');
    const para: DocParagraph = { kind: 'paragraph', id: 'hindi-1', label: null,
      runs: [{ text: `${hindiName} signed.`, use: null, bold: false, italic: false }],
      align: 'justify', keepWithNext: false, bookmark: null };
    const document: CaseDocument = { ...built.doc, sections: built.doc.sections.map((section, i) => i === at
      ? { ...section, blocks: [...section.blocks, para] } : section) };
    const xml = withDocument(document, built.template).get('word/document.xml') ?? '';
    expect(xml).toContain(hindiName);
    expect(xml).toContain('Invented facts paragraph one.');
  });

  it('g: core.xml and app.xml carry the type of document, the language and the time, and name no person or model', () => {
    for (const language of LANGUAGES) {
      const built = build('petition', PAGE_SETS[0] as PageSet, language);
      const core = parse(built.parts.get('docProps/core.xml') ?? '');
      expect(first(els(core, 'dc:title')).textContent, 'the type of document, never a party').toBe('Writ petition');
      const creator = first(els(core, 'dc:creator'));
      expect((creator.textContent ?? '').trim(), 'the author stays empty').toBe('');
      expect(first(els(core, 'dc:language')).textContent).toBe(language === 'hi' ? 'hi-IN' : 'en-IN');
      expect(first(els(core, 'dcterms:created')).textContent, 'the time the file was built').toBe(built.doc.builtAt);
      expect(first(els(core, 'dcterms:modified')).textContent).toBe(built.doc.builtAt);
      for (const name of ['Zorvan', 'Mirel', 'Ondra', 'Mardan']) expect(built.parts.get('docProps/core.xml')).not.toContain(name);
      for (const name of ['claude', 'gpt', 'deepseek', 'model']) {
        expect((built.parts.get('docProps/core.xml') ?? '').toLowerCase()).not.toContain(name);
        expect((built.parts.get('docProps/app.xml') ?? '').toLowerCase()).not.toContain(name);
      }
      const app = parse(built.parts.get('docProps/app.xml') ?? '');
      expect(first(els(app, 'Application')).textContent).toBe('Arzi');
      // The package names both parts in its content types and points at them from its relationships.
      const types = parse(built.parts.get('[Content_Types].xml') ?? '');
      const overrides = els(types, 'Override').map((o) => o.getAttribute('PartName'));
      expect(overrides).toContain('/docProps/core.xml');
      expect(overrides).toContain('/docProps/app.xml');
      const rels = els(parse(built.parts.get('_rels/.rels') ?? ''), 'Relationship').map((r) => r.getAttribute('Target'));
      expect(rels).toContain('docProps/core.xml');
      expect(rels).toContain('docProps/app.xml');
    }
  });

  it('h: a table cell stays single-spaced on every page set', () => {
    for (const pageSet of PAGE_SETS) {
      const built = build('petition', pageSet, 'en');
      const sheet = styleSheet(built.parts.get('word/styles.xml') ?? '');
      const cellStyle = sheet.style('Cell') as Element;
      expect(Number(child(child(cellStyle, 'w:pPr') as Element, 'w:spacing')?.getAttribute('w:line')),
        'the Cell style is single-spaced').toBe(240);
      expect(Number(child(child(cellStyle, 'w:pPr') as Element, 'w:spacing')?.getAttribute('w:after')),
        'the Cell style has no space after').toBe(0);
      for (const para of paragraphsOf('word/document.xml', built.parts.get('word/document.xml') ?? '', sheet)) {
        if (!inTable(para.p)) continue;
        expect(spacingOf(para.pPr, sheet, para.styleId, 'w:line')).toBe(240);
        expect(spacingOf(para.pPr, sheet, para.styleId, 'w:after')).toBe(0);
      }
    }
  });
});

describe('the downloaded layout, over every document type and page set', () => {
  for (const pageSet of PAGE_SETS) {
    for (const language of LANGUAGES) {
      it(`opens without a question and lays every document on "${pageSet.name}" in ${language === 'hi' ? 'Hindi' : 'English'}`,
        async () => {
          for (const definition of ALL_DEFINITIONS) {
            // The real ZIP is opened inside checkDocument; every failure there names document, set and paragraph.
            await checkDocument(definition.id, pageSet, language);
          }
        }, 120_000);
    }
  }
});
