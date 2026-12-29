// The document type words: every definition the app ships has a name and a short label in both languages, the English
// name is the definition's own title, and the Hindi is the usual Hindi court word with the English term in brackets.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from '../doctypes/index'
import { translate } from '../i18n'

const DEVANAGARI = /[\u0900-\u097F]/
// A confirmed print title carries no English gloss; its exact Hindi is pinned here.
const CONFIRMED_TITLES: Readonly<Record<string, string>> = {
  other_party_application: 'पक्षकार बनाए जाने हेतु आवेदन',
}

describe('document type words', () => {
  it('names every shipped type, in both languages, without changing the English title', () => {
    for (const definition of ALL_DEFINITIONS) {
      const titleKey = `doctype.title.${definition.id}`
      expect(translate('en', titleKey), titleKey).toBe(definition.title)
      const hi = translate('hi', titleKey)
      expect(hi, titleKey).toMatch(DEVANAGARI)
      const confirmed = CONFIRMED_TITLES[definition.id]
      if (confirmed === undefined) expect(hi, titleKey).toContain(`(${definition.title})`)
      else expect(hi, titleKey).toBe(confirmed)
      const shortKey = `doctype.short.${definition.id}`
      expect(translate('en', shortKey), shortKey).not.toBe(shortKey)
      expect(translate('hi', shortKey), shortKey).toMatch(DEVANAGARI)
    }
  })

  it('uses the legal Hindi words for a counter affidavit and for setting aside abatement', () => {
    expect(translate('hi', 'doctype.title.counter_affidavit')).toBe('प्रति शपथपत्र (Counter affidavit)')
    expect(translate('hi', 'doctype.short.counter_affidavit')).toBe('प्रति शपथपत्र (Counter)')
    const question = translate('hi', 'doctype.question.setting_aside_abatement')
    expect(question).toContain('अपास्त करना')
    expect(question).not.toContain('अलग करन')
    const variant = translate('hi', 'doctype.title_variant.substitution_application.setting_aside_abatement.yes')
    expect(variant).toContain('अपास्त करने')
    expect(variant).not.toContain('अलग करन')
  })
})
