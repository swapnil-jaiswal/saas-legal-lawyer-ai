// Personal words are appended to the built-in hint within its length cap; the built-in words always stay whole.
import { describe, expect, it } from 'vitest'
import { DICTATION_PROMPT_MAX_CHARS, promptFor, promptWithWords } from './dictationWords'

describe('promptWithWords', () => {
  it('returns the built-in hint unchanged without personal words', () => {
    expect(promptWithWords(promptFor('en'), undefined)).toBe(promptFor('en'))
    expect(promptWithWords(promptFor('hi'), '   ')).toBe(promptFor('hi'))
  })

  it('appends the personal words after the built-in hint', () => {
    expect(promptWithWords(promptFor('en'), 'District Court Meerut')).toBe(
      `${promptFor('en')}, District Court Meerut`,
    )
    expect(promptWithWords(promptFor('hi'), 'कानपुर न्यायालय')).toContain(', कानपुर न्यायालय')
  })

  it('never goes over the length cap and keeps the built-in words whole', () => {
    const builtIn = promptFor('en')
    const long = Array.from({ length: 40 }, () => 'PlaceName').join(' ')
    const combined = promptWithWords(builtIn, long)
    expect(combined.length).toBeLessThanOrEqual(DICTATION_PROMPT_MAX_CHARS)
    expect(combined.startsWith(builtIn)).toBe(true)
    // Only whole words are appended: the next word did not fit.
    const kept = combined.slice(builtIn.length)
    expect(kept.length).toBeGreaterThan(0)
    expect((kept.length + builtIn.length + ', PlaceName'.length)).toBeGreaterThan(DICTATION_PROMPT_MAX_CHARS)
  })

  it('the built-in words win when they already fill the cap', () => {
    const full = 'x'.repeat(DICTATION_PROMPT_MAX_CHARS)
    expect(promptWithWords(full, 'Court Meerut')).toBe(full)
    const over = 'y'.repeat(DICTATION_PROMPT_MAX_CHARS + 20)
    expect(promptWithWords(over, 'Court Meerut')).toBe(over)
  })

  it('honours a smaller cap given by the caller', () => {
    expect(promptWithWords('Bail', 'Court Meerut', 12)).toBe('Bail, Court')
    expect(promptWithWords('Bail', 'Court', 4)).toBe('Bail')
  })
})
