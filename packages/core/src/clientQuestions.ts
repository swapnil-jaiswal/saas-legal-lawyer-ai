// The client question list: the draft's open questions as one short message the advocate copies and sends himself.
// No model call and nothing stored. The words of a question are never changed.
import type { Question } from './matter'

export interface ClientQuestion { id: string; text: string
  /** Ticked at first: a question about the facts, which the client can answer. */
  suggested: boolean }

/** The open questions, each wording once, in the order asked. */
export const clientQuestions = (_questions: readonly Question[]): ClientQuestion[] => { throw new Error('not built') }

/** The opening line, then the chosen questions numbered from 1, one a line. '' when none is chosen. */
export const clientQuestionText = (_questions: readonly ClientQuestion[], _chosen: readonly string[], _opening: string): string => { throw new Error('not built') }
