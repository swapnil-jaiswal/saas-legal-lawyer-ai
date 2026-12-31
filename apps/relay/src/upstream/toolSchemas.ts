import type { AnthropicTool, ToolFor } from '../signatures'

/**
 * One strict output schema per model task. Strict means every object in the tree carries
 * `additionalProperties: false` and names all of its properties as required, so a model cannot add a field the
 * prompt readers in the browser do not expect. The schema is structure only: the tool name and the description
 * come from the caller, and the description is the KV record's toolDescription, never text from this file.
 *
 * A fresh schema is built on every call, so a caller that changes the returned object cannot affect another call.
 */

type Schema = Record<string, unknown>

const text = (): Schema => ({ type: 'string' })

/** A value the model may leave unknown is null, never an invented string. */
const nullableText = (): Schema => ({ type: ['string', 'null'] })

const listOf = (items: Schema): Schema => ({ type: 'array', items })

/** An object that must match exactly: all properties present, no others, wherever it appears in the tree. */
const strictObject = (properties: Schema): Schema => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

const extractSchema = (): Schema =>
  strictObject({
    facts: listOf(strictObject({ text: text(), quote: text() })),
    chronology: listOf(strictObject({ dateText: text(), event: text(), quote: text() })),
    questions: listOf(strictObject({ text: text() })),
  })

const sectionSchema = (): Schema =>
  strictObject({
    paragraphs: listOf(
      strictObject({
        id: text(),
        text: text(),
        factIds: listOf(text()),
      }),
    ),
    questions: listOf(strictObject({ text: text(), factKey: nullableText() })),
  })

const changeParagraphSchema = (): Schema =>
  strictObject({ id: text(), text: text(), factIds: listOf(text()) })

const sectionChangeSchema = (): Schema =>
  strictObject({
    changed: listOf(changeParagraphSchema()),
    added: listOf(changeParagraphSchema()),
    removed: listOf(text()),
    questions: listOf(strictObject({ text: text(), factKey: nullableText() })),
  })

const supportSchema = (): Schema =>
  strictObject({
    verdict: { type: 'string', enum: ['supports', 'does_not_support', 'unclear'] },
    reason: text(),
  })

export const toolFor: ToolFor = (task, description, version) => {
  const inputSchema: Schema = task === 'extract'
    ? extractSchema()
    : task === 'support_check'
      ? supportSchema()
      : task === 'revise_section' && version === 2
        ? sectionChangeSchema()
        : sectionSchema()
  const tool: AnthropicTool = { name: 'arzi_' + task, description, inputSchema }
  return tool
}
