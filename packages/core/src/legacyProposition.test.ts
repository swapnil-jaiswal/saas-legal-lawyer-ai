import { describe, expect, it } from 'vitest'
import { legacyPropositionFor } from './legacyProposition'

describe('legacyPropositionFor follows the sentence rule of release 1.18.0', () => {
  it('cuts the sentence at a short form that the earlier rule did not know', () => {
    const text = 'See Ld. Case No. 5 {{cite:a#s}} was passed.'
    const markerStart = text.indexOf('{{')
    expect(legacyPropositionFor(text, markerStart)).toBe('Case No. 5 was passed.')
  })
})
