// The details_missing message tells the advocate where the fields are filled in, in English and Hindi.
// It names no document whose fields a different file does not print. Invented data only.
import { describe, expect, it } from 'vitest'
import { messageFor, messageIn } from './messages'

describe('the details_missing message tells where each field is filled in', () => {
  it('the message names the Party register and the addresses named here, in English', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/Party register/i)
    expect(text).toMatch(/age, parentage and address/i)
    expect(text).toMatch(/other addresses named here/i)
  })

  it('the English message keeps the blank-line advice and names no document the file may not be', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/or a blank line prints/i)
    expect(text).not.toMatch(/counter affidavit/i)
    expect(text).not.toMatch(/\bnotice\b/i)
    expect(text).toContain('under Brief')
  })

  it('the message names the mandatory fields and the Party register, in Hindi', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('पक्षकार रजिस्टर')
    expect(text).toContain('आयु, माता-पिता का नाम और पता')
    expect(text).toContain('प्रेषक व प्रेषिती के पते')
    expect(text).not.toContain('ग्राही')
  })

  it('the Hindi message uses the screen labels and keeps the blank-line advice', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).not.toContain('वंश')
    expect(text).not.toContain('ग्राही')
    expect(text).toContain('प्रेषिती')
    expect(text).toContain('खाली पंक्ति')
    expect(text).toContain('सार')
    expect(text).toContain('पक्षकार रजिस्टर')
  })
})
