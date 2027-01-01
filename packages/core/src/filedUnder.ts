// The provision a document is filed under: asked on every application, appeal and notice, printed as a centred
// UNDER line, and required by the export gate. One reading of the answer, shared by the builder and the gate, so
// they can never disagree about whether the advocate has answered.
import type { DocQuestion, DocTypeDefinition } from './doctype'
import type { MatterBodyV1 } from './matter'
import { docAnswerOf, provisionWithoutBlank } from './docAnswers'
import { hasVisibleText } from './visibleText'
import { isNewPaperLayout } from './paperLayout'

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

// The provision each notice fills from its type came with the new paper; an old draft keeps its empty UNDER line.
const NOTICES_WITH_PREFILLED_PROVISION: readonly string[] = ['notice_ni_138', 'notice_tpa_106']
const defaultAnswerOf = (definition: DocTypeDefinition, question: DocQuestion | undefined,
  m: MatterBodyV1): string =>
  (NOTICES_WITH_PREFILLED_PROVISION.includes(definition.id) && !isNewPaperLayout(m)
    ? '' : trimmedText(question?.defaultAnswer))

// The answer in the advocate's own words, trimmed, or the empty string when none was given. Read from the document
// questions answer saved on this draft, then from the older locations of a draft saved before that panel existed:
// the interview answer, the case-details extension, or an answered question carrying the key or label.
export const filedUnderAnswer = (m: MatterBodyV1, definition: DocTypeDefinition): string => {
  const question = definition.questions.find((one) => one.key === FILED_UNDER_KEY)
  // The notices' prefilled provision came with the new paper; an old draft keeps its empty UNDER line.
  const defaultAnswer = defaultAnswerOf(definition, question, m)
  const newLayout = isNewPaperLayout(m)
  const saved = docAnswerOf(m.docAnswers, FILED_UNDER_KEY)
  if (typeof saved === 'string' && hasVisibleText(saved)) return provisionWithoutBlank(saved.trim(), newLayout)
  // A cleared pre-filled answer is no answer: the default is never put back over the advocate's clearing. In a new
  // draft an empty box is the advocate's latest answer and wins over an older interview entry; an old draft keeps
  // the 50aecd18 reading, where an empty saved answer beside an interview answer was the interview answer.
  if (typeof saved === 'string' && (defaultAnswer !== '' || (saved === '' && newLayout))) return ''
  // A blank entry is no answer at all: keep looking, so an earlier empty answer never hides a later filled one.
  let sawBlank = false
  for (const answer of m.interview) {
    if (answer.key !== FILED_UNDER_KEY || answer.notApplicable) continue
    const said = trimmedText(answer.answer)
    if (said === '') continue
    if (provisionWithoutBlank(said, newLayout) === '') { sawBlank = true; continue }
    return said
  }
  const details = m.caseDetails as Record<string, unknown> | undefined
  if (details !== undefined && details !== null && typeof details === 'object') {
    for (const key of ['filedUnder', 'filed_under']) {
      if (!Object.prototype.hasOwnProperty.call(details, key)) continue
      const value = trimmedText(details[key])
      if (value === '') continue
      if (provisionWithoutBlank(value, newLayout) === '') { sawBlank = true; continue }
      return value
    }
  }
  const label = definition.questions.find((question) => question.key === FILED_UNDER_KEY)?.label ?? ''
  for (const question of m.questions) {
    if (question.status !== 'answered') continue
    const byKey = question.factKey === FILED_UNDER_KEY
    const byLabel = label !== '' && trimmedText(question.text) === label
    if (!byKey && !byLabel) continue
    const answered = trimmedText(question.answer)
    if (answered === '') continue
    if (provisionWithoutBlank(answered, newLayout) === '') { sawBlank = true; continue }
    return answered
  }
  return sawBlank ? '' : provisionWithoutBlank(defaultAnswer, newLayout)
}

// True when a source holds a provision that still carries a blank to fill in by hand (an underscore run, dotted
// blank or bracketed blank): the line must be called out and block the download, never vanish from the paper.
export const filedUnderHasBlank = (m: MatterBodyV1, definition: DocTypeDefinition): boolean => {
  const question = definition.questions.find((one) => one.key === FILED_UNDER_KEY)
  const defaultAnswer = defaultAnswerOf(definition, question, m)
  const newLayout = isNewPaperLayout(m)
  const saved = docAnswerOf(m.docAnswers, FILED_UNDER_KEY)
  if (typeof saved === 'string' && hasVisibleText(saved)) {
    return provisionWithoutBlank(saved.trim(), newLayout) === ''
  }
  if (typeof saved === 'string' && (defaultAnswer !== '' || (saved === '' && newLayout))) return false
  let sawBlank = false
  for (const answer of m.interview) {
    if (answer.key !== FILED_UNDER_KEY || answer.notApplicable) continue
    const said = trimmedText(answer.answer)
    if (said === '') continue
    if (provisionWithoutBlank(said, newLayout) === '') { sawBlank = true; continue }
    return false
  }
  const details = m.caseDetails as Record<string, unknown> | undefined
  if (details !== undefined && details !== null && typeof details === 'object') {
    for (const key of ['filedUnder', 'filed_under']) {
      if (!Object.prototype.hasOwnProperty.call(details, key)) continue
      const value = trimmedText(details[key])
      if (value === '') continue
      if (provisionWithoutBlank(value, newLayout) === '') { sawBlank = true; continue }
      return false
    }
  }
  const label = question?.label ?? ''
  for (const answer of m.questions) {
    if (answer.status !== 'answered') continue
    const byKey = answer.factKey === FILED_UNDER_KEY
    const byLabel = label !== '' && trimmedText(answer.text) === label
    if (!byKey && !byLabel) continue
    const answered = trimmedText(answer.answer)
    if (answered === '') continue
    if (provisionWithoutBlank(answered, newLayout) === '') { sawBlank = true; continue }
    return false
  }
  return sawBlank || (defaultAnswer !== '' && provisionWithoutBlank(defaultAnswer, newLayout) === '')
}