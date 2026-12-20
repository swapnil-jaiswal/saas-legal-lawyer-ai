// The provision a document is filed under: asked on every application, appeal and notice, printed as a centred
// UNDER line, and required by the export gate. One reading of the answer, shared by the builder and the gate, so
// they can never disagree about whether the advocate has answered.
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1 } from './matter'
import { docAnswerOf } from './docAnswers'

export const FILED_UNDER_KEY = 'filed_under'
// The short plain label the gate names in its detail. Never matter text and never the answer itself.
export const FILED_UNDER_DETAIL = 'Filed under'

export const asksFiledUnder = (definition: DocTypeDefinition | null): boolean =>
  definition !== null && definition.questions.some((question) => question.key === FILED_UNDER_KEY)

// The answer in the advocate's own words, trimmed, or the empty string when none was given. Read from the document
// questions answer saved on this draft, then from the older locations of a draft saved before that panel existed:
// the interview answer, the case-details extension, or an answered question carrying the key or label.
export const filedUnderAnswer = (m: MatterBodyV1, definition: DocTypeDefinition): string => {
  const saved = docAnswerOf(m.docAnswers, FILED_UNDER_KEY)
  if (typeof saved === 'string' && saved.trim() !== '') return saved.trim()
  const said = m.interview.find((answer) => answer.key === FILED_UNDER_KEY && !answer.notApplicable)
  if (said !== undefined && said.answer.trim() !== '') return said.answer.trim()
  const details = m.caseDetails as Record<string, unknown> | undefined
  for (const key of ['filedUnder', 'filed_under']) {
    const value = details?.[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  const label = definition.questions.find((question) => question.key === FILED_UNDER_KEY)?.label ?? ''
  const answered = m.questions.find((question) => question.status === 'answered' && question.answer !== null
    && (question.factKey === FILED_UNDER_KEY || question.text.trim() === label))
  return answered?.answer?.trim() ?? ''
}
