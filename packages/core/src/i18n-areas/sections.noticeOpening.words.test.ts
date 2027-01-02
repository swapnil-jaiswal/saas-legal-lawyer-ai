// The notice opening question under the notice text: one test per key, English and Hindi.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

const KEYS = [
  'sections.notice_opening.question',
  'sections.notice_opening.part.date',
  'sections.notice_opening.part.to',
  'sections.notice_opening.part.greeting',
  'sections.notice_opening.part.opening',
  'sections.notice_opening.keep',
  'sections.notice_opening.print',
] as const

describe('notice opening question words', () => {
  it.each(KEYS)('%s stands in English', (key) => {
    const en = translate('en', key, { parts: 'a date' })
    expect(en).not.toBe(key)
    expect(en.trim()).not.toBe('')
    expect(en).not.toContain('{parts}')
  })

  it.each(KEYS)('%s stands in Hindi (to confirm)', (key) => {
    const hi = translate('hi', key, { parts: 'a date' })
    expect(hi).toMatch(/[\u0900-\u097F]/)
    expect(hi).not.toContain('{parts}')
  })

  it('the question names the parts found', () => {
    expect(translate('en', 'sections.notice_opening.question', { parts: 'a date' }))
      .toBe("Your text already has a date. Print Arzi's own lines too?")
    expect(translate('en', 'sections.notice_opening.keep')).toBe('Keep mine only')
    expect(translate('en', 'sections.notice_opening.print')).toBe("Print Arzi's line too")
  })
})
