// The December lawyer changes added new English labels on document types. Each one must read in Hindi too.
import { describe, expect, it } from 'vitest'
import { UI_CATALOGUE } from './i18n'

const DEVANAGARI = /[\u0900-\u097F]/
const EXPECTED: Record<string, string> = {
  'doctype.question.filed_under': 'Filed under (section, order or rule, and the Act)',
  'doctype.question.appeal_late': 'Is the appeal filed after the limitation period?',
  'doctype.field.court_fee': 'Court fee paid on the memo of appeal',
  'doctype.field.valuation': 'Valuation of the appeal',
  'doctype.field.other_proceedings': 'Declaration about other proceedings',
  'doctype.field.maintainability': 'Maintainability of the appeal',
  'doctype.annexure.impugned_decree': 'Impugned decree',
  'doctype.annexure.impugned_order': 'Impugned order',
  'sections.title.appeal_particulars': 'Appeal particulars',
}

describe('Hindi labels for the December lawyer changes', () => {
  it('has each new English label in Hindi, in Devanagari and different from English', () => {
    for (const [key, english] of Object.entries(EXPECTED)) {
      const entry = UI_CATALOGUE[key]
      expect(entry, key).toBeDefined()
      expect(entry?.en, key).toBe(english)
      expect(entry?.hi, key).toMatch(DEVANAGARI)
      expect(entry?.hi, key).not.toBe(english)
    }
  })
})
