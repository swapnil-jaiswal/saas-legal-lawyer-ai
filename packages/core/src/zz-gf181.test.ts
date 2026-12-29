import { describe, expect, it } from 'vitest'
import { rewriteVerificationRefs } from './exportRefs'

const isV = (id: string): boolean => id === 'v1' || id === 'v2' || id === 'v3'
const run = (text: string): string => rewriteVerificationRefs(text, isV).text

describe('zz gf181 probe', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['As sworn in paragraphs {{para:v1}} to {{para:v2}} of the verification.', 'As sworn in the verification.'],
    ['As sworn in paragraphs {{para:v1}}, {{para:v2}} and {{para:v3}} of the verification.', 'As sworn in the verification.'],
    ['As sworn in paragraph {{para:v1}} of the verification.', 'As sworn in the verification.'],
    ['सत्यापन अनुच्छेद {{para:v1}} और {{para:v2}} के अनुसार कहा गया है।', 'सत्यापन के अनुसार कहा गया है।'],
    ['सत्यापन के अनुच्छेद {{para:v1}} से {{para:v2}} तक।', 'सत्यापन तक।'],
    ['Paragraph {{para:v1}} of the verification says so.', 'The verification says so.'],
  ]
  it('prints the closed forms', () => {
    for (const [input, expected] of cases) expect(run(input), input).toBe(expected)
  })
  it('leaves every other sentence as typed and reports its marks', () => {
    for (const input of ['Zorvan Quillfeather Limited का {{para:v1}} देखें।', 'See {{para:v1}} above.',
      'As sworn in paragraph {{para:v1}} and in paragraph {{para:v2}} of the verification.']) {
      const out = rewriteVerificationRefs(input, isV)
      expect(out.unusual, input).toContain('v1')
      expect(out.text, input).toBe(input)
    }
  })
})