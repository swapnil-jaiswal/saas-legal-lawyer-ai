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
})
