import { describe, expect, it } from 'vitest'
import { reserveInputTokens, utf8Bytes } from './reserve'

describe('reserveInputTokens', () => {
  const at = (systemBytes: number, userBytes: number, toolBytes: number, ceiling: number): number =>
    reserveInputTokens({ systemBytes, userBytes, toolBytes, ceiling })

  it('sums the three byte counts plus the 1000-token envelope', () => {
    expect(at(0, 0, 0, 10_000)).toBe(1000)
    expect(at(100, 200, 300, 10_000)).toBe(1600)
    expect(at(1200, 0, 0, 10_000)).toBe(2200)
  })

  it('the ceiling is a limit: one below, exactly at, one above', () => {
    // sum + 1000 = 2000; the ceiling decides around that point.
    expect(at(400, 300, 300, 1999)).toBe(1999)
    expect(at(400, 300, 300, 2000)).toBe(2000)
    expect(at(400, 300, 300, 2001)).toBe(2000)
  })

  it('a zero ceiling is returned as it is', () => {
    expect(at(10, 20, 30, 0)).toBe(0)
    expect(at(0, 0, 0, 0)).toBe(0)
  })

  it('zero byte counts are valid', () => {
    expect(at(0, 0, 0, 1000)).toBe(1000)
    expect(at(0, 0, 0, 999)).toBe(999)
  })

  const damaged = [-1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 2]
  it('a byte count that is not a whole number of at least 0 gives the ceiling', () => {
    for (const bad of damaged) {
      expect(at(bad, 10, 10, 5000)).toBe(5000)
      expect(at(10, bad, 10, 5000)).toBe(5000)
      expect(at(10, 10, bad, 5000)).toBe(5000)
    }
  })

  it('every damaged field gives the ceiling, never less than is safe', () => {
    // The ceiling is far below the envelope, so a naive min would have returned it anyway;
    // the damaged value must not shrink the result below the ceiling.
    expect(at(-1, 0, 0, 100)).toBe(100)
    expect(at(0, 0.25, 0, 100)).toBe(100)
    expect(at(0, 0, Number.NaN, 100)).toBe(100)
  })

  it('finding 9: a damaged ceiling is not a limit, the exact request sum is returned (400, 300, 300 -> 2000)', () => {
    for (const bad of [-1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 2]) {
      expect(at(400, 300, 300, bad)).toBe(2000)
    }
  })

  it('finding 9: near-MAX_SAFE_INTEGER byte counts lose no precision before the min', () => {
    const MAX = Number.MAX_SAFE_INTEGER
    expect(at(MAX, 10, 10, 5000)).toBe(5000)
    expect(at(10, MAX, 10, 5000)).toBe(5000)
    expect(at(10, 10, MAX, 5000)).toBe(5000)
    expect(at(MAX, MAX, MAX, 5000)).toBe(5000)
    // sum + 1000 is above the ceiling MAX; the answer is MAX, a safe integer, not a rounded sum.
    expect(at(MAX - 1000, 10, 10, MAX)).toBe(MAX)
    expect(at(MAX - 1000, 0, 0, MAX)).toBe(MAX - 0 + 0) // exactly 1000 + MAX - 1000 = MAX
    expect(at(MAX - 2000, 0, 0, MAX)).toBe(MAX - 1000)
    expect(Number.isSafeInteger(at(MAX, MAX, MAX, -1))).toBe(true)
  })

  it('finding 9: both a byte count and a ceiling damaged gives the largest safe integer', () => {
    expect(at(-1, 10, 10, -1)).toBe(Number.MAX_SAFE_INTEGER)
    expect(at(10, Number.NaN, 10, Number.NaN)).toBe(Number.MAX_SAFE_INTEGER)
    // A valid ceiling is still the answer when a byte count is damaged.
    expect(at(-1, 10, 10, 5000)).toBe(5000)
  })
})

describe('utf8Bytes', () => {
  const encoder = new TextEncoder()
  const expected = (text: string): number => encoder.encode(text).length

  it('counts ASCII, two-byte, three-byte and four-byte characters', () => {
    expect(utf8Bytes('')).toBe(0)
    expect(utf8Bytes('abc 123')).toBe(7)
    expect(utf8Bytes('é')).toBe(2)
    expect(utf8Bytes('नमस्ते')).toBe(18)      // Hindi, 3 bytes each
    expect(utf8Bytes('अ')).toBe(3)
    expect(utf8Bytes('😀')).toBe(4)
    expect(utf8Bytes('a😀b')).toBe(6)
  })

  it('a lone surrogate counts 3, as the replacement character does', () => {
    expect(utf8Bytes('\uD800')).toBe(3)
    expect(utf8Bytes('\uDC00')).toBe(3)
    expect(utf8Bytes('a\uD800b')).toBe(5)
    expect(utf8Bytes('\uD800\uD800')).toBe(6)
    expect(utf8Bytes('\uDC00\uD800')).toBe(6)
  })

  it('matches TextEncoder on 200 made-up texts', () => {
    const pieces = [
      'a', 'Z', ' ', '0', '~', 'é', 'ß', 'अ', 'क', 'ष', 'ा', 'ि', '😀', '🚀', '🎉', '🧾',
      '\uD800', '\uDC00', '中', '€', '\n', '\t', 'क्', '👨‍👩‍👧', '🇮🇳',
    ]
    let seed = 123456789
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
      return seed
    }
    for (let n = 0; n < 200; n++) {
      const length = next() % 40
      let text = ''
      for (let k = 0; k < length; k++) text += pieces[next() % pieces.length]
      expect(utf8Bytes(text)).toBe(expected(text))
    }
  })

  it('covers each length from 0 to 40 characters with mixed scripts', () => {
    const sample = ['a', 'é', 'क', '😀', '\uD800']
    for (let n = 0; n <= 40; n++) {
      const text = sample.map((piece, index) => piece.repeat((n + index) % 7)).join('')
      expect(utf8Bytes(text)).toBe(expected(text))
    }
  })

  it('a text of 1 million characters takes less than a second', () => {
    const text = 'a😀क\uD800'.repeat(200_000) // 1,000,000 UTF-16 code units
    expect(text.length).toBe(1_000_000)
    const started = performance.now()
    const bytes = utf8Bytes(text)
    const elapsed = performance.now() - started
    expect(bytes).toBe(expected(text))
    expect(elapsed).toBeLessThan(1000)
  })
})
