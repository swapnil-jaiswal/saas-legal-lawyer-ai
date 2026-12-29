// The document type words: every definition the app ships has a name and a short label in both languages, the English
// name is the definition's own title, and the Hindi is the usual Hindi court word with the English term in brackets.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from '../doctypes/index'
import { translate } from '../i18n'

const DEVANAGARI = /[\u0900-\u097F]/

describe('document type words', () => {
  it('names every shipped type, in both languages, without changing the English title', () => {
    // The screen catalogue names a notice or appeal by its kind; the paper prints LEGAL NOTICE or MEMO OF APPEAL as its heading.
    const screenTitles: Readonly<Record<string, string>> = {
      notice_tpa_106: 'Notice under section 106 of the Transfer of Property Act',
      notice_ni_138: 'Notice under section 138 of the Negotiable Instruments Act',
      first_appeal: 'First appeal',
      second_appeal: 'Second appeal',
      fafo: 'First appeal from order',
      special_appeal: 'Special appeal',
    }
    for (const definition of ALL_DEFINITIONS) {
      const titleKey = `doctype.title.${definition.id}`
      const screenTitle = screenTitles[definition.id] ?? definition.title
      expect(translate('en', titleKey), titleKey).toBe(screenTitle)
      const hi = translate('hi', titleKey)
      expect(hi, titleKey).toMatch(DEVANAGARI)
      expect(hi, titleKey).toContain(`(${screenTitle})`)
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
