// K1b: the exact bytes of every kind of model call. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import type { AnyModelRequest } from '@arzi/core/apiNext'
import type { PromptRecord } from './signatures'
import { modelPayload } from './modelPayload'

const record = (text: string): PromptRecord => ({ version: 'v1', text, tier: 'light', maxOutputTokens: 100, toolDescription: `TD ${text}` })
const common = record('COMMON'); const task = record('TASK'); const language = record('LANG')
const base = { matterId: 'm', requestId: 'r' }
const odd = 'एक "quote"\nline \u200d 🙂'
const matter = { facts: [{ id: 'f1', text: odd }] }
const M = JSON.stringify(matter)
const today = '2027-01-02'

describe('modelPayload: the exact user text of each task', () => {
  it.each([
    ['extract', { task: 'extract', ...base, maskedText: odd }, odd],
    ['extract with a date', { task: 'extract', ...base, maskedText: odd, today }, `{"today":"2027-01-02","maskedText":${JSON.stringify(odd)}}`],
    ['draft', { task: 'draft_section', ...base, sectionId: 's', matter, context: [], authorities: [] },
      `{"matter":${M},"context":[],"authorities":[]}`],
    ['draft of a later type with a date', { task: 'draft_section', ...base, docType: 'd', sectionId: 's', matter, context: [], authorities: [], today },
      `{"matter":${M},"context":[],"authorities":[],"today":"2027-01-02"}`],
    ['revise', { task: 'revise_section', ...base, sectionId: 's', matter, context: [], authorities: [], current: { a: 1 }, instruction: odd, today },
      `{"matter":${M},"context":[],"authorities":[],"current":{"a":1},"instruction":${JSON.stringify(odd)},"today":"2027-01-02"}`],
    ['support check', { task: 'support_check', ...base, proposition: odd, passage: 'p', today }, `{"proposition":${JSON.stringify(odd)},"passage":"p"}`],
  ] as const)('%s', (_name, request, user) => {
    const before = JSON.stringify(request)
    const made = (): unknown => modelPayload(request as unknown as AnyModelRequest, { common, task, language: null }, vi.fn(() => ({ name: 't' })) as never)
    expect(made()).toEqual({ system: 'COMMON\n\nTASK', user, tool: { name: 't' } })
    expect(made()).toEqual(made())
    expect(JSON.stringify(request)).toBe(before)
  })

  it('the language record comes last, and only a change-only revision asks for the second tool', () => {
    const request = { task: 'revise_section', ...base, sectionId: 's', matter, context: [], authorities: [], current: {}, instruction: 'i' }
    const toolFor = vi.fn(() => ({}))
    expect(modelPayload(request as unknown as AnyModelRequest, { common, task, language }, toolFor as never).system).toBe('COMMON\n\nTASK\n\nLANG')
    modelPayload({ ...request, reviseVersion: 2 } as unknown as AnyModelRequest, { common, task, language }, toolFor as never)
    expect(toolFor.mock.calls).toEqual([['revise_section', 'TD TASK'], ['revise_section', 'TD TASK', 2]])
  })
})
