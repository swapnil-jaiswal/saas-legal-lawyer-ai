import { describe, expect, it } from 'vitest'
import { legacySelfCheckProposition } from './legacySelfCheckProposition'

describe('legacySelfCheckProposition follows the sentence rule of release 1.18.0', () => {
  it('cuts the sentence at a short form that the earlier rule did not know', () => {
    const text = 'See Ld. section 5 was read. Next.'
    const start = text.indexOf('section 5')
    const end = start + 'section 5'.length
    expect(legacySelfCheckProposition(text, start, end)).toBe('was read.')
  })
})
