import { describe, expect, it } from 'vitest'
import { rewriteVerificationRefs } from './exportRefs'

const isV = (id: string): boolean => id === 'v1' || id === 'v2' || id === 'v3'
const run = (text: string): string => rewriteVerificationRefs(text, isV).text

describe('zz gf181 probe', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['As sworn in paragraphs {{para:v1}} to {{para:v2}} of the verification.', 'As sworn in the verification.'],
    ['As sworn in paragraphs {{para:v1}} or {{para:v2}} of the verification.', 'As sworn in the verification.'],
    ['As sworn in paragraphs {{para:v1}} read with {{para:v2}} of the verification.', 'As sworn in the verification.'],
    ['सत्यापन अनुच्छेद {{para:v1}} और {{para:v2}} के अनुसार कहा गया है।', 'सत्यापन के अनुसार कहा गया है।'],
    ['सत्यापन के अनुच्छेद {{para:v1}}, {{para:v2}} के अनुसार।', 'सत्यापन के अनुसार।'],
    ['As sworn in paragraphs {{para:v1}} and {{para:ps1}} of the verification.', 'paragraph {{para:ps1}} and the verification'],
    ['As stated at paragraph {{para:v1}}of the verification.', 'As stated at the verification.'],
    ['As sworn in paragraph {{para:v1}} above.', 'As sworn in the verification above.'],
    ['The paragraph {{para:v1}} says so.', 'The verification says so.'],
    ['See para.{{para:v1}} above.', 'See the verification above.'],
    ['As sworn in paragraph {{para:v1}} above, the deponent राम said.', 'As sworn in the verification above, the deponent राम said.'],
    ['See {{para:v1}} of the verification.', 'See the verification.'],
    ['The facts are as stated in para. {{para:v1}} above.', 'as stated in the verification above.'],
    ['Paragraph {{para:v1}} of the verification says so.', 'The verification says so.'],
    ['As sworn in paragraphs {{para:v1}}, {{para:v2}} and {{para:v3}} of the verification.', 'As sworn in the verification.'],
    ['As sworn in paragraph {{para:v1}} & {{para:v2}} of the verification.', 'As sworn in the verification.'],
    ['As sworn in para {{para:v1}} to para {{para:v2}} of the verification.', 'As sworn in the verification.'],
    ['As sworn in paragraph {{para:v1}}of the verification.', 'As sworn in the verification.'],
    ['सत्यापन अनुच्छेद {{para:v1}} से {{para:v2}} तक।', 'सत्यापन तक।'],
    ['अनुच्छेद {{para:v1}} और {{para:v2}} देखें।', 'सत्यापन देखें।'],
    ['As sworn in paragraphs {{para:v1}} and {{para:v2}} and {{para:ps1}} of the verification.', 'paragraph {{para:ps1}} and the verification'],
    ['paragraph {{para:v1}}, paragraph {{para:v2}} and paragraph {{para:v3}} of the verification.', 'The verification.'],
  ]
  it('prints the review wordings and variants', () => {
    for (const [input, expected] of cases) {
      const got = run(input)
      console.log(JSON.stringify(input), '=>', JSON.stringify(got))
      expect(got, input).toContain(expected)
      expect(got, input).not.toContain('{{para:v')
      expect(got, input).not.toContain('paragraph the verification')
      expect(got, input).not.toContain('paragraphs the verification')
    }
  })
  it('leaves an unrewordable sentence as typed and reports it', () => {
    for (const input of ['Zorvan Quillfeather Limited का {{para:v1}} देखें।', 'See {{para:v1}} above.']) {
      const out = rewriteVerificationRefs(input, isV)
      console.log(JSON.stringify(input), '=> unusual', out.unusual, JSON.stringify(out.text))
      expect(out.unusual).toContain('v1')
      expect(out.text).toBe(input)
    }
  })
})