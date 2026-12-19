// Admin page LATER item (12): the announcement check shared by relay and site. Contract tests (AL-0), red until
// AL-2 builds announcement.ts.
import { describe, expect, it } from 'vitest'
import { ANNOUNCEMENT_MAX_CHARS } from './apiAdminLater'
import { announcementId, announcementText } from './announcement'

describe('announcementText', () => {
  it('keeps plain one-line text, trimmed; empty stays empty', () => {
    expect(announcementText('  Office closed on Monday.  ')).toBe('Office closed on Monday.')
    expect(announcementText('')).toBe('')
    expect(announcementText('   ')).toBe('')
    expect(announcementText('सोमवार को कार्यालय बंद रहेगा।')).toBe('सोमवार को कार्यालय बंद रहेगा।')
    expect(announcementText('Fees revised: 10% off (till 5 pm).')).toBe('Fees revised: 10% off (till 5 pm).')
  })

  it('refuses links, markup, line breaks and control characters', () => {
    for (const bad of ['See https://example.com', 'HTTP://EXAMPLE.COM', 'go to www.example.com', 'javascript:alert(1)',
      'data:text/html,x', 'mailto:advocate@example.com', '<b>bold</b>', 'a > b', 'two\nlines', 'cr\rhere', 'tab\there',
      'nul\u0000x', 'bidi\u202ex']) {
      expect(announcementText(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('counts code points, not UTF-16 halves', () => {
    expect(announcementText('x'.repeat(ANNOUNCEMENT_MAX_CHARS))).toHaveLength(ANNOUNCEMENT_MAX_CHARS)
    expect(announcementText('x'.repeat(ANNOUNCEMENT_MAX_CHARS + 1))).toBeNull()
    const emoji = '\u{1F600}'.repeat(ANNOUNCEMENT_MAX_CHARS)
    expect(announcementText(emoji)).toBe(emoji)
    expect(announcementText(emoji + 'x')).toBeNull()
  })
})

describe('announcementId', () => {
  it('8 lowercase hex characters, stable, different for different text', () => {
    const a = announcementId('Office closed on Monday.')
    expect(a).toMatch(/^[0-9a-f]{8}$/)
    expect(announcementId('Office closed on Monday.')).toBe(a)
    expect(announcementId('Office closed on Tuesday.')).not.toBe(a)
    expect(announcementId('\u{1F600}')).toMatch(/^[0-9a-f]{8}$/)
  })

  it('is FNV-1a 32-bit of the UTF-8 bytes', () => {
    expect(announcementId('')).toBe('811c9dc5')
    expect(announcementId('a')).toBe('e40c292c')
  })
})
