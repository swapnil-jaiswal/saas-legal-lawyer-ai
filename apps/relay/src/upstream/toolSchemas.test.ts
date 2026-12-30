// Expects ./toolSchemas to export toolFor: ToolFor (one strict output schema per task).
import { describe, expect, it } from 'vitest'
import type { ModelTask } from '@arzi/core/api'
import type { ToolFor } from '../signatures'
import { toolFor as impl } from './toolSchemas'

const toolFor: ToolFor = impl
const TASKS: ModelTask[] = ['extract', 'draft_section', 'revise_section', 'support_check']
type S = Record<string, unknown>

/** Every object schema anywhere in the tree. */
function objects(s: unknown, out: S[] = []): S[] {
  if (Array.isArray(s)) { s.forEach((x) => objects(x, out)); return out }
  if (typeof s !== 'object' || s === null) return out
  const o = s as S
  const t = o.type
  if (t === 'object' || (Array.isArray(t) && t.includes('object')) || 'properties' in o) out.push(o)
  for (const v of Object.values(o)) objects(v, out)
  return out
}
const props = (s: S, ...path: string[]): S => {
  let cur: S = s
  for (const p of path) cur = p === '[]' ? (cur.items as S) : ((cur.properties as S)[p] as S)
  return cur
}

describe('toolFor', () => {
  it.each(TASKS)('%s: passes the description through and names the tool safely', (task) => {
    const t = toolFor(task, 'DESC-PART')
    expect(t.description).toBe('DESC-PART')
    expect(t.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/)
    expect(t.inputSchema.type).toBe('object')
  })

  it.each(TASKS)('%s: every object is strict, with additionalProperties false and all fields required', (task) => {
    const all = objects(toolFor(task, 'd').inputSchema)
    expect(all.length).toBeGreaterThan(0)
    for (const o of all) {
      expect(o.additionalProperties).toBe(false)
      expect([...((o.required as string[]) ?? [])].sort()).toEqual(Object.keys((o.properties as S) ?? {}).sort())
    }
  })

  it('extract has facts, chronology and questions with quotes', () => {
    const s = toolFor('extract', 'd').inputSchema
    expect(Object.keys(s.properties as S).sort()).toEqual(['chronology', 'facts', 'questions'])
    expect(Object.keys(props(s, 'facts', '[]').properties as S).sort()).toEqual(['quote', 'text'])
    expect(Object.keys(props(s, 'chronology', '[]').properties as S).sort()).toEqual(['dateText', 'event', 'quote'])
  })

  it.each(['draft_section', 'revise_section'] as const)('%s: paragraphs are strict objects with id, text and factIds', (task) => {
    const s = toolFor(task, 'd').inputSchema
    expect(Object.keys(s.properties as S).sort()).toEqual(['paragraphs', 'questions'])
    const para = props(s, 'paragraphs', '[]')
    expect(para.additionalProperties).toBe(false)
    expect(Object.keys(para.properties as S).sort()).toEqual(['factIds', 'id', 'text'])
    expect(Object.keys(props(s, 'questions', '[]').properties as S).sort()).toEqual(['factKey', 'text'])
  })

  it('revise_section version 2 asks for changed, added and removed, not the whole section', () => {
    const v2 = toolFor('revise_section', 'd', 2).inputSchema
    expect(Object.keys(v2.properties as S).sort()).toEqual(['added', 'changed', 'questions', 'removed'])
    for (const list of ['changed', 'added'] as const) {
      const para = props(v2, list, '[]')
      expect(para.additionalProperties).toBe(false)
      expect(Object.keys(para.properties as S).sort()).toEqual(['factIds', 'id', 'text'])
    }
    expect(props(v2, 'removed', '[]')).toMatchObject({ type: 'string' })
    expect(Object.keys(props(v2, 'questions', '[]').properties as S).sort()).toEqual(['factKey', 'text'])
    // Without the version, a revision keeps the version 1 paragraphs schema.
    const v1 = toolFor('revise_section', 'd').inputSchema
    expect(Object.keys(v1.properties as S).sort()).toEqual(['paragraphs', 'questions'])
  })

  it('support_check allows only the three verdicts', () => {
    const s = toolFor('support_check', 'd').inputSchema
    expect(Object.keys(s.properties as S).sort()).toEqual(['reason', 'verdict'])
    expect([...(props(s, 'verdict').enum as string[])].sort()).toEqual(['does_not_support', 'supports', 'unclear'])
  })

  it('gives a fresh schema each time, so one caller cannot change another', () => {
    const a = toolFor('extract', 'd')
    ;(a.inputSchema as S).additionalProperties = true
    expect(toolFor('extract', 'd').inputSchema.additionalProperties).toBe(false)
  })
})
