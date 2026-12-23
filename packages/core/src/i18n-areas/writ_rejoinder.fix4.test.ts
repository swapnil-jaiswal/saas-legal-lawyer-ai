// The rejoinder's Hindi short title reads as the full title does, with प्रत्युत्तर, and not with जवाबी.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('the rejoinder short title in Hindi', () => {
  it('starts with प्रत्युत्तर, like the full title', () => {
    const short = translate('hi', 'doctype.short.writ_rejoinder_affidavit')
    expect(short).toMatch(/^प्रत्युत्तर /)
    expect(short).not.toContain('जवाबी')
    expect(translate('hi', 'doctype.title.writ_rejoinder_affidavit')).toMatch(/^प्रत्युत्तर /)
  })
})
