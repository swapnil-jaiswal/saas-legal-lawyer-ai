// One Hindi wording for one label: the note is टिप्पणी in both the allowance banner and the stopped reading, and
// the advocate's client is always मुवक्किल, never ग्राहक.
import { describe, expect, it } from 'vitest'
import { translate, UI_CATALOGUE } from './i18n'
import { hindiMessageFor } from './messagesHi'

describe('the Hindi words of the note label and the client', () => {
  it('calls the note टिप्पणी in both the allowance banner and the stopped reading', () => {
    expect(translate('hi', 'allowance.note_label')).toBe('टिप्पणी')
    expect(translate('hi', 'reading.stopped_note_label').startsWith('टिप्पणी')).toBe(true)
  })

  it('says मुवक्किल for the client in both hints, never ग्राहक', () => {
    const banner = translate('hi', 'allowance.note_hint')
    const reading = translate('hi', 'reading.stopped_note_hint')
    expect(reading).toBe(banner)
    expect(banner).toContain('मुवक्किल')
    expect(banner).not.toContain('ग्राहक')
  })

  it('uses ग्राहक in no Hindi string of the catalogue', () => {
    const found = Object.entries(UI_CATALOGUE)
      .filter(([, entry]) => entry !== undefined && entry.hi.includes('ग्राहक'))
      .map(([key]) => key)
    expect(found).toEqual([])
  })
})

describe('the Hindi words of the allowance and the reading', () => {
  const allHi = (): Array<[string, string]> => [
    ...Object.entries(UI_CATALOGUE).filter(([, entry]) => entry !== undefined).map(([key, entry]) => [key, entry.hi] as [string, string]),
    ['message.limit_reached', hindiMessageFor('limit_reached')] as [string, string],
  ]

  it('calls the draft limit मसौदों की सीमा', () => {
    expect(translate('hi', 'allowance.title')).toBe('मसौदों की सीमा')
    expect(translate('hi', 'allowance.near')).toContain('मसौदों की सीमा')
  })

  it('calls the administrator व्यवस्थापक everywhere, never प्रशासक', () => {
    expect(translate('hi', 'reading.stopped_ask_admin')).toContain('व्यवस्थापक')
    expect(translate('hi', 'reading.stopped_go_on_admin')).toContain('व्यवस्थापक')
    expect(hindiMessageFor('limit_reached')).toContain('व्यवस्थापक')
    const found = allHi().filter(([, text]) => text.includes('प्रशासक')).map(([key]) => key)
    expect(found).toEqual([])
  })

  it('says reading as पढ़ना or पढ़ा, never पढ़ाई', () => {
    expect(translate('hi', 'reading.heading')).toContain('सारांश')
    expect(translate('en', 'reading.open')).toBe('Summarise a document')
    expect(translate('en', 'reading.heading')).toBe('Summarise a document')
    const found = allHi().filter(([, text]) => text.includes('पढ़ाई')).map(([key]) => key)
    expect(found).toEqual([])
  })

  it('says saved as सहेजा in the reading stop and in the limit message', () => {
    expect(translate('hi', 'reading.stopped')).toContain('सहेजा')
    expect(translate('hi', 'reading.run_failed')).toContain('सहेजा')
    expect(hindiMessageFor('limit_reached')).toContain('सहेजा')
  })

  it('gives one plain sentence with no money for each limit kind, in both languages', () => {
    const kinds = ['period_dollars', 'period_drafts', 'period_days', 'paper_dollars', 'hour_dollars',
      'day_dollars', 'day_drafts'] as const
    const expected: Record<(typeof kinds)[number], string> = {
      period_dollars: 'Your allowance is used up.',
      period_drafts: 'Your allowance is used up.',
      period_days: 'Your allowance is used up.',
      paper_dollars: 'This document has reached its limit.',
      hour_dollars: 'You have reached the limit for one hour.',
      day_dollars: 'You have reached the limit for one day.',
      day_drafts: 'You have reached the limit for one day.',
    }
    for (const kind of kinds) {
      const en = translate('en', `reading.limit.${kind}`)
      const hi = translate('hi', `reading.limit.${kind}`)
      expect(en).toBe(expected[kind])
      expect(en).not.toMatch(/\$|dollar|USD/i)
      expect(hi).not.toMatch(/\$|डॉलर|USD/i)
      expect(hi.length).toBeGreaterThan(0)
    }
  })

  it('names the date a day-limited reading can go on, in both languages', () => {
    expect(translate('en', 'reading.stopped_from', { date: '22 December 2026' }))
      .toBe('You can go on from 22 December 2026.')
    expect(translate('hi', 'reading.stopped_from', { date: '22 दिसंबर 2026' }))
      .toBe('आगे बढ़ना 22 दिसंबर 2026 से संभव होगा।')
    expect(translate('en', 'reading.limit_stopped_from',
      { limit: 'You have reached the limit for one day.', date: '22 December 2026' }))
      .toBe('Stopped: You have reached the limit for one day. You can go on from 22 December 2026.')
    expect(translate('hi', 'reading.limit_stopped_from',
      { limit: 'आपकी आज की सीमा पूरी हो गई है।', date: '22 दिसंबर 2026' }))
      .toBe('रुक गया: आपकी आज की सीमा पूरी हो गई है। आगे बढ़ना 22 दिसंबर 2026 से संभव होगा।')
  })

  it('keeps the hour limit time, with को only in midnight itself, both languages', () => {
    expect(translate('en', 'reading.stopped_until', { time: '11:59 pm' }))
      .toBe('You can go on at 11:59 pm India time.')
    expect(translate('en', 'reading.limit_stopped_until',
      { limit: 'You have reached the limit for one hour.', time: '11:59 pm' }))
      .toBe('Stopped: You have reached the limit for one hour. You can go on at 11:59 pm India time.')
    // Decision: midnight reads आधी रात को (भारतीय समय), the wording of 1.16.0; other times carry no को.
    expect(translate('hi', 'reading.stopped_until', { time: 'आधी रात को' }))
      .toBe('आगे बढ़ना आधी रात को (भारतीय समय) संभव होगा।')
    expect(translate('hi', 'reading.limit_stopped_until',
      { limit: 'आपकी एक घंटे की सीमा पूरी हो गई है।', time: 'आधी रात को' }))
      .toBe('रुक गया: आपकी एक घंटे की सीमा पूरी हो गई है। आगे बढ़ना आधी रात को (भारतीय समय) संभव होगा।')
    expect(translate('hi', 'reading.stopped_until', { time: 'रात 11:59 बजे' }))
      .toBe('आगे बढ़ना रात 11:59 बजे (भारतीय समय) संभव होगा।')
  })
})
