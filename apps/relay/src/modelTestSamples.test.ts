// M4b: made-up samples for the model test. Invented names only; no real case, prompt or key.
import { describe, expect, it } from 'vitest'
import { TEST_SAMPLES, sampleUserFor, sampleRequestFor, samplesForGroup } from './modelTestSamples'

describe('modelTestSamples', () => {
  it('has one short made-up sample for every prompt kind', () => {
    expect(TEST_SAMPLES.map((s) => s.task).sort()).toEqual([
      'draft_section', 'extract', 'reading_followup', 'reading_join', 'reading_review', 'reading_summary',
      'revise_section', 'support_check',
    ])
    for (const sample of TEST_SAMPLES) {
      const text = JSON.stringify(sample)
      expect(text.length).toBeLessThan(4000)
      expect(text).not.toMatch(/\b(19|20)\d{2}\b/)
      expect(text.toLowerCase()).not.toContain('real case')
    }
  })

  it('carries invented names only', () => {
    const all = JSON.stringify(TEST_SAMPLES)
    expect(all).toContain('Invented Name One')
    expect(all).toContain('Invented Name Two')
    expect(all).not.toContain('advocate@')
  })

  it('facts, change, support and read have the expected counts', () => {
    expect(samplesForGroup('facts')).toHaveLength(1)
    expect(samplesForGroup('change')).toHaveLength(1)
    expect(samplesForGroup('support')).toHaveLength(1)
    expect(samplesForGroup('read')).toHaveLength(4)
  })

  it('a request and a user text exist for every task', () => {
    for (const task of ['extract', 'draft_section', 'revise_section', 'support_check', 'reading_summary',
      'reading_review', 'reading_followup', 'reading_join'] as const) {
      expect(sampleRequestFor(task)).not.toBeNull()
      expect(typeof sampleUserFor(task)).toBe('string')
      expect(sampleUserFor(task).length).toBeGreaterThan(0)
    }
  })
})
