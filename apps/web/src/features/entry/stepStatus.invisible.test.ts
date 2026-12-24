// Spaces and invisible marks alone are no answer. Invented data only.
import { describe, expect, it } from 'vitest'
import { stepStatusOf } from './stepStatus'
import type { MatterBodyV1 } from '@arzi/core/matter'

const base = (over: Partial<MatterBodyV1>): MatterBodyV1 => ({
  bareFacts: '', interview: [], caseDetails: {}, parties: [], facts: [], annexures: [], docTypeId: 'petition',
  ...over,
} as unknown as MatterBodyV1)

describe('questions step mark', () => {
  it('does not mark questions Done when an answer is only an invisible mark', () => {
    const matter = base({ interview: [
      { id: 'q1', answer: '\u200B', notApplicable: false },
      { id: 'q2', answer: 'Yes', notApplicable: false },
    ] as unknown as MatterBodyV1['interview'] })
    expect(stepStatusOf('questions', matter, { diaryCount: 0 })).not.toEqual({ kind: 'done' })
  })
})
