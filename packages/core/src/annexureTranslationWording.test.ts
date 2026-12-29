// Only a certified translator may make or certify a translation. No interface or printed line may say or suggest
// that the advocate, the clerk, counsel or the deponent verifies or certifies one.
import { describe, expect, it } from 'vitest'
import { UI_CATALOGUE, translate } from './i18n'

const ABOUT_TRANSLATION = /translat|अनुवाद/iu
const WHO_MAY_NOT = /advocate|deponent|clerk|counsel|वकील|अधिवक्ता|शपथकर्ता|मुंशी/iu
const MAY_NOT_VERIFY = /\b(?:verif(?:y|ied|ies|ication)|attest(?:ed)?|certif(?:y|ied)\s+by)\b|सत्यापित|सत्यापन/iu

describe('the words about a translation', () => {
  it('put the making of a translation on a certified translator, in English and in Hindi', () => {
    const params = { label: 'Made-up A-1' }
    expect(translate('en', 'annexure_rules.warn.translation_missing', params))
      .toContain('must be made by a certified translator, of the district court or another person certified in the field')
    expect(translate('hi', 'annexure_rules.warn.translation_missing', params))
      .toContain('प्रमाणित अनुवादक')
  })

  it('never name an advocate, clerk, counsel or deponent as one who verifies or certifies it', () => {
    const offenders: string[] = []
    for (const [key, entry] of Object.entries(UI_CATALOGUE)) {
      for (const text of Object.values(entry)) {
        if (!ABOUT_TRANSLATION.test(text)) continue
        if (WHO_MAY_NOT.test(text) || MAY_NOT_VERIFY.test(text)) offenders.push(`${key}: ${text}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
