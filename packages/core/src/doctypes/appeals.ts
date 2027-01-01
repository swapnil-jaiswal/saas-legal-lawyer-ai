// Appeals: first appeal, second appeal, FAFO and special appeal (piece N-5-doctype-appeals). Data only.
// Neutral placeholders no advocate has confirmed: plain labels, no period, no court fee, no valuation rule, no
// statutory wording. The date fields hold what the advocate types; nothing here computes a period or a last date.
import type {
  DateFieldDef, DocNumberingRule, DocQuestion, DocSectionDef, DocSlot, DocTypeDefinition, ForumKind,
} from '../doctype'
import type { MatterBodyV1 } from '../matter'
import { docAnswerOf } from '../docAnswers'
import { hasVisibleText } from '../visibleText'

/** One typed particular of an appeal. Optional fields never stop a download; a required one must be stated. */
export interface AppealFieldDef { key: string; label: string; required: boolean }
/** An appeal definition with its typed particulars. Assignable to DocTypeDefinition, so the registry reads it unchanged. */
export type AppealDefinition = DocTypeDefinition & { readonly fields: readonly AppealFieldDef[] }

// The particulars printed with a memo of appeal. Only the court fee is required: valuation, the declaration about
// other proceedings and maintainability are optional and stay optional.
const APPEAL_FIELDS: readonly AppealFieldDef[] = [
  { key: 'court_fee', label: 'Court fee paid on the memo of appeal', required: true },
  { key: 'valuation', label: 'Valuation of the appeal', required: false },
  { key: 'other_proceedings', label: 'Declaration about other proceedings', required: false },
  { key: 'maintainability', label: 'Maintainability of the appeal', required: false },
]

export interface AppealParticularsRow extends AppealFieldDef {
  /** The value as checked and printed: trimmed, so a blank box reads as no value. */
  value: string
  /** The value exactly as typed, spaces kept. The panel's controlled input shows this; trimming here would drop spaces mid-typing. */
  typed: string
}
export interface AppealParticularsView {
  rows: readonly AppealParticularsRow[]
  missingRequired: readonly string[]
  lines: readonly { key: string; text: string }[]
}

// A stored value that is not text, or is only whitespace, is no value: a damaged field never throws.
const trimmedText = (value: unknown): string => (hasVisibleText(value) ? (value as string).trim() : '')
// Read a field only when the record holds it as its own key, never a value inherited through its prototype.
const ownRaw = (record: unknown, key: string): string => {
  if (record === null || typeof record !== 'object' || !Object.prototype.hasOwnProperty.call(record, key)) return ''
  const held = (record as Record<string, unknown>)[key]
  return typeof held === 'string' ? held : ''
}
// Read a field only when the record holds it as its own key, never a value inherited through its prototype.
const ownText = (record: unknown, key: string): string => trimmedText(ownRaw(record, key))

/** The typed particulars of an appeal. Checks and printing use the trimmed value; a blank optional field prints nothing. */
export const appealParticularsView = (
  definitionId: string,
  values: Readonly<Record<string, string>> | undefined,
): AppealParticularsView => {
  const rows: AppealParticularsRow[] = appealFieldsOf(definitionId)
    .map((field) => {
      const typed = ownRaw(values, field.key)
      return { ...field, value: trimmedText(typed), typed }
    })
  return {
    rows,
    missingRequired: rows.filter((row) => row.required && row.value === '').map((row) => row.key),
    lines: rows.filter((row) => row.value !== '').map((row) => ({ key: row.key, text: `${row.label}: ${row.value}` })),
  }
}

export interface AppealDateRow { key: string; label: string; date: string }
const ISO_DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/

/** The dates entered for an appeal, in the order its definition names; a blank or non-date field prints nothing. */
export const appealDateRows = (
  definitionId: string,
  values: Readonly<Record<string, string>> | undefined,
): AppealDateRow[] => {
  const definition = appealById(definitionId)
  if (definition === undefined) return []
  return definition.dateFields
    .map((field) => ({ key: field.key, label: field.label, date: ownText(values, field.key) }))
    .filter((row) => ISO_DATE_SHAPE.test(row.date))
}

const APPELLANT_AND_RESPONDENT = [
  { role: 'petitioner', label: 'Appellant' },
  { role: 'respondent', label: 'Respondent' },
] as const

// A model section of an appeal: drafted text, never sworn, and always its own numbering group.
const modelSection = (
  key: string,
  title: string,
  o: { required: boolean; requiresFacts: boolean; contextFrom?: readonly string[]; citesJudgments?: boolean },
): DocSectionDef => ({
  key,
  title,
  source: 'model',
  sworn: false,
  required: o.required,
  requiresFacts: o.requiresFacts,
  ...(o.citesJudgments === true ? { citesJudgments: true } : {}),
  contextFrom: o.contextFrom ?? [],
})

const facts = (): DocSectionDef => modelSection('facts', 'Facts', { required: true, requiresFacts: true })
const grounds = (contextFrom: readonly string[]): DocSectionDef =>
  modelSection('grounds_of_appeal', 'Grounds of appeal',
    { required: true, requiresFacts: true, citesJudgments: true, contextFrom })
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
const FILED_UNDER: DocQuestion = { key: 'filed_under', label: 'Filed under (section, order or rule, and the Act)', interviewKey: null, required: true }

const decisionQuestion = (what: 'decree' | 'order'): DocQuestion => ({
  key: `${what}_under_appeal`,
  label: what === 'decree' ? 'Which decree is under appeal?' : 'Which order is under appeal?',
  interviewKey: null,
  guidance: what === 'decree'
    ? 'The Word file does not print this answer. Write the decree and its date in the Facts section.'
    : 'The Word file does not print this answer. Write the order and its date in the Facts section.',
})
const questionsOfLawQuestion = (): DocQuestion => ({
  key: 'questions_of_law', label: 'Which questions of law arise for decision?', interviewKey: null,
})
const earlierProceedingsQuestion = (): DocQuestion => ({
  key: 'earlier_proceedings', label: 'Are there earlier proceedings between the parties?',
  interviewKey: 'earlier_proceedings',
})
const appealLateQuestion = (): DocQuestion => ({
  key: 'appeal_late', label: 'Is the appeal filed after the limitation period?', interviewKey: null,
  kind: 'yes_no',
})

interface AppealSpec {
  id: string
  title: string
  forum: ForumKind
  dateFields: readonly DateFieldDef[]
  sections: readonly DocSectionDef[]
  questions: readonly DocQuestion[]
}

const appeal = (spec: AppealSpec): AppealDefinition => ({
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
  fields: APPEAL_FIELDS,
  titleHeading: true,
})

// The first appeal: grounds against the decree appealed from, then the prayer.
const firstAppealSections = (): DocSectionDef[] => [facts(), grounds(['facts']), prayer()]
// The second appeal: the questions of law come before the grounds, and it is the only appeal that asks for them.
const secondAppealSections = (): DocSectionDef[] => [
  facts(), questionsOfLaw(), grounds(['facts', 'questions_of_law']), prayer(),
]

export const APPEAL_DEFINITIONS: readonly AppealDefinition[] = [
  appeal({
    id: 'first_appeal',
    title: 'MEMO OF APPEAL',
    forum: 'appellate_court',
    dateFields: decreeDates(),
    sections: firstAppealSections(),
    questions: [FILED_UNDER, decisionQuestion('decree'), earlierProceedingsQuestion(), appealLateQuestion()],
  }),
  appeal({
    id: 'second_appeal',
    title: 'MEMO OF APPEAL',
    forum: 'high_court',
    dateFields: decreeDates(),
    sections: secondAppealSections(),
    questions: [FILED_UNDER, decisionQuestion('decree'), questionsOfLawQuestion(), earlierProceedingsQuestion(), appealLateQuestion()],
  }),
  appeal({
    id: 'fafo',
    title: 'MEMO OF APPEAL',
    forum: 'appellate_court',
    dateFields: orderDates(),
    sections: firstAppealSections(),
    questions: [FILED_UNDER, decisionQuestion('order'), earlierProceedingsQuestion(), appealLateQuestion()],
  }),
  appeal({
    id: 'special_appeal',
    title: 'MEMO OF APPEAL',
    forum: 'high_court',
    dateFields: orderDates(),
    sections: firstAppealSections(),
    questions: [FILED_UNDER, decisionQuestion('order'), earlierProceedingsQuestion(), appealLateQuestion()],
  }),
]

const appealById = (id: string): AppealDefinition | undefined => APPEAL_DEFINITIONS.find((d) => d.id === id)

/** The typed particulars of one appeal, or none for any other document type. */
export const appealFieldsOf = (definitionId: string): readonly AppealFieldDef[] => appealById(definitionId)?.fields ?? []

/** True when an appeal's one suggested annexure is its impugned decree: the appeals that carry a decree date. */
export const appealSuggestsDecree = (definitionId: string): boolean => {
  const definition = appealById(definitionId)
  return definition !== undefined && definition.dateFields.some((field) => field.key === 'decree_date')
}

/** The one annexure an appeal suggests: its impugned decree, or the impugned order for an order appeal. */
export const suggestedAnnexuresFor = (definitionId: string): readonly { description: string }[] => {
  if (appealById(definitionId) === undefined) return []
  return [{ description: appealSuggestsDecree(definitionId) ? 'Impugned decree' : 'Impugned order' }]
}

// Affirmative answers, longest first so 'yes' is tried before 'y'. An answer that begins with one of these and
// then ends or breaks (a space, a comma, a full stop) is an affirmative: "Yes, 40 days late" is a late appeal.
const YES_ANSWERS: readonly string[] = ['yes', 'true', 'haan', 'हाँ', 'हां', '1', 'y', 'ha']
const saysYes = (answer: string): boolean => {
  const text = answer.trim().toLowerCase().replace(/^[\s"'([-]+/, '').replace(/^जी(?:\s*[,.;:]\s*|\s+)/u, '')
  for (const word of YES_ANSWERS) {
    if (!text.startsWith(word)) continue
    const rest = text.slice(word.length)
    if (rest === '' || !/^[\p{L}\p{N}]/u.test(rest)) return true
  }
  return false
}

/** True when the advocate answered the appeal_late question in the affirmative. */
export const isAppealLate = (
  definitionId: string,
  matter: Pick<MatterBodyV1, 'interview' | 'questions' | 'docAnswers'>,
): boolean => {
  const definition = appealById(definitionId)
  if (definition === undefined) return false
  const saved = docAnswerOf(matter.docAnswers, 'appeal_late')
  if (typeof saved === 'boolean') return saved
  if (typeof saved === 'string' && hasVisibleText(saved)) return saysYes(saved)
  // A blank or damaged entry is no answer at all: keep looking, so an earlier empty answer never hides a later
  // filled one.
  for (const entry of matter.interview) {
    if (entry.key !== 'appeal_late' || entry.notApplicable) continue
    const said = trimmedText(entry.answer)
    if (said !== '') return saysYes(said)
  }
  const asked = definition.questions.find((question) => question.key === 'appeal_late')
  const label = trimmedText(asked?.label)
  for (const question of matter.questions) {
    if (question.status !== 'answered') continue
    const byKey = question.factKey === 'appeal_late'
    const byLabel = label !== '' && trimmedText(question.text) === label
    if (!byKey && !byLabel) continue
    const said = trimmedText(question.answer)
    if (said !== '') return saysYes(said)
  }
  return false
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const hasWholeTerm = (text: string, term: string): boolean =>
  term !== '' && new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'u').test(text)
const startsWithWholeTerm = (text: string, term: string): boolean =>
  term !== '' && new RegExp(`^${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'u').test(text)

/** True when an annexure is the impugned order or decree an appeal lists: its suggested description, or the
 *  reference the advocate typed in the impugned order, matches what the annexure says it is. */
export const isImpugnedAnnexure = (
  definitionId: string,
  annexure: { description: string },
  impugned: Pick<NonNullable<MatterBodyV1['impugnedOrder']>, 'reference'> | null = null,
): boolean => {
  const suggested = suggestedAnnexuresFor(definitionId)
  if (suggested.length === 0) return false
  const rawDesc = (annexure as { description?: unknown } | null | undefined)?.description
  const desc = trimmedText(rawDesc).toLowerCase().replace(/\s+/g, ' ')
  if (desc === '') return false
  for (const one of suggested) {
    const want = one.description.toLowerCase()
    const kind = want.replace('impugned ', '')
    if (desc === want || startsWithWholeTerm(desc, want)) return true
    if (hasWholeTerm(desc, 'impugned') && kind !== '' && hasWholeTerm(desc, kind)) return true
  }
  const reference = ownText(impugned, 'reference').toLowerCase().replace(/\s+/g, ' ')
  return reference !== '' && (desc === reference || hasWholeTerm(desc, reference))
}

/** The applications the app suggests for this draft: condonation of delay only when the appeal is late. */
export const suggestedApplicationsFor = (
  definitionId: string,
  matter: Pick<MatterBodyV1, 'interview' | 'questions' | 'docAnswers'>,
): readonly string[] => isAppealLate(definitionId, matter) ? ['condonation_application'] : []
