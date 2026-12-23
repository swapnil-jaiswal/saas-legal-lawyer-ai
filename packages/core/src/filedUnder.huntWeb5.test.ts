import { describe, expect, it } from 'vitest'
import { filedUnderAnswer } from './filedUnder'
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1 } from './matter'

describe('filed under answer', () => {
  it('keeps a saved cleared answer over an older interview answer', () => {
    const definition = {
      id: 'amendment_application',
      questions: [{ key: 'filed_under', label: 'Filed under', interviewKey: null }],
    } as unknown as DocTypeDefinition
    const matter = {
      docAnswers: { filed_under: '' },
      interview: [{ key: 'filed_under', answer: 'Section 420 IPC', notApplicable: false }],
      caseDetails: {},
      questions: [],
      earlierProceedingRefs: [],
    } as unknown as MatterBodyV1
    expect(filedUnderAnswer(matter, definition)).toBe('')
  })
})
