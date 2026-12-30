// The details_missing message is shown for every file that has a blank case detail, not only a counter affidavit.
// It names what to fill in without naming a document or a field that the file at hand does not use. Invented data only.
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

describe('the Hindi details_missing message names the addressee as the screens do', () => {
  it('uses प्रेषिती and not ग्राही', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).not.toContain('ग्राही')
    expect(text).toContain('प्रेषक')
    expect(text).toContain('प्रेषिती')
  })
})
