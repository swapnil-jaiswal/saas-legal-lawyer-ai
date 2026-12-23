// A short page of Hindi is as readable as an English one: vowel signs and halants count as characters.
import { describe, expect, it } from 'vitest'
import { pageStatus } from './pageText'

describe('pageStatus on short pages', () => {
  it('reads one clear Hindi sentence', () => {
    expect(pageStatus('पक्षकार ने यह तर्क दिया कि अनुबंध उसी दिन रद्द हो गया था।')).toBe('read')
  })
  it('still calls a few Hindi letters a scan', () => {
    expect(pageStatus('पृष्ठ १')).toBe('scanned')
  })
})
