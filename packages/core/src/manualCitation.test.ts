// Q5 manual citation: a judgment not on Indian Kanoon is confirmed by the advocate with a pasted passage,
// its paragraph number and an https source link. The passage itself is never stored in the record.
import { describe, expect, it, vi } from 'vitest'
import {
  MAX_MANUAL_PASSAGE,
  manualConfirmationRecord,
  sanitizeManualConfirmations,
  validateManualConfirmation,
} from './manualCitation'

const passage = 'The court held that the impugned order is without jurisdiction and is set aside.'
const valid = { passage, paragraphNumber: ' 12 ', sourceUrl: ' https://example.com/judgment/1 ', affirmed: true }

describe('validateManualConfirmation', () => {
  it('accepts a valid entry and trims the paragraph number and link', () => {
    const result = validateManualConfirmation(valid)
    expect(result).toEqual({ ok: true, entry: {
      passage, paragraphNumber: '12', sourceUrl: 'https://example.com/judgment/1', affirmed: true,
    } })
  })

  it('accepts a passage of exactly the maximum length and refuses one character more', () => {
    expect(validateManualConfirmation({ ...valid, passage: 'x'.repeat(MAX_MANUAL_PASSAGE) }).ok).toBe(true)
    expect(validateManualConfirmation({ ...valid, passage: 'x'.repeat(MAX_MANUAL_PASSAGE + 1) }))
      .toEqual({ ok: false, problem: 'passage_too_long' })
  })

  it('refuses an empty passage', () => {
    expect(validateManualConfirmation({ ...valid, passage: '   ' })).toEqual({ ok: false, problem: 'passage' })
  })

  it('refuses a missing paragraph number or one with a line break', () => {
    expect(validateManualConfirmation({ ...valid, paragraphNumber: ' ' })).toEqual({ ok: false, problem: 'paragraph' })
    expect(validateManualConfirmation({ ...valid, paragraphNumber: '12\n13' }))
      .toEqual({ ok: false, problem: 'paragraph' })
  })

  it('allows only an https source link', () => {
    expect(validateManualConfirmation({ ...valid, sourceUrl: 'http://example.com/judgment/1' }))
      .toEqual({ ok: false, problem: 'source_url' })
    expect(validateManualConfirmation({ ...valid, sourceUrl: 'javascript:alert(1)' }))
      .toEqual({ ok: false, problem: 'source_url' })
    expect(validateManualConfirmation({ ...valid, sourceUrl: 'not a link' }))
      .toEqual({ ok: false, problem: 'source_url' })
  })

  it('requires the affirmation tick', () => {
    expect(validateManualConfirmation({ ...valid, affirmed: false }))
      .toEqual({ ok: false, problem: 'not_affirmed' })
  })
})

describe('manualConfirmationRecord', () => {
  it('stores a digest of the passage and never the passage itself', async () => {
    const result = validateManualConfirmation(valid)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const record = await manualConfirmationRecord('a-1', result.entry, '2031-03-14T10:00:00Z')
    expect(record.authorityId).toBe('a-1')
    expect(record.paragraphNumber).toBe('12')
    expect(record.sourceUrl).toBe('https://example.com/judgment/1')
    expect(record.passageHash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(record)).not.toContain(passage)
    expect('passage' in record).toBe(false)
  })

  it('fails cleanly when WebCrypto is not available', async () => {
    const result = validateManualConfirmation(valid)
    if (!result.ok) return
    vi.stubGlobal('crypto', {})
    try {
      await expect(manualConfirmationRecord('a-1', result.entry, '2031-03-14T10:00:00Z'))
        .rejects.toThrow(/WebCrypto/i)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps the latest record by instant when timestamps use different offsets', () => {
    const record = (confirmedAt: string) => ({ authorityId: 'a-1', paragraphNumber: '12',
      sourceUrl: 'https://example.com/judgment/1', passageHash: 'a'.repeat(64), affirmed: true, confirmedAt });
    const earlierInOffset = record('2031-03-14T10:00:00+05:30');
    const laterInUtc = record('2031-03-14T05:00:00Z');
    expect(sanitizeManualConfirmations([earlierInOffset, laterInUtc])).toEqual([laterInUtc]);
    expect(sanitizeManualConfirmations([laterInUtc, earlierInOffset])).toEqual([laterInUtc]);
  })

  it('drops damaged stored records and keeps well-formed ones', async () => {
    const result = validateManualConfirmation(valid)
    if (!result.ok) return
    const good = await manualConfirmationRecord('a-1', result.entry, '2031-03-14T10:00:00Z')
    expect(sanitizeManualConfirmations([good, null, { ...good, passageHash: 'x' }, { ...good, sourceUrl: 'http://x.test' }]))
      .toEqual([good])
    expect(sanitizeManualConfirmations('nope')).toEqual([])
  })

  it('drops a confirmation whose timestamp is not a real date and time', () => {
    const good = { authorityId: 'a1', paragraphNumber: '2', sourceUrl: 'https://example.com/x',
      passageHash: 'a'.repeat(64), affirmed: true, confirmedAt: '2030-01-01T00:00:00.000Z' }
    const bad = { ...good, confirmedAt: '2030-13-99T25:61:61.000Z' }
    expect(sanitizeManualConfirmations([bad])).toEqual([])
  })

  it('keeps a valid confirmation over one whose timestamp is not a real date and time', () => {
    const good = { authorityId: 'a1', paragraphNumber: '2', sourceUrl: 'https://example.com/x',
      passageHash: 'a'.repeat(64), affirmed: true, confirmedAt: '2030-01-01T00:00:00.000Z' }
    const bad = { ...good, confirmedAt: '2030-13-99T25:61:61.000Z' }
    expect(sanitizeManualConfirmations([good, bad])).toEqual([good])
  })
})
