// One table over every paper that prints the earlier-petition declaration, English and Hindi, for the ten rows of the
// brief. Each cell builds the paper through the app's own builder and reads the text it would print.
// Every name, sentence, number and date here is invented for the test.
import { describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from './doctypes';
import { buildCaseDocument } from './buildDocument';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { COURT_TEMPLATE_DATA } from './templateData';
import { earlierPetitionQuestion } from './filingChoices';
import type { CourtTemplateV1 } from './courtFormat';
import type { DocBlock, DocParagraph } from './document';
import type { DocTypeDefinition } from './doctype';
import type { InterviewAnswer, MatterBodyV1, SectionDraft } from './matter';
import type { PartValues } from './export';

const AT = '2030-01-10T10:00:00Z';
type Lang = 'en' | 'hi';
const EN_DECLARATION = /No earlier petition on this cause has been filed/;
const HI_DECLARATION = /पूर्व याचिका दायर नहीं/;
const REF = 'Invented W.P. No. 12 of 2024';
const FULLER = 'Invented W.P. No. 12 of 2020 was dismissed';
const NOT_PLAIN = 'No earlier petition was not filed.';

const section = (sectionId: SectionDraft['sectionId'], id: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id, text, factIds: [], basis: null }] }],
});

const plainNo = (lang: Lang): string => (lang === 'hi' ? 'नहीं' : 'No');

const matterOf = (definition: DocTypeDefinition, lang: Lang, over: Partial<MatterBodyV1>): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: definition.id, paperLayout: 2,
  draftLanguage: lang, ...(lang === 'hi' ? { draftNumerals: 'devanagari' as const } : {}),
  impugnedOrder: null, bareFacts: 'Invented bare facts.', reliefSought: 'Invented relief.',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: lang === 'hi' ? 'काल्पनिक पक्षकार १' : 'Invented Party 1',
      address: lang === 'hi' ? 'काल्पनिक पता १' : 'Invented Address 1', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: lang === 'hi' ? 'काल्पनिक पक्षकार २' : 'Invented Party 2',
      address: lang === 'hi' ? 'काल्पनिक पता २' : 'Invented Address 2', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  sections: {
    synopsis: section('synopsis', 's1', lang === 'hi' ? 'काल्पनिक सार।' : 'Invented synopsis.'),
    facts: section('facts', 'f1', lang === 'hi' ? 'काल्पनिक तथ्य।' : 'Invented fact.'),
    grounds: section('grounds', 'g1', lang === 'hi' ? 'काल्पनिक आधार।' : 'Invented ground.'),
    prayer: section('prayer', 'pr1', lang === 'hi' ? 'काल्पनिक प्रार्थना।' : 'Invented prayer.'),
    affidavit: section('affidavit', 'a1', lang === 'hi' ? 'काल्पनिक शपथपत्र।' : 'Invented affidavit.'),
  },
  caseDetails: {
    court: 'Invented Court', bench: 'Invented Bench', place: 'Invented Place', date: '2030-01-10',
    ...(over.caseDetails ?? {}),
  },
  ...over,
});

const answer = (text: string): InterviewAnswer[] => [{ key: 'earlier_proceedings', answer: text, notApplicable: false, answeredAt: AT }];

const tight = (over: Partial<MatterBodyV1>): Partial<MatterBodyV1> => ({
  ...over, interview: over.interview ?? [], earlierProceedingRefs: over.earlierProceedingRefs ?? [],
});

function textsOf(definition: DocTypeDefinition, lang: Lang, over: Partial<MatterBodyV1>,
  template: CourtTemplateV1): { text: string; warnings: readonly string[]; question: boolean } {
  const matter = matterOf(definition, lang, tight(over));
  const values: PartValues = { advocateName: lang === 'hi' ? 'काल्पनिक अधिवक्ता' : 'Invented Advocate',
    advocateEnrolment: 'ENR-1', place: lang === 'hi' ? 'काल्पनिक नगर' : 'Invented Place', date: '2030-01-10',
    caseNumber: 'INV-1', deponent: lang === 'hi' ? 'काल्पनिक पक्षकार १' : 'Invented Party 1' };
  let n = 0;
  const doc = buildCaseDocument({
    matter, document: definition.id as never, template, usedFallback: false, unconfirmed: [], paperSize: 'legal', hindiLines: lang === 'hi',
    title: 'Invented paper', labels: new Map(), values, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  const blocks: DocBlock[] = doc.sections.flatMap((one) => [...one.blocks]);
  const paragraphs = blocks.filter((b): b is DocParagraph => b.kind === 'paragraph' || b.kind === 'heading');
  return {
    text: paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n'),
    warnings: doc.warnings.map((w) => w.code),
    question: earlierPetitionQuestion(matter),
  };
}

const PRINTS = ALL_DEFINITIONS.filter((definition) => definition.layout.some((slot) => slot.kind === 'earlier_proceedings'));

interface Row {
  readonly name: string;
  readonly over: (lang: Lang) => Partial<MatterBodyV1>;
  readonly declaration: boolean;
  readonly typed: string | null;   // typed answer printed verbatim
  readonly ref: boolean;           // recorded earlier case printed
  readonly question: boolean;
}

const ROWS: readonly Row[] = [
  { name: "typed No, no choice", declaration: true, typed: null, ref: false, question: true,
    over: (l) => ({ interview: answer(plainNo(l)) }) },
  { name: 'then Yes, print it', declaration: true, typed: null, ref: false, question: false,
    over: (l) => ({ interview: answer(plainNo(l)), caseDetails: { earlierPetition: 'none_filed' } }) },
  { name: 'typed नहीं, Hindi', declaration: true, typed: null, ref: false, question: true,
    over: () => ({ interview: answer('नहीं') }) },
  { name: 'typed No, then No to the question', declaration: false, typed: null, ref: false, question: false,
    over: (l) => ({ interview: answer(plainNo(l)), caseDetails: { earlierQuestionDismissed: plainNo(l) } }) },
  { name: 'typed no-earlier-not-filed sentence', declaration: false, typed: NOT_PLAIN, ref: false, question: false,
    over: () => ({ interview: answer(NOT_PLAIN) }) },
  { name: 'choice none + recorded earlier case', declaration: false, typed: null, ref: false, question: false,
    over: () => ({ caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: [REF] }) },
  { name: 'then the case is removed', declaration: true, typed: null, ref: false, question: false,
    over: () => ({ caseDetails: { earlierPetition: 'none_filed' } }) },
  { name: 'choice none + typed dismissed case', declaration: false, typed: null, ref: false, question: false,
    over: () => ({ caseDetails: { earlierPetition: 'none_filed' }, interview: answer(FULLER) }) },
  { name: 'choice filed + typed details', declaration: false, typed: FULLER, ref: true, question: false,
    over: () => ({ caseDetails: { earlierPetition: 'filed' }, earlierProceedingRefs: [REF], interview: answer(FULLER) }) },
  { name: 'choice filed + typed No, no case', declaration: false, typed: null, ref: false, question: false,
    over: (l) => ({ caseDetails: { earlierPetition: 'filed' }, interview: answer(plainNo(l)) }) },
  { name: 'choice filed + recorded case + typed No: a contradiction', declaration: false, typed: null, ref: false, question: false,
    over: (l) => ({ caseDetails: { earlierPetition: 'filed' }, earlierProceedingRefs: [REF], interview: answer(plainNo(l)) }) },
  { name: 'nothing typed, no choice', declaration: false, typed: null, ref: false, question: false,
    over: () => ({}) },
];

const CONFLICT_ROWS = new Set(['choice filed + recorded case + typed No: a contradiction', 'choice filed + typed No, no case', 'choice none + recorded earlier case', 'choice none + typed dismissed case']);

describe('earlier petition declaration: one table over every paper, English and Hindi, twelve rows', () => {
  it('finds the papers that print the declaration', () => {
    expect(PRINTS.map((one) => one.id)).toContain('petition');
  });

  it.each(PRINTS.flatMap((definition) => COURT_TEMPLATE_DATA.flatMap((_, templateIndex) =>
    (['en', 'hi'] as const).flatMap((lang) => ROWS.map((row) => [definition.id, templateIndex, lang, row] as const)))))(
    '%s template %i %s: %s', (id, templateIndex, lang, row) => {
      const definition = PRINTS.find((one) => one.id === id)!;
      const template = structuredClone(COURT_TEMPLATE_DATA[templateIndex]) as CourtTemplateV1;
      const out = textsOf(definition, lang, row.over(lang), template);
      const declaration = (lang === 'hi' ? HI_DECLARATION : EN_DECLARATION).test(out.text);
      const lines = out.text.split(String.fromCharCode(10));
      expect(declaration, 'declaration printed').toBe(row.declaration);
      expect(out.question, 'question offered').toBe(row.question);
      expect(out.text.includes(REF), 'recorded case printed').toBe(row.ref);
      const conflict = out.warnings.includes('earlier_petition_conflict');
      expect(conflict, 'conflict warning').toBe(CONFLICT_ROWS.has(row.name));
      const typedText = row.typed === 'plain' ? (row.name.includes('\u0928\u0939\u0940\u0902') ? '\u0928\u0939\u0940\u0902' : plainNo(lang)) : row.typed;
      for (const typed of [plainNo(lang), NOT_PLAIN, FULLER, '\u0928\u0939\u0940\u0902']) {
        const printed = lines.includes(typed);
        if (typedText === typed) expect(printed, `typed answer ${JSON.stringify(typed)} printed`).toBe(true);
        else if (typed !== '\u0928\u0939\u0940\u0902' || lang === 'en') expect(printed, `typed answer ${JSON.stringify(typed)} absent`).toBe(false);
      }
      if (CONFLICT_ROWS.has(row.name)) expect(declaration).toBe(false);
    });

  it.each(PRINTS.flatMap((definition) => COURT_TEMPLATE_DATA.flatMap((_, templateIndex) =>
    (['en', 'hi'] as const).flatMap((lang) => ([
      ['typed No, no choice', { interview: answer(plainNo(lang)) }, false, false],
      ['choice none + recorded case', { caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: [REF] }, false, true],
      ['choice none + typed No', { caseDetails: { earlierPetition: 'none_filed' }, interview: answer(plainNo(lang)) }, false, true],
      ['choice filed + refs + typed', { caseDetails: { earlierPetition: 'filed' }, earlierProceedingRefs: [REF], interview: answer(FULLER) }, true, false],
      ['nothing', {}, false, false],
    ] as const).map(([state, over, refPrint, conflict]) => [definition.id, templateIndex, lang, state, over, refPrint, conflict] as const)))))(
    'old draft, %s template %i %s %s: as live', (id, templateIndex, lang, _state, over, refPrint, conflict) => {
      const definition = PRINTS.find((one) => one.id === id)!;
      const template = structuredClone(COURT_TEMPLATE_DATA[templateIndex]) as CourtTemplateV1;
      const matter = matterOf(definition, lang, tight(over as Partial<MatterBodyV1>));
      delete (matter as { paperLayout?: number }).paperLayout;
      expect(earlierPetitionQuestion(matter)).toBe(false);
      const values: PartValues = { advocateName: null, advocateEnrolment: null, place: 'Invented Place', date: '2030-01-10',
        caseNumber: 'INV-1', deponent: null };
      let n = 0;
      const doc = buildCaseDocument({
        matter, document: definition.id as never, template, usedFallback: false, unconfirmed: [], paperSize: 'legal', hindiLines: lang === 'hi',
        title: 'Invented paper', labels: new Map(), values, now: AT, newId: () => `id-${++n}`,
      }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
      const blocks: DocBlock[] = doc.sections.flatMap((one) => [...one.blocks]);
      const paras = blocks.filter((b): b is DocParagraph => b.kind === 'paragraph' || b.kind === 'heading');
      const text = paras.map((p) => p.runs.map((r) => r.text).join('')).join('\n');
      expect(text.includes(REF)).toBe(refPrint);
      expect(doc.warnings.some((w) => w.code === 'earlier_petition_conflict')).toBe(conflict);
      expect(/conflict_none/.test(text)).toBe(false);
    });
});
