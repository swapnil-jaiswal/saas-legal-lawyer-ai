// S1-7 ROUTE. The output schema of the reading tasks: { points: [{ heading, text, page | para, quote }] } with the
// headings of reading/contract.ts for the task; reading_join answers the same shape.
//
// The schema is structure only: the tool name and the description come from the caller, and the description is the
// KV record's toolDescription, never text from this file. Every object in the tree matches exactly (all properties
// present, no others), the same strictness the drafting schema uses, so a model cannot add a field the browser's
// readers do not expect.
//
// A place is EITHER a page or a paragraph, never both and never neither: the browser's parseReadingOutput drops a
// point that names both or none (reading/contract.ts, readingResult.test.ts). That is why one point is a choice of
// two exact objects rather than a single object with both fields nullable. A fresh schema is built on every call.
import type { ReadingWireTask } from '@arzi/core/apiReading'
import type { AnthropicTool } from '../signatures'

export type ReadingTool = (task: ReadingWireTask, description: string) => AnthropicTool

type Schema = Record<string, unknown>

/** The headings a summary may answer under (reading/contract.ts: SummaryHeading). */
const SUMMARY_HEADINGS = ['facts', 'issues', 'findings', 'order'] as const
/** The headings a review of the other side's draft may answer under (ReadingHeading in the contract). */
const REVIEW_HEADINGS = ['admitted', 'denied', 'unanswered', 'contradiction', 'missing_document',
  'citation_to_check'] as const
/** A follow-up question answers under one heading only. */
const ANSWER_HEADINGS = ['answer'] as const

/**
 * A join is made of parts whose outputs were a summary or a review, so it accepts both sets of headings. The part's
 * own task is not repeated here: the relay joins what the parts already said and adds no heading of its own.
 */
const JOIN_HEADINGS = [...SUMMARY_HEADINGS, ...REVIEW_HEADINGS] as const

const headingsFor = (task: ReadingWireTask): readonly string[] => {
  switch (task) {
    case 'reading_summary': return SUMMARY_HEADINGS
    case 'reading_review': return REVIEW_HEADINGS
    case 'reading_followup': return ANSWER_HEADINGS
    case 'reading_join': return JOIN_HEADINGS
  }
}

const text = (): Schema => ({ type: 'string' })

/**
 * An object that must match exactly: all properties present, no others. Same rule as upstream/toolSchemas.ts, so one
 * reading of the tree is enough for every reader in the app.
 */
const strictObject = (properties: Schema): Schema => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

/**
 * One point: a heading of the task, the text, the quote and ONE place numbered from 1 — page 3 of a PDF or paragraph
 * 12 of a Word or text file.
 *
 * The provider accepts no number limits in an output schema and refuses the whole request for one, so "from 1" is not
 * written here. The browser's reader (reading/readingResult.ts) drops a point whose place is below 1.
 */
const pointSchema = (headings: readonly string[]): Schema => {
  const head = (): Schema => ({ type: 'string', enum: [...headings] })
  const pagePoint = strictObject({ heading: head(), text: text(), page: { type: 'integer' }, quote: text() })
  const paraPoint = strictObject({ heading: head(), text: text(), para: { type: 'integer' }, quote: text() })
  return { anyOf: [pagePoint, paraPoint] }
}

export const readingTool: ReadingTool = (task, description) => ({
  name: 'arzi_' + task,
  description,
  inputSchema: strictObject({
    points: { type: 'array', items: pointSchema(headingsFor(task)) },
  }),
})
