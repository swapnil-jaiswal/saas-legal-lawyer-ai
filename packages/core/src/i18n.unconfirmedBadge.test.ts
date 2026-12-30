// The unconfirmed paper badge names the app's template, not a task the lawyer has left open. Invented words only.
import { describe, expect, it } from 'vitest'
import { translate } from './i18n'

describe('the unconfirmed paper badge', () => {
  it('says the template is not yet confirmed in English and Hindi', () => {
    expect(translate('en', 'doctype.unconfirmed')).toBe('Template not yet confirmed')
    expect(translate('hi', 'doctype.unconfirmed')).toContain('टेम्पलेट')
  })
})
