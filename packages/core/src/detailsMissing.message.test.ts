// The details_missing message is shown for every file that has a blank case detail, not only a counter affidavit.
// It names what to fill in and where each field is filled in (the step the repair button names), in the same few
// words in English and Hindi, and no document or field that the file at hand does not use. Invented data only.
import { describe, expect, it } from 'vitest'
import { messageFor, messageIn } from './messages'

describe('the details_missing message is fit for every file', () => {
  it('does not name a counter affidavit, a notice or the notice addresses to a file that needs none of them', () => {
    for (const text of [messageFor('details_missing'), messageIn('hi', 'details_missing')]) {
      expect(text).not.toMatch(/counter affidavit|\bnotice\b|sender|addressee/i)
      expect(text).not.toContain('प्रेषक')
      expect(text).not.toContain('प्रेषिती')
    }
  })
})

describe('the English details_missing message sends each field to its own Brief step', () => {
  it('reads exactly as chosen', () => {
    expect(messageFor('details_missing')).toBe(
      'Some details are missing. Fill them under Brief: court and counsel in Case details; age, parentage and address in Parties.')
  })

  it('puts court and counsel in Case details and the particulars in Parties, under Brief', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/under Brief/)
    expect(text).toMatch(/court and counsel in Case details/)
    expect(text).toMatch(/age, parentage and address in Parties/)
    expect(text).not.toMatch(/court and counsel in Parties/i)
  })
})

describe('the Hindi details_missing message sends each field to its own Brief step', () => {
  it('names the Court and counsel step as the screen does, beside मुकदमे का विवरण, and the particulars in पक्षकार', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('"मुकदमे का विवरण"')
    expect(text).toContain('न्यायालय और अधिवक्ता')
    expect(text).toContain('आयु, माता-पिता का नाम और पता "पक्षकार" में')
  })

  it('uses the screen labels: सार for Brief, and no वंश or ग्राही', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('सार')
    expect(text).not.toContain('वंश')
    expect(text).not.toContain('ग्राही')
  })
})
