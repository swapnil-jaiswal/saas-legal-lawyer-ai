// One table over every paper type: English and Hindi, with and without an advocate, all answers filled and half
// the optional answers left empty. Each case is built by the app's own builder and its packed Word XML is read back.
// Every name, sentence, number and date here is invented for the test.
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from './doctypes';
import { buildCaseDocument, printsCauseTitle } from './buildDocument';
import { paragraphLabels } from './paragraphLabels';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { HINDI_SETTINGS_DATA, languageSettingsFor, parseLanguageSettings } from './draftLanguage';
import { COURT_TEMPLATE_DATA } from './templateData';
import { hindiPartyLabel, hindiSideLabel } from './hindiPrint';
import { hindiFixedLine } from './hindiFixedLines';
import { causeTitleContextFor } from './causeTitleContext';
import { isNewPaperLayout } from './paperLayout';
import { buildDocxParts } from '../../../apps/web/src/export/docxXml';
import { validate, attrsOf } from '../test-support/docxXmlCheck';
import type { CourtTemplateV1 } from './courtFormat';
import type { DocTypeDefinition } from './doctype';
import type { CaseDocument, DocBlock, DocParagraph } from './document';
import type { MatterBodyV1, Party, SectionDraft } from './matter';
import type { PartValues } from './export';

const AT = '2099-01-01T00:00:00Z';

type Lang = 'en' | 'hi';
type AdvocateMode = 'with_advocate' | 'without_advocate';
type AnswerMode = 'all_answers' | 'half_optional_empty';

interface Row { id: string; template: number; lang: Lang; advocate: AdvocateMode; answers: AnswerMode }

const textFor = (lang: Lang, n: number): string =>
  (lang === 'hi' ? `काल्पनिक वाक्य ${n}, अभिलेख के बारे में।` : `Invented sentence ${n} about the fictional record.`);

const partyName = (lang: Lang, n: number): string =>
  (lang === 'hi' ? `काल्पनिक पक्षकार ${n}` : `Invented Party ${n}`);

const buildMatter = (definition: DocTypeDefinition, row: Row, legacy = false): MatterBodyV1 => {
  const { lang, advocate, answers } = row;
  const withAdvocate = advocate === 'with_advocate';
  const sections: MatterBodyV1['sections'] = {};
  for (const one of definition.sections) {
    const paragraphs = [
      { id: `${one.key}-1`, text: textFor(lang, 1), factIds: [], basis: 'records' as const },
    ];
    const draft: SectionDraft = {
      sectionId: one.key as never, status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
    };
    sections[one.key as keyof MatterBodyV1['sections']] = draft;
  }
  const docAnswers: Record<string, string | boolean> = {};
  let optionalSeen = 0;
  for (const question of definition.questions) {
    const isOptional = question.required !== true;
    if (isOptional) {
      optionalSeen += 1;
      // Half the optional answers stay empty in the half mode: every second one is left alone.
      if (answers === 'half_optional_empty' && optionalSeen % 2 === 0) continue;
    }
    docAnswers[question.key] = question.kind === 'yes_no'
      ? true
      : (lang === 'hi' ? 'काल्पनिक उत्तर' : 'Invented answer');
  }
  if (definition.questions.some((question) => question.key === 'filed_under')) {
    docAnswers.filed_under = lang === 'hi' ? 'काल्पनिक प्रावधान' : 'Invented provision';
  }
  if (definition.causeTitleQuestions !== undefined) {
    docAnswers[definition.causeTitleQuestions.court] = lang === 'hi' ? 'काल्पनिक न्यायालय, फेबलपुर' : 'Invented Court, Fablepur';
    docAnswers[definition.causeTitleQuestions.suitNumber] = lang === 'hi' ? 'काल्पनिक वाद संख्या ७' : 'Invented Suit No. 7 of 2030';
  }
  const typedFields = (definition as DocTypeDefinition & { fields?: readonly { key: string; required: boolean }[] }).fields ?? [];
  const fieldValues: Record<string, string> = {};
  let fieldSeen = 0;
  for (const field of typedFields) {
    if (field.required !== true) {
      fieldSeen += 1;
      if (answers === 'half_optional_empty' && fieldSeen % 2 === 0) continue;
    }
    fieldValues[field.key] = lang === 'hi' ? 'काल्पनिक विवरण' : 'Invented particular';
  }
  const dateValues: Record<string, string> = {};
  let dateSeen = 0;
  for (const field of definition.dateFields) {
    if (field.required !== true) {
      dateSeen += 1;
      if (answers === 'half_optional_empty' && dateSeen % 2 === 0) continue;
    }
    dateValues[field.key] = '2026-02-02';
  }
  const parties: Party[] = [
    { id: 'p-1', role: 'petitioner', order: 1, name: partyName(lang, 1), address: lang === 'hi' ? 'काल्पनिक पता १' : 'Invented Address 1', aliases: [], description: lang === 'hi' ? 'काल्पनिक पक्षकार' : 'Invented party' },
    { id: 'p-2', role: 'respondent', order: 2, name: partyName(lang, 2), address: lang === 'hi' ? 'काल्पनिक पता २' : 'Invented Address 2', aliases: [], description: lang === 'hi' ? 'काल्पनिक पक्षकार' : 'Invented party' },
  ];
  if (definition.parties.some((side) => side.role === 'proforma_respondent')) {
    parties.push({ id: 'p-3', role: 'proforma_respondent', order: 3, name: partyName(lang, 3), address: lang === 'hi' ? 'काल्पनिक पता ३' : 'Invented Address 3', aliases: [], description: lang === 'hi' ? 'काल्पनिक पक्षकार' : 'Invented party' });
  }
  if (definition.parties.some((side) => side.role === 'deponent')) {
    parties.push({ id: 'p-4', role: 'deponent', order: 4, name: partyName(lang, 4), address: lang === 'hi' ? 'काल्पनिक पता ४' : 'Invented Address 4', aliases: [], description: lang === 'hi' ? 'काल्पनिक पक्षकार' : 'Invented party' });
  }
  const details = {
    court: lang === 'hi' ? 'काल्पनिक न्यायालय' : 'Invented Court',
    bench: lang === 'hi' ? 'काल्पनिक पीठ' : 'Invented Bench',
    caseNumber: 'INV-1',
    advocateName: withAdvocate ? (lang === 'hi' ? 'काल्पनिक अधिवक्ता' : 'Invented Advocate') : undefined,
    advocateEnrolment: withAdvocate ? 'ENR-1' : undefined,
    counselFor: 'Invented side',
    deponent: lang === 'hi' ? 'काल्पनिक पक्षकार १' : 'Invented Party 1',
    place: lang === 'hi' ? 'काल्पनिक नगर' : 'Invented Place',
    date: '2030-01-10',
  };
  const matter = {
    kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id, paperLayout: 2,
    draftLanguage: lang, draftNumerals: lang === 'hi' ? 'devanagari' : 'latin', applicationSides: 'applicant',
    impugnedOrder: {
      text: lang === 'hi' ? 'काल्पनिक आदेश पाठ।' : 'Invented impugned order text.',
      date: '2026-01-01', authority: lang === 'hi' ? 'काल्पनिक प्राधिकारी' : 'Invented Authority', reference: 'INV-1',
    },
    bareFacts: lang === 'hi' ? 'काल्पनिक सार तथ्य।' : 'Invented bare facts.',
    reliefSought: lang === 'hi' ? 'काल्पनिक राहत।' : 'Invented relief.',
    stay: { sought: false, interimRelief: '' },
    parties,
    facts: [
      { id: 'f-1', text: textFor(lang, 1), source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT },
      { id: 'f-2', text: textFor(lang, 2), source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT },
    ],
    chronology: [
      { id: 'c-1', date: '2030-01-10', dateText: '', factIds: [], quote: null, status: 'confirmed',
        event: lang === 'hi' ? 'काल्पनिक घटना' : 'Invented event', annexureId: 'an-1' },
    ],
    annexures: [
      { id: 'an-1', label: lang === 'hi' ? 'अनुलग्नक १' : 'Annexure No. 1',
        description: lang === 'hi' ? 'काल्पनिक दस्तावेज़' : 'Invented document', date: null, attached: true,
        scanned: false, impugned: true },
    ],
    interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: details, docAnswers, fieldValues, dateValues,
  } as unknown as MatterBodyV1 & { paperLayout?: number };
  if (legacy) delete matter.paperLayout;
  return matter;
};

interface Built {
  readonly row: Row;
  readonly definition: DocTypeDefinition;
  readonly doc: CaseDocument;
  readonly matter: MatterBodyV1;
  readonly parts: ReadonlyMap<string, string>;
  readonly template: CourtTemplateV1;
  readonly lines: readonly string[];
  readonly styles: readonly string[];
}

const decodeXml = (text: string): string => text
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const paragraphLines = (documentXml: string): { lines: string[]; styles: string[] } => {
  const lines: string[] = [];
  const styles: string[] = [];
  for (const match of documentXml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
    const xml = match[0];
    const style = attrsOf(/<w:pStyle[^>]*\/?>/.exec(xml)?.[0] ?? '')['w:val'] ?? '';
    const text = decodeXml([...xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((one) => one[1] ?? '').join(''));
    styles.push(style);
    lines.push(text);
  }
  return { lines, styles };
};

const buildOne = (definition: DocTypeDefinition, row: Row, t: CourtTemplateV1, legacy = false): Built => {
  const matter = buildMatter(definition, row, legacy);
  const withAdvocate = row.advocate === 'with_advocate';
  const values: PartValues = {
    advocateName: withAdvocate ? (row.lang === 'hi' ? 'काल्पनिक अधिवक्ता' : 'Invented Advocate') : null,
    advocateEnrolment: withAdvocate ? 'ENR-1' : null,
    place: row.lang === 'hi' ? 'काल्पनिक नगर' : 'Invented Place',
    date: '2030-01-10',
    caseNumber: 'INV-1',
    deponent: row.lang === 'hi' ? 'काल्पनिक पक्षकार १' : 'Invented Party 1',
  };
  let n = 0;
  const doc = buildCaseDocument({
    matter, document: definition.id as never, template: t, usedFallback: false, unconfirmed: [], paperSize: 'legal',
    title: row.lang === 'hi' ? 'काल्पनिक आवेदन' : 'Invented application',
    labels: paragraphLabels(matter, definition.id as never, t.numbering), values, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  const parts = buildDocxParts(doc, t, languageSettingsFor(matter));
  const { lines, styles } = paragraphLines(parts.get('word/document.xml') ?? '');
  return { row, definition, doc, matter, parts, template: t, lines, styles };
};

const normalizeSide = (label: string): string => label
  .replace(/^[\s.\u2026]+/, '')
  .replace(/\s*\((?:s|es|ies|गण)\)\s*$/u, '')
  .trim()
  .toLowerCase();

const englishSide = (definition: DocTypeDefinition): string[] =>
  definition.parties.map((side) => normalizeSide(side.label));

const hindiSides = (definition: DocTypeDefinition): string[] => definition.parties.flatMap((side) => {
  const own = hindiPartyLabel(side.label);
  const words = new Set<string>();
  if (own !== null) words.add(normalizeSide(own));
  if (side.role === 'petitioner' || side.role === 'respondent' || side.role === 'proforma_respondent') {
    words.add(normalizeSide(hindiSideLabel(side.role, side.label)));
  }
  return [...words];
});

const templateSides = (template: CourtTemplateV1): string[] => {
  const c = template.causeTitle;
  if (c.partyLayout !== undefined) {
    return [c.partyLayout.petitionerSide, c.partyLayout.respondentSide, c.partyLayout.proformaSide];
  }
  return [c.petitionerLabel, c.respondentLabel, c.proformaLabel];
};

const UNIVERSE: ReadonlySet<string> = new Set([
  ...ALL_DEFINITIONS.flatMap((definition) => [...englishSide(definition), ...hindiSides(definition)]),
  ...COURT_TEMPLATE_DATA.flatMap((raw) => templateSides(raw as CourtTemplateV1)).map(normalizeSide),
]);

// The side words this paper prints for its own pair: its definition's pair when the app uses it, else the
// template's pair; and their Hindi forms where the type has them.
const sideFormsFor = (one: Built): { allowed: Set<string>; required: Map<string, string[]> } => {
  const ctx = causeTitleContextFor(one.definition, one.matter);
  const given = ctx.partyLabels;
  const defaults = templateSides(one.template);
  const english: Record<string, string> = given !== undefined
    ? { petitioner: given.petitioner, respondent: given.respondent,
        ...(given.proforma === undefined ? {} : { proforma: given.proforma }) }
    : { petitioner: defaults[0] as string, respondent: defaults[1] as string, proforma: defaults[2] as string };
  const allowed = new Set<string>();
  const required = new Map<string, string[]>();
  const oldDraft = !isNewPaperLayout(one.matter);
  const pairHindi = one.row.lang === 'hi' && Object.values(english).every((word) => hindiPartyLabel(word) !== null);
  for (const [role, label] of Object.entries(english)) {
    const englishForm = normalizeSide(label);
    const hindi = hindiPartyLabel(label);
    const word = label.replace(/^[\s.\u2026]+/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const oldSuitSide = oldDraft && /^(?:Plaintiff|Defendant)$/i.test(word);
    if (one.row.lang === 'hi' && !oldSuitSide) {
      const expected = pairHindi ? normalizeSide(hindi as string)
        : given !== undefined ? englishForm : normalizeSide(hindi ?? label);
      const list = new Set([expected]);
      if (!pairHindi && given !== undefined) list.add(englishForm);
      required.set(role, [...list]);
      for (const form of list) allowed.add(form);
    } else {
      required.set(role, [englishForm]);
      allowed.add(englishForm);
    }
  }
  return { allowed, required };
};

const ROWS: Row[] = [];
for (const definition of ALL_DEFINITIONS) {
  for (let templateIndex = 0; templateIndex < COURT_TEMPLATE_DATA.length; templateIndex += 1) {
    for (const lang of ['en', 'hi'] as const) {
      for (const advocate of ['with_advocate', 'without_advocate'] as const) {
        for (const answers of ['all_answers', 'half_optional_empty'] as const) {
          ROWS.push({ id: definition.id, template: templateIndex, lang, advocate, answers });
        }
      }
    }
  }
}

const built: Built[] = [];

const keyOf = (row: Row): string =>
  `${row.id} ${row.lang} ${row.advocate} ${row.answers} template${row.template}`;

// The label words the template prints before a value: a printed line that is only one of these labels has nothing
// after it. A typed sentence that happens to end in a colon is not a template label.
const templateLabelPrefixes = (template: CourtTemplateV1): Set<string> => {
  const out = new Set<string>();
  const add = (text: string): void => {
    const match = /^([^:]{1,60}):/.exec(text.trim());
    if (match === null) return;
    const prefix = (match[1] as string).trim();
    out.add(prefix.toLowerCase());
    const hi = hindiFixedLine(`${prefix}:`, { language: 'hi', hindiLines: true });
    out.add(hi.replace(/:\s*$/, '').trim().toLowerCase());
  };
  const visit = (value: unknown): void => {
    if (typeof value === 'string') { add(value); return; }
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (value !== null && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(template);
  return out;
};

const faultsOf = (one: Built): string[] => {
  const faults: string[] = [];
  const key = keyOf(one.row);
  const add = (rule: string, detail: string): void => {
    faults.push(`${rule} :: ${key}: ${detail}`);
  };

  // The reused Word XML check: well-formed parts, resolved relationships, good bookmarks, fields, tables, fonts,
  // page and margins, no empty run and no empty paragraph.
  for (const fault of validate({ key, parts: one.parts, doc: one.doc, template: one.template, lang: one.row.lang })) {
    const detail = fault.startsWith(`${key}: `) ? fault.slice(key.length + 2)
      : fault.startsWith(`${key} `) ? fault.slice(key.length + 1) : fault;
    add('xml', detail);
  }

  // Document model: no empty paragraph, no empty heading, no blank label.
  const checkBlock = (block: DocBlock): void => {
    if (block.kind === 'pageBreak') return;
    if (block.kind === 'table') {
      for (const row of block.rows) {
        const first = row.cells[0]?.value;
        const firstText = first !== undefined && 'text' in first ? first.text.trim() : '';
        const hasText = row.cells.some((cell) => 'text' in cell.value && cell.value.text.trim() !== '');
        // A label cell with nothing in it while the row prints a value is a blank label.
        if (firstText === '' && hasText) add('blank_label', `table ${block.id} row has a blank label cell`);
      }
      return;
    }
    const text = block.runs.map((run) => run.text).join('');
    if (block.kind === 'heading' && text.trim() === '') add('empty_heading', `heading ${block.id} is empty`);
    if (text.trim() === '') add('empty_paragraph', `paragraph ${block.id} prints nothing`);
    if (block.label !== null && block.label.trim() === '') add('blank_label', `paragraph ${block.id} has an empty label`);
  };
  for (const section of one.doc.sections) for (const block of section.blocks) checkBlock(block);

  // Printed lines: no blank label, no double line, no empty heading, no wrong side word.
  const BLANK_FILL = /^_{3,}$/;
  const labelPrefixes = templateLabelPrefixes(one.template);
  const printed = one.lines.map((line) => line.trim()).filter((line) => line !== '');
  for (let at = 0; at < printed.length; at += 1) {
    const line = printed[at] as string;
    if (BLANK_FILL.test(line)) continue;
    const labelMatch = /^([^:]{1,60}):\s*$/.exec(line);
    if (labelMatch !== null && labelPrefixes.has((labelMatch[1] as string).trim().toLowerCase())) {
      const next = printed[at + 1];
      const nextIsValue = next !== undefined && !BLANK_FILL.test(next) && !/^[^:]{1,60}:\s*$/.test(next)
        && !UNIVERSE.has(normalizeSide(next));
      if (!nextIsValue) add('blank_label', `line "${line}" is a label with nothing after it`);
    }
    if (/^[.\u2026:\-–—_,;]+$/u.test(line)) add('blank_label', `line "${line}" is punctuation only`);
    if (at > 0 && printed[at - 1] === line) add('double_line', `line "${line}" printed twice in a row`);
  }
  for (let at = 0; at < one.lines.length; at += 1) {
    const style = one.styles[at] ?? '';
    if (/heading/i.test(style) && (one.lines[at] ?? '').trim() === '') {
      add('empty_heading', `paragraph ${at} has heading style but no text`);
    }
  }

  const { allowed, required } = sideFormsFor(one);
  // The template's own pair is the petition's pair; its side words are allowed only where the type uses them.
  for (const line of printed) {
    if (BLANK_FILL.test(line)) continue;
    const stem = normalizeSide(line);
    if (UNIVERSE.has(stem) && !allowed.has(stem)) {
      add('wrong_side_word', `line "${line}" is not a side word of ${one.definition.id}`);
    }
  }
  if (printsCauseTitle(one.definition)) {
    const printedStems = printed.map(normalizeSide);
    for (const side of one.definition.parties) {
      const role = side.role === 'proforma_respondent' ? 'proforma' : side.role;
      if (role !== 'petitioner' && role !== 'respondent' && role !== 'proforma') continue;
      const forms = required.get(role);
      if (forms === undefined) continue;
      if (!forms.some((form) => printedStems.includes(form))) {
        add('missing_side_word', `${side.role} side word (${side.label}) not printed`);
      }
    }
  }
  return faults;
};

describe('the paper table: every type, both languages, with and without an advocate, full and half answers', () => {
  beforeAll(() => {
    const templates = COURT_TEMPLATE_DATA.map((raw) => structuredClone(raw) as CourtTemplateV1);
    for (const definition of ALL_DEFINITIONS) {
      for (const row of ROWS.filter((one) => one.id === definition.id)) {
        built.push(buildOne(definition, row, templates[row.template] as CourtTemplateV1));
      }
    }
  }, 120000);

  it('builds every paper type in the table once per case', () => {
    expect(ALL_DEFINITIONS.map((definition) => definition.id).sort()).toEqual([
      'amendment_application', 'condonation_application', 'counter_affidavit', 'criminal_application',
      'early_hearing_application', 'evidence_affidavit', 'fafo', 'first_appeal', 'injunction_application',
      'interim_order_application', 'interim_relief_application', 'misc_application', 'notice_ni_138',
      'notice_tpa_106', 'other_party_application', 'petition', 'rejoinder', 'replication', 'second_appeal',
      'special_appeal', 'stay', 'substitution_application', 'writ_rejoinder_affidavit',
    ]);
    const ids = ALL_DEFINITIONS.map((definition) => definition.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(built.length).toBe(ids.length * 8 * COURT_TEMPLATE_DATA.length);
    expect(built.map((one) => keyOf(one.row))).toEqual(ROWS.map(keyOf));
  }, 120000);

  it('prints no blank label, no double line, no wrong side word, no empty heading and no empty paragraph', () => {
    const faults = built.flatMap(faultsOf);
    expect(faults).toEqual([]);
  }, 120000);

  it('flags an English side word printed on a Hindi paper', () => {
    const one = built.find((item) => item.row.id === 'petition' && item.row.lang === 'hi'
      && item.row.advocate === 'with_advocate' && item.row.answers === 'all_answers');
    expect(one).toBeDefined();
    const faults = faultsOf({ ...(one as Built), lines: [...(one as Built).lines, 'Respondent'] });
    expect(faults.some((fault) => fault.startsWith('wrong_side_word'))).toBe(true);
  });

  it('checks the delhi-hc template margins against the delhi-hc template', () => {
    const definition = ALL_DEFINITIONS.find((item) => item.id === 'petition');
    expect(definition).toBeDefined();
    const row: Row = { id: 'petition', template: 1, lang: 'en', advocate: 'with_advocate', answers: 'all_answers' };
    const delhi = structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1;
    const one = buildOne(definition as DocTypeDefinition, row, delhi);
    expect(keyOf(one.row)).toContain('template1');
    expect(faultsOf(one).filter((fault) => fault.startsWith('xml'))).toEqual([]);
  });

  it('reports each fault key once', () => {
    const base = built[0] as Built;
    const xml = base.parts.get('word/document.xml') ?? '';
    const withBrokenXml = new Map(base.parts).set('word/document.xml',
      xml.replace('</w:body>', '<w:p><w:r><w:t></w:t></w:r></w:p></w:body>'));
    const fault = faultsOf({ ...base, parts: withBrokenXml }).find((one) => one.startsWith('xml'));
    expect(fault).toBeDefined();
    expect((fault as string).split(keyOf(base.row)).length).toBe(2);
  });

  it('old drafts keep their printed English side words in Hindi', () => {
    const definition = ALL_DEFINITIONS.find((item) => item.id === 'injunction_application');
    expect(definition).toBeDefined();
    const row: Row = { id: 'injunction_application', template: 0, lang: 'hi', advocate: 'with_advocate', answers: 'all_answers' };
    const old = buildOne(definition as DocTypeDefinition, row,
      structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, true);
    expect(old.matter.paperLayout).toBeUndefined();
    expect(old.lines).toContain('Plaintiff');
    expect(old.lines).toContain('Defendant');
    expect(faultsOf(old)).toEqual([]);
  });

  it('old drafts in every paper type and both languages print no fault', () => {
    const templates = COURT_TEMPLATE_DATA.map((raw) => structuredClone(raw) as CourtTemplateV1);
    const oldRows: Built[] = [];
    for (const definition of ALL_DEFINITIONS) {
      for (let templateIndex = 0; templateIndex < templates.length; templateIndex += 1) {
        for (const lang of ['en', 'hi'] as const) {
          const row: Row = { id: definition.id, template: templateIndex, lang,
            advocate: 'with_advocate', answers: 'all_answers' };
          oldRows.push(buildOne(definition, row, templates[templateIndex] as CourtTemplateV1, true));
        }
      }
    }
    expect(oldRows.length).toBe(ALL_DEFINITIONS.length * templates.length * 2);
    for (const one of oldRows) expect(one.matter.paperLayout).toBeUndefined();
    expect(oldRows.flatMap(faultsOf)).toEqual([]);
    const oldEnglish = oldRows.find((one) => one.row.id === 'petition' && one.row.lang === 'en'
      && one.row.template === 0) as Built;
    expect(oldEnglish.lines.length).toBeGreaterThan(0);
    const styles = oldEnglish.parts.get('word/styles.xml') ?? '';
    const templateFont = oldEnglish.template.body.fontFamily;
    const asTemplateFont = new Map(oldEnglish.parts).set('word/styles.xml',
      styles.replace(/w:cs="[^"]*"/g, `w:cs="${templateFont}"`));
    const xmlFaults = validate({ key: 'old-english', parts: asTemplateFont, doc: oldEnglish.doc,
      template: oldEnglish.template, lang: 'en' });
    expect(xmlFaults.some((fault) => fault.includes('styles complex-script font'))).toBe(true);
  }, 120000);

  it('new English drafts take the template body font for complex script', () => {
    const definition = ALL_DEFINITIONS.find((item) => item.id === 'petition') as DocTypeDefinition;
    const row: Row = { id: 'petition', template: 0, lang: 'en', advocate: 'with_advocate', answers: 'all_answers' };
    const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
    t.body.fontFamily = 'Invented Template Font';
    const one = buildOne(definition, row, t);
    expect(faultsOf(one)).toEqual([]);
    const styles = one.parts.get('word/styles.xml') ?? '';
    const csValues = [...styles.matchAll(/w:cs="([^"]*)"/g)].map((match) => match[1] as string);
    expect(csValues.length).toBeGreaterThan(0);
    expect(csValues.every((value) => value === 'Invented Template Font')).toBe(true);
    const asTimes = new Map(one.parts).set('word/styles.xml',
      styles.replace(/w:cs="[^"]*"/g, 'w:cs="Times New Roman"'));
    const xmlFaults = validate({ key: 'invented-font', parts: asTimes, doc: one.doc, template: t, lang: 'en' });
    expect(xmlFaults.some((fault) => fault.includes('styles complex-script font'))).toBe(true);
  });

  it('reads the shipped complex-script font from the language settings data', async () => {
    const parsed = parseLanguageSettings(HINDI_SETTINGS_DATA);
    expect(parsed.ok).toBe(true);
    const shipped = parsed.ok ? parsed.settings.complexScriptFont : '';
    const helper = await import('../test-support/docxXmlCheck') as {
      complexScriptFontFor?: (lang: 'en' | 'hi', newPaper: boolean, templateFont: string) => string;
    };
    expect(typeof helper.complexScriptFontFor).toBe('function');
    expect(helper.complexScriptFontFor?.('hi', true, 'Invented Template Font')).toBe(shipped);
    expect(helper.complexScriptFontFor?.('en', false, 'Invented Template Font')).toBe(shipped);
    expect(helper.complexScriptFontFor?.('en', true, 'Invented Template Font')).toBe('Invented Template Font');
  });

  it('decodes each escaped attribute text once', () => {
    expect(attrsOf('<x a="A &amp;lt; B"/>').a).toBe('A &lt; B');
    expect(attrsOf('<x a="A &amp;amp; B"/>').a).toBe('A &amp; B');
  });

  it('does not treat a typed sentence that ends in a colon as a blank label', () => {
    const base = built[0] as Built;
    for (const line of ['Invented answer ends here:', 'काल्पनिक उत्तर यहाँ समाप्त:']) {
      const faults = faultsOf({ ...base, lines: [...base.lines, line] });
      expect(faults.filter((fault) => fault.startsWith('blank_label'))).toEqual([]);
    }
    const templateLabel = faultsOf({ ...base, lines: [...base.lines, 'Date:'] });
    expect(templateLabel.some((fault) => fault.startsWith('blank_label'))).toBe(true);
  });

  it('flags a planted mistake for every general rule', () => {
    const base = built[0] as Built;
    const lineFaults = (lines: string[], styles = base.styles): string[] =>
      faultsOf({ ...base, lines, styles });
    expect(lineFaults([...base.lines, 'Date:']).some((f) => f.startsWith('blank_label'))).toBe(true);
    expect(lineFaults([...base.lines, 'Invented sentence.', 'Invented sentence.']).some((f) => f.startsWith('double_line'))).toBe(true);
    expect(lineFaults([...base.lines, 'Plaintiff']).some((f) => f.startsWith('wrong_side_word'))).toBe(true);
    const causeTitleOne = built.find((one) => printsCauseTitle(one.definition)
      && one.row.lang === 'en' && sideFormsFor(one).required.size > 0) as Built;
    const requiredForms = new Set([...sideFormsFor(causeTitleOne).required.values()].flat());
    const withoutSideWords = causeTitleOne.lines.filter((line) => !requiredForms.has(normalizeSide(line)));
    expect(faultsOf({ ...causeTitleOne, lines: withoutSideWords }).some((f) => f.startsWith('missing_side_word')))
      .toBe(true);
    expect(lineFaults([...base.lines, ''], [...base.styles, 'Heading1']).some((f) => f.startsWith('empty_heading'))).toBe(true);
    const withEmptyParagraph: CaseDocument = {
      ...base.doc,
      sections: base.doc.sections.map((section, at) => at !== 0 ? section : {
        ...section,
        blocks: [...section.blocks, { kind: 'paragraph', id: 'planted-empty', label: null,
          runs: [{ text: '   ', use: null, bold: false, italic: false }], align: 'left', keepWithNext: false,
          bookmark: null } as DocParagraph],
      }),
    };
    expect(faultsOf({ ...base, doc: withEmptyParagraph }).some((f) => f.startsWith('empty_paragraph'))).toBe(true);
    const xml = base.parts.get('word/document.xml') ?? '';
    const withBrokenXml = new Map(base.parts).set('word/document.xml',
      xml.replace('</w:body>', '<w:p><w:r><w:t></w:t></w:r></w:p></w:body>'));
    expect(faultsOf({ ...base, parts: withBrokenXml }).some((f) => f.startsWith('xml'))).toBe(true);
  });
});
