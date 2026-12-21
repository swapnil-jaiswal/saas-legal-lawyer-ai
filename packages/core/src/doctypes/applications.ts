// Applications: miscellaneous with affidavit, condonation of delay, early hearing, amendment, substitution and
// interim relief (piece N-3-doctype-applications, extended by n21/q2-interim-abatement). Data only.
// Neutral unconfirmed placeholders: no statutory period, no rule number, no court format value and no sample wording.
// The app shows the date fields and the limitation notice where one is marked; it never computes a period from them.
import type { DateFieldDef, DocQuestion, DocTypeDefinition } from '../doctype'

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
const FILED_UNDER: DocQuestion = { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null }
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
const SUBSTITUTION_QUESTIONS: readonly DocQuestion[] = [FILED_UNDER,
  { key: 'deceased_party', label: 'Which party has died?', interviewKey: null },
  { key: 'legal_representatives', label: 'Who should take the place of that party?', interviewKey: null },
  { key: 'setting_aside_abatement', label: 'Is setting aside of abatement also sought?', interviewKey: null,
    kind: 'yes_no' },
]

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

export const APPLICATION_DEFINITIONS: readonly DocTypeDefinition[] = [
  {
    kind: 'arzi-doctype', version: 1, id: 'misc_application', title: 'Miscellaneous application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: MISC_QUESTIONS, dateFields: [], limitationCheck: false, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'condonation_application', title: 'Condonation of delay',
    family: 'application', forum: 'high_court', confirmed: false, parent: null,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: CONDONATION_QUESTIONS, dateFields: CONDONATION_DATES, limitationCheck: true, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'early_hearing_application', title: 'Early hearing application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: EARLY_HEARING_QUESTIONS, dateFields: [], limitationCheck: false, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'amendment_application', title: 'Amendment application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: AMENDMENT_QUESTIONS, dateFields: [], limitationCheck: false, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'substitution_application', title: 'Substitution application',
    titleVariants: [{ question: 'setting_aside_abatement', answer: true,
      title: 'Application for substitution and for setting aside abatement' }],
    family: 'application', forum: 'high_court', confirmed: false, parent: null,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: SUBSTITUTION_QUESTIONS, dateFields: SUBSTITUTION_DATES, limitationCheck: true, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'interim_relief_application', title: 'Interim relief application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null,
    parties: SIDES, sections: INTERIM_SECTIONS, layout: INTERIM_LAYOUT,
    questions: INTERIM_QUESTIONS, dateFields: [], limitationCheck: false, numbering: INTERIM_NUMBERING,
  },
]
