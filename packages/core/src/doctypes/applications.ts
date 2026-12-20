// Applications: miscellaneous with affidavit, condonation of delay, early hearing, amendment, substitution, interim
// relief (piece N-3-doctype-applications and piece q2-interim-abatement). Data only.
// Neutral unconfirmed placeholders: no statutory period, no rule number, no court format value and no sample wording.
// The app shows the date fields and the limitation notice where one is marked; it never computes a period from them.
import type { DateFieldDef, DocQuestion, DocTypeDefinition } from '../doctype'

// A question of an application definition. A yes/no question carries kind 'yes_no': its answer is 'yes' or 'no'.
export interface ApplicationQuestion extends DocQuestion {
  kind?: 'yes_no'
}
// The title a definition takes when a yes/no question is answered 'yes'.
export interface ConditionalTitle {
  question: string
  answer: 'yes'
  title: string
}
// An application definition, with optional conditional titles over its own yes/no questions.
export interface ApplicationDefinition extends DocTypeDefinition {
  questions: readonly ApplicationQuestion[]
  titleWhen?: readonly ConditionalTitle[]
}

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
  { kind: 'part', part: 'verification_block', sectionId: null },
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

const MISC_QUESTIONS: readonly ApplicationQuestion[] = []

const CONDONATION_DATES: readonly DateFieldDef[] = [...ORDER_DATE, ...KNOWLEDGE_DATES,
  { key: 'filing_date', label: 'Date of filing', required: false }]
const CONDONATION_QUESTIONS: readonly ApplicationQuestion[] = [
  { key: 'delay', label: 'What has held up the filing?', interviewKey: 'delay' },
]

const EARLY_HEARING_QUESTIONS: readonly ApplicationQuestion[] = [
  { key: 'urgency', label: 'Why should the hearing be brought forward?', interviewKey: 'urgency' },
]

const AMENDMENT_QUESTIONS: readonly ApplicationQuestion[] = [
  { key: 'proposed_amendment', label: 'What change is proposed to the filing?', interviewKey: null },
]

const SUBSTITUTION_DATES: readonly DateFieldDef[] = [
  { key: 'death_date', label: 'Date of death', required: true }, ...KNOWLEDGE_DATES]
const SUBSTITUTION_QUESTIONS: readonly ApplicationQuestion[] = [
  { key: 'deceased_party', label: 'Which party has died?', interviewKey: null },
  { key: 'legal_representatives', label: 'Who should take the place of that party?', interviewKey: null },
  { key: 'setting_aside_abatement', label: 'Is setting aside of abatement also sought?', interviewKey: null,
    kind: 'yes_no' },
]
const SUBSTITUTION_TITLE_WHEN: readonly ConditionalTitle[] = [
  { question: 'setting_aside_abatement', answer: 'yes',
    title: 'Application for substitution and for setting aside abatement' },
]

const INTERIM_RELIEF_QUESTIONS: readonly ApplicationQuestion[] = [
  { key: 'pending_case', label: 'Which case is pending?', interviewKey: null },
  { key: 'interim_relief', label: 'What interim relief is sought?', interviewKey: null },
]

// The title of an application for a set of answers: a conditional title replaces the base title when its
// yes/no question is answered 'yes' (case-insensitive, trimmed); otherwise the definition's own title stands.
export const applicationTitle = (
  definition: DocTypeDefinition,
  answers: Readonly<Record<string, string | undefined>> = {},
): string => {
  const rules = (definition as ApplicationDefinition).titleWhen ?? []
  for (const rule of rules) {
    const answer = answers[rule.question]
    if (typeof answer === 'string' && answer.trim().toLowerCase() === rule.answer) return rule.title
  }
  return definition.title
}

export const APPLICATION_DEFINITIONS: readonly ApplicationDefinition[] = [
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
    family: 'application', forum: 'high_court', confirmed: false, parent: null,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: SUBSTITUTION_QUESTIONS, dateFields: SUBSTITUTION_DATES, limitationCheck: true, numbering: NUMBERING,
    titleWhen: SUBSTITUTION_TITLE_WHEN,
  },
  {
    // An application for interim relief in a pending case. Its prayer is a numbered paragraph: the application
    // section numbers in arabic numerals, in a group of its own (see NUMBERING).
    kind: 'arzi-doctype', version: 1, id: 'interim_relief_application', title: 'Interim relief application',
    family: 'application', forum: 'high_court', confirmed: false, parent: null,
    parties: SIDES, sections: SECTIONS, layout: APPLICATION_LAYOUT,
    questions: INTERIM_RELIEF_QUESTIONS, dateFields: [], limitationCheck: false, numbering: NUMBERING,
  },
]
