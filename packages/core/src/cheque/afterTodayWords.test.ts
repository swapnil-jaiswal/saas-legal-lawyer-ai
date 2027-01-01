// The line a cheque date that must not lie after today shows says the later dates cannot be worked out yet, both tongues.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'
import { chequeDatesWords } from '../i18n-areas/cheque_dates'

describe('the cheque date after today line', () => {
  it('says the day is after today and the later dates wait, in English and Hindi', () => {
    const entry = chequeDatesWords['cheque.problem.after_today']
    expect(entry?.en).toContain('later dates')
    expect(entry?.hi).toContain('आगे की तिथियाँ')
    const en = translate('en', 'cheque.problem.after_today', { field: translate('en', 'cheque.field.notice_received_date') })
    expect(en).toContain('after today')
    expect(en).toMatch(/later dates/i)
    const hi = translate('hi', 'cheque.problem.after_today', { field: translate('hi', 'cheque.field.notice_received_date') })
    expect(hi).toContain('आज के बाद')
    expect(hi).toContain('आगे की तिथियाँ')
    expect(hi).not.toContain('later dates')
  })
})
