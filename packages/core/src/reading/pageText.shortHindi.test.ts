// A short page of Hindi is as readable as an English one: vowel signs and halants count as characters.
import { describe, expect, it } from 'vitest'
import { pageStatus } from './pageText'

describe('pageStatus on short pages', () => {
  it('reads one clear Hindi sentence', () => {
    expect(pageStatus('पक्षकार ने यह तर्क दिया कि अनुबंध उसी दिन रद्द हो गया था।')).toBe('read')
  })
  it('calls a page of vowel signs without their letters a scan', () => {
    expect(pageStatus('क ' + '\u093e \u0947 '.repeat(30))).toBe('scanned')
  })
  it('still calls a few Hindi letters a scan', () => {
    expect(pageStatus('पृष्ठ १')).toBe('scanned')
  })
})
