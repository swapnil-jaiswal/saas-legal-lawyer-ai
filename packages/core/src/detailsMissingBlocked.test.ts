// The details_missing message shows on a blocked row (counter affidavit opening blanks, notice sender and addressee
// addresses), where the download waits and no file prints at all. It must not promise that a blank line prints.
import { describe, expect, it } from 'vitest'
import { messageFor, messageIn } from './messages'

describe('the blocked case details message', () => {
  it('says blanks stop the download and does not promise a blank line alone, in English', () => {
    const text = messageFor('details_missing')
    expect(text).not.toMatch(/or a blank line prints/i)
    expect(text).toMatch(/stop the download/i)
  })

  it('says the same in Hindi', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).not.toContain('वरना फ़ाइल में लिखने के लिए एक खाली पंक्ति दिखेगी')
    expect(text).toContain('डाउनलोड')
  })
})
