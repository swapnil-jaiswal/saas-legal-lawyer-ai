// The details_missing message is shown for every file that has a blank case detail, not only a counter affidavit.
// It names what to fill in without naming a document or a field that the file at hand does not use. Invented data only.
import { describe, expect, it } from 'vitest'
import { messageFor } from './messages'

describe('the details_missing message is fit for every file', () => {
  it('does not name a counter affidavit or a notice to a file that needs neither', () => {
    const text = messageFor('details_missing')
    expect(text).not.toMatch(/counter affidavit/i)
    expect(text).not.toMatch(/\bnotice\b/i)
    expect(text).toMatch(/Party register/i)
    expect(text).toMatch(/under Brief/i)
  })
})
