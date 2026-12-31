// The Word file as an advocate edits it: a new writ petition built by the real builder and writer, unzipped and
// read as XML. Paragraphs carry real Word numbering (w:numPr with a numbering.xml definition), headings use a
// defined heading style, page breaks are structural and hold when text grows, the index and page numbers are
// fields, and the file has no text boxes. Invented names, courts and facts only.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { buildDocxParts } from './docxXml';
import { writeDocx } from './docxPackage';
import { readZipEntry, writeZipStore } from './zip';

const NOW = '2031-04-05T09:00:00.000Z';

const sectionOf = (sectionId: string, texts: string[]): object => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at) => ({ id: `${sectionId}-${String(at + 1)}`, text, factIds: [], basis: 'records' })) }],
});

const matterOf = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'petition', paperLayout: 2, draftLanguage: 'en', groundsNumbering: 'roman',
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  sections: {
    synopsis: sectionOf('synopsis', ['Invented synopsis one.']),
    facts: sectionOf('facts', ['Invented fact one.', 'Invented fact two.']),
    grounds: sectionOf('grounds', ['Invented ground one.', 'Invented ground two.']),
    prayer: sectionOf('prayer', ['Invented prayer one.']),
    affidavit: sectionOf('affidavit', ['Invented affidavit one.']),
    verification: sectionOf('verification', ['Invented verification one.']),
  } as never,
  ...over,
} as unknown as MatterBodyV1);

const partsOf = (matter: MatterBodyV1): Map<string, string> => {
  const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
  let n = 0;
  const doc = buildCaseDocument({
    matter, document: 'petition', template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(matter, 'petition', template.numbering),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: NOW, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  return new Map(buildDocxParts(doc, template));
};

const unzipped = async (matter: MatterBodyV1): Promise<Map<string, Document>> => {
  const parts = partsOf(matter);
  const bytes = writeDocx(parts, { zip: writeZipStore });
  const noInflate = async (): Promise<Uint8Array | null> => null;
  const out = new Map<string, Document>();
  for (const name of parts.keys()) {
    const raw = await readZipEntry(bytes, name, noInflate);
    expect(raw, `${name} is in the zip`).not.toBeNull();
    const xml = new TextDecoder().decode(raw as Uint8Array);
    const parsed = new DOMParser().parseFromString(xml, 'application/xml');
    expect(parsed.getElementsByTagName('parsererror').length, `${name} is well-formed`).toBe(0);
    out.set(name, parsed);
  }
  return out;
};

const els = (n: Document | Element, tag: string): Element[] => Array.from(n.getElementsByTagName(tag));
const textOf = (p: Element): string => els(p, 'w:t').map((t) => t.textContent ?? '').join('');
const paragraphWith = (d: Document, words: string): Element | undefined =>
  els(d, 'w:p').find((p) => textOf(p).includes(words));
const val = (el: Element | undefined | null, attr: string): string => el?.getAttribute(attr) ?? '';
// The label Word prints for a paragraph: a literal lvlText as written, or %1 rendered by Word's own format. Word's
// letter formats repeat a letter after Z: A..Z, AA, BB, CC..; the app's labels are bijective: AA, AB, AC..
const wordLabelOf = (doc: Document, numbering: Document, p: Element): string => {
  const numId = val(els(p, 'w:numPr')[0] && els(els(p, 'w:numPr')[0] as Element, 'w:numId')[0], 'w:val');
  const num = els(numbering, 'w:num').find((n) => val(n, 'w:numId') === numId) as Element;
  const start = Number(val(els(num, 'w:lvlOverride')[0] && els(els(num, 'w:lvlOverride')[0] as Element, 'w:startOverride')[0], 'w:val') || '1');
  const abstractId = val(els(num, 'w:abstractNumId')[0], 'w:val');
  const abstract = els(numbering, 'w:abstractNum').find((a) => val(a, 'w:abstractNumId') === abstractId) as Element;
  const lvlText = val(els(abstract, 'w:lvlText')[0], 'w:val');
  const format = val(els(abstract, 'w:numFmt')[0], 'w:val');
  if (!lvlText.includes('%1')) return lvlText;
  // A shared list counts its paragraphs in document order; a literal label list is used by one paragraph only.
  const sameList = els(doc, 'w:p').filter((q) => val(els(q, 'w:numPr')[0] && els(els(q, 'w:numPr')[0] as Element, 'w:numId')[0], 'w:val') === numId);
  const ordinal = start + sameList.findIndex((q) => q === p);
  let rendered: string;
  if (format === 'upperLetter' || format === 'lowerLetter') {
    const base = format === 'upperLetter' ? 65 : 97;
    const repeats = Math.floor((ordinal - 1) / 26) + 1;
    rendered = String.fromCharCode(base + ((ordinal - 1) % 26)).repeat(repeats);
  } else if (format === 'decimal') {
    rendered = String(ordinal);
  } else if (format === 'lowerRoman') {
    const values: readonly (readonly [number, string])[] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
      [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
    let rest = ordinal; let out = '';
    for (const [value, glyph] of values) while (rest >= value) { out += glyph; rest -= value; }
    rendered = out;
  } else {
    rendered = `[${format}]`;
  }
  return lvlText.replace('%1', rendered);
};

describe('the Word file of a new writ petition as an advocate edits it', () => {
  it('numbers paragraphs with real Word numbering, not typed numbers', async () => {
    const parts = await unzipped(matterOf());
    const doc = parts.get('word/document.xml') as Document;
    const numbering = parts.get('word/numbering.xml');
    expect(numbering, 'the package has a numbering definition part').toBeDefined();
    const abstractIds = new Set(els(numbering as Document, 'w:abstractNum').map((e) => val(e, 'w:abstractNumId')));
    expect(abstractIds.size, 'at least one abstract numbering definition').toBeGreaterThan(0);
    expect(els(numbering as Document, 'w:abstractNum').every((a) => els(a, 'w:numFmt').length > 0
      && els(a, 'w:lvlText').length > 0), 'each definition states its format and text').toBe(true);
    const numIds = new Set(els(numbering as Document, 'w:num').map((e) => val(e, 'w:numId')));
    expect(numIds.size, 'at least one numbering instance').toBeGreaterThan(0);

    const numbered = els(doc, 'w:p').filter((p) => els(p, 'w:numPr').length > 0);
    expect(numbered.length, 'paragraphs carry w:numPr').toBeGreaterThan(0);
    for (const p of numbered) {
      const numId = val(els(p, 'w:numPr')[0] && els(els(p, 'w:numPr')[0] as Element, 'w:numId')[0], 'w:val');
      expect(numIds.has(numId), `numId ${numId} is defined in numbering.xml`).toBe(true);
    }
    const fact = paragraphWith(doc, 'Invented fact one.');
    expect(fact, 'the fact paragraph prints').toBeDefined();
    expect(textOf(fact as Element), 'the number is not typed into the text').toBe('Invented fact one.');
    expect(els(fact as Element, 'w:numPr').length, 'the fact paragraph is numbered by Word').toBe(1);
    const ground = paragraphWith(doc, 'Invented ground one.');
    expect(ground, 'the ground paragraph prints').toBeDefined();
    expect(textOf(ground as Element), 'the ground number is not typed into the text').toBe('Invented ground one.');
    expect(els(ground as Element, 'w:numPr').length, 'the ground paragraph is numbered by Word').toBe(1);
    const definitionOf = (p: Element): { format: string; lvlText: string } => {
      const numId = val(els(p, 'w:numPr')[0] && els(els(p, 'w:numPr')[0] as Element, 'w:numId')[0], 'w:val');
      const num = els(numbering as Document, 'w:num').find((n) => val(n, 'w:numId') === numId) as Element;
      const abstractId = val(els(num, 'w:abstractNumId')[0], 'w:val');
      const abstract = els(numbering as Document, 'w:abstractNum')
        .find((a) => val(a, 'w:abstractNumId') === abstractId) as Element;
      return { format: val(els(abstract, 'w:numFmt')[0], 'w:val'), lvlText: val(els(abstract, 'w:lvlText')[0], 'w:val') };
    };
    expect(definitionOf(fact as Element), 'the facts print decimal numbers').toEqual({ format: 'decimal', lvlText: '%1.' });
    expect(definitionOf(ground as Element), 'the grounds print lower roman numbers in brackets')
      .toEqual({ format: 'lowerRoman', lvlText: '(%1)' });
  });

  it('gives lettered paragraphs past 26 the same label the app prints', async () => {
    const texts = (word: string): string[] => Array.from({ length: 28 }, (_, i) => `Invented ${word} ${String(i + 1)}.`);
    const matter = matterOf({
      groundsNumbering: 'letters',
      sections: {
        synopsis: sectionOf('synopsis', ['Invented synopsis one.']),
        facts: sectionOf('facts', ['Invented fact one.']),
        grounds: sectionOf('grounds', texts('ground')),
        prayer: sectionOf('prayer', texts('prayer')),
        affidavit: sectionOf('affidavit', ['Invented affidavit one.']),
        verification: sectionOf('verification', ['Invented verification one.']),
      } as never,
    });
    const parts = await unzipped(matter);
    const doc = parts.get('word/document.xml') as Document;
    const numbering = parts.get('word/numbering.xml') as Document;
    const ground = paragraphWith(doc, 'Invented ground 28.');
    expect(ground, 'the 28th ground prints').toBeDefined();
    expect(textOf(ground as Element), 'the 28th ground number is not typed').toBe('Invented ground 28.');
    expect(wordLabelOf(doc, numbering, ground as Element), 'the 28th ground prints AB.').toBe('AB.');
    const prayer = paragraphWith(doc, 'Invented prayer 28.');
    expect(prayer, 'the 28th prayer prints').toBeDefined();
    expect(textOf(prayer as Element), 'the 28th prayer number is not typed').toBe('Invented prayer 28.');
    expect(wordLabelOf(doc, numbering, prayer as Element), 'the 28th prayer prints (ab)').toBe('(ab)');
  });

  it('numbers a Devanagari draft with Word numbering in Devanagari digits', async () => {
    const parts = await unzipped(matterOf({ draftLanguage: 'hi', draftNumerals: 'devanagari' } as Partial<MatterBodyV1>));
    const doc = parts.get('word/document.xml') as Document;
    const numbering = parts.get('word/numbering.xml') as Document;
    const fact = paragraphWith(doc, 'Invented fact one.');
    expect(fact, 'the fact paragraph prints').toBeDefined();
    expect(textOf(fact as Element), 'the Devanagari number is not typed into the text').toBe('Invented fact one.');
    const numPr = els(fact as Element, 'w:numPr');
    expect(numPr.length, 'the fact paragraph is numbered by Word').toBe(1);
    const numId = val(els(numPr[0] as Element, 'w:numId')[0], 'w:val');
    const num = els(numbering, 'w:num').find((n) => val(n, 'w:numId') === numId);
    expect(num, `numId ${numId} is defined in numbering.xml`).toBeDefined();
    const abstractId = val(els(num as Element, 'w:abstractNumId')[0], 'w:val');
    const abstract = els(numbering, 'w:abstractNum').find((a) => val(a, 'w:abstractNumId') === abstractId);
    expect(abstract, `abstractNum ${abstractId} is defined in numbering.xml`).toBeDefined();
    expect(val(els(abstract as Element, 'w:numFmt')[0], 'w:val'), 'the format names Devanagari digits').toBe('hindiNumbers');
    expect(val(els(abstract as Element, 'w:lvlText')[0], 'w:val'), 'the label shape is preserved').toBe('%1.');
    const affidavit = paragraphWith(doc, 'Invented affidavit one.');
    expect(affidavit, 'the affidavit paragraph prints').toBeDefined();
    expect(textOf(affidavit as Element), 'the affidavit number is not typed into the text').toBe('Invented affidavit one.');
    expect(els(affidavit as Element, 'w:numPr').length, 'the affidavit paragraph is numbered by Word').toBe(1);
  });

  it('uses a heading style defined in styles.xml', async () => {
    const parts = await unzipped(matterOf());
    const doc = parts.get('word/document.xml') as Document;
    const styles = parts.get('word/styles.xml') as Document;
    const defined = new Map(els(styles, 'w:style').map((s) => [val(s, 'w:styleId'), s]));
    const inTable = (p: Element): boolean => {
      let node: Element | null = p.parentElement;
      while (node !== null) {
        if (node.tagName === 'w:tc') return true;
        node = node.parentElement;
      }
      return false;
    };
    const heading = els(doc, 'w:p').find((p) => textOf(p).trim() === 'FACTS' && !inTable(p));
    expect(heading, 'the FACTS heading prints').toBeDefined();
    const styleId = val(els(heading as Element, 'w:pStyle')[0], 'w:val');
    expect(styleId, 'the heading uses the built-in heading 1 style').toBe('Heading1');
    expect(defined.has(styleId), `heading style ${styleId} is defined`).toBe(true);
    const style = defined.get(styleId) as Element;
    expect(val(els(style, 'w:name')[0], 'w:val'), 'the style names itself as heading 1').toBe('heading 1');
    const outline = els(style, 'w:outlineLvl');
    expect(outline.length, 'the heading style states its outline level').toBe(1);
    expect(val(outline[0], 'w:val'), 'the heading is level 0').toBe('0');
  });

  it('keeps page breaks structural when the text grows', async () => {
    const long = 'Invented long paragraph words '.repeat(400);
    const grown = matterOf({ sections: {
      synopsis: sectionOf('synopsis', ['Invented synopsis one.']),
      facts: sectionOf('facts', [long, 'Invented fact two.']),
      grounds: sectionOf('grounds', ['Invented ground one.']),
      prayer: sectionOf('prayer', ['Invented prayer one.']),
      affidavit: sectionOf('affidavit', ['Invented affidavit one.']),
      verification: sectionOf('verification', ['Invented verification one.']),
    } as never });
    for (const matter of [matterOf(), grown]) {
      const parts = await unzipped(matter);
      const doc = parts.get('word/document.xml') as Document;
      const breaks = els(doc, 'w:br').filter((b) => val(b, 'w:type') === 'page').length
        + els(doc, 'w:pageBreakBefore').length;
      expect(breaks, 'the document has structural page breaks').toBeGreaterThan(0);
      const paras = els(doc, 'w:p');
      const isHeading = (p: Element, words: string): boolean => textOf(p).trim() === words
        && els(p, 'w:pStyle').some((s) => val(s, 'w:val') === 'Heading1');
      const nextAt = paras.findIndex((p) => isHeading(p, 'AFFIDAVIT'));
      expect(nextAt, 'the AFFIDAVIT heading prints').toBeGreaterThan(0);
      const beforeAt = paras.findIndex((p) => textOf(p).includes('prayer one.'));
      expect(beforeAt, 'the prayer prints').toBeGreaterThanOrEqual(0);
      const between = paras.slice(beforeAt + 1, nextAt + 1);
      const breaksBefore = between.some((p) => els(p, 'w:pageBreakBefore').length > 0
        || els(p, 'w:br').some((b) => val(b, 'w:type') === 'page'));
      expect(breaksBefore, 'a structural break stands before the later section').toBe(true);
    }
  });

  it('writes the index and page numbers as fields, and no text boxes', async () => {
    const parts = await unzipped(matterOf());
    const doc = parts.get('word/document.xml') as Document;
    const footer = parts.get('word/footer1.xml') as Document;
    const instrs = (d: Document): string[] => [
      ...els(d, 'w:fldSimple').map((f) => val(f, 'w:instr')),
      ...els(d, 'w:instrText').map((f) => f.textContent ?? ''),
    ].map((s) => s.trim());
    const all = instrs(doc);
    expect(all.some((i) => i.startsWith('PAGEREF ')), 'the index has a PAGEREF field').toBe(true);
    expect(instrs(footer).some((i) => i === 'PAGE' || i.startsWith('PAGE ')), 'the footer has a PAGE field').toBe(true);
    // A field never carries a typed page number as its stored result: Word fills it in later.
    for (const field of [...els(doc, 'w:fldSimple'), ...els(footer, 'w:fldSimple')]) {
      if (val(field, 'w:instr').trim() === 'PAGE' || val(field, 'w:instr').trim().startsWith('PAGE ')) {
        expect(textOf(field).trim(), 'a page field has a blank stored result').toBe('');
      }
    }
    // Every page cell of the index table is a PAGEREF field (or blank), never a typed number.
    const tables = els(doc, 'w:tbl');
    const indexTable = tables.find((t) => els(t, 'w:tr').some((r) => els(r, 'w:tc')
      .some((c) => textOf(c).includes('FACTS'))));
    expect(indexTable, 'the index table prints').toBeDefined();
    const rows = els(indexTable as Element, 'w:tr').filter((r) => {
      const cells = els(r, 'w:tc');
      const lastText = textOf(cells[cells.length - 1] as Element).trim();
      return !/^(page|पृष्ठ)/iu.test(lastText);
    });
    expect(rows.length, 'the index table has data rows').toBeGreaterThan(0);
    for (const row of rows) {
      const cells = els(row, 'w:tc');
      const last = cells[cells.length - 1] as Element;
      const field = els(last, 'w:fldSimple').find((f) => val(f, 'w:instr').trim().startsWith('PAGEREF '));
      const printed = textOf(last).trim();
      if (!/^Annexure/i.test(textOf(row)) && printed !== '') {
        expect(field, 'a non-annexure index row page cell is a PAGEREF field').toBeDefined();
      }
      expect(/^\d+$/.test(printed), 'no typed page number stands in a page cell').toBe(false);
    }
    for (const [name, d] of parts) {
      expect(els(d, 'w:txbxContent').length, `${name} has no text box content`).toBe(0);
      expect(els(d, 'w:textbox').length + els(d, 'v:textbox').length, `${name} has no text box`).toBe(0);
    }
  });

  it('leaves an old draft without the paperLayout 2 mark as it was', async () => {
    const old = matterOf();
    delete (old as unknown as Record<string, unknown>).paperLayout;
    const parts = await unzipped(old);
    const doc = parts.get('word/document.xml') as Document;
    expect(parts.has('word/numbering.xml'), 'an old draft still has no numbering part').toBe(false);
    expect(els(doc, 'w:numPr').length, 'an old draft keeps its typed labels').toBe(0);
    expect(textOf(paragraphWith(doc, 'Invented fact one.') as Element)).toBe('1. Invented fact one.');
  });
});
