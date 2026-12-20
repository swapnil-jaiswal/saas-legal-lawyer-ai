// The words of the final design check piece L5: the Brief's one Hindi typing disclosure, in English and Hindi.
import { describe, expect, it } from 'vitest'
import { designPWords } from './design_p'

describe('design_p words', () => {
  it('names the Brief disclosure "How it works" in English and in Devanagari Hindi', () => {
    expect(designPWords['design_p.hindi_how_it_works']).toEqual({
      en: 'How it works',
      hi: 'यह कैसे काम करता है',
    })
  })
})
