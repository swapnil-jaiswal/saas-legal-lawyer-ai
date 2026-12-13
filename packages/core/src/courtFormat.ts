// Stage 4 contract: the court-format template as typed, versioned data. Types only.
// Every court-format value (paper sizes, margins, fonts, spacing, emphasis, index and list-of-dates columns, annexure
// naming, numbering styles, cause-title lines, block wording) lives in a template data file under
// packages/core/src/templateData/, never in a type, function or component. A value is "not confirmed" until its
// provenance says otherwise; the app shows that mark, the exported file never does.
// The stage-2 CourtTemplate in template.ts stays as it is until P4-WIRE-TEMPLATE derives it from this data.
import type { IsoDate, PaperSize } from './types';
import type { SectionId } from './matter';
import type { NumberStyle } from './numbering';

export const COURT_TEMPLATE_KIND = 'court-template' as const;
export const COURT_TEMPLATE_VERSION = 1 as const;

export type EmphasisUse = 'annexure_marking' | 'index' | 'extract' | 'court_reference' | 'statutory_provision' | 'heading';
export type BlockAlign = 'left' | 'center' | 'right' | 'justify';
export type PageNumberPlace = 'header_left' | 'header_center' | 'header_right' | 'footer_left' | 'footer_center' | 'footer_right';
export type IndexColumnKey = 'serial' | 'description' | 'date' | 'annexure' | 'page';
export interface TableColumnSpec { key: IndexColumnKey; label: string; widthPct: number; align: BlockAlign }   // widths sum to 100 ± 0.5
// The only placeholders a template line may hold. Anything else in {{ }} is a validation error.
// {{deponent_age}}, {{deponent_parentage}} and {{deponent_address}} read the register entry of the deponent (the first
// party with the role 'deponent' in register order); a value the register does not hold prints as the blank.
// {{application_number}} is the stay application's own number from the case details. {{parties}} is a list line: the
// numbered parties of both sides as the cause title prints them (causeTitle.partyLayout).
export type TemplatePlaceholder = '{{court}}' | '{{bench}}' | '{{case_number}}' | '{{advocate_name}}' | '{{advocate_enrolment}}'
  | '{{counsel_for}}' | '{{deponent}}' | '{{place}}' | '{{date}}' | '{{petitioners}}' | '{{respondents}}'
  | '{{deponent_age}}' | '{{deponent_parentage}}' | '{{deponent_address}}' | '{{application_number}}' | '{{parties}}';
export const TEMPLATE_PLACEHOLDERS: readonly TemplatePlaceholder[] = ['{{court}}', '{{bench}}', '{{case_number}}',
  '{{advocate_name}}', '{{advocate_enrolment}}', '{{counsel_for}}', '{{deponent}}', '{{place}}', '{{date}}',
  '{{petitioners}}', '{{respondents}}', '{{deponent_age}}', '{{deponent_parentage}}', '{{deponent_address}}',
  '{{application_number}}', '{{parties}}'];
// Where a value came from. 'plan' = docs/BUILD_PLAN.md; 'reported' = a secondary report the designer could not open
// or check; 'provisional' = a placeholder chosen so the app works. Only a source a person opened may set confirmed.
export type TemplateOrigin = 'court_rules' | 'court_direction' | 'e_filing_instructions' | 'lawyer' | 'plan' | 'reported' | 'provisional';
export interface ProvenanceEntry { origin: TemplateOrigin; source: string | null; checkedOn: IsoDate | null; confirmed: boolean; note: string | null }
export interface BlockSpec { heading: string | null; lines: readonly string[]; align: BlockAlign }   // lines may hold placeholders
export interface PaperSpec { size: PaperSize; widthMm: number; heightMm: number }
// Where a section starts in the file. The key of a printed section is its sectionId, else its standard part id.
export type PageGroupKey = SectionId | 'index' | 'memo_of_parties' | 'earlier_proceedings' | 'alternative_remedy'
  | 'advocate_block' | 'stay_title';
export const PAGE_GROUP_KEYS: readonly PageGroupKey[] = ['cause_title', 'synopsis', 'list_of_dates', 'facts', 'grounds',
  'prayer', 'affidavit', 'verification', 'stay_application', 'stay_affidavit', 'index', 'memo_of_parties',
  'earlier_proceedings', 'alternative_remedy', 'advocate_block', 'stay_title'];
// The numbered party layout of the cause title, the memo of parties and the stay title: each party of a side on its
// own line as number + name (number from `number`, '{n}' replaced by 1, 2, 3 within the side), then the side's label
// once at sideAlign, then `versus` between the sides. Proforma respondents follow the respondents and continue their
// numbers, then proformaSide. Absent: the old layout, one "<label>: <name>" line per party.
export interface PartyLayout { number: string; partyAlign: BlockAlign; sideAlign: BlockAlign; petitionerSide: string;
  respondentSide: string; proformaSide: string }

export interface CourtTemplateV1 {
  kind: typeof COURT_TEMPLATE_KIND; version: typeof COURT_TEMPLATE_VERSION;
  id: string; name: string; revision: number;              // revision: bumped on every data change, shown in the export panel
  paper: { options: readonly PaperSpec[]; defaultSize: PaperSize };   // every PAPER_OPTIONS value exactly once
  margins: { topMm: number; bottomMm: number; leftMm: number; rightMm: number; headerMm: number; footerMm: number };
  body: { fontFamily: string; fontSizePt: number; lineSpacingMultiple: number; spaceAfterPt: number;
    firstLineIndentMm: number; alignment: 'justify' | 'left' };
  headings: { fontSizePt: number; align: BlockAlign };
  emphasis: { bold: readonly EmphasisUse[]; italic: readonly EmphasisUse[]; neverItalic: readonly SectionId[] };
  header: { lines: readonly string[]; align: BlockAlign } | null;
  footer: { lines: readonly string[]; align: BlockAlign } | null;
  pageNumbers: { show: boolean; place: PageNumberPlace; startAt: number; numberIndexPages: boolean };
  index: { title: string; columns: readonly TableColumnSpec[]; pageSource: 'field' | 'blank' };
  listOfDates: { title: string; columns: readonly TableColumnSpec[] };
  annexures: { labelPattern: string; style: NumberStyle; placement: 'top_right' | 'top_center'; separatePage: boolean };   // '{n}' in labelPattern
  // omitted: unnumbered. lastUnnumbered: the section's last paragraph is its closing prayer; it takes no number in the
  // numbering map (so the screen and the file agree) and prints without one.
  numbering: Partial<Record<SectionId, { group: string; style: NumberStyle; prefix: string; suffix: string;
    lastUnnumbered?: boolean }>>;
  sectionTitles: Partial<Record<SectionId, string>>;       // headings printed in the file; the definition's own
                                                          // title when omitted, an empty string for no heading
  causeTitle: { courtLines: readonly string[]; caseNumberLine: string; versus: string; petitionerLabel: string;
    respondentLabel: string; proformaLabel: string; align: BlockAlign; partyLayout?: PartyLayout };
  // The optional blocks are absent from a template written before them: such a template prints none of these lines. The
  // order of the parts is the same for every template.
  //   affidavitOpening: the unnumbered line under the affidavit heading that names the deponent.
  //   deponentSignature: the signature line(s) after the affidavit's paragraphs and after the verification.
  //   prayerLead: the unnumbered line under the prayer heading, before the lettered reliefs.
  //   noEarlierPetition: the statement printed only when the advocate chose 'none_filed' (CaseDetails.earlierPetition).
  parts: { memoOfParties: BlockSpec; earlierProceedings: BlockSpec; alternativeRemedy: BlockSpec; advocateBlock: BlockSpec;
    verification: BlockSpec; stayTitle: BlockSpec; affidavitOpening?: BlockSpec; deponentSignature?: BlockSpec;
    prayerLead?: BlockSpec; noEarlierPetition?: BlockSpec };
  components: { index: boolean; memoOfParties: boolean; listOfDates: boolean };
  // Each group starts on a new page at its first printed section; the first section of the file never does, so no
  // file opens on a blank page. A key no group names continues the page before it. Absent: only the file's first
  // section is marked, as before.
  layout?: { pageGroups: readonly (readonly PageGroupKey[])[] };
  // Key: a dotted path ('margins.topMm') or a group ('margins'). The most specific key covering a leaf wins. A leaf
  // with no covering key counts as not confirmed. A key that names no real path is a validation error.
  provenance: Readonly<Record<string, ProvenanceEntry>>;
}

// The registry-defect checklist, also data. Ships empty until the real list arrives; nobody invents an entry.
export interface DefectCheck { id: string; question: string; lookAt: string; severity: 'stop' | 'fix' }
export interface DefectChecklistV1 { kind: 'registry-defects'; version: 1; templateId: string; revision: number;
  checks: readonly DefectCheck[]; provenance: ProvenanceEntry | null }

export type TemplateLoadResult = { ok: true; template: CourtTemplateV1 } | { ok: false; errors: string[] };   // errors name paths, never values
export interface TemplateCatalogue { templates: readonly CourtTemplateV1[]; rejected: readonly { index: number; errors: string[] }[] }
