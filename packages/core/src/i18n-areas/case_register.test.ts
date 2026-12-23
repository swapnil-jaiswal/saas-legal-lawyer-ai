// The words of the case register. The keys and languages pass from the contracts commit on.
import { describe, expect, it } from 'vitest'
import { UI_CATALOGUE } from '../i18n'
import { caseRegisterWords } from './case_register'

describe('caseRegisterWords', () => {
  it('are registered, start with the area name and never claim that something was verified', () => {
    for (const [key, words] of Object.entries(caseRegisterWords)) {
      expect(key).toMatch(/^case_register\./)
      expect(UI_CATALOGUE[key]).toEqual(words)
      expect(words.en).not.toMatch(/verif/i)
    }
  })

  it('holds the order finality, order state, source date, settle and device words in both languages', () => {
    // The case page needs these words without reaching into another area; each Hindi entry waits for the translator.
    for (const key of [
      'case_register.order_finality.final', 'case_register.order_finality.interim',
      'case_register.order_finality.not_known', 'case_register.order_state.not_known',
      'case_register.field.source_date', 'case_register.settle_first',
      'case_register.device.this', 'case_register.device.other',
    ]) {
      const words = caseRegisterWords[key]
      expect(words, key).toBeDefined()
      expect(words!.en.trim(), key).not.toBe('')
      expect(words!.hi, key).toMatch(/[\u0900-\u097F]/)
    }
  })
})
