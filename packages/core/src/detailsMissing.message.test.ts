// The details_missing message is shown for every file that has a blank case detail, not only a counter affidavit.
// It names what to fill in, where each field is filled in (the step the repair button names), and no document or
// field that the file at hand does not use. Invented data only.
import { describe, expect, it } from 'vitest'
import { messageFor, messageIn } from './messages'

describe('the details_missing message is fit for every file', () => {
  it('does not name a counter affidavit or a notice to a file that needs neither', () => {
    const text = messageFor('details_missing')
    expect(text).not.toMatch(/counter affidavit/i)
    expect(text).not.toMatch(/\bnotice\b/i)
    expect(text).toMatch(/Party register/i)
    expect(text).toMatch(/under Brief/i)
  })
})

describe('the English details_missing message sends each field to its own Brief step', () => {
  it('puts court details in Case details under the Court and counsel step, not in Parties', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/court details in Case details \(Court and counsel\)/i)
    expect(text).not.toMatch(/(?:Case details|\(Court and counsel\)) and the Party register row[^.]*in Parties/i)
    expect(text).not.toMatch(/Case details[^.]*in Parties(?!,)/i)
  })

  it('names the Party register row and its fields in Parties, under Brief', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/Party register row \(age, parentage and address\) in Parties, under Brief/i)
    expect(text).toMatch(/or a blank line prints/i)
  })
})

describe('the details_missing message names the addresses in both languages alike', () => {
  it('English names the sender and addressee addresses named here, as Hindi does', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/sender and addressee addresses named here/i)
  })

  it('Hindi names प्रेषक व प्रेषिती के पते and uses प्रेषिती, not ग्राही', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('प्रेषक व प्रेषिती के पते')
    expect(text).not.toContain('ग्राही')
  })
})

describe('the Hindi details_missing message sends each field to its own Brief step', () => {
  it('names the Court and counsel step as the screen does, beside मुकदमे का विवरण', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('"मुकदमे का विवरण"')
    expect(text).toContain('न्यायालय और अधिवक्ता')
    expect(text).toContain('"पक्षकार" में')
  })

  it('uses the screen labels and keeps the blank-line advice', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).not.toContain('वंश')
    expect(text).toContain('प्रेषिती')
    expect(text).toContain('खाली पंक्ति')
    expect(text).toContain('सार')
    expect(text).toContain('पक्षकार रजिस्टर')
  })
})
