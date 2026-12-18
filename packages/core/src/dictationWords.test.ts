import { describe, expect, it } from 'vitest'
import { DICTATION_WORDS, promptFor } from './dictationWords'

const DEVANAGARI = /[\u0900-\u097F]/
const LATIN = /[A-Za-z]/

describe('dictation word lists', () => {
  it('gives one prompt text for each language', () => {
    for (const language of ['en', 'hi', 'mix'] as const) {
      const words = promptFor(language)
      expect(typeof words, language).toBe('string')
      expect(words.trim().length, language).toBeGreaterThan(0)
      expect(words, language).toBe(DICTATION_WORDS[language])
      expect(words, language).not.toContain('\n')
    }
  })

  it('keeps each prompt inside its length limit', () => {
    expect(promptFor('en').length).toBeLessThanOrEqual(600)
    expect(promptFor('hi').length).toBeLessThanOrEqual(250)
    expect(promptFor('mix').length).toBeLessThanOrEqual(600)
  })

  it('writes English in Latin letters only, Hindi in Devanagari only, and mixed in both', () => {
    expect(promptFor('en')).not.toMatch(DEVANAGARI)
    expect(promptFor('hi')).toMatch(DEVANAGARI)
    expect(promptFor('hi')).not.toMatch(LATIN)
    expect(promptFor('mix')).toMatch(DEVANAGARI)
    expect(promptFor('mix')).toMatch(LATIN)
  })

  it('holds generic legal words only: no address, link or citation shape', () => {
    for (const language of ['en', 'hi', 'mix'] as const) {
      const words = promptFor(language)
      expect(words, language).not.toMatch(/https?:|@|\.com\b/i)
      expect(words, language).not.toMatch(/\b(?:SCC|SCR|AIR)\b/)
      expect(words, language).not.toMatch(/[0-9]/)
    }
  })

  it('gives distinct lists for the three languages', () => {
    const all = [promptFor('en'), promptFor('hi'), promptFor('mix')]
    expect(new Set(all).size).toBe(3)
  })
})
