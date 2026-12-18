import { describe, expect, it } from 'vitest'
import { isDictationUrl, secondsLeftFromDictationAnswer } from './dictationSeconds'

describe('the dictation seconds left, read from the relay answer', () => {
  it('reads a finite number of seconds, rounded down and never below zero', () => {
    expect(secondsLeftFromDictationAnswer({ text: 'invented', secondsLeftToday: 245 })).toBe(245)
    expect(secondsLeftFromDictationAnswer({ text: 'invented', secondsLeftToday: 245.9 })).toBe(245)
    expect(secondsLeftFromDictationAnswer({ text: 'invented', secondsLeftToday: -10 })).toBe(0)
  })

  it('answers null for anything that is not a number the relay sent', () => {
    expect(secondsLeftFromDictationAnswer(null)).toBeNull()
    expect(secondsLeftFromDictationAnswer([])).toBeNull()
    expect(secondsLeftFromDictationAnswer({})).toBeNull()
    expect(secondsLeftFromDictationAnswer({ secondsLeftToday: '245' })).toBeNull()
    expect(secondsLeftFromDictationAnswer({ secondsLeftToday: Number.NaN })).toBeNull()
    expect(secondsLeftFromDictationAnswer({ secondsLeftToday: Number.POSITIVE_INFINITY })).toBeNull()
  })

  it('recognises the dictation path and no other', () => {
    expect(isDictationUrl('https://relay.example.com/v1/dictate')).toBe(true)
    expect(isDictationUrl('https://relay.example.com/v1/dictate/')).toBe(true)
    expect(isDictationUrl('https://relay.example.com/v1/me')).toBe(false)
    expect(isDictationUrl('https://relay.example.com/v1/dictation')).toBe(false)
  })
})
