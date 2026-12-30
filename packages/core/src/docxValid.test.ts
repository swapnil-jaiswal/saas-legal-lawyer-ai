// Every paper type, in English and Hindi, short and long: the Word file is packed, unzipped and its XML read back
// without Word. Every name, sentence, number and date here is invented for the test.
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from './doctypes';
import { buildCaseDocument } from './buildDocument';
import { paragraphLabels } from './paragraphLabels';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { languageSettingsFor } from './draftLanguage';
import { COURT_TEMPLATE_DATA } from './templateData';
import { buildDocxParts } from '../../../apps/web/src/export/docxXml';
import { writeDocx } from '../../../apps/web/src/export/docxPackage';
import { readZipEntry, writeZipStore } from '../../../apps/web/src/export/zip';
import type { CourtTemplateV1 } from './courtFormat';
import type { DocTypeDefinition } from './doctype';
import type { CaseDocument } from './document';
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter';
import type { PartValues } from './export';

const AT = '2099-01-01T00:00:00Z';
const DEMAND = ' You are hereby called upon to pay Rs. 50,000 within 15 days of receipt of this notice.';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const VALUES: PartValues = {
  advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', place: 'Lucknow',
  date: '2030-01-10', caseNumber: 'Writ Petition No. 7 of 2031', deponent: 'Mirel Tandakar',
};

interface Variant { readonly id: string; readonly lang: 'en' | 'hi'; readonly size: 'short' | 'long' }

const textFor = (lang: 'en' | 'hi', id: string, n: number): string => (lang === 'hi'
  ? `काल्पनिक वाक्य ${n}, अभिलेख ${id} के बारे में।`
  : `Invented sentence ${n} about the fictional record ${id}.`);

const completeMatter = (definition: DocTypeDefinition, lang: 'en' | 'hi', size: 'short' | 'long'): MatterBodyV1 => {
  const long = size === 'long';
  const count = long ? 6 : 1;
  const sections: MatterBodyV1['sections'] = {};
  for (const one of definition.sections) {
    const paragraphs: Paragraph[] = Array.from({ length: count }, (_, at) => {
      const id = `${one.key}-${at + 1}`;
      let text = textFor(lang, id, at + 1);
      if (definition.id === 'notice_ni_138' && one.key === 'notice_body' && at === 0) text += DEMAND;
      return { id, text, factIds: [], basis: 'records' };
    });
    const draft: SectionDraft = {
      sectionId: one.key as never, status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
    };
    sections[one.key as keyof MatterBodyV1['sections']] = draft;
  }
  const docAnswers: Record<string, string | boolean> = {};
  for (const question of definition.questions) {
    docAnswers[question.key] = question.kind === 'yes_no' ? true : (lang === 'hi' ? 'काल्पनिक उत्तर' : 'Invented answer');
  }
  if (definition.questions.some((question) => question.key === 'filed_under')) {
    docAnswers.filed_under = lang === 'hi' ? 'काल्पनिक प्रावधान' : 'Invented provision';
  }
  if (definition.causeTitleQuestions !== undefined) {
    docAnswers[definition.causeTitleQuestions.court] = lang === 'hi' ? 'काल्पनिक न्यायालय, फेबलपुर' : 'Invented Court, Fablepur';
    docAnswers[definition.causeTitleQuestions.suitNumber] = lang === 'hi' ? 'काल्पनिक वाद संख्या 7 सन् 2030' : 'Invented Suit No. 7 of 2030';
  }
  if (definition.id === 'notice_ni_138') docAnswers.cheque_amount = '50,000';
  const fieldValues: Record<string, string> = {};
  for (const field of (definition as DocTypeDefinition & { fields?: readonly { key: string; required: boolean }[] }).fields ?? []) {
    fieldValues[field.key] = lang === 'hi' ? 'काल्पनिक विवरण' : 'Invented particular';
  }
  const dateValues = Object.fromEntries(definition.dateFields.map((field) => [field.key, '2026-02-02']));
  const partyCount = long ? 4 : 2;
  const parties: MatterBodyV1['parties'] = Array.from({ length: partyCount }, (_, at) => ({
    id: `p-${at + 1}`,
    role: at === 0 || at === 2 ? 'petitioner' as const : 'respondent' as const,
    order: at + 1,
    name: lang === 'hi'
      ? (at % 2 === 0 ? `ज़ोरवन क्विलफ़ेदर ${at + 1}` : `मिरेल टंडकर ${at + 1}`)
      : (at % 2 === 0 ? `Zorvan Quillfeather ${at + 1}` : `Mirel Tandakar ${at + 1}`),
    address: lang === 'hi' ? `काल्पनिक पता ${at + 1}` : `Invented Address ${at + 1}`,
    aliases: [], description: lang === 'hi' ? 'काल्पनिक पक्षकार' : 'Invented party',
  }));
  const annexureCount = long ? 8 : 1;
  const annexures: MatterBodyV1['annexures'] = Array.from({ length: annexureCount }, (_, at) => ({
    id: `an-${at + 1}`,
    label: lang === 'hi' ? `अनुलग्नक ${at + 1}` : `Annexure No. ${at + 1}`,
    description: lang === 'hi' ? `काल्पनिक दस्तावेज़ ${at + 1}` : `Invented document ${at + 1}`,
    date: null, attached: true, scanned: false, impugned: at === 0,
  }));
  const chronologyCount = long ? 8 : 1;
  const chronology: MatterBodyV1['chronology'] = Array.from({ length: chronologyCount }, (_, at) => ({
    id: `c-${at + 1}`,
    date: '2030-01-10', dateText: '', factIds: [], quote: null, status: 'confirmed' as const,
    event: lang === 'hi' ? `काल्पनिक घटना ${at + 1}` : `Invented event ${at + 1}`,
    annexureId: annexures[0]?.id ?? null,
  }));
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id, paperLayout: 2,
    draftLanguage: lang, draftNumerals: lang === 'hi' ? 'devanagari' : 'latin',
    impugnedOrder: {
      text: lang === 'hi' ? 'काल्पनिक आदेश पाठ।' : 'Invented impugned order text.',
      date: '2026-01-01', authority: lang === 'hi' ? 'काल्पनिक प्राधिकारी' : 'Invented Authority', reference: 'INV-1',
    },
    bareFacts: lang === 'hi' ? 'काल्पनिक सार तथ्य।' : 'Invented bare facts.',
    reliefSought: lang === 'hi' ? 'काल्पनिक राहत।' : 'Invented relief.',
    stay: { sought: false, interimRelief: '' },
    parties,
    facts: Array.from({ length: long ? 5 : 2 }, (_, at) => ({
      id: `f-${at + 1}`, text: textFor(lang, `f-${at + 1}`, at + 1), source: 'bare_facts' as const,
      status: 'confirmed' as const, quote: null, createdAt: AT,
    })),
    chronology, annexures, interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [],
    confirmations: [],
    caseDetails: {
      court: lang === 'hi' ? 'काल्पनिक न्यायालय' : 'Invented Court',
      bench: lang === 'hi' ? 'काल्पनिक पीठ' : 'Invented Bench',
      caseNumber: 'INV-1',
      advocateName: lang === 'hi' ? 'काल्पनिक अधिवक्ता' : 'Invented Advocate',
      advocateEnrolment: 'ENR-1',
      counselFor: lang === 'hi' ? 'काल्पनिक पक्ष' : 'Invented side',
      deponent: lang === 'hi' ? 'ज़ोरवन क्विलफ़ेदर' : 'Zorvan Quillfeather',
      place: lang === 'hi' ? 'काल्पनिक नगर' : 'Invented Place',
      date: '2030-01-10',
    },
    docAnswers, fieldValues, dateValues,
  } as MatterBodyV1;
};

interface Built {
  readonly key: string;
  readonly definition: DocTypeDefinition;
  readonly variant: Variant;
  readonly doc: CaseDocument;
  readonly parts: ReadonlyMap<string, string>;
  readonly template: CourtTemplateV1;
}

const VARIANTS: Variant[] = [];
for (const definition of ALL_DEFINITIONS) {
  for (const lang of ['en', 'hi'] as const) {
    for (const size of ['short', 'long'] as const) {
      VARIANTS.push({ id: definition.id, lang, size });
    }
  }
}

const built: Built[] = [];

const buildOne = (definition: DocTypeDefinition, variant: Variant, t: CourtTemplateV1): Built => {
  const matter = completeMatter(definition, variant.lang, variant.size);
  const values: PartValues = variant.lang === 'hi'
    ? { ...VALUES, advocateName: 'काल्पनिक अधिवक्ता', place: 'काल्पनिक नगर', deponent: 'ज़ोरवन क्विलफ़ेदर' }
    : VALUES;
  let n = 0;
  const doc = buildCaseDocument({
    matter, document: definition.id, template: t, usedFallback: false, unconfirmed: [], paperSize: 'legal',
    title: variant.lang === 'hi' ? 'काल्पनिक आवेदन' : 'Invented application',
    labels: paragraphLabels(matter, definition.id, t.numbering), values, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  const parts = buildDocxParts(doc, t, languageSettingsFor(matter));
  return { key: `${definition.id} ${variant.lang} ${variant.size}`, definition, variant, doc, parts, template: t };
};

const attrsOf = (source: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const match of source.matchAll(/([\w:.-]+)="([^"]*)"/g)) {
    const key = match[1] as string;
    out[key] = (match[2] as string).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  }
  return out;
};
const tagsOf = (xml: string, name: string): string[] =>
  [...xml.matchAll(new RegExp(`<${name}(?:\\s[^<>]*)?/?>`, 'g'))].map((match) => match[0]);
const blocksOf = (xml: string, name: string): string[] =>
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

const runHasContent = (run: string): boolean => {
  if (/^<w:r(?:\s[^>]*)?\/>$/.test(run)) return false;
  const inner = run.replace(/^<w:r(?:\s[^>]*)?>/, '').replace(/<\/w:r>$/, '').replace(/<w:rPr>[\s\S]*?<\/w:rPr>/g, '');
  for (const match of inner.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) {
    if (/\S/.test(match[1] ?? '')) return true;
  }
  return /<w:(?:tab|br|cr|sym|drawing|pict|object|fldChar|instrText)(?:\s[^>]*)?\/?>/.test(inner);
};
const runsOf = (xml: string): string[] =>
  [...xml.matchAll(/<w:r(?:\s[^>]*)?\/>|<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g)].map((match) => match[0]);

const validate = (b: Built): string[] => {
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

  // Page size is F.S. 8.5 by 14 inches and the shipped margins.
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
    if (want['w:top'] !== 2160 || want['w:bottom'] !== 1440 || want['w:left'] !== 2520
      || want['w:right'] !== 720 || want['w:header'] !== 720 || want['w:footer'] !== 720) {
      faults.push(`${key}: shipped margins differ from 1.5, 1, 1.75 and 0.5 inches`);
    }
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

  // Hindi runs resolve to the complex-script font; every font named has one.
  const styles = parts.get('word/styles.xml') ?? '';
  const csFont = 'Mangal';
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
  if (b.variant.lang === 'hi' && hindiRuns === 0) faults.push(`${key}: Hindi paper has no Devanagari run`);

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

describe('the Word file of every paper type', () => {
  beforeAll(() => {
    const t = template();
    for (const definition of ALL_DEFINITIONS) {
      for (const variant of VARIANTS.filter((one) => one.id === definition.id)) {
        built.push(buildOne(definition, variant, t));
      }
    }
  }, 30000);

  it('builds a file for every type in English and Hindi, short and long', () => {
    const ids = ALL_DEFINITIONS.map((definition) => definition.id);
    expect(ALL_DEFINITIONS.length).toBeGreaterThan(20);
    expect(new Set(ids).size, 'definition ids are unique').toBe(ids.length);
    expect(built.length).toBe(ids.length * 4);
    expect(built.map((one) => one.key)).toEqual(VARIANTS.map((one) => `${one.id} ${one.lang} ${one.size}`));
    for (const one of built) {
      expect(one.parts.keys().next().value, one.key).toBe('[Content_Types].xml');
      expect(one.doc.sections.length, one.key).toBeGreaterThan(0);
      expect(one.doc.sections.some((section) => section.blocks.some((block) => block.kind !== 'pageBreak')), one.key)
        .toBe(true);
      expect(one.doc.warnings.some((warning) => warning.code === 'template_fallback'), one.key).toBe(false);
    }
  }, 30000);

  it('packs and unzips every part back byte for byte', async () => {
    for (const one of built) {
      const bytes = writeDocx(one.parts, { zip: writeZipStore });
      expect(Array.from(bytes.slice(0, 4)), one.key).toEqual([0x50, 0x4b, 0x03, 0x04]);
      for (const [name, xml] of one.parts) {
        const read = await readZipEntry(bytes, name, async () => { throw new Error('unexpected inflate'); });
        expect(read, `${one.key} ${name}`).not.toBeNull();
        expect(new TextDecoder().decode(read as Uint8Array), `${one.key} ${name}`).toBe(xml);
      }
    }
  }, 30000);

  it('has well-formed parts, resolved relationships, good bookmarks, fields, tables, fonts, page and margins', () => {
    const faults = built.flatMap(validate);
    expect(faults).toEqual([]);
  }, 30000);

  it('flags runs and paragraphs that print nothing', () => {
    expect(runHasContent('<w:r><w:t></w:t></w:r>')).toBe(false);
    expect(runHasContent('<w:r><w:t xml:space="preserve">   </w:t></w:r>')).toBe(false);
    expect(runHasContent('<w:r><w:t> </w:t><w:t>printed</w:t></w:r>')).toBe(true);
    expect(runHasContent('<w:r><w:tab/></w:r>')).toBe(true);
    const b = built[0] as Built;
    const doc = b.parts.get('word/document.xml') ?? '';
    const empty = {
      ...b,
      parts: new Map(b.parts).set('word/document.xml',
        doc.replace('</w:body>', '<w:p><w:r><w:t></w:t></w:r></w:p></w:body>')),
    };
    expect(validate(empty)).toContain(`${b.key}: empty paragraph with nothing to print`);
    expect(validate(empty)).toContain(`${b.key}: 1 empty run(s)`);
    const onlyBookmark = {
      ...b,
      doc: { ...b.doc, bookmarks: [...b.doc.bookmarks, 'BmOnly'] },
      parts: new Map(b.parts).set('word/document.xml', doc.replace('</w:body>',
        '<w:p><w:bookmarkStart w:id="77" w:name="BmOnly"/><w:bookmarkEnd w:id="77"/></w:p></w:body>')),
    };
    expect(validate(onlyBookmark)).toContain(`${b.key}: empty paragraph with nothing to print`);
  });

  it('flags field result errors and reads complex fields', () => {
    const b = built.find((one) => one.template.pageNumbers.show) as Built;
    const doc = b.parts.get('word/document.xml') ?? '';
    const simple = {
      ...b,
      parts: new Map(b.parts).set('word/document.xml', doc.replace('</w:body>',
        '<w:p><w:fldSimple w:instr=" PAGEREF Missing \\h "><w:r><w:t>Error! Bookmark not defined.</w:t></w:r></w:fldSimple></w:p></w:body>')),
    };
    expect(validate(simple)).toContain(`${b.key}: field result carries error text`);
    const complex = '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
      + '<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>'
      + '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r>'
      + '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
    const withoutSimplePage = doc.replace(/<w:fldSimple w:instr=" PAGE ">[\s\S]*?<\/w:fldSimple>/g, '');
    const goodComplex = {
      ...b,
      parts: new Map(b.parts).set('word/document.xml', withoutSimplePage.replace('</w:body>', `${complex}</w:body>`)),
    };
    expect(validate(goodComplex).filter((fault) => fault.includes('PAGE field'))).toEqual([]);
    const openComplex = complex.replace('<w:r><w:fldChar w:fldCharType="end"/></w:r>', '');
    const badComplex = {
      ...b,
      parts: new Map(b.parts).set('word/document.xml', withoutSimplePage.replace('</w:body>', `${openComplex}</w:body>`)),
    };
    expect(validate(badComplex).some((fault) => fault.includes('complex field'))).toBe(true);
    const errorComplex = complex.replace('<w:t>1</w:t>', '<w:t>Error! Bookmark not defined.</w:t>');
    const badResult = {
      ...b,
      parts: new Map(b.parts).set('word/document.xml', withoutSimplePage.replace('</w:body>', `${errorComplex}</w:body>`)),
    };
    expect(validate(badResult)).toContain(`${b.key}: field result carries error text`);
  });

  it('checks table widths by type and allows a table narrower than the text width', () => {
    const b = built[0] as Built;
    const doc = b.parts.get('word/document.xml') ?? '';
    const withTable = (pr: string) => ({
      ...b,
      parts: new Map(b.parts).set('word/document.xml', doc.replace('</w:body>',
        `<w:tbl><w:tblPr>${pr}</w:tblPr><w:tblGrid><w:gridCol w:w="7200"/></w:tblGrid>`
        + '<w:tr><w:tc><w:p><w:r><w:t>Invented cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body>')),
    });
    expect(validate(withTable('<w:tblW w:w="9000" w:type="dxa"/>')).filter((fault) => fault.includes('table'))).toEqual([]);
    expect(validate(withTable('<w:tblW w:w="5001" w:type="pct"/>'))
      .some((fault) => fault.includes('table width'))).toBe(true);
    expect(validate(withTable('<w:tblW w:w="9500" w:type="dxa"/>'))
      .some((fault) => fault.includes('table width'))).toBe(true);
  });

  it('checks numbering definitions and their abstract numbering', () => {
    const b = built[0] as Built;
    const doc = b.parts.get('word/document.xml') ?? '';
    const numbered = doc.replace('</w:body>',
      '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>'
      + '<w:r><w:t>Invented numbered line</w:t></w:r></w:p></w:body>');
    const numbering = (abstractVal: string, withAbstract: boolean) =>
      '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + (withAbstract ? '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>' : '')
      + `<w:num w:numId="1"><w:abstractNumId w:val="${abstractVal}"/></w:num></w:numbering>`;
    const make = (numXml: string | null) => {
      const parts = new Map(b.parts);
      parts.set('word/document.xml', numbered);
      if (numXml !== null) parts.set('word/numbering.xml', numXml);
      return { ...b, parts };
    };
    expect(validate(make(numbering('0', true))).filter((fault) => fault.includes('number'))).toEqual([]);
    expect(validate(make(numbering('9', true))).some((fault) => fault.includes('abstract'))).toBe(true);
    expect(validate(make(null)).some((fault) => fault.includes('numbering definition'))).toBe(true);
  });

  it('resolves absolute targets from the package root and skips external relationships', () => {
    expect(resolveTarget('word/', '/word/styles.xml')).toBe('word/styles.xml');
    expect(resolveTarget('word/', '../docProps/app.xml')).toBe('docProps/app.xml');
    const b = built[0] as Built;
    const rels = b.parts.get('word/_rels/document.xml.rels') ?? '';
    const withRels = (...added: string[]) => ({
      ...b,
      parts: new Map(b.parts).set('word/_rels/document.xml.rels',
        rels.replace('</Relationships>', `${added.join('')}</Relationships>`)),
    });
    const external = withRels('<Relationship Id="rIdLink1" Type="http://schemas.openxmlformats.org/'
      + 'officeDocument/2006/relationships/hyperlink" Target="https://example.invalid" TargetMode="External"/>');
    expect(validate(external).filter((fault) => fault.includes('target https://example.invalid'))).toEqual([]);
    const absolute = withRels('<Relationship Id="rIdAbs1" Type="http://schemas.openxmlformats.org/'
      + 'officeDocument/2006/relationships/styles" Target="/word/styles.xml"/>');
    expect(validate(absolute).filter((fault) => fault.includes('target /word/styles.xml'))).toEqual([]);
  });

  it('checks bookmark order without relying on attribute order and reads header bookmarks', () => {
    const b = built[0] as Built;
    const doc = b.parts.get('word/document.xml') ?? '';
    const reversedDoc = doc.replace('</w:body>',
      '<w:p><w:r><w:t>Invented line</w:t></w:r><w:bookmarkEnd w:id="88"/>'
      + '<w:bookmarkStart w:name="BmOrder" w:id="88"/></w:p></w:body>');
    const reversed = {
      ...b,
      doc: { ...b.doc, bookmarks: [...b.doc.bookmarks, 'BmOrder'] },
      parts: new Map(b.parts).set('word/document.xml', reversedDoc),
    };
    expect(validate(reversed)).toContain(`${b.key}: bookmark 88 ends before it starts`);
    const header = '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + '<w:p><w:r><w:t>Invented header</w:t></w:r><w:bookmarkStart w:id="89" w:name="BmHeader"/>'
      + '<w:bookmarkEnd w:id="89"/></w:p></w:hdr>';
    const withHeaderBookmark = {
      ...b,
      parts: new Map(b.parts).set('word/header1.xml', header),
    };
    expect(validate(withHeaderBookmark)).toContain(`${b.key}: placed bookmark BmHeader not in model`);
  });

  it('inherits the complex-script font when a run names only Latin fonts', () => {
    const b = built[0] as Built;
    const doc = b.parts.get('word/document.xml') ?? '';
    const latinOnly = {
      ...b,
      parts: new Map(b.parts).set('word/document.xml', doc.replace('</w:body>',
        '<w:p><w:pPr><w:pStyle w:val="Body"/></w:pPr><w:r><w:rPr>'
        + '<w:rFonts w:ascii="Invented" w:hAnsi="Invented"/></w:rPr>'
        + '<w:t>काल्पनिक पंक्ति</w:t></w:r></w:p></w:body>')),
    };
    expect(validate(latinOnly).filter((fault) => fault.includes('Hindi run'))).toEqual([]);
  });

  it('rejects malformed XML attributes and multiple roots', () => {
    const faultsFor = (xml: string): string[] => {
      const out: string[] = [];
      wellFormed(xml, 'probe', out);
      return out;
    };
    expect(faultsFor('<w:p w:x="<"/>').length).toBeGreaterThan(0);
    expect(faultsFor('<w:p w:a="1" w:a="2"/>').some((fault) => fault.includes('duplicate'))).toBe(true);
    expect(faultsFor('<w:a/><w:b/>').some((fault) => fault.includes('root'))).toBe(true);
    expect(faultsFor('<w:a><w:b w:x="1"/></w:a>')).toEqual([]);
  });
});
