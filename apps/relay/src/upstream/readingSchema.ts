// S1-7 ROUTE. The output schema of the reading tasks: { points: [{ heading, text, page | para, quote }] } with the
// headings of reading/contract.ts for the task; reading_join answers the same shape. A review that carried a second
// paper (decision 10) also accepts refPage | refPara with refQuote on a point, and so does the join of that review;
// without a second paper the schema is as before.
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

/** Decision 10 (reading/contract.ts): a review that carries a second paper may also name a place and quote in it.
 *  With a focus on a summary (or its join) the schema also allows the 'ratio' heading, first. Without one the schema
 *  is exactly today's. */
export interface ReadingToolOptions { reference?: boolean; ratio?: boolean }
export type ReadingTool = (task: ReadingWireTask, description: string, options?: ReadingToolOptions) => AnthropicTool

type Schema = Record<string, unknown>

/** The headings a summary may answer under without a focus: today's exact four (reading/contract.ts: SummaryHeading). */
const SUMMARY_HEADINGS = ['facts', 'issues', 'findings', 'order'] as const
/** With a focus the ratio on that point comes first. */
const FOCUSED_SUMMARY_HEADINGS = ['ratio', ...SUMMARY_HEADINGS] as const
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
const FOCUSED_JOIN_HEADINGS = [...FOCUSED_SUMMARY_HEADINGS, ...REVIEW_HEADINGS] as const

const headingsFor = (task: ReadingWireTask, ratio: boolean): readonly string[] => {
  switch (task) {
    case 'reading_summary': return ratio ? FOCUSED_SUMMARY_HEADINGS : SUMMARY_HEADINGS
    case 'reading_review': return REVIEW_HEADINGS
    case 'reading_followup': return ANSWER_HEADINGS
    case 'reading_join': return ratio ? FOCUSED_JOIN_HEADINGS : JOIN_HEADINGS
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
const pointSchema = (task: ReadingWireTask, reference: boolean, ratio: boolean): Schema => {
  const head = (): Schema => ({ type: 'string', enum: [...headingsFor(task, ratio)] })
  const fields = (place: 'page' | 'para'): Schema => ({ heading: head(), text: text(), [place]: { type: 'integer' },
    quote: text() })
  const pagePoint = strictObject(fields('page'))
  const paraPoint = strictObject(fields('para'))
  // Without a second paper the choices are exactly today's two. With one, the point may also carry its reference
  // place and quote (both or neither), so every form is listed: page or para in the paper, with or without the second.
  // A join of a review allows them too: its parts came from a review that carried a second paper, so the join keeps
  // the reference place each part named (the join request itself never carries `reference`).
  if (!reference || (task !== 'reading_review' && task !== 'reading_join')) return { anyOf: [pagePoint, paraPoint] }
  const withRef = (place: 'page' | 'para', refPlace: 'refPage' | 'refPara'): Schema =>
    strictObject({ ...fields(place), [refPlace]: { type: 'integer' }, refQuote: text() })
  return { anyOf: [pagePoint, paraPoint,
    withRef('page', 'refPage'), withRef('page', 'refPara'),
    withRef('para', 'refPage'), withRef('para', 'refPara')] }
}

export const readingTool: ReadingTool = (task, description, options) => ({
  name: 'arzi_' + task,
  description,
  inputSchema: strictObject({
    points: { type: 'array', items: pointSchema(task, options?.reference === true, options?.ratio === true) },
  }),
})
