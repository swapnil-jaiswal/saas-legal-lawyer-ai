// Structural and numeric validation of the court-format template data, plus the small readers the rest of stage 4
// uses. Pure: no I/O, no clock, no DOM. Every court-format value is read from CourtTemplateV1; none is written here.
import { COURT_TEMPLATE_KIND, COURT_TEMPLATE_VERSION, PAGE_GROUP_KEYS, TEMPLATE_PLACEHOLDERS } from './courtFormat';
import type {
  BlockAlign, CourtTemplateV1, EmphasisUse, IndexColumnKey, PageNumberPlace, ProvenanceEntry, TemplateCatalogue,
  TemplateLoadResult, TemplateOrigin, TemplatePlaceholder,
} from './courtFormat';
import type { SectionId } from './matter';
import type { PaperSize } from './types';
import { PAPER_OPTIONS } from './paper';
import type {
  FillPlaceholdersFn, LoadCatalogueFn, PaperSpecFn, ParseCourtTemplateFn, ResolveTemplateFn, UnconfirmedPathsFn,
} from './signatures45';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

// Ranges from signatures45.ts, not from the data.
const PAGE_MIN_MM = 100;
const PAGE_MAX_MM = 500;
const MARGIN_MIN_MM = 0;
const MARGIN_MAX_MM = 80;
const FONT_MIN_PT = 8;
const FONT_MAX_PT = 24;
const SPACING_MIN = 1;
const SPACING_MAX = 3;
const WIDTH_TOTAL = 100;
const WIDTH_TOLERANCE = 0.5;

const MARGIN_KEYS = ['topMm', 'bottomMm', 'leftMm', 'rightMm', 'headerMm', 'footerMm'] as const;
const BLOCK_ALIGNS: readonly BlockAlign[] = ['left', 'center', 'right', 'justify'];
const PAGE_NUMBER_PLACES: readonly PageNumberPlace[] = ['header_left', 'header_center', 'header_right',
  'footer_left', 'footer_center', 'footer_right'];
const INDEX_COLUMN_KEYS: readonly IndexColumnKey[] = ['serial', 'description', 'date', 'annexure', 'page'];
const EMPHASIS_USES: readonly EmphasisUse[] = ['annexure_marking', 'index', 'extract', 'court_reference',
  'statutory_provision', 'heading'];
const ORIGINS: readonly TemplateOrigin[] = ['court_rules', 'court_direction', 'e_filing_instructions', 'lawyer',
  'plan', 'reported', 'provisional'];
const SECTION_IDS: readonly SectionId[] = ['cause_title', 'synopsis', 'list_of_dates', 'facts', 'grounds', 'prayer',
  'affidavit', 'verification', 'stay_application', 'stay_affidavit'];
const PART_KEYS = ['memoOfParties', 'earlierProceedings', 'alternativeRemedy', 'advocateBlock', 'verification',
  'stayTitle'] as const;
// Blocks a template written before them does not carry: checked when present, never required.
const OPTIONAL_PART_KEYS = ['affidavitOpening', 'deponentSignature', 'prayerLead', 'noEarlierPetition'] as const;
// Identity and bookkeeping fields, not court-format values: they never count as leaves to confirm.
const NON_FORMAT_FIELDS = new Set(['kind', 'version', 'id', 'name', 'revision', 'provenance']);

const at = (base: string, key: string | number): string => `${base}.${String(key)}`;
const fault = (path: string, why: string): string => `invalid template: ${path} (${why})`;

function numWithin(out: string[], path: string, v: unknown, min: number, max: number): void {
  if (!isNum(v)) out.push(fault(path, 'not a number'));
  else if (v < min || v > max) out.push(fault(path, 'out of range'));
}

function strField(out: string[], path: string, v: unknown): void {
  if (!isStr(v)) out.push(fault(path, 'not a string'));
}

function boolField(out: string[], path: string, v: unknown): void {
  if (!isBool(v)) out.push(fault(path, 'not a boolean'));
}

function oneOf<T extends string>(out: string[], path: string, v: unknown, allowed: readonly T[]): void {
  if (!isStr(v) || !allowed.includes(v as T)) out.push(fault(path, 'unexpected value'));
}

function blockAlign(out: string[], path: string, v: unknown): void {
  oneOf(out, path, v, BLOCK_ALIGNS);
}

/** Every `{{placeholder}}` in a piece of template text must be one of TEMPLATE_PLACEHOLDERS. */
function placeholderText(out: string[], path: string, v: unknown): void {
  if (!isStr(v)) { out.push(fault(path, 'not a string')); return; }
  const unknown = [...v.matchAll(/\{\{[^{}]*\}\}/g)].map((m) => m[0])
    .map((token) => token.replace(/^\{\{\s*/, '{{').replace(/\s*\}\}$/, '}}'))
    .some((token) => !TEMPLATE_PLACEHOLDERS.includes(token as TemplatePlaceholder));
  if (unknown) out.push(fault(path, 'unknown placeholder'));
}

function lineList(out: string[], path: string, v: unknown): void {
  if (!Array.isArray(v)) { out.push(fault(path, 'not a list of lines')); return; }
  v.forEach((line, i) => placeholderText(out, at(path, i), line));
}

function blockSpec(out: string[], path: string, v: unknown): void {
  if (!isObj(v)) { out.push(fault(path, 'not a block')); return; }
  if (v.heading !== null && !isStr(v.heading)) out.push(fault(at(path, 'heading'), 'not a string'));
  lineList(out, at(path, 'lines'), v.lines);
  blockAlign(out, at(path, 'align'), v.align);
}

function tableColumns(out: string[], path: string, v: unknown): void {
  if (!Array.isArray(v) || v.length === 0) { out.push(fault(path, 'not a list of columns')); return; }
  let total = 0;
  let widthsOk = true;
  v.forEach((col, i) => {
    const p = at(path, i);
    if (!isObj(col)) { out.push(fault(p, 'not a column')); widthsOk = false; return; }
    oneOf<IndexColumnKey>(out, at(p, 'key'), col.key, INDEX_COLUMN_KEYS);
    strField(out, at(p, 'label'), col.label);
    blockAlign(out, at(p, 'align'), col.align);
    if (!isNum(col.widthPct)) out.push(fault(at(p, 'widthPct'), 'not a number'));
    else if (col.widthPct <= 0) { out.push(fault(at(p, 'widthPct'), 'out of range')); widthsOk = false; }
    else total += col.widthPct;
  });
  if (widthsOk && Math.abs(total - WIDTH_TOTAL) > WIDTH_TOLERANCE) out.push(fault(path, 'widths do not sum to 100'));
}

function checkPaper(out: string[], paper: unknown): void {
  const seen: string[] = [];
  if (!isObj(paper)) { out.push(fault('paper', 'missing or not an object')); return; }
  const options = paper.options;
  if (!Array.isArray(options) || options.length === 0) out.push(fault('paper.options', 'not a list of paper sizes'));
  else {
    options.forEach((option, i) => {
      const p = at('paper.options', i);
      if (!isObj(option)) { out.push(fault(p, 'not a paper size')); return; }
      const known = PAPER_OPTIONS.some((o) => o.value === option.size);
      if (!known) out.push(fault(at(p, 'size'), 'unknown paper size'));
      else if (seen.includes(option.size as string)) out.push(fault(at(p, 'size'), 'repeated paper size'));
      else seen.push(option.size as string);
      numWithin(out, at(p, 'widthMm'), option.widthMm, PAGE_MIN_MM, PAGE_MAX_MM);
      numWithin(out, at(p, 'heightMm'), option.heightMm, PAGE_MIN_MM, PAGE_MAX_MM);
    });
    if (seen.length !== PAPER_OPTIONS.length || !PAPER_OPTIONS.every((o) => seen.includes(o.value))) {
      out.push(fault('paper.options', 'a paper size is missing'));
    }
  }
  const wanted = paper.defaultSize;
  if (!PAPER_OPTIONS.some((o) => o.value === wanted)) out.push(fault('paper.defaultSize', 'unknown paper size'));
  else if (seen.length > 0 && !seen.includes(wanted as string)) out.push(fault('paper.defaultSize', 'not offered'));
}

function checkMargins(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('margins', 'missing or not an object')); return; }
  for (const key of MARGIN_KEYS) numWithin(out, at('margins', key), v[key], MARGIN_MIN_MM, MARGIN_MAX_MM);
}

function checkBody(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('body', 'missing or not an object')); return; }
  strField(out, at('body', 'fontFamily'), v.fontFamily);
  numWithin(out, at('body', 'fontSizePt'), v.fontSizePt, FONT_MIN_PT, FONT_MAX_PT);
  numWithin(out, at('body', 'lineSpacingMultiple'), v.lineSpacingMultiple, SPACING_MIN, SPACING_MAX);
  if (!isNum(v.spaceAfterPt) || v.spaceAfterPt < 0) out.push(fault(at('body', 'spaceAfterPt'), 'not a distance'));
  if (!isNum(v.firstLineIndentMm) || v.firstLineIndentMm < 0) {
    out.push(fault(at('body', 'firstLineIndentMm'), 'not a distance'));
  }
  oneOf(out, at('body', 'alignment'), v.alignment, ['justify', 'left'] as const);
}

function checkHeadings(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('headings', 'missing or not an object')); return; }
  numWithin(out, at('headings', 'fontSizePt'), v.fontSizePt, FONT_MIN_PT, FONT_MAX_PT);
  blockAlign(out, at('headings', 'align'), v.align);
}

function memberList(out: string[], path: string, v: unknown, allowed: readonly string[]): void {
  if (!Array.isArray(v)) { out.push(fault(path, 'not a list')); return; }
  v.forEach((item, i) => oneOf(out, at(path, i), item, allowed));
}

function checkEmphasis(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('emphasis', 'missing or not an object')); return; }
  memberList(out, at('emphasis', 'bold'), v.bold, EMPHASIS_USES);
  memberList(out, at('emphasis', 'italic'), v.italic, EMPHASIS_USES);
  memberList(out, at('emphasis', 'neverItalic'), v.neverItalic, SECTION_IDS);
}

function checkBand(out: string[], path: string, v: unknown): void {
  if (v === null) return;
  if (!isObj(v)) { out.push(fault(path, 'not a band or null')); return; }
  lineList(out, at(path, 'lines'), v.lines);
  blockAlign(out, at(path, 'align'), v.align);
}

function checkPageNumbers(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('pageNumbers', 'missing or not an object')); return; }
  boolField(out, at('pageNumbers', 'show'), v.show);
  oneOf<PageNumberPlace>(out, at('pageNumbers', 'place'), v.place, PAGE_NUMBER_PLACES);
  if (!isNum(v.startAt) || !Number.isInteger(v.startAt) || v.startAt < 1) {
    out.push(fault(at('pageNumbers', 'startAt'), 'not a page number'));
  }
  boolField(out, at('pageNumbers', 'numberIndexPages'), v.numberIndexPages);
}

function checkNumbering(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('numbering', 'missing or not an object')); return; }
  for (const [key, rule] of Object.entries(v)) {
    const p = at('numbering', key);
    if (!SECTION_IDS.includes(key as SectionId)) { out.push(fault(p, 'not a section')); continue; }
    if (!isObj(rule)) { out.push(fault(p, 'not a numbering rule')); continue; }
    strField(out, at(p, 'group'), rule.group);
    strField(out, at(p, 'style'), rule.style);
    strField(out, at(p, 'prefix'), rule.prefix);
    strField(out, at(p, 'suffix'), rule.suffix);
    if (rule.lastUnnumbered !== undefined) boolField(out, at(p, 'lastUnnumbered'), rule.lastUnnumbered);
  }
}

function checkSectionTitles(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('sectionTitles', 'missing or not an object')); return; }
  for (const [key, title] of Object.entries(v)) {
    const p = at('sectionTitles', key);
    if (!SECTION_IDS.includes(key as SectionId)) out.push(fault(p, 'not a section'));
    else strField(out, p, title);
  }
}

function checkCauseTitle(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('causeTitle', 'missing or not an object')); return; }
  lineList(out, at('causeTitle', 'courtLines'), v.courtLines);
  placeholderText(out, at('causeTitle', 'caseNumberLine'), v.caseNumberLine);
  for (const key of ['versus', 'petitionerLabel', 'respondentLabel', 'proformaLabel']) {
    strField(out, at('causeTitle', key), v[key]);
  }
  blockAlign(out, at('causeTitle', 'align'), v.align);
  if (v.partyLayout === undefined) return;
  const p = at('causeTitle', 'partyLayout');
  const layout = v.partyLayout;
  if (!isObj(layout)) { out.push(fault(p, 'not a party layout')); return; }
  if (!isStr(layout.number)) out.push(fault(at(p, 'number'), 'not a string'));
  else if (!layout.number.includes('{n}')) out.push(fault(at(p, 'number'), 'no number slot'));
  for (const key of ['petitionerSide', 'respondentSide', 'proformaSide']) strField(out, at(p, key), layout[key]);
  blockAlign(out, at(p, 'partyAlign'), layout.partyAlign);
  blockAlign(out, at(p, 'sideAlign'), layout.sideAlign);
}

function checkLayout(out: string[], v: unknown): void {
  if (v === undefined) return;
  if (!isObj(v)) { out.push(fault('layout', 'not an object')); return; }
  const groups = v.pageGroups;
  if (!Array.isArray(groups)) { out.push(fault(at('layout', 'pageGroups'), 'not a list of groups')); return; }
  const seen = new Set<string>();
  groups.forEach((group, i) => {
    const p = at(at('layout', 'pageGroups'), i);
    if (!Array.isArray(group) || group.length === 0) { out.push(fault(p, 'not a list of parts')); return; }
    group.forEach((key, j) => {
      oneOf(out, at(p, j), key, PAGE_GROUP_KEYS);
      if (isStr(key) && seen.has(key)) out.push(fault(at(p, j), 'repeated part'));
      if (isStr(key)) seen.add(key);
    });
  });
}

function checkParts(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('parts', 'missing or not an object')); return; }
  for (const key of PART_KEYS) blockSpec(out, at('parts', key), v[key]);
  for (const key of OPTIONAL_PART_KEYS) if (v[key] !== undefined) blockSpec(out, at('parts', key), v[key]);
}

function checkComponents(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('components', 'missing or not an object')); return; }
  for (const key of ['index', 'memoOfParties', 'listOfDates']) boolField(out, at('components', key), v[key]);
}

function checkAnnexures(out: string[], v: unknown): void {
  if (!isObj(v)) { out.push(fault('annexures', 'missing or not an object')); return; }
  if (!isStr(v.labelPattern)) out.push(fault(at('annexures', 'labelPattern'), 'not a string'));
  else if (!v.labelPattern.includes('{n}')) out.push(fault(at('annexures', 'labelPattern'), 'no number slot'));
  strField(out, at('annexures', 'style'), v.style);
  oneOf(out, at('annexures', 'placement'), v.placement, ['top_right', 'top_center'] as const);
  boolField(out, at('annexures', 'separatePage'), v.separatePage);
}

function checkProvenanceEntry(out: string[], path: string, v: unknown): void {
  if (!isObj(v)) { out.push(fault(path, 'not a provenance entry')); return; }
  oneOf<TemplateOrigin>(out, at(path, 'origin'), v.origin, ORIGINS);
  if (v.source !== null && !isStr(v.source)) out.push(fault(at(path, 'source'), 'not a string'));
  if (v.checkedOn !== null && !isStr(v.checkedOn)) out.push(fault(at(path, 'checkedOn'), 'not a date'));
  boolField(out, at(path, 'confirmed'), v.confirmed);
  if (v.note !== null && !isStr(v.note)) out.push(fault(at(path, 'note'), 'not a string'));
}

function walkLeaves(value: unknown, path: string, out: string[]): void {
  if (Array.isArray(value)) {
    if (value.length === 0) { out.push(path); return; }
    value.forEach((item, i) => walkLeaves(item, at(path, i), out));
    return;
  }
  if (isObj(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) { out.push(path); return; }
    for (const key of keys) walkLeaves(value[key], at(path, key), out);
    return;
  }
  out.push(path);
}

/** Every leaf path that carries a court-format value. Identity fields and provenance are not court format. */
function formatLeaves(t: CourtTemplateV1): string[] {
  const out: string[] = [];
  const source = t as unknown as Obj;
  for (const key of Object.keys(source)) {
    if (NON_FORMAT_FIELDS.has(key)) continue;
    walkLeaves(source[key], key, out);
  }
  return out;
}

/** True when a provenance key names a real leaf or a real group of leaves. */
function namesRealPath(leaves: readonly string[], key: string): boolean {
  return leaves.includes(key) || leaves.some((leaf) => leaf.startsWith(`${key}.`));
}

function checkProvenance(out: string[], v: unknown, leaves: readonly string[]): void {
  if (!isObj(v)) { out.push(fault('provenance', 'missing or not an object')); return; }
  for (const [key, entry] of Object.entries(v)) {
    const p = at('provenance', key);
    checkProvenanceEntry(out, p, entry);
    if (!namesRealPath(leaves, key)) out.push(fault(p, 'names no real path'));
  }
}

function check(raw: unknown): string[] {
  const out: string[] = [];
  if (!isObj(raw)) return [fault('root', 'not an object')];
  if (raw.kind !== COURT_TEMPLATE_KIND) out.push(fault('kind', 'unexpected value'));
  if (raw.version !== COURT_TEMPLATE_VERSION) out.push(fault('version', 'unexpected value'));
  strField(out, 'id', raw.id);
  strField(out, 'name', raw.name);
  if (!isNum(raw.revision) || !Number.isInteger(raw.revision)) out.push(fault('revision', 'not a number'));
  checkPaper(out, raw.paper);
  checkMargins(out, raw.margins);
  checkBody(out, raw.body);
  checkHeadings(out, raw.headings);
  checkEmphasis(out, raw.emphasis);
  checkBand(out, 'header', raw.header);
  checkBand(out, 'footer', raw.footer);
  checkPageNumbers(out, raw.pageNumbers);
  if (!isObj(raw.index)) out.push(fault('index', 'missing or not an object'));
  else {
    strField(out, at('index', 'title'), raw.index.title);
    tableColumns(out, at('index', 'columns'), raw.index.columns);
    oneOf(out, at('index', 'pageSource'), raw.index.pageSource, ['field', 'blank'] as const);
  }
  if (!isObj(raw.listOfDates)) out.push(fault('listOfDates', 'missing or not an object'));
  else {
    strField(out, at('listOfDates', 'title'), raw.listOfDates.title);
    tableColumns(out, at('listOfDates', 'columns'), raw.listOfDates.columns);
  }
  checkAnnexures(out, raw.annexures);
  checkNumbering(out, raw.numbering);
  checkSectionTitles(out, raw.sectionTitles);
  checkCauseTitle(out, raw.causeTitle);
  checkParts(out, raw.parts);
  checkComponents(out, raw.components);
  checkLayout(out, raw.layout);
  checkProvenance(out, raw.provenance, formatLeaves(raw as unknown as CourtTemplateV1));
  return out;
}

export const parseCourtTemplate: ParseCourtTemplateFn = (raw: unknown): TemplateLoadResult => {
  const found = check(raw);
  if (found.length > 0) return { ok: false, errors: found };
  return { ok: true, template: structuredClone(raw) as CourtTemplateV1 };
};

export const loadCatalogue: LoadCatalogueFn = (raws: readonly unknown[]): TemplateCatalogue => {
  const templates: CourtTemplateV1[] = [];
  const rejected: { index: number; errors: string[] }[] = [];
  raws.forEach((raw, index) => {
    const result = parseCourtTemplate(raw);
    if (result.ok) templates.push(result.template);
    else rejected.push({ index, errors: result.errors });
  });
  return { templates, rejected };
};

/** The provenance entry that covers a leaf: the most specific key wins, and no key means not confirmed. */
function covering(prov: Readonly<Record<string, ProvenanceEntry>>, path: string): ProvenanceEntry | null {
  let key = path;
  for (;;) {
    const entry = prov[key];
    if (entry !== undefined) return entry;
    const cut = key.lastIndexOf('.');
    if (cut < 0) return null;
    key = key.slice(0, cut);
  }
}

export const unconfirmedPaths: UnconfirmedPathsFn = (t: CourtTemplateV1): string[] => {
  const prov = t.provenance;
  return formatLeaves(t).filter((path) => {
    const entry = covering(prov, path);
    return entry === null || !entry.confirmed;
  }).sort();
};

export const resolveTemplate: ResolveTemplateFn = (id, catalogue, defaultId) => {
  if (id === undefined) {
    // No id is set: the matter has not chosen, so the default is the answer and not a fallback from a missing one.
    const chosen = catalogue.templates.find((t) => t.id === defaultId);
    return chosen === undefined ? null : { template: chosen, usedFallback: false };
  }
  const named = catalogue.templates.find((t) => t.id === id);
  if (named !== undefined) return { template: named, usedFallback: false };
  const fallback = catalogue.templates.find((t) => t.id === defaultId);
  if (fallback === undefined) return null;
  return { template: fallback, usedFallback: true };
};

export const paperSpec: PaperSpecFn = (t: CourtTemplateV1, size: PaperSize) => {
  const option = t.paper.options.find((o) => o.size === size);
  if (option === undefined) throw new Error(`unknown paper: ${size}`);
  return { widthMm: option.widthMm, heightMm: option.heightMm };
};

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

export const fillPlaceholders: FillPlaceholdersFn = (line, values) => {
  const missing: string[] = [];
  const text = line.replace(PLACEHOLDER, (token: string, name: string) => {
    const value = values[name];
    if (typeof value === 'string') return value;   // one pass only: a filled value is never expanded again
    if (!missing.includes(token)) missing.push(token);
    return token;
  });
  return { text, missing };
};
