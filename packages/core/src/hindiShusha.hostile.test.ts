// A hostile look at the Shusha keystroke -> Unicode mapping: empty, huge, Latin that is not Shusha,
// digits, punctuation, already-Devanagari text, emoji, mixed text, repeated short-i and reph markers,
// a trailing halant and keys the table does not know. All strings here are invented.
// Expected Devanagari comes only from questions the existing hindiShusha.test.ts already confirms
// (single keys, short i, reph, digits, Devanagari pass-through, emoji stepping), never from new guesses.
// Every case must return without throwing, without looping and without dropping what it does not know.
import { describe, expect, it } from 'vitest'
import { SHUSHA_KEYS, shushaToUnicode } from './hindiShusha'

describe('Shusha hostile inputs', () => {
  it('returns an empty string for empty and non-string input', () => {
    expect(shushaToUnicode('')).toBe('')
    expect(shushaToUnicode(undefined as unknown as string)).toBe('')
    expect(shushaToUnicode(null as unknown as string)).toBe('')
  })

  it('stays fast on very long input, including long reph and long space-runs', () => {
    const cases: readonly string[] = [
      'k'.repeat(60000),
      'kma- '.repeat(6000),
      ' a'.repeat(20000),
      'ik'.repeat(20000),
      '🙂'.repeat(20000),
      '-'.repeat(20000),
      'i' + 'k\\'.repeat(100000),
    ]
    const started = Date.now()
    for (const input of cases) {
      const out = shushaToUnicode(input)
      expect(typeof out).toBe('string')
      expect(out.length).toBeGreaterThan(0)
    }
    // Linear passes finish in well under a second here; a quadratic loop on these sizes takes minutes.
    expect(Date.now() - started).toBeLessThan(4000)
  })

  it('passes Latin characters the table does not know through as typed', () => {
    // Double quote and single quote are not keys in the table.
    expect(SHUSHA_KEYS['"']).toBeUndefined()
    expect(SHUSHA_KEYS["'"]).toBeUndefined()
    expect(shushaToUnicode('"')).toBe('"')
    expect(shushaToUnicode("'")).toBe("'")
    // The quotes and the digit survive; the letters between them are Shusha keys and do convert.
    const quoted = shushaToUnicode('"quoted" 0')
    expect(quoted.startsWith('"')).toBe(true)
    expect(quoted.endsWith('" 0')).toBe(true)
    expect(quoted).not.toContain('q')
    expect(quoted).not.toContain('u')
  })

  it('keeps digits and plain punctuation that the mapping does not touch', () => {
    expect(shushaToUnicode('0')).toBe('0')
    expect(shushaToUnicode('2026')).toBe('2026')
    expect(shushaToUnicode('0123456789')).toBe('0123456789')
    // Single punctuation keys the existing tests confirm.
    // Changed by the Shusha review fix: a leading full stop has no preceding letter, so it stays plain;
    // the second full stop after a freshly typed danda still replaces that danda with a plain full stop.
    expect(shushaToUnicode('..')).toBe('..')
    expect(shushaToUnicode('!!')).toBe('ॐॐ')
    expect(shushaToUnicode('.:')).toBe('.ः')
  })

  it('leaves already-Devanagari text as it is', () => {
    expect(shushaToUnicode('राम')).toBe('राम')
    expect(shushaToUnicode('राम किताब')).toBe('राम किताब')
    expect(shushaToUnicode('किताब है।')).toBe('किताब है।')
    expect(shushaToUnicode('अ आ इ ई उ ऊ')).toBe('अ आ इ ई उ ऊ')
  })

  it('steps by whole code points over emoji, including ZWJ sequences', () => {
    expect(shushaToUnicode('🙂')).toBe('🙂')
    expect(Array.from(shushaToUnicode('🙂')).length).toBe(1)
    expect(shushaToUnicode('🙂ik')).toBe('🙂कि')
    expect(shushaToUnicode('🙂🙂🙂')).toBe('🙂🙂🙂')
    const family = '👨‍👩‍👧‍👦'
    expect(shushaToUnicode(family)).toBe(family)
    expect(Array.from(shushaToUnicode(family))).toEqual(Array.from(family))
  })

  it('handles mixed text without dropping the parts it does not know', () => {
    expect(shushaToUnicode('iktaba 2026 🙂 राम')).toBe('किताब 2026 🙂 राम')
    expect(shushaToUnicode('🙂"ik"🙂')).toBe('🙂"कि"🙂')
    expect(shushaToUnicode('k. k! k?')).toBe('क। कॐ कऋ')
  })

  it('terminates on repeated short-i markers', () => {
    expect(shushaToUnicode('i')).toBe('ि')
    // A run of short i markers still yields the short i matra and does not loop or vanish.
    expect(shushaToUnicode('iiii')).toBe('ि')
    expect(shushaToUnicode('i'.repeat(50))).toBe('ि')
    expect(shushaToUnicode('ik'.repeat(20)).length).toBeGreaterThan(0)
    expect(Array.from(shushaToUnicode('ik'.repeat(20)))).toContain('क')
    expect(Array.from(shushaToUnicode('ik'.repeat(20)))).toContain('ि')
  })

  it('terminates on repeated reph markers and does not lose them', () => {
    for (const input of ['--', 'k--', 'kma--', '-'.repeat(30), `${'k'.repeat(10)}${'-'.repeat(10)}`]) {
      const out = shushaToUnicode(input)
      expect(typeof out).toBe('string')
      expect(out.length).toBeGreaterThan(0)
    }
    // Every '-' in a pair/consonant word still returns; unchanged '-'.
    const rephOut = shushaToUnicode('kma-')
    expect(rephOut).toBe('कर्म')
    // Changed by the Shusha review fix: a '-' that never moved as a reph stays a plain hyphen.
    expect(shushaToUnicode('-'.repeat(5))).toBe('-----')
  })

  it('keeps a trailing halant and an unpaired short i without losing them', () => {
    expect(shushaToUnicode('\\')).toBe('्')
    expect(shushaToUnicode('k\\')).toBe('क्')
    expect(shushaToUnicode('k\\ ')).toBe('क् ')
    expect(Array.from(shushaToUnicode('ik\\')).length).toBe(3)
  })

  it('never throws on any key in the table and never maps a known key to nothing', () => {
    for (const key of Object.keys(SHUSHA_KEYS)) {
      const out = shushaToUnicode(key)
      expect(typeof out, key).toBe('string')
      expect(out.length, key).toBeGreaterThan(0)
    }
  })

  it('never drops a character it does not know', () => {
    const candidates = ['"', "'", '0', '9', ' ', '\t', '\n', '🙂', 'र', 'ॐ', '\u0000', '\uFFFD']
    for (const cp of candidates) {
      if (Object.prototype.hasOwnProperty.call(SHUSHA_KEYS, cp)) continue
      const out = shushaToUnicode(cp)
      expect(Array.from(out), JSON.stringify(cp)).toContain(cp)
    }
  })
})
