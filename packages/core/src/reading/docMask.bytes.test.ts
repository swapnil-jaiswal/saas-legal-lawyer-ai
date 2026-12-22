// Byte planning: parts are capped by UTF-8 bytes as well as characters, at page boundaries only. Invented text only.
import { describe, expect, it } from 'vitest'
import { utf8Bytes } from '../reserve'
import { READING_PART_MAX_BYTES, READING_PART_MAX_CHARS } from './contract'
import type { MaskedPage } from './contract'
import { planParts } from './docMask'

const page = (n: number, text: string): MaskedPage => ({ ref: { kind: 'page', n }, text })

describe('planParts: UTF-8 byte budget', () => {
  it('splits Hindi pages by bytes while every part stays inside both caps', () => {
    const pages = Array.from({ length: 6 }, (_, i) => page(i + 1, 'क'.repeat(10_000)))
    // 30,000 bytes a page: two pages are 60,000 bytes, so a 45,000 byte cap holds one page a part.
    const plan = planParts(pages, 100_000, 45_000)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.parts.map((part) => part.map((p) => p.ref.n))).toEqual([[1], [2], [3], [4], [5], [6]])
    for (const part of plan.parts) {
      const bytes = part.reduce((sum, p) => sum + utf8Bytes(p.text), 0)
      expect(bytes).toBeLessThanOrEqual(45_000)
    }
  })

  it('splits a mixed Hindi and English run exactly at the page boundary, not inside a character', () => {
    const pages = [page(1, 'abc'), page(2, 'ककक'), page(3, 'xyz')]
    // Page 1 is 3 bytes and page 2 is 9 bytes (12 together); page 3 would make 15.
    const plan = planParts(pages, 100, 12)
    expect(plan).toEqual({ ok: true, parts: [[pages[0], pages[1]], [pages[2]]] })
  })

  it('counts an emoji as four bytes and never splits its surrogate pair', () => {
    const pages = [page(1, '😀'), page(2, 'क')]
    expect(utf8Bytes('😀')).toBe(4)
    expect(planParts(pages, 100, 7)).toEqual({ ok: true, parts: [pages] })
    expect(planParts(pages, 100, 6)).toEqual({ ok: true, parts: [[pages[0]], [pages[1]]] })
    expect(planParts([page(1, '😀क')], 100, 6)).toEqual({ ok: false, reason: 'page_too_long', fitsPages: 0, longPage: 1 })
  })

  it('refuses a Hindi page over the byte budget even when its character count fits', () => {
    const text = 'क'.repeat(60_000)
    expect(text.length).toBeLessThan(READING_PART_MAX_CHARS)
    expect(utf8Bytes(text)).toBeGreaterThan(READING_PART_MAX_BYTES)
    expect(planParts([page(1, text)], READING_PART_MAX_CHARS, READING_PART_MAX_BYTES))
      .toEqual({ ok: false, reason: 'page_too_long', fitsPages: 0, longPage: 1 })
  })

  it('refuses more than eight byte-sized parts and says how many pages fit', () => {
    const pages = Array.from({ length: 9 }, (_, i) => page(i + 1, 'क'.repeat(40_000)))
    expect(planParts(pages, READING_PART_MAX_CHARS, READING_PART_MAX_BYTES))
      .toEqual({ ok: false, reason: 'too_many_parts', fitsPages: 8 })
  })

  it('leaves ASCII plans unchanged because the byte cap is at least the character cap', () => {
    const pages = Array.from({ length: 4 }, (_, i) => page(i + 1, String(i + 1).repeat(40_000)))
    const withBytes = planParts(pages, READING_PART_MAX_CHARS, READING_PART_MAX_BYTES)
    const old = planParts(pages, READING_PART_MAX_CHARS, Number.MAX_SAFE_INTEGER)
    expect(withBytes).toEqual(old)
  })
})
