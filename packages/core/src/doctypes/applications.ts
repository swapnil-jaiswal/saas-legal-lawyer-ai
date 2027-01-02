// Applications: miscellaneous with affidavit, condonation of delay, early hearing, amendment, substitution and
// interim relief (piece N-3-doctype-applications, extended by n21/q2-interim-abatement). Data only.
// Neutral unconfirmed placeholders: no statutory period, no rule number, no court format value and no sample wording.
// The app shows the date fields and the limitation notice where one is marked; it never computes a period from them.
import type { DateFieldDef, DocAnswersTable, DocQuestion, DocTypeDefinition } from '../doctype'
import { withRequiredSectionsHoldingText } from './pleadings'

// Every application prints its one model section, then its sworn affidavit, then the standard closing parts.
const SECTIONS = [
  { key: 'application', title: 'Application', source: 'model', sworn: false, required: true, requiresFacts: true, contextFrom: [] },
  { key: 'application_affidavit', title: 'Affidavit in support', source: 'model', sworn: true, required: true,
    requiresFacts: true, contextFrom: ['application'] },
] as const
const NUMBERING = {
  application: { group: 'application', style: 'arabic' },
  application_affidavit: { group: 'application_affidavit', style: 'arabic' },
}
const APPLICATION_LAYOUT = [
  { kind: 'part', part: 'cause_title', sectionId: null },
  { kind: 'model', section: 'application' },
  { kind: 'model', section: 'application_affidavit' },
  { kind: 'part', part: 'verification_block', sectionId: null, closes: 'application_affidavit' },
  { kind: 'part', part: 'advocate_block', sectionId: null },
] as const
// The register roles this document names: the moving side is the applicant and the other side the opposite party.
const SIDES = [
  { role: 'petitioner', label: 'Applicant' },
  { role: 'respondent', label: 'Opposite party' },
] as const

// Dates the advocate types; the app writes nothing into them and derives no period.
const ORDER_DATE: readonly DateFieldDef[] = [{ key: 'order_date', label: 'Date of the order', required: true }]
const KNOWLEDGE_DATES: readonly DateFieldDef[] = [{ key: 'knowledge_date', label: 'Date of knowledge', required: false }]

// The provision this document is filed under. The reviewing advocate asked for it on every application, appeal
// and notice; the answer is printed as a centred UNDER line under the case-number line and is never invented.
const FILED_UNDER: DocQuestion = { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null, required: true,
  notAName: true }
const MISC_QUESTIONS: readonly DocQuestion[] = [FILED_UNDER]

const CONDONATION_DATES: readonly DateFieldDef[] = [...ORDER_DATE, ...KNOWLEDGE_DATES,
  { key: 'filing_date', label: 'Date of filing', required: false }]
const CONDONATION_QUESTIONS: readonly DocQuestion[] = [FILED_UNDER,
  { key: 'delay', label: 'What has held up the filing?', interviewKey: 'delay' },
]

const EARLY_HEARING_QUESTIONS: readonly DocQuestion[] = [FILED_UNDER,
  { key: 'urgency', label: 'Why should the hearing be brought forward?', interviewKey: 'urgency' },
]

const AMENDMENT_QUESTIONS: readonly DocQuestion[] = [FILED_UNDER,
  { key: 'proposed_amendment', label: 'What change is proposed to the filing?', interviewKey: null },
]

const SUBSTITUTION_DATES: readonly DateFieldDef[] = [
  { key: 'death_date', label: 'Date of death', required: true }, ...KNOWLEDGE_DATES]
const SUBSTITUTION_QUESTIONS: readonly DocQuestion[] = [
  { ...FILED_UNDER,
    guidance: 'Order XXII, Rule 3 if a plaintiff or petitioner died, Rule 4 if a defendant or respondent died; add Rule 9 to set aside the abatement and Rule 11 in an appeal' },
  { key: 'deceased_party', label: 'Which party has died?', interviewKey: null },
  { key: 'deceased_side', label: "Which side was the deceased party on: the applicant's or the opposite party's?", interviewKey: null, askedInNewDraftsOnly: true },
  { key: 'legal_representatives', label: 'Who should take the place of that party?', interviewKey: null,
    guidance: "Each one's name, relation to the deceased, age and address" },
  { key: 'setting_aside_abatement', label: 'Is setting aside of abatement also sought?', interviewKey: null,
    kind: 'yes_no' },
  { key: 'right_to_sue_survives', label: 'Does the right to sue survive?', interviewKey: null, kind: 'yes_no', askedInNewDraftsOnly: true },
  { key: 'abatement_reason', label: 'What is the reason for the delay?', interviewKey: null, askedInNewDraftsOnly: true,
    showWhen: { question: 'setting_aside_abatement', answer: true } },
]

// Each row is for a new draft only. Date rows print the two date fields as the paper's other dates.
export const SUBSTITUTION_TABLE: DocAnswersTable = {
  rows: [
    { kind: 'answer', question: 'deceased_party', label: 'Deceased party', labelHi: 'मृतक पक्षकार', newLayoutOnly: true },
    { kind: 'answer', question: 'deceased_side', label: 'Side of the deceased party', labelHi: 'मृतक पक्षकार का पक्ष', newLayoutOnly: true },
    { kind: 'date', field: 'death_date', label: 'Date of death', labelHi: 'मृत्यु की तिथि', newLayoutOnly: true },
    { kind: 'date', field: 'knowledge_date', label: 'Date of knowledge', labelHi: 'जानकारी की तिथि', newLayoutOnly: true },
    { kind: 'answer', question: 'legal_representatives', label: 'Legal representatives', labelHi: 'विधिक प्रतिनिधि', newLayoutOnly: true },
    { kind: 'answer', question: 'right_to_sue_survives', label: 'Right to sue survives', labelHi: 'वाद का अधिकार बचता है', newLayoutOnly: true },
    { kind: 'answer', question: 'setting_aside_abatement', label: 'Setting aside abatement', labelHi: 'अभिहिति अपास्त करना', newLayoutOnly: true },
    { kind: 'answer', question: 'abatement_reason', label: 'Reason for the delay', labelHi: 'विलंब का कारण', newLayoutOnly: true },
  ],
}
const SUBSTITUTION_LAYOUT = [
  { kind: 'part', part: 'cause_title', sectionId: null },
  { kind: 'answers_table' },
  { kind: 'model', section: 'application' },
  { kind: 'model', section: 'application_affidavit' },
  { kind: 'part', part: 'verification_block', sectionId: null, closes: 'application_affidavit' },
  { kind: 'part', part: 'advocate_block', sectionId: null },
] as const

// An interim relief application is filed in a pending case: the advocate says which case, what relief is sought and
// why it cannot wait. The urgency reuses the v1 interview question, as early hearing does.
const INTERIM_QUESTIONS: readonly DocQuestion[] = [FILED_UNDER,
  { key: 'main_case', label: 'In which pending case is this application filed?', interviewKey: null },
  { key: 'interim_relief', label: 'What interim relief is sought?', interviewKey: null },
  { key: 'urgency', label: 'Why is the interim relief urgent?', interviewKey: 'urgency' },
]

// The interim relief application prays in its own numbered paragraph, so it carries a prayer section before the
// affidavit. The prayer is model-written, unsworn and numbered in arabic numerals like the application.
const INTERIM_SECTIONS = [
  { key: 'application', title: 'Application', source: 'model', sworn: false, required: true, requiresFacts: true, contextFrom: [] },
  { key: 'interim_prayer', title: 'Prayer', source: 'model', sworn: false, required: true, requiresFacts: true,
    contextFrom: ['application'] },
  { key: 'application_affidavit', title: 'Affidavit in support', source: 'model', sworn: true, required: true,
    requiresFacts: true, contextFrom: ['application', 'interim_prayer'] },
] as const
const INTERIM_NUMBERING = {
  application: { group: 'application', style: 'arabic' },
  interim_prayer: { group: 'interim_prayer', style: 'arabic' },
  application_affidavit: { group: 'application_affidavit', style: 'arabic' },
}
const INTERIM_LAYOUT = [
  { kind: 'part', part: 'cause_title', sectionId: null },
  { kind: 'model', section: 'application' },
  { kind: 'model', section: 'interim_prayer' },
  { kind: 'model', section: 'application_affidavit' },
  { kind: 'part', part: 'verification_block', sectionId: null, closes: 'application_affidavit' },
  { kind: 'part', part: 'advocate_block', sectionId: null },
] as const


// The provision the injunction application is filed under. Wording confirmed by the consulting lawyer on 21 December
// 2026: Roman numerals are right and Section 151 is optional. The advocate may edit or clear it in the question box.
export const INJUNCTION_FILED_UNDER_DEFAULT =
  'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908'

// A suit is filed in a district or civil court, so this application names plaintiff and defendant, not the
// applicant and opposite party of an application in a pending High Court case.
const INJUNCTION_SIDES = [
  { role: 'petitioner', label: 'Plaintiff' },
  { role: 'respondent', label: 'Defendant' },
] as const

const INJUNCTION_QUESTIONS: readonly DocQuestion[] = [
  { ...FILED_UNDER, defaultAnswer: INJUNCTION_FILED_UNDER_DEFAULT,
    guidance: 'Section 151 is optional; it asks the court to use its inherent power.' },
  { key: 'court', label: 'Court', interviewKey: null, required: true, kind: 'court' },
  // Neutral-placeholder rule forbids the word "year"; the example of a suit number includes its year in the value.
  { key: 'suit_number', label: 'Suit number and date of filing', interviewKey: null, required: true },
  { key: 'subject_matter', label: 'What is the property or subject matter?', interviewKey: null, required: true, requiredInNewDraftsOnly: true },
  { key: 'act_restrained', label: 'What act is to be restrained?', interviewKey: null, required: true, requiredInNewDraftsOnly: true },
  { key: 'ex_parte_ad_interim', label: 'Is an ex parte ad interim order sought?', interviewKey: null,
    kind: 'yes_no',
    guidance: 'If an ex parte order is sought, state the reasons for not giving notice first (the proviso to Rule 3).' },
  { key: 'ex_parte_reasons', label: 'Reasons for not giving notice before seeking an ex parte order',
    interviewKey: null, required: true, requiredInNewDraftsOnly: true, showWhen: { question: 'ex_parte_ad_interim', answer: true } },
  { key: 'urgency', label: 'Why is the injunction urgent?', interviewKey: 'urgency' },
]

// The injunction application follows the four tests of Order XXXIX and ends with a supporting affidavit. A heading
// prints only when its section holds text; every required section blocks the export while empty or only whitespace.
const INJUNCTION_SECTIONS = [
  { key: 'brief_facts', title: 'Brief facts', source: 'model', sworn: false, required: true, requiresFacts: true, contextFrom: [], printOnlyWithText: true },
  { key: 'prima_facie_case', title: 'Prima facie case', source: 'model', sworn: false, required: true, requiresFacts: true, contextFrom: [], blocksWhenEmpty: true, printOnlyWithText: true },
  { key: 'balance_of_convenience', title: 'Balance of convenience', source: 'model', sworn: false, required: true,
    requiresFacts: true, contextFrom: [], blocksWhenEmpty: true, printOnlyWithText: true },
  { key: 'irreparable_injury', title: 'Irreparable injury', source: 'model', sworn: false, required: true,
    requiresFacts: true, contextFrom: [], blocksWhenEmpty: true, printOnlyWithText: true },
  { key: 'urgency_and_ex_parte_relief', title: 'Urgency and ex parte relief', source: 'model', sworn: false, required: false,
    requiresFacts: true, contextFrom: [], printOnlyWithText: true },
  { key: 'injunction_prayer', title: 'Prayer', source: 'model', sworn: false, required: true, requiresFacts: true,
    contextFrom: [], blocksWhenEmpty: true, printOnlyWithText: true },
  { key: 'application_affidavit', title: 'Affidavit in support', source: 'model', sworn: true, required: true,
    requiresFacts: true, blocksWhenEmpty: true, printOnlyWithText: true,
    contextFrom: ['brief_facts', 'prima_facie_case', 'balance_of_convenience', 'irreparable_injury',
      'urgency_and_ex_parte_relief'] },
] as const
// One numbering run across the five body headings; the prayer and the affidavit are numbered in their own groups, so
// the verification clause names the affidavit's own paragraphs.
const INJUNCTION_NUMBERING = {
  brief_facts: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
  prima_facie_case: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
  balance_of_convenience: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
  irreparable_injury: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
  urgency_and_ex_parte_relief: { group: 'application', style: 'arabic', prefix: '', suffix: '.' },
  injunction_prayer: { group: 'injunction_prayer', style: 'arabic', prefix: '', suffix: '.' },
  application_affidavit: { group: 'application_affidavit', style: 'arabic', prefix: '', suffix: '.' },
}
const INJUNCTION_LAYOUT = [
  { kind: 'part', part: 'cause_title', sectionId: null },
  { kind: 'model', section: 'brief_facts' },
  { kind: 'model', section: 'prima_facie_case' },
  { kind: 'model', section: 'balance_of_convenience' },
  { kind: 'model', section: 'irreparable_injury' },
  { kind: 'model', section: 'urgency_and_ex_parte_relief' },
  { kind: 'model', section: 'injunction_prayer' },
  { kind: 'model', section: 'application_affidavit' },
  { kind: 'part', part: 'verification_block', sectionId: null, closes: 'application_affidavit' },
  { kind: 'part', part: 'advocate_block', sectionId: null },
] as const

export const APPLICATION_DEFINITIONS: readonly DocTypeDefinition[] = [
  {
    kind: 'arzi-doctype', version: 1, id: 'misc_application', title: 'Miscellaneous application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null, titleHeading: true,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: MISC_QUESTIONS, dateFields: [], limitationCheck: false, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'condonation_application', title: 'Condonation of delay',
    family: 'application', forum: 'high_court', confirmed: false, parent: null, titleHeading: true,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: CONDONATION_QUESTIONS, dateFields: CONDONATION_DATES, limitationCheck: true, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'early_hearing_application', title: 'Early hearing application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null, titleHeading: true,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: EARLY_HEARING_QUESTIONS, dateFields: [], limitationCheck: false, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'amendment_application', title: 'Amendment application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null, titleHeading: true,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: AMENDMENT_QUESTIONS, dateFields: [], limitationCheck: false, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'substitution_application', title: 'Substitution application',
    titleVariants: [{ question: 'setting_aside_abatement', answer: true,
      title: 'Application for substitution and for setting aside abatement' }],
    family: 'application', forum: 'high_court', confirmed: false, parent: null, titleHeading: true,
    parties: SIDES, sections: SECTIONS, layout: SUBSTITUTION_LAYOUT,
    questions: SUBSTITUTION_QUESTIONS, dateFields: SUBSTITUTION_DATES, limitationCheck: true, numbering: NUMBERING,
    answersTable: SUBSTITUTION_TABLE,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'interim_relief_application', title: 'Interim relief application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null, titleHeading: true,
    parties: SIDES, sections: INTERIM_SECTIONS, layout: INTERIM_LAYOUT,
    questions: INTERIM_QUESTIONS, dateFields: [], limitationCheck: false, numbering: INTERIM_NUMBERING,
  },
  withRequiredSectionsHoldingText({
    kind: 'arzi-doctype', version: 1, id: 'injunction_application', title: 'Application for temporary injunction',
    family: 'application', forum: 'district_court', confirmed: false, parent: null,
    parties: INJUNCTION_SIDES, sections: INJUNCTION_SECTIONS, layout: INJUNCTION_LAYOUT,
    questions: INJUNCTION_QUESTIONS, dateFields: [], limitationCheck: false, numbering: INJUNCTION_NUMBERING,
    titleHeading: true,
    causeTitleQuestions: { court: 'court', suitNumber: 'suit_number' },
  }),
]
