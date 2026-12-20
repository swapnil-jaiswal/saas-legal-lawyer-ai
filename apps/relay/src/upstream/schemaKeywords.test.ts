// The provider refuses a whole request (400) when its output schema holds a keyword it does not know, so every schema
// the relay can send is held to a short list of allowed keywords. A stand-in for the provider accepts any schema:
// this test is the place where a wrong one is found before it is live.
import { describe, expect, it } from 'vitest'
import type { ModelTask } from '@arzi/core/api'
import type { ReadingWireTask } from '@arzi/core/apiReading'
import { readingTool } from './readingSchema'
import { toolFor } from './toolSchemas'

const MODEL_TASKS: ModelTask[] = ['extract', 'draft_section', 'revise_section', 'support_check']
const READING_TASKS: ReadingWireTask[] = ['reading_summary', 'reading_review', 'reading_followup', 'reading_join']
const ALLOWED = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'anyOf'])

type Schema = Record<string, unknown>

/** Every keyword of the tree that is not allowed, with its path. Names of properties are not keywords. */
function unknownKeywords(schema: Schema, path = '$'): string[] {
  const found = Object.keys(schema).filter((key) => !ALLOWED.has(key)).map((key) => `${path}.${key}`)
  for (const [name, child] of Object.entries((schema.properties ?? {}) as Record<string, Schema>)) {
    found.push(...unknownKeywords(child, `${path}.${name}`))
  }
  if (schema.items !== undefined) found.push(...unknownKeywords(schema.items as Schema, `${path}[]`))
  for (const [index, child] of ((schema.anyOf ?? []) as Schema[]).entries()) {
    found.push(...unknownKeywords(child, `${path}.anyOf${index}`))
  }
  return found
}

describe('output schemas sent to the provider', () => {
  it.each(MODEL_TASKS)('%s uses only keywords the provider accepts', (task) => {
    expect(unknownKeywords(toolFor(task, 'd').inputSchema)).toEqual([])
  })

  it.each(READING_TASKS)('%s uses only keywords the provider accepts', (task) => {
    expect(unknownKeywords(readingTool(task, 'd').inputSchema)).toEqual([])
  })

  it('a review join with the reference allowed uses only keywords the provider accepts', () => {
    expect(unknownKeywords(readingTool('reading_join', 'd', { reference: true }).inputSchema)).toEqual([])
  })

  it('finds a number limit inside a choice inside a list', () => {
    const schema = { type: 'array', items: { anyOf: [{ type: 'object', properties: { page: { type: 'integer', minimum: 1 } } }] } }
    expect(unknownKeywords(schema)).toEqual(['$[].anyOf0.page.minimum'])
  })

  it('asks for a whole number as the place of a reading point', () => {
    const points = (readingTool('reading_summary', 'd').inputSchema.properties as { points: { items: { anyOf: Schema[] } } }).points
    const [page, para] = points.items.anyOf.map((choice) => choice.properties as Record<string, Schema>)
    expect(page?.page).toEqual({ type: 'integer' })
    expect(para?.para).toEqual({ type: 'integer' })
  })
})
