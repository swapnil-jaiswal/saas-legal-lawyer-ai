// The client question list: the draft's open questions as one short message the advocate copies and sends himself.
// No model call and nothing stored. The words of a question are never changed, only the white space between them.
import type { Question } from './matter'
import { hasVisibleText } from './visibleText'

export interface ClientQuestion { id: string; text: string
  /** Ticked at first: a question about the facts, which the client can answer. */
  suggested: boolean }

// The same rule as the question groups on screen, copied here because core cannot import from the web app: the same
// words after lower case, spacing and the final question mark or full stop. Every other mark stays in place.
const questionKey = (text: string): string =>
  text.toLocaleLowerCase().replace(/\s+/gu, ' ').trim().replace(/[?.]$/u, '').trim()

/** The open questions, each wording once, in the order asked. */
export const clientQuestions = (questions: readonly Question[]): ClientQuestion[] => {
  if (!Array.isArray(questions)) return []
  const found = new Map<string, ClientQuestion>()
  for (const question of questions) {
    try {
      if (typeof question !== 'object' || question === null) continue
      if (typeof question.id !== 'string' || question.status !== 'open') continue
      const text = typeof question.text === 'string' ? question.text.replace(/\s+/gu, ' ').trim() : ''
      if (!hasVisibleText(text)) continue
      // A question the model or the extraction asked about a fact is suggested, unless the draft left it out.
      const fact = (question.origin === 'model' || question.origin === 'extraction') && !question.leftOutReason
      const key = questionKey(text)
      const one = found.get(key)
      if (one === undefined) {
        found.set(key, { id: question.id, text, suggested: fact })
      } else if (fact) {
        one.suggested = true
      }
    } catch {
      // A damaged item is left out and the rest of the list is still shown.
    }
  }
  return [...found.values()]
}

/** The opening line, then the chosen questions numbered from 1, one a line. '' when none is chosen. */
export const clientQuestionText = (questions: readonly ClientQuestion[], chosen: readonly string[], opening: string): string => {
  const picked = new Set(chosen)
  const lines = questions.filter((one) => picked.has(one.id)).map((one, index) => `${index + 1}. ${one.text}`)
  if (lines.length === 0) return ''
  const first = typeof opening === 'string' ? opening.trim() : ''
  return first === '' ? lines.join('\n') : `${first}\n\n${lines.join('\n')}`
}
