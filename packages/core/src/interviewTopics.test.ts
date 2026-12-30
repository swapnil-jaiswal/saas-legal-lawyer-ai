// A legal notice is sent to the other side and files nothing, so the interview asks it no delay question.
// Made-up words and data only.
import { describe, expect, it } from 'vitest'
import { interviewAsksTopic } from './interviewTopics'

describe('interview topics for a notice', () => {
  it.each(['notice_tpa_106', 'notice_ni_138'] as const)('%s is not asked the delay topic', (id) => {
    expect(interviewAsksTopic(id, 'delay')).toBe(false)
  })

  it('still asks a petition the delay topic', () => {
    expect(interviewAsksTopic('petition', 'delay')).toBe(true)
  })
})

describe('interview topics for the stay vacation application', () => {
  // The type asks its own harm question in its question panel, so the interview topic of the same name is not
  // asked again: one question has one answer place.
  it('does not ask the urgency topic of the stay vacation application', () => {
    expect(interviewAsksTopic('interim_order_application', 'urgency')).toBe(false)
  })

  it('still asks the stay vacation application the other topics', () => {
    expect(interviewAsksTopic('interim_order_application', 'delay')).toBe(true)
    expect(interviewAsksTopic('interim_order_application', 'territorial_jurisdiction')).toBe(true)
  })
})
