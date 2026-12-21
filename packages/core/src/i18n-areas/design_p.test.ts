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

  it('names the Reading | Edit switch group "Draft view" in English and Hindi, apart from its buttons', () => {
    expect(designPWords['design_p.draft_view']).toEqual({ en: 'Draft view', hi: 'ड्राफ़्ट का रूप' })
    expect(designPWords['design_p.reading']).toEqual({ en: 'Reading', hi: 'पढ़ना' })
    expect(designPWords['design_p.edit']).toEqual({ en: 'Edit', hi: 'संपादन' })
  })
})
