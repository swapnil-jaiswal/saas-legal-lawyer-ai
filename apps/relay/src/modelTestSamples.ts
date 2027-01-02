// M4b: one short made-up sample per prompt kind for the model test. Invented names only; never a real case, date,
// price, key or prompt text. Pure data and two lookups; the route joins these with the live prompt records.
import type { AnyModelRequest } from '@arzi/core/apiNext'
import type { ModelTaskName } from './signaturesProvider'

export type TestGroup = 'draft' | 'facts' | 'change' | 'support' | 'read'

export interface TestSample {
  task: ModelTaskName
  request: AnyModelRequest
  /** The user text the call carries for this kind. */
  user: string
}

const MATTER = {
  parties: [
    { name: 'Invented Name One', role: 'petitioner', description: 'an invented party' },
    { name: 'Invented Name Two', role: 'respondent', description: 'an invented party' },
  ],
  facts: [{ id: 'f1', text: 'Invented Name One says Invented Name Two kept an invented item.' }],
  chronology: [{ id: 'c1', dateText: 'the first of an invented month', event: 'an invented event happened', annexure: null }],
  annexures: [{ id: 'a1', label: 'Annexure A-1', description: 'an invented paper' }],
  interview: [{ key: 'relief', answer: 'An invented relief is sought.' }],
  answers: [{ question: 'What is sought?', answer: 'An invented relief.' }],
  impugnedOrder: null,
  reliefSought: 'An invented relief before the invented forum.',
  stay: { sought: false, interimRelief: '' },
}

const EXTRACT: AnyModelRequest = {
  task: 'extract', matterId: '11111111-1111-4111-8111-111111111111', requestId: 'sample-extract-1',
  maskedText: 'Invented Name One paid an invented amount to Invented Name Two on an invented day.',
}

const DRAFT: AnyModelRequest = {
  task: 'draft_section', matterId: '11111111-1111-4111-8111-111111111111', requestId: 'sample-draft-1',
  sectionId: 'synopsis', matter: MATTER as never, context: [],
  authorities: [],
}

const REVISE: AnyModelRequest = {
  task: 'revise_section', matterId: '11111111-1111-4111-8111-111111111111', requestId: 'sample-revise-1',
  sectionId: 'synopsis', matter: MATTER as never, context: [], authorities: [],
  current: { sectionId: 'synopsis', paragraphs: [{ id: 'p1', text: 'An invented paragraph.', factIds: ['f1'], basis: null }] },
  instruction: 'Make the invented sentence shorter.',
}

const SUPPORT: AnyModelRequest = {
  task: 'support_check', matterId: '11111111-1111-4111-8111-111111111111', requestId: 'sample-support-1',
  proposition: 'Invented Name Two kept an invented item.', passage: 'Invented Name One says Invented Name Two kept it.',
}

const readingUser = (kind: string): string => JSON.stringify({
  task: kind, documentTitle: 'An invented paper', text: 'Invented Name One and Invented Name Two met on an invented day.',
})

const readingRequest = (task: ModelTaskName): AnyModelRequest =>
  ({ task, matterId: '11111111-1111-4111-8111-111111111111', requestId: `sample-${task}` }) as unknown as AnyModelRequest

/** The body of the request as the model sees it (ids left out, as modelPayload builds it). */
const userOf = (request: AnyModelRequest): string => {
  switch (request.task) {
    case 'extract': return request.maskedText
    case 'draft_section': return JSON.stringify({ matter: request.matter, context: request.context, authorities: request.authorities })
    case 'revise_section': return JSON.stringify({ matter: request.matter, context: request.context, authorities: request.authorities,
      current: request.current, instruction: request.instruction })
    case 'support_check': return JSON.stringify({ proposition: request.proposition, passage: request.passage })
  }
}

const sample = (task: ModelTaskName, request: AnyModelRequest, user?: string): TestSample =>
  ({ task, request, user: user ?? userOf(request) })

export const TEST_SAMPLES: readonly TestSample[] = [
  sample('extract', EXTRACT),
  sample('draft_section', DRAFT),
  sample('revise_section', REVISE),
  sample('support_check', SUPPORT),
  sample('reading_summary', readingRequest('reading_summary'), readingUser('reading_summary')),
  sample('reading_review', readingRequest('reading_review'), readingUser('reading_review')),
  sample('reading_followup', readingRequest('reading_followup'), readingUser('reading_followup')),
  sample('reading_join', readingRequest('reading_join'), readingUser('reading_join')),
]

const GROUP_TASKS: Readonly<Record<TestGroup, readonly ModelTaskName[]>> = {
  draft: ['draft_section'],
  facts: ['extract'],
  change: ['revise_section'],
  support: ['support_check'],
  read: ['reading_summary', 'reading_review', 'reading_followup', 'reading_join'],
}

/** The tasks of one group, in the order the test runs them. */
export function groupTasks(group: TestGroup): readonly ModelTaskName[] {
  return GROUP_TASKS[group]
}

/** The sample for one task, or null when the task is unknown. */
export function sampleRequestFor(task: ModelTaskName): AnyModelRequest | null {
  return TEST_SAMPLES.find((s) => s.task === task)?.request ?? null
}

/** The made-up user text for one task, or an empty string when the task is unknown. */
export function sampleUserFor(task: ModelTaskName): string {
  return TEST_SAMPLES.find((s) => s.task === task)?.user ?? ''
}

/** The samples of one group's prompt kinds. */
export function samplesForGroup(group: TestGroup): readonly TestSample[] {
  const tasks = GROUP_TASKS[group]
  return TEST_SAMPLES.filter((s) => tasks.includes(s.task))
}
