// Reused XML checks from the docx-valid test (origin/l2/ready-docx-valid): checks the packed Word parts without Word.
// This file is a test helper only; it changes no app output.
import { isNewPaperLayout } from '../src/paperLayout';
import { HINDI_SETTINGS_DATA, parseLanguageSettings } from '../src/draftLanguage';
import type { CourtTemplateV1 } from '../src/courtFormat';
import type { CaseDocument } from '../src/document';

export interface DocxCheckInput {
  readonly key: string;
  readonly parts: ReadonlyMap<string, string>;
  readonly doc: CaseDocument;
  readonly template: CourtTemplateV1;
  readonly lang: 'en' | 'hi';
}

const shippedHindi = parseLanguageSettings(HINDI_SETTINGS_DATA);
const shippedComplexFont = shippedHindi.ok ? shippedHindi.settings.complexScriptFont : null;

// The complex-script font a paper's styles ask for: a Hindi draft and an old draft use the shipped font from the
// language settings data; a new English draft with no language settings uses the template's body font.
export const complexScriptFontFor = (lang: 'en' | 'hi', newPaper: boolean, templateFont: string): string =>
  lang === 'hi' || !newPaper ? shippedComplexFont ?? templateFont : templateFont;

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeEntities = (text: string): string =>
  text.replace(/&(amp|lt|gt|quot|apos);/g, (_all, name: string) => XML_ENTITIES[name] as string);

export const attrsOf = (source: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const match of source.matchAll(/([\w:.-]+)="([^"]*)"/g)) {
    const key = match[1] as string;
    out[key] = decodeEntities(match[2] as string);
  }
  return out;
};
export const tagsOf = (xml: string, name: string): string[] =>
  [...xml.matchAll(new RegExp(`<${name}(?:\\s[^<>]*)?/?>`, 'g'))].map((match) => match[0]);
export const blocksOf = (xml: string, name: string): string[] =>
  [...xml.matchAll(new RegExp(`<${name}(?:\\s[^<>]*)?>[\\s\\S]*?<\\/${name}>`, 'g'))].map((match) => match[0]);

const wellFormed = (xml: string, where: string, faults: string[]): void => {
  const stack: string[] = [];
  const re = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g;
  let match: RegExpExecArray | null;
  let last = 0;
  let rootSeen = false;
  while ((match = re.exec(xml)) !== null) {
    if (match[0] === undefined) continue;
    if (xml.slice(last, match.index).includes('<')) faults.push(`${where}: stray < outside a tag`);
    last = re.lastIndex;
    if (match[0].startsWith('<?') || match[0].startsWith('<!--') || match[0].startsWith('<![CDATA[')) continue;
    const close = match[1] === '/';
    const name = match[2] as string;
    const self = match[4] === '/';
    if (!close) {
      const seenAttrs = new Set<string>();
      for (const attr of (match[3] ?? '').matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) {
        const key = attr[1] as string;
        const value = attr[2] as string;
        if (seenAttrs.has(key)) faults.push(`${where}: duplicate attribute ${key}`);
        seenAttrs.add(key);
        if (value.includes('<')) faults.push(`${where}: < in attribute value`);
      }
      if (stack.length === 0) {
        if (rootSeen) faults.push(`${where}: multiple root elements`);
        rootSeen = true;
      }
    }
    if (close) {
      const open = stack.pop();
      if (open !== name) faults.push(`${where}: closes ${name} under ${String(open)}`);
    } else if (!self) stack.push(name);
  }
  if (xml.slice(last).includes('<')) faults.push(`${where}: stray < after the last tag`);
  if (stack.length > 0) faults.push(`${where}: unclosed ${stack.join(',')}`);
  const rawAmp = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g.exec(xml);
  if (rawAmp !== null) faults.push(`${where}: raw & in XML`);
};

const resolveTarget = (base: string, target: string): string => {
  const parts = `${target.startsWith('/') ? '' : base}${target}`.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
};

export const runHasContent = (run: string): boolean => {
  if (/^<w:r(?:\s[^>]*)?\/>$/.test(run)) return false;
  const inner = run.replace(/^<w:r(?:\s[^>]*)?>/, '').replace(/<\/w:r>$/, '').replace(/<w:rPr>[\s\S]*?<\/w:rPr>/g, '');
  for (const match of inner.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) {
    if (/\S/.test(match[1] ?? '')) return true;
  }
  return /<w:(?:tab|br|cr|sym|drawing|pict|object|fldChar|instrText)(?:\s[^>]*)?\/?>/.test(inner);
};
export const runsOf = (xml: string): string[] =>
  [...xml.matchAll(/<w:r(?:\s[^>]*)?\/>|<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g)].map((match) => match[0]);

export const validate = (b: DocxCheckInput): string[] => {
  const faults: string[] = [];
  const { parts, key } = b;
  for (const [name, xml] of parts) {
    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;
    wellFormed(xml, `${key} ${name}`, faults);
  }

  // Relationships resolve and every r:id names one of them.
  const required = ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/settings.xml',
    'word/_rels/document.xml.rels', 'docProps/core.xml', 'docProps/app.xml'];
  for (const name of required) if (!parts.has(name)) faults.push(`${key}: missing part ${name}`);
  const rootRels = parts.get('_rels/.rels') ?? '';
  const docRels = parts.get('word/_rels/document.xml.rels') ?? '';
  const relIds = new Set<string>();
  for (const rel of tagsOf(rootRels, 'Relationship')) {
    const attrs = attrsOf(rel);
    const id = attrs.Id ?? '';
    if (relIds.has(`root:${id}`)) faults.push(`${key}: duplicate root relationship ${id}`);
    relIds.add(`root:${id}`);
    if (attrs.TargetMode === 'External') continue;
    const target = attrs.Target ?? '';
    const path = resolveTarget('', target);
    if (!parts.has(path)) faults.push(`${key}: root relationship ${id} target ${target} missing`);
  }
  const docRelIds = new Set<string>();
  for (const rel of tagsOf(docRels, 'Relationship')) {
    const attrs = attrsOf(rel);
    const id = attrs.Id ?? '';
    if (docRelIds.has(id)) faults.push(`${key}: duplicate document relationship ${id}`);
    docRelIds.add(id);
    if (attrs.TargetMode === 'External') continue;
    const target = attrs.Target ?? '';
    const path = resolveTarget('word/', target);
    if (!parts.has(path)) faults.push(`${key}: document relationship ${id} target ${target} missing`);
  }
  for (const [name, xml] of parts) {
    if (!/^word\/(?:document|header\d+|footer\d+)\.xml$/.test(name)) continue;
    for (const match of xml.matchAll(/\br:id="([^"]*)"/g)) {
      const id = match[1] as string;
      if (!docRelIds.has(id)) faults.push(`${key} ${name}: r:id ${id} has no relationship`);
    }
  }
  const contentTypes = parts.get('[Content_Types].xml') ?? '';
  for (const override of tagsOf(contentTypes, 'Override')) {
    const part = attrsOf(override).PartName ?? '';
    if (!parts.has(part.replace(/^\//, ''))) faults.push(`${key}: content type points at missing ${part}`);
  }
  const defaults = new Set(tagsOf(contentTypes, 'Default').map((tag) => attrsOf(tag).Extension ?? ''));
  for (const name of parts.keys()) {
    if (name.endsWith('.rels') && !defaults.has('rels')) faults.push(`${key}: relationship part ${name} has no content type`);
    if (name.endsWith('.xml') && !defaults.has('xml')
      && !tagsOf(contentTypes, 'Override').some((tag) => (attrsOf(tag).PartName ?? '').replace(/^\//, '') === name)) {
      faults.push(`${key}: XML part ${name} has no content type`);
    }
  }

  const documentXml = parts.get('word/document.xml') ?? '';
  const allXml = [documentXml, ...['word/header1.xml', 'word/header2.xml', 'word/footer1.xml', 'word/footer2.xml']
    .map((name) => parts.get(name) ?? '')].join('\n');

  // Numbering: every numPr names a definition that exists and points at an abstract numbering definition.
  const numPrs = blocksOf(allXml, 'w:numPr');
  if (numPrs.length > 0) {
    const numbering = parts.get('word/numbering.xml') ?? '';
    for (const block of numPrs) {
      const numId = /<w:numId[^>]*w:val="([^"]*)"/.exec(block)?.[1] ?? '';
      const numTag = tagsOf(numbering, 'w:num').find((tag) => attrsOf(tag)['w:numId'] === numId);
      if (numId === '' || numbering === '' || numTag === undefined) {
        faults.push(`${key}: numPr ${numId} has no numbering definition`);
        continue;
      }
      const numBlock = blocksOf(numbering, 'w:num').find((one) => {
        const tag = /^<w:num[^>]*>/.exec(one)?.[0] ?? '';
        return attrsOf(tag)['w:numId'] === numId;
      }) ?? '';
      const abstractId = attrsOf(/<w:abstractNumId[^>]*\/?>/.exec(numBlock)?.[0] ?? '')['w:val'] ?? '';
      const hasAbstract = abstractId !== ''
        && tagsOf(numbering, 'w:abstractNum').some((tag) => attrsOf(tag)['w:abstractNumId'] === abstractId);
      if (!hasAbstract) {
        faults.push(`${key}: numPr ${numId} abstract numbering ${abstractId} is missing`);
      }
    }
  }

  // Bookmarks: paired ids, unique names, Word-safe and referenced only when placed.
  const starts = tagsOf(allXml, 'w:bookmarkStart').map((tag) => attrsOf(tag));
  const ends = tagsOf(allXml, 'w:bookmarkEnd').map((tag) => attrsOf(tag));
  const startIds = new Set<string>();
  const names = new Set<string>();
  for (const start of starts) {
    const id = start['w:id'] ?? '';
    const name = start['w:name'] ?? '';
    if (startIds.has(id)) faults.push(`${key}: bookmark id ${id} repeated`);
    startIds.add(id);
    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name)) faults.push(`${key}: bookmark name ${name} not Word-safe`);
    if (names.has(name)) faults.push(`${key}: bookmark name ${name} repeated`);
    names.add(name);
  }
  const endIds = new Set<string>();
  for (const end of ends) {
    const id = end['w:id'] ?? '';
    if (endIds.has(id)) faults.push(`${key}: bookmark end ${id} repeated`);
    endIds.add(id);
    if (!startIds.has(id)) faults.push(`${key}: bookmark end ${id} has no start`);
  }
  for (const id of startIds) if (!endIds.has(id)) faults.push(`${key}: bookmark start ${id} has no end`);
  for (const name of b.doc.bookmarks) if (!names.has(name)) faults.push(`${key}: model bookmark ${name} not placed`);
  for (const name of names) if (!b.doc.bookmarks.includes(name)) faults.push(`${key}: placed bookmark ${name} not in model`);
  const startPositions = new Map<string, number>();
  for (const match of allXml.matchAll(/<w:bookmarkStart\b[^>]*\/>/g)) {
    const id = attrsOf(match[0])['w:id'] ?? '';
    if (!startPositions.has(id)) startPositions.set(id, match.index ?? 0);
  }
  const endPositions = new Map<string, number>();
  for (const match of allXml.matchAll(/<w:bookmarkEnd\b[^>]*\/>/g)) {
    const id = attrsOf(match[0])['w:id'] ?? '';
    if (!endPositions.has(id)) endPositions.set(id, match.index ?? 0);
  }
  for (const [id, at] of startPositions) {
    const z = endPositions.get(id);
    if (z !== undefined && at > z) faults.push(`${key}: bookmark ${id} ends before it starts`);
  }
  let pageFields = 0;
  const checkInstruction = (instr: string): void => {
    const trimmed = instr.trim();
    const pageRef = /^PAGEREF\s+(\S+)\s+\\h$/.exec(trimmed);
    if (pageRef !== null) {
      const target = pageRef[1] as string;
      if (!names.has(target)) faults.push(`${key}: PAGEREF target ${target} is not a bookmark`);
    } else if (trimmed === 'PAGE') {
      pageFields += 1;
    } else if (trimmed.startsWith('TOC')) {
      if (!/^TOC\b/.test(trimmed)) faults.push(`${key}: malformed TOC field ${instr}`);
    } else {
      faults.push(`${key}: unexpected field instruction ${instr}`);
    }
  };
  for (const field of blocksOf(allXml, 'w:fldSimple')) {
    const instr = attrsOf(/^<w:fldSimple[^>]*>/.exec(field)?.[0] ?? '')['w:instr'] ?? '';
    checkInstruction(instr);
    if (/#REF!|Error!/.test(field)) faults.push(`${key}: field result carries error text`);
  }
  const complexStack: { phase: 'instr' | 'result'; instr: string; result: string }[] = [];
  const fieldTokens = /<w:fldChar\b[^>]*\/>|<w:instrText(?:\s[^>]*)?>[\s\S]*?<\/w:instrText>|<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/g;
  for (const match of allXml.matchAll(fieldTokens)) {
    const token = match[0];
    if (token.startsWith('<w:fldChar')) {
      const kind = attrsOf(token)['w:fldCharType'] ?? '';
      if (kind === 'begin') complexStack.push({ phase: 'instr', instr: '', result: '' });
      else if (kind === 'separate') {
        const top = complexStack[complexStack.length - 1];
        if (top === undefined) faults.push(`${key}: complex field is not closed`);
        else top.phase = 'result';
      } else if (kind === 'end') {
        const done = complexStack.pop();
        if (done === undefined) faults.push(`${key}: complex field is not closed`);
        else {
          checkInstruction(done.instr);
          if (/#REF!|Error!/.test(done.result)) faults.push(`${key}: field result carries error text`);
        }
      } else faults.push(`${key}: complex field has an unknown fldCharType ${kind}`);
      continue;
    }
    const top = complexStack[complexStack.length - 1];
    if (top === undefined) continue;
    const text = token.replace(/^<[^>]*>/, '').replace(/<\/[^>]*>$/, '');
    if (token.startsWith('<w:instrText')) top.instr += text;
    else if (top.phase === 'result') top.result += text;
  }
  if (complexStack.length > 0) faults.push(`${key}: complex field is not closed`);
  if (b.template.pageNumbers.show && pageFields === 0) faults.push(`${key}: no PAGE field in the file`);

  // Page size is F.S. 8.5 by 14 inches and the template's own margins.
  const sectPrs = blocksOf(documentXml, 'w:sectPr');
  if (sectPrs.length === 0) faults.push(`${key}: no section properties`);
  const templateSpec = b.template.paper.options.find((option) => option.size === 'legal');
  if (templateSpec === undefined) faults.push(`${key}: template has no legal paper option`);
  const marginTwips = (mm: number): number => Math.round((mm / 25.4) * 1440);
  for (const sect of sectPrs) {
    const pgSz = attrsOf(/<w:pgSz[^>]*\/?>/.exec(sect)?.[0] ?? '');
    if (pgSz['w:w'] !== '12240' || pgSz['w:h'] !== '20160') {
      faults.push(`${key}: page size ${String(pgSz['w:w'])} x ${String(pgSz['w:h'])} is not F.S.`);
    }
    const pgMar = attrsOf(/<w:pgMar[^>]*\/?>/.exec(sect)?.[0] ?? '');
    const m = b.template.margins;
    const want: Record<string, number> = {
      'w:top': marginTwips(m.topMm), 'w:bottom': marginTwips(m.bottomMm),
      'w:left': marginTwips(m.leftMm), 'w:right': marginTwips(m.rightMm),
      'w:header': marginTwips(m.headerMm), 'w:footer': marginTwips(m.footerMm),
    };
    for (const [name, value] of Object.entries(want)) {
      if (pgMar[name] !== String(value)) faults.push(`${key}: ${name} ${String(pgMar[name])} not ${value}`);
    }
  }
  const pageWidth = 12240;
  const textWidth = pageWidth - marginTwips(b.template.margins.leftMm) - marginTwips(b.template.margins.rightMm);

  // Tables fit inside the text width and their columns add up.
  for (const tbl of blocksOf(documentXml, 'w:tbl')) {
    const grid = /<w:tblGrid>([\s\S]*?)<\/w:tblGrid>/.exec(tbl)?.[1] ?? '';
    const widths = [...grid.matchAll(/<w:gridCol\s+w:w="(\d+)"/g)].map((match) => Number(match[1]));
    if (widths.length > 0) {
      const sum = widths.reduce((total, one) => total + one, 0);
      if (sum > textWidth) faults.push(`${key}: table grid ${sum} exceeds text width ${textWidth}`);
      if (widths.some((w) => w <= 0)) faults.push(`${key}: table has a zero column`);
    }
    const tblW = attrsOf(/<w:tblW[^>]*\/?>/.exec(tbl)?.[0] ?? '');
    const widthValue = Number(tblW['w:w'] ?? 0);
    const widthType = tblW['w:type'] ?? 'dxa';
    if (widthType === 'pct') {
      if (widthValue > 5000) faults.push(`${key}: table width ${widthValue} exceeds 100%`);
    } else if (widthType === 'dxa') {
      if (widthValue > textWidth) faults.push(`${key}: table width ${widthValue} exceeds text width ${textWidth}`);
    } else if (widthType !== 'auto' && widthType !== 'nil') {
      faults.push(`${key}: table width type ${widthType} is unknown`);
    }
  }

  // Hindi runs resolve to the complex-script font; every font named has one. A new English draft with no language
  // settings takes the template's body font for complex script; a Hindi draft and an old draft use the shipped font.
  const styles = parts.get('word/styles.xml') ?? '';
  const csFont = complexScriptFontFor(b.lang, isNewPaperLayout(b.doc), b.template.body.fontFamily);
  for (const font of tagsOf(styles, 'w:rFonts')) {
    const cs = attrsOf(font)['w:cs'] ?? '';
    if (cs === '') faults.push(`${key}: styles font has no complex-script name`);
    else if (cs !== csFont) faults.push(`${key}: styles complex-script font is ${cs}`);
  }
  // Map paragraph style to its complex-script font, falling back to the document defaults.
  const styleFont = new Map<string, string>();
  const defaultsFont = (() => {
    const def = /<w:rPrDefault>[\s\S]*?<\/w:rPrDefault>/.exec(styles)?.[0] ?? '';
    const font = /<w:rFonts[^>]*>/.exec(def)?.[0] ?? '';
    return attrsOf(font)['w:cs'] ?? '';
  })();
  for (const style of blocksOf(styles, 'w:style')) {
    const id = attrsOf(/<w:style[^>]*>/.exec(style)?.[0] ?? '')['w:styleId'] ?? '';
    const font = /<w:rFonts[^>]*>/.exec(style)?.[0] ?? '';
    styleFont.set(id, attrsOf(font)['w:cs'] ?? defaultsFont);
  }
  const paragraphs = blocksOf(allXml, 'w:p');
  let hindiRuns = 0;
  for (const para of paragraphs) {
    const pStyle = attrsOf(/<w:pStyle[^>]*\/?>/.exec(para)?.[0] ?? '')['w:val'] ?? 'Body';
    for (const run of blocksOf(para, 'w:r')) {
      if (!/\p{Script_Extensions=Devanagari}/u.test(run)) continue;
      hindiRuns += 1;
      const runFont = /<w:rFonts[^>]*>/.exec(run)?.[0] ?? '';
      const cs = (runFont === '' ? '' : attrsOf(runFont)['w:cs'] ?? '')
        || styleFont.get(pStyle) || defaultsFont;
      if (cs === '') faults.push(`${key}: Hindi run has no complex-script font`);
      else if (cs !== csFont) faults.push(`${key}: Hindi run uses ${cs}`);
    }
  }
  if (b.lang === 'hi' && hindiRuns === 0) faults.push(`${key}: Hindi paper has no Devanagari run`);

  // No empty run and no paragraph whose runs print nothing. A simple field's result is Word's to fill in, so the
  // blank placeholder run inside it is not an empty text run.
  const outsideFields = allXml.replace(/<w:fldSimple\b[^>]*>[\s\S]*?<\/w:fldSimple>/g, '');
  const emptyRuns = runsOf(outsideFields).filter((run) => !runHasContent(run));
  if (emptyRuns.length > 0) faults.push(`${key}: ${emptyRuns.length} empty run(s)`);
  // Table cells may hold a blank cell (an annexure row has no page target), so their paragraphs are not text lines.
  const withoutCells = documentXml.replace(/<w:tc>[\s\S]*?<\/w:tc>/g, '');
  const outside = [withoutCells, ...['word/header1.xml', 'word/header2.xml', 'word/footer1.xml', 'word/footer2.xml']
    .map((name) => parts.get(name) ?? '')].join('\n');
  for (const para of blocksOf(outside, 'w:p')) {
    const pPr = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(para)?.[0] ?? '';
    const inner = para.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, '').replace(/<\/?w:p[^>]*>/g, '');
    const prints = runsOf(inner).some(runHasContent)
      || /<w:(?:tab|br|cr|sym|drawing|pict|object)(?:\s[^>]*)?\/?>/.test(inner);
    if (!prints) {
      // A paragraph that only carries a section break, a rule border or a page break is structural, not blank text.
      if (/<w:sectPr>/.test(pPr) || /<w:pBdr>/.test(pPr) || /<w:pageBreakBefore\b/.test(pPr)) continue;
      faults.push(`${key}: empty paragraph with nothing to print`);
    }
  }
  return faults;
};
