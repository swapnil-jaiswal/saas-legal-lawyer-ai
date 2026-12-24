// A Hindi question that ends in the danda is the same question as the same words with a question mark. Invented data only.
import { describe, expect, it } from 'vitest'
import type { Question } from '@arzi/core/matter'
import { groupQuestions } from './questionGroups'

const q = (id: string, text: string, sectionId: string): Question => ({
  id, text, status: 'open', sectionId, answer: null,
} as unknown as Question)

describe('a question that ends in the danda', () => {
  it('stands once beside the same words with a question mark', () => {
    const groups = groupQuestions([
      q('a', 'क्या नोटिस दी गई थी?', 'facts'),
      q('b', 'क्या नोटिस दी गई थी।', 'grounds'),
    ])
    expect(groups).toHaveLength(1)
  })
})
