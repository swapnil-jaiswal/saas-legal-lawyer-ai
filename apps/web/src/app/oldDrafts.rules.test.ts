// An old draft (no paperLayout 2) keeps the live 1.57.1 rule, a new draft keeps the 1.58.0 rule. This file walks
// every paper in both languages: the affidavit opening and the gate's deponent detail side by side, the gate status
// of a blank cause title, and the Filed under request row of both notices. Invented data only.
import { describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { BLANK_DETAIL, buildPart, printedDeponentFor } from '@arzi/core/parts';
import { exportGate } from '@arzi/core/exportGate';
import { neededCaseDetailsFor } from '@arzi/core/neededCaseDetails';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { deponentOnRegisterFor } from '@arzi/core/filingChoices';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { buildDocRequest } from './useDrafting';

const AT = '2099-01-01T00:00:00.000Z';
const PETITIONER = 'Zorvan Quillfeather';
const RESPONDENT = 'Mirel Tandakar';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const section = (sectionId: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }] }],
});
const parties = [
  { id: 'p-1', role: 'petitioner', order: 1, name: PETITIONER, aliases: [], description: '' },
  { id: 'r-1', role: 'respondent', order: 2, name: RESPONDENT, aliases: [], description: '' },
];
const matterFor = (d: DocTypeDefinition, lang: 'en' | 'hi', newLayout: boolean): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: d.id, draftLanguage: lang,
  impugnedOrder: null, bareFacts: 'Invented bare facts.', reliefSought: 'Invented relief.',
  stay: { sought: false, interimRelief: '' },
  caseDetails: {},
  parties,
  facts: [{ id: 'f-1', text: 'The cheque was issued against an invented debt.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docAnswers: {}, fieldValues: {}, dateValues: {},
  sections: Object.fromEntries(d.sections.map((s, i) => [s.key,
    section(s.key, lang === 'hi' ? `कल्पित पाठ ${String(i + 1)}।` : `Invented text ${String(i + 1)}.`)])),
  ...(newLayout ? { paperLayout: 2 } : {}),
}) as unknown as MatterBodyV1;

const printedParagraphs = (m: MatterBodyV1, d: DocTypeDefinition): string[] => {
  let n = 0;
  const built = buildCaseDocument({
    matter: m, document: d.id, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, d.id, template().numbering),
    values: { advocateName: '', advocateEnrolment: '', place: '', date: '', caseNumber: '', deponent: '' },
    now: AT, newId: () => `id-${String(++n)}`,
  } as unknown as Parameters<typeof buildCaseDocument>[0], { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  return (built as unknown as { sections: { blocks: { kind: string; runs?: { text: string }[] }[] }[] }).sections
    .flatMap((s) => s.blocks)
    .filter((b) => b.kind === 'paragraph')
    .map((b) => (b.runs ?? []).map((r) => r.text).join(''));
};
const openingOf = (m: MatterBodyV1, d: DocTypeDefinition): string | undefined =>
  printedParagraphs(m, d).find((text) => text.startsWith('I, ') && text.includes('the deponent'));
const gateOf = (m: MatterBodyV1, d: DocTypeDefinition) => exportGate({
  matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: d.id,
} as unknown as Parameters<typeof exportGate>[0]);
const detailItem = (g: ReturnType<typeof exportGate>) => g.items.find((item) => item.id === 'details_missing');

describe('every paper in both languages: old layout keeps the live rule, new layout keeps 1.58.0', () => {
  it('walks all 23 papers', () => {
    expect(ALL_DEFINITIONS.length).toBe(23);
  });
  for (const d of ALL_DEFINITIONS) {
    for (const lang of ['en', 'hi'] as const) {
      it(`${d.id} ${lang}: the affidavit opening and the deponent detail, old and new side by side`, () => {
        const oldM = matterFor(d, lang, false);
        const newM = matterFor(d, lang, true);
        const oldOpening = openingOf(oldM, d);
        const newOpening = openingOf(newM, d);
        const oldGate = detailItem(gateOf(oldM, d));
        const newGate = detailItem(gateOf(newM, d));
        const neededOld = neededCaseDetailsFor(d.id, oldM).some((one) => one.field === 'deponent');
        const neededNew = neededCaseDetailsFor(d.id, newM).some((one) => one.field === 'deponent');

        // Old layout: the register's parties fill nothing; the opening prints the ruled blank and the gate names it.
        expect(oldGate?.status, 'old details_missing never blocks').not.toBe('block');
        expect(oldGate?.detail?.includes('deponent'), 'old gate lists deponent where the paper asks it')
          .toBe(neededOld);
        if (oldOpening !== undefined) {
          expect(oldOpening, 'old opening prints the blank').toContain(`I, ${BLANK_DETAIL},`);
          expect(oldOpening, 'old opening names no party').not.toContain(PETITIONER);
          expect(oldOpening, 'old opening names no party').not.toContain(RESPONDENT);
        }

        // New layout: the register's deponent fills the opening and is not named as missing.
        const registerName = deponentOnRegisterFor(newM, d)?.name ?? null;
        if (newOpening !== undefined) {
          expect(newOpening, 'new opening prints the register deponent').toContain(`I, ${registerName ?? BLANK_DETAIL},`);
        }
        const fillsNew = printedDeponentFor(newM, {} as never, d.id) !== BLANK_DETAIL;
        // The stay vacation application keeps asking for its deponent even though its sole applicant signs it.
        const newNamesDeponent = neededNew && (d.id === 'stay' || !fillsNew);
        expect(newGate?.detail?.includes('deponent') ?? false, 'new gate deponent detail')
          .toBe(newNamesDeponent);
        expect(oldOpening !== undefined).toBe(newOpening !== undefined);
      });
    }
  }
});

describe('the gate of an empty court title: old draft warns, new draft blocks', () => {
  for (const lang of ['en', 'hi'] as const) {
    it(`interim_order_application ${lang}`, () => {
      const d = ALL_DEFINITIONS.find((one) => one.id === 'interim_order_application')!;
      const oldGate = detailItem(gateOf(matterFor(d, lang, false), d));
      const newGate = detailItem(gateOf(matterFor(d, lang, true), d));
      expect(oldGate?.status).toBe('warn');
      expect(newGate?.status).toBe('block');
    });
  }
});

describe('the notices request rows of an unanswered Filed under', () => {
  const noticeMatter = (d: DocTypeDefinition, lang: 'en' | 'hi', newLayout: boolean, saved?: string) => {
    const m = matterFor(d, lang, newLayout) as unknown as Record<string, unknown>;
    return { ...m, caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' },
      docAnswers: { cheque_amount: '1,25,000', ...(saved === undefined ? {} : { filed_under: saved }) } } as unknown as MatterBodyV1;
  };
  const answersOf = (m: MatterBodyV1, d: DocTypeDefinition) => buildDocRequest({
    matter: m, matterId: 'd-1', docType: d.id, sectionId: d.sections[0]!.key as never, instruction: null,
    requestId: 'r-1', passageText: () => null, today: '2030-02-01',
  } as unknown as Parameters<typeof buildDocRequest>[0]).matter.answers;
  for (const id of ['notice_ni_138', 'notice_tpa_106'] as const) {
    for (const lang of ['en', 'hi'] as const) {
      it(`${id} ${lang}: an old draft sends live's rows, a new draft keeps its saved pre-filled provision`, () => {
        const d = ALL_DEFINITIONS.find((one) => one.id === id)!;
        const q = d.questions.find((one) => one.key === 'filed_under')!;
        const label = 'Filed under (section, order or rule, and the Act)';
        const oldRows = answersOf(noticeMatter(d, lang, false), d);
        const newRows = answersOf(noticeMatter(d, lang, true, q.screenDefault ?? ''), d);
        const freshRows = answersOf(noticeMatter(d, lang, true), d);
        if (id === 'notice_ni_138') {
          expect(oldRows, 'old 138 sends live default answer').toContainEqual({
            question: label, answer: 'Section 138 of the Negotiable Instruments Act' });
        } else {
          expect(oldRows.some((row) => row.question === label), 'old 106 sent no row on live').toBe(false);
        }
        expect(newRows, 'new draft sends its saved pre-filled provision').toContainEqual({
          question: label, answer: q.screenDefault });
        expect(freshRows.some((row) => row.question === label), 'new draft without a saved answer sends no row').toBe(false);
      });
    }
  }
});
