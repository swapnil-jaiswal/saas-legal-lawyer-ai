// The diary notice must tell both truths: the saved entries stay with the draft and go to no service, and speech
// dictated into them goes through Arzi's server to Cloudflare's speech service.
import { describe, expect, it } from 'vitest'
import { CASE_DIARY_WORDS, diaryWord } from './caseDiaryMessages'
import { CASE_DIARY_WORDS_HI } from './caseDiaryMessagesHi'

const DEVANAGARI = /[\u0900-\u097F]/

describe('the diary notice', () => {
  it('says the saved text is not sent to the service, in English', () => {
    const text = CASE_DIARY_WORDS['diary.notice'].en
    expect(text).toContain('your own Drive')
    expect(text).toContain('not printed in the Word file')
    expect(text).toContain('The saved text is not sent to the service.')
    expect(text).not.toContain('never sent to the service')
  })

  it('says dictated speech goes through Arzi to Cloudflare, in English', () => {
    const text = CASE_DIARY_WORDS['diary.notice'].en
    expect(text).toContain("Speech you dictate into them is sent through Arzi's server to Cloudflare's speech service")
    expect(text).toContain('to be turned into text.')
  })

  it('says both truths in Hindi too, with the screen word for dictation', () => {
    const text = CASE_DIARY_WORDS_HI['diary.notice']
    expect(text).toMatch(DEVANAGARI)
    expect(text).toContain('सहेजा गया पाठ सेवा को नहीं भेजा जाता।')
    expect(text).toContain('बोलकर लिखा गया पाठ')
    expect(text).toContain('Arzi')
    expect(text).toContain('Cloudflare')
    expect(text).not.toContain('कभी सेवा को नहीं भेजी जाती')
    expect(text).not.toContain('डिक्टेशन')
  })

  it('ends every Hindi sentence with the danda and uses no Latin full stop', () => {
    const text = CASE_DIARY_WORDS_HI['diary.notice']
    expect(text).not.toContain('.')
    expect(text.trim().endsWith('।')).toBe(true)
  })

  it('is read through diaryWord in both interface languages', () => {
    expect(diaryWord('en', 'diary.notice')).toBe(CASE_DIARY_WORDS['diary.notice'].en)
    expect(diaryWord('hi', 'diary.notice')).toBe(CASE_DIARY_WORDS['diary.notice'].hi)
  })
})
