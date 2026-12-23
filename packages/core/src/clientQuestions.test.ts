import { describe, expect, it } from 'vitest'
import { clientQuestions, clientQuestionText } from './clientQuestions'
import type { Question } from './matter'

const ask = (id: string, text: string, over: Partial<Question> = {}): Question => ({ id, origin: 'model', sectionId: null, text, factKey: null,
  status: 'open', answer: null, createdAt: '2030-01-01T00:00:00.000Z', answeredAt: null, ...over })

describe('clientQuestions', () => {
  it('lists the open questions in the order asked, each wording once', () => {
    const list = clientQuestions([ask('a', 'When was the shop sealed?'), ask('b', 'Who served the notice?', { status: 'answered' }),
      ask('c', 'when was  the shop sealed'), ask('d', 'Was a receipt given?'), ask('e', 'Old one?', { status: 'dismissed' })])
    expect(list).toEqual([{ id: 'a', text: 'When was the shop sealed?', suggested: true }, { id: 'd', text: 'Was a receipt given?', suggested: true }])
  })
  it('keeps two questions apart that differ in one word or one Hindi sign', () => {
    expect(clientQuestions([ask('a', 'Was this order served?'), ask('b', 'Was that order served?')])).toHaveLength(2)
    expect(clientQuestions([ask('a', 'आदेश कब मिला?'), ask('b', 'आदेश कब मिले?')])).toHaveLength(2)
  })
  it('suggests only questions of fact: one about a citation, a contradiction or a left-out paragraph is for the advocate', () => {
    const list = clientQuestions([ask('a', 'A?'), ask('b', 'B?', { origin: 'extraction' }), ask('c', 'C?', { origin: 'citation' }),
      ask('d', 'D?', { origin: 'contradiction' }), ask('e', 'E?', { origin: 'grounding', leftOutReason: 'no_fact' }), ask('f', 'F?', { leftOutReason: 'unknown_token' })])
    expect(list.map((one) => one.suggested)).toEqual([true, true, false, false, false, false])
  })
  it('suggests a question when any place that asked it asked about a fact', () => {
    expect(clientQuestions([ask('a', 'A?', { origin: 'grounding', leftOutReason: 'no_fact' }), ask('b', 'a')])).toEqual([{ id: 'a', text: 'A?', suggested: true }])
  })
  it('puts a question of several lines on one line and drops one without words', () => {
    expect(clientQuestions([ask('a', ' When was\n the shop\tsealed? '), ask('b', ' \u200b ')]).map((one) => one.text)).toEqual(['When was the shop sealed?'])
  })
  it('never throws on a damaged list', () => {
    expect(clientQuestions([null, { id: 'x' }, ask('a', 'A?')] as unknown as Question[]).map((one) => one.id)).toEqual(['a'])
    expect(clientQuestions(undefined as unknown as Question[])).toEqual([])
  })
})

describe('clientQuestionText', () => {
  const list = [{ id: 'a', text: 'A?', suggested: true }, { id: 'b', text: 'B?', suggested: false }, { id: 'c', text: 'C?', suggested: true }]
  it('numbers the chosen questions from 1 in the order of the list', () => {
    expect(clientQuestionText(list, ['c', 'a', 'gone'], ' Please answer these: ')).toBe('Please answer these:\n\n1. A?\n2. C?')
  })
  it('leaves the opening out when it is blank, and holds nothing when none is chosen', () => {
    expect(clientQuestionText(list, ['b'], '  ')).toBe('1. B?')
    expect(clientQuestionText(list, [], 'Please answer these:')).toBe('')
  })
  it('leaves out a question that still holds a stand-in for a name', () => {
    const held = [{ id: 'a', text: 'When did [[PARTY_9]] get the notice?', suggested: false }, { id: 'b', text: 'B?', suggested: true }]
    expect(clientQuestionText(held, ['a', 'b'], 'Please answer:')).toBe('Please answer:\n\n1. B?')
    expect(clientQuestionText(held, ['a'], 'Please answer:')).toBe('')
  })
})
