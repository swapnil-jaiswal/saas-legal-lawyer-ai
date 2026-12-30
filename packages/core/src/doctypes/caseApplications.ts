// Two applications in a pending writ petition: to add a party (impleadment) and to vacate an interim order.
// The ids use only words the hidden-word check already knows (hiddenOnly.test.ts), so neither list there had to change.
// Data only: neutral placeholder labels, no court-specific format value, no legal wording and no prompt text.
// Both are trial papers: offered for a new draft only where the switch for trial papers is on.
import type { DateFieldDef, DocQuestion, DocTypeDefinition } from '../doctype'

// Each application prints its one model section, its prayer, then its sworn affidavit, then the standard closing parts.
const SECTIONS = [
  { key: 'application', title: 'Application', source: 'model', sworn: false, required: true, requiresFacts: true,
    contextFrom: [], blocksWhenEmpty: true },
  { key: 'application_prayer', title: 'Prayer', source: 'model', sworn: false, required: true, requiresFacts: true,
    contextFrom: ['application'], blocksWhenEmpty: true },
  { key: 'application_affidavit', title: 'Affidavit in support', source: 'model', sworn: true, required: true,
    requiresFacts: true, contextFrom: ['application', 'application_prayer'], blocksWhenEmpty: true },
] as const
// The prayer is numbered on its own run, and the affidavit names its own paragraphs.
const NUMBERING = {
  application: { group: 'application', style: 'arabic' },
  application_prayer: { group: 'application_prayer', style: 'arabic' },
  application_affidavit: { group: 'application_affidavit', style: 'arabic' },
}
const LAYOUT = [
  { kind: 'part', part: 'cause_title', sectionId: null },
  { kind: 'model', section: 'application' },
  { kind: 'model', section: 'application_prayer' },
  { kind: 'model', section: 'application_affidavit' },
  { kind: 'part', part: 'verification_block', sectionId: null, closes: 'application_affidavit' },
  { kind: 'part', part: 'advocate_block', sectionId: null },
] as const

// The provision this application is filed under; the advocate may leave it blank.
const FILED_UNDER: DocQuestion = { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null }
// The impleadment application suggests its provision with the rule number left blank; the advocate may edit or clear it.
export const IMPLEADMENT_FILED_UNDER_DEFAULT = 'Order I Rule __ of the Code of Civil Procedure, 1908'
const MAIN_CASE: DocQuestion = { key: 'main_case', label: 'In which pending case is this application filed?', interviewKey: null,
  required: true }

const IMPLEADMENT_SIDES = [
  { role: 'petitioner', label: 'Petitioner' },
  { role: 'respondent', label: 'Respondent' },
  { role: 'other_person', label: 'Person to be added' },
] as const
const IMPLEADMENT_QUESTIONS: readonly DocQuestion[] = [{ ...FILED_UNDER, defaultAnswer: IMPLEADMENT_FILED_UNDER_DEFAULT, required: true }, MAIN_CASE,
  { key: 'made_by_new_party', label: 'Is the person to be added making this application?', interviewKey: null, kind: 'yes_no' },
  { key: 'added_as', label: 'Is the person to be added as a petitioner or as a respondent?', interviewKey: null, required: true },
  { key: 'connection', label: 'How is this person connected with the case?', interviewKey: null },
  { key: 'why_needed', label: 'Why can the case not be decided fully without this person?', interviewKey: null },
]

const STAY_SIDES = [
  { role: 'petitioner', label: 'Petitioner' },
  { role: 'respondent', label: 'Respondent' },
] as const
const STAY_DATES: readonly DateFieldDef[] = [
  { key: 'interim_order_date', label: 'Date of the interim order', required: true },
  { key: 'copy_given_date', label: 'Date a copy of this application was given to the other side', required: false },
]
const STAY_QUESTIONS: readonly DocQuestion[] = [FILED_UNDER, MAIN_CASE,
  { key: 'interim_order', label: 'What does the interim order say?', interviewKey: null, required: true },
  { key: 'copies_received', label: 'Were copies of the petition and its papers given to you before the order?', interviewKey: null,
    kind: 'yes_no' },
  { key: 'heard_before_order', label: 'Were you heard before the order was made?', interviewKey: null, kind: 'yes_no' },
  { key: 'grounds_to_vacate', label: 'Why should the order be vacated or changed?', interviewKey: null },
  { key: 'urgency', label: 'What harm does the order cause while it stands?', interviewKey: 'urgency' },
]

export const CASE_APPLICATION_DEFINITIONS: readonly DocTypeDefinition[] = [
  {
    kind: 'arzi-doctype', version: 1, id: 'other_party_application', title: 'Application for impleadment',
    family: 'application', forum: 'high_court', confirmed: false, parent: null, trial: true, titleHeading: true,
    parties: IMPLEADMENT_SIDES, sections: SECTIONS, layout: LAYOUT, questions: IMPLEADMENT_QUESTIONS,
    dateFields: [], limitationCheck: false, numbering: NUMBERING,
  },
  {
    kind: 'arzi-doctype', version: 1, id: 'interim_order_application', title: 'Application to vacate the interim order',
    family: 'application', forum: 'high_court', confirmed: false, parent: null, trial: true, titleHeading: true,
    parties: STAY_SIDES, sections: SECTIONS, layout: LAYOUT, questions: STAY_QUESTIONS,
    dateFields: STAY_DATES, limitationCheck: false, numbering: NUMBERING,
  },
]
