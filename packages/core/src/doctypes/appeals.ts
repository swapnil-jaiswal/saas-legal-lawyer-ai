// Appeals: first appeal, second appeal, FAFO and special appeal (piece N-5-doctype-appeals). Data only.
// Neutral placeholders no advocate has confirmed: plain labels, no period, no court fee, no valuation rule, no
// statutory wording. The date fields hold what the advocate types; nothing here computes a period or a last date.
import type {
  DateFieldDef, DocNumberingRule, DocQuestion, DocSectionDef, DocSlot, DocTypeDefinition, ForumKind,
} from '../doctype'

const APPELLANT_AND_RESPONDENT = [
  { role: 'petitioner', label: 'Appellant' },
  { role: 'respondent', label: 'Respondent' },
] as const

// A model section of an appeal: drafted text, never sworn, and always its own numbering group.
const modelSection = (
  key: string,
  title: string,
  o: { required: boolean; requiresFacts: boolean; contextFrom?: readonly string[] },
): DocSectionDef => ({
  key,
  title,
  source: 'model',
  sworn: false,
  required: o.required,
  requiresFacts: o.requiresFacts,
  contextFrom: o.contextFrom ?? [],
})

const facts = (): DocSectionDef => modelSection('facts', 'Facts', { required: true, requiresFacts: true })
const grounds = (contextFrom: readonly string[]): DocSectionDef =>
  modelSection('grounds_of_appeal', 'Grounds of appeal', { required: true, requiresFacts: true, contextFrom })
const questionsOfLaw = (): DocSectionDef =>
  modelSection('questions_of_law', 'Questions of law', { required: true, requiresFacts: false, contextFrom: ['facts'] })
const prayer = (): DocSectionDef =>
  modelSection('prayer', 'Prayer', { required: true, requiresFacts: false, contextFrom: ['grounds_of_appeal'] })

// The filing order: the index first, then the cause title and the memo of parties, then the model sections in the
// order they are given, then the advocate block. No verification and no sworn section: this filing has none.
const layoutOf = (sections: readonly DocSectionDef[]): DocSlot[] => [
  { kind: 'part', part: 'index', sectionId: null, component: 'index' },
  { kind: 'part', part: 'cause_title', sectionId: null },
  { kind: 'part', part: 'memo_of_parties', sectionId: null, component: 'memoOfParties' },
  ...sections.map((s): DocSlot => ({ kind: 'model', section: s.key })),
  { kind: 'part', part: 'advocate_block', sectionId: null },
]

// Each model section numbers in a group of its own, in arabic numerals. The court template still wins.
const numberingOf = (sections: readonly DocSectionDef[]): Record<string, DocNumberingRule> =>
  Object.fromEntries(sections.map((s) => [s.key, { group: s.key, style: 'arabic' }]))

const copyDates = (): DateFieldDef[] => [
  { key: 'copy_applied_date', label: 'Date the certified copy was applied for', required: false },
  { key: 'copy_ready_date', label: 'Date the certified copy was ready', required: false },
]
const decreeDates = (): DateFieldDef[] => [
  { key: 'decree_date', label: 'Date of the decree', required: true },
  ...copyDates(),
]
const orderDates = (): DateFieldDef[] => [
  { key: 'order_date', label: 'Date of the order', required: true },
  ...copyDates(),
]

// The provision this appeal is filed under, asked on every appeal and printed under the case-number line.
const FILED_UNDER: DocQuestion = { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null }

const decisionQuestion = (what: 'decree' | 'order'): DocQuestion => ({
  key: `${what}_under_appeal`,
  label: what === 'decree' ? 'Which decree is under appeal?' : 'Which order is under appeal?',
  interviewKey: null,
})
const questionsOfLawQuestion = (): DocQuestion => ({
  key: 'questions_of_law', label: 'Which questions of law arise for decision?', interviewKey: null,
})
const earlierProceedingsQuestion = (): DocQuestion => ({
  key: 'earlier_proceedings', label: 'Are there earlier proceedings between the parties?',
  interviewKey: 'earlier_proceedings',
})

interface AppealSpec {
  id: string
  title: string
  forum: ForumKind
  dateFields: readonly DateFieldDef[]
  sections: readonly DocSectionDef[]
  questions: readonly DocQuestion[]
}

const appeal = (spec: AppealSpec): DocTypeDefinition => ({
  kind: 'arzi-doctype',
  version: 1,
  id: spec.id,
  title: spec.title,
  family: 'appeal',
  forum: spec.forum,
  confirmed: false,
  parent: null,
  parties: APPELLANT_AND_RESPONDENT,
  sections: spec.sections,
  layout: layoutOf(spec.sections),
  questions: spec.questions,
  dateFields: spec.dateFields,
  limitationCheck: true,
  numbering: numberingOf(spec.sections),
})

// The first appeal: grounds against the decree appealed from, then the prayer.
const firstAppealSections = (): DocSectionDef[] => [facts(), grounds(['facts']), prayer()]
// The second appeal: the questions of law come before the grounds, and it is the only appeal that asks for them.
const secondAppealSections = (): DocSectionDef[] => [
  facts(), questionsOfLaw(), grounds(['facts', 'questions_of_law']), prayer(),
]

export const APPEAL_DEFINITIONS: readonly DocTypeDefinition[] = [
  appeal({
    id: 'first_appeal',
    title: 'First appeal',
    forum: 'appellate_court',
    dateFields: decreeDates(),
    sections: firstAppealSections(),
    questions: [FILED_UNDER, decisionQuestion('decree'), earlierProceedingsQuestion()],
  }),
  appeal({
    id: 'second_appeal',
    title: 'Second appeal',
    forum: 'high_court',
    dateFields: decreeDates(),
    sections: secondAppealSections(),
    questions: [FILED_UNDER, decisionQuestion('decree'), questionsOfLawQuestion(), earlierProceedingsQuestion()],
  }),
  appeal({
    id: 'fafo',
    title: 'First appeal from order',
    forum: 'appellate_court',
    dateFields: orderDates(),
    sections: firstAppealSections(),
    questions: [FILED_UNDER, decisionQuestion('order'), earlierProceedingsQuestion()],
  }),
  appeal({
    id: 'special_appeal',
    title: 'Special appeal',
    forum: 'high_court',
    dateFields: orderDates(),
    sections: firstAppealSections(),
    questions: [FILED_UNDER, decisionQuestion('order'), earlierProceedingsQuestion()],
  }),
]
