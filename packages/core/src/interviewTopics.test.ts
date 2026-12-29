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
