// Long Hindi reading: parts are planned by UTF-8 bytes, so a 110,000 character Hindi paper is read in parts under the
// relay's input ceiling instead of being refused 413. Invented text only; transport is faked.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import { utf8Bytes } from '@arzi/core/reserve'
import { READING_MAX_PARTS, READING_PART_MAX_BYTES, READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import type { MaskedPage, ReadDocument, ReadPage } from '@arzi/core/reading/contract'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import { planParts } from '@arzi/core/reading/docMask'
import type { ReadingTransport } from '../../contractReading'
import { runReading } from '../../reading/readingClient'

const NAME = 'Zorvan Quillfeather'
const DOC_ID = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
const HINDI_PHRASE = 'नकली न्यायालय का नकली आदेश इस नकली कागज़ में लिखा है। '
const ENGLISH_PHRASE = 'The invented defendant denied every invented averment of the invented plaint. '
// 110 pages of 1,000 characters each: exactly 110,000 characters of made-up Hindi.
const HINDI_CHARS = 110_000
const ENGLISH_CHARS = 110_000
// The largest fixed part of the relay call measured in reading.ts: tool schema, focus instruction, page labels,
// separators and the 1000 token envelope.
const RELAY_FIXED_BYTES = 8_608
const RELAY_MAX_INPUT_TOKENS = 200_000

const textOfLength = (phrase: string, total: number): string => {
  let out = ''
  while (out.length < total) out += phrase
  return out.slice(0, total)
}

const pagesOf = (text: string, pageChars: number): ReadPage[] => {
  const count = Math.ceil(text.length / pageChars)
  return Array.from({ length: count }, (_, i) => ({
    ref: { kind: 'page', n: i + 1 }, status: 'read', text: text.slice(i * pageChars, (i + 1) * pageChars),
  }))
}

const docOf = (pages: ReadPage[]): ReadDocument => ({ name: 'invented.txt', source: 'text', pages })
const masked = (pages: ReadPage[]): MaskedPage[] => pages.map((p) => ({ ref: p.ref, text: p.text }))
const empty = (b: ReadingRequest): ReadingResponse => ({ task: b.task, requestId: b.requestId, output: { points: [] },
  truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 15, remaining: 15 } })

const base = { task: 'summary' as const, docId: DOC_ID, map: buildMaskMap([NAME]), docHidden: [] as string[],
  newRequestId: (() => { let k = 0; return () => `r${++k}` })() }

// A fake relay that applies the real byte ceiling check (prompt fixed bytes + page text bytes) and answers 413 past it.
function relayLike() {
  const sent: ReadingRequest[] = []
  const post = vi.fn(async (b: ReadingRequest) => {
    sent.push(b)
    const pageBytes = b.pages.reduce((sum, page) => sum + utf8Bytes(page.text), 0)
    const refBytes = (b.reference ?? []).reduce((sum, page) => sum + utf8Bytes(page.text), 0)
    if (pageBytes + refBytes + RELAY_FIXED_BYTES > RELAY_MAX_INPUT_TOKENS) {
      return { ok: false as const, status: 413, code: 'payload_too_large', message: 'The request is too large.' }
    }
    return { ok: true as const, body: empty(b) }
  })
  return { t: { post } as ReadingTransport, sent }
}

describe('long Hindi and English reading with the byte budget', () => {
  it('plans 110,000 characters of Hindi into parts inside the byte budget and reads them without a 413', async () => {
    const pages = pagesOf(textOfLength(HINDI_PHRASE, HINDI_CHARS), 1_000)
    expect(pages.reduce((sum, p) => sum + p.text.length, 0)).toBe(HINDI_CHARS)
    const plan = planParts(masked(pages), READING_PART_MAX_CHARS, READING_PART_MAX_BYTES)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.parts.length).toBeGreaterThan(1)
    expect(plan.parts.length).toBeLessThanOrEqual(READING_MAX_PARTS)
    for (const part of plan.parts) {
      const bytes = part.reduce((sum, p) => sum + utf8Bytes(p.text), 0)
      expect(bytes).toBeLessThanOrEqual(READING_PART_MAX_BYTES)
    }
    const { t, sent } = relayLike()
    const approve = vi.fn(async () => true)
    const out = await runReading({ ...base, doc: docOf(pages) }, { transport: t, approve })
    expect(out.ok).toBe(true)
    const reads = sent.filter((b) => b.task === 'reading_summary')
    expect(reads).toHaveLength(plan.parts.length)
    expect(sent.at(-1)?.task).toBe('reading_join')
    for (const body of reads) {
      const bytes = body.pages.reduce((sum, page) => sum + utf8Bytes(page.text), 0)
      expect(bytes).toBeLessThanOrEqual(READING_PART_MAX_BYTES)
      expect(bytes + RELAY_FIXED_BYTES).toBeLessThanOrEqual(RELAY_MAX_INPUT_TOKENS * 0.9)
    }
    expect(approve).toHaveBeenCalledTimes(1)
  })

  it('plans 110,000 characters of English exactly as before: one part', () => {
    const pages = pagesOf(textOfLength(ENGLISH_PHRASE, ENGLISH_CHARS), 1_000)
    const plan = planParts(masked(pages), READING_PART_MAX_CHARS, READING_PART_MAX_BYTES)
    const before = planParts(masked(pages), READING_PART_MAX_CHARS, Number.MAX_SAFE_INTEGER)
    expect(plan).toEqual({ ok: true, parts: [masked(pages)] })
    expect(plan).toEqual(before)
  })

  it('keeps a mixed Hindi and English boundary at the page boundary', () => {
    const mixed = [
      { ref: { kind: 'page' as const, n: 1 }, text: 'The invented order says: ' + 'क'.repeat(4_000) },
      { ref: { kind: 'page' as const, n: 2 }, text: 'नकली आदेश ' + 'a'.repeat(4_000) },
      { ref: { kind: 'page' as const, n: 3 }, text: 'The invented order ends.' },
    ]
    const budget = 13_000
    const plan = planParts(mixed, 100_000, budget)
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.parts.flat().map((p) => p.ref.n)).toEqual([1, 2, 3])
    for (const part of plan.parts) {
      const bytes = part.reduce((sum, p) => sum + utf8Bytes(p.text), 0)
      expect(bytes).toBeLessThanOrEqual(budget)
      // Every page is whole in one part: no split inside a character or a surrogate pair.
      for (const page of part) expect(mixed).toContainEqual(page)
    }
    expect(plan.parts.map((part) => part.map((p) => p.ref.n))).toEqual([[1], [2, 3]])
  })

  it('answers too_long before approval when Hindi text needs more than eight byte-sized parts', async () => {
    const pages = pagesOf('क'.repeat(360_000), 40_000)
    expect(pages).toHaveLength(9)
    const { t, sent } = relayLike()
    const approve = vi.fn(async () => true)
    const out = await runReading({ ...base, doc: docOf(pages) }, { transport: t, approve })
    expect(out).toEqual({ ok: false, stage: 'too_long', code: 'too_many_parts' })
    expect(approve).not.toHaveBeenCalled()
    expect(sent).toHaveLength(0)
    expect(t.post).not.toHaveBeenCalled()
  })

  it('answers too_long before approval for one Hindi page over the byte budget', async () => {
    const pages = pagesOf('क'.repeat(60_000), 60_000)
    const { t, sent } = relayLike()
    const approve = vi.fn(async () => true)
    const out = await runReading({ ...base, doc: docOf(pages) }, { transport: t, approve })
    expect(out).toEqual({ ok: false, stage: 'too_long', code: 'page_too_long' })
    expect(approve).not.toHaveBeenCalled()
    expect(sent).toHaveLength(0)
  })
})
