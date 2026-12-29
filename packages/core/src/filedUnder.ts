// The provision a document is filed under: asked on every application, appeal and notice, printed as a centred
// UNDER line, and required by the export gate. One reading of the answer, shared by the builder and the gate, so
// they can never disagree about whether the advocate has answered.
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1 } from './matter'
import { docAnswerOf } from './docAnswers'
import { hasVisibleText } from './visibleText'

export const FILED_UNDER_KEY = 'filed_under'
// The short plain label the gate names in its detail. Never matter text and never the answer itself.
export const FILED_UNDER_DETAIL = 'Filed under'

export const asksFiledUnder = (definition: DocTypeDefinition | null): boolean =>
  definition !== null && definition.questions.some((question) => question.key === FILED_UNDER_KEY)

// The writ petition and the stay application are filed with the petition, and the stay vacation application likewise
// starts without a provision line: their Filed under is NOT mandatory, the field stays available and prints if
// filled, but an empty value neither blocks the download nor prints an empty UNDER line (lawyer, 21 Dec 2026 for the
// stay application; the stay vacation application follows it). Every other application, appeal and notice requires it.
export const FILED_UNDER_OPTIONAL_IDS: readonly string[] = ['stay', 'interim_order_application']
export const filedUnderRequired = (definition: DocTypeDefinition | null): boolean =>
  asksFiledUnder(definition) && definition !== null && !FILED_UNDER_OPTIONAL_IDS.includes(definition.id)

// A stored value that is not text, or shows no visible character, is no answer: a damaged field never throws.
const trimmedText = (value: unknown): string => (hasVisibleText(value) ? (value as string).trim() : '')

// A blank left inside the provision ("Order I Rule __ ...") is no answer: the paper must never print the blank, and
// the gate asks for the provision exactly as when the field is empty.
const PROVISION_BLANK = /(^|[^\p{L}\p{N}_])_+(?=$|[^\p{L}\p{N}_])/u
const withoutBlank = (value: string): string => (PROVISION_BLANK.test(value) ? '' : value)

// The answer in the advocate's own words, trimmed, or the empty string when none was given. Read from the document
// questions answer saved on this draft, then from the older locations of a draft saved before that panel existed:
// the interview answer, the case-details extension, or an answered question carrying the key or label.
export const filedUnderAnswer = (m: MatterBodyV1, definition: DocTypeDefinition): string => {
  const question = definition.questions.find((one) => one.key === FILED_UNDER_KEY)
  const defaultAnswer = trimmedText(question?.defaultAnswer)
  const saved = docAnswerOf(m.docAnswers, FILED_UNDER_KEY)
  if (typeof saved === 'string' && hasVisibleText(saved)) return withoutBlank(saved.trim())
  // A cleared pre-filled answer is no answer: the default is never put back over the advocate's clearing.
  if (typeof saved === 'string' && defaultAnswer !== '') return ''
  // A blank entry is no answer at all: keep looking, so an earlier empty answer never hides a later filled one.
  for (const answer of m.interview) {
    if (answer.key !== FILED_UNDER_KEY || answer.notApplicable) continue
    const said = trimmedText(answer.answer)
    if (said !== '' && withoutBlank(said) !== '') return said
  }
  const details = m.caseDetails as Record<string, unknown> | undefined
  if (details !== undefined && details !== null && typeof details === 'object') {
    for (const key of ['filedUnder', 'filed_under']) {
      if (!Object.prototype.hasOwnProperty.call(details, key)) continue
      const value = trimmedText(details[key])
      if (value !== '' && withoutBlank(value) !== '') return value
    }
  }
  const label = definition.questions.find((question) => question.key === FILED_UNDER_KEY)?.label ?? ''
  for (const question of m.questions) {
    if (question.status !== 'answered') continue
    const byKey = question.factKey === FILED_UNDER_KEY
    const byLabel = label !== '' && trimmedText(question.text) === label
    if (!byKey && !byLabel) continue
    const answered = trimmedText(question.answer)
    if (answered !== '' && withoutBlank(answered) !== '') return answered
  }
  return withoutBlank(defaultAnswer)
}
