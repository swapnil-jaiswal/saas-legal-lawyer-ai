// Hostile input for manualCitation.ts, written after the feature's test went green: bad source links, passages at
// the boundary counted by code points, and damaged paragraph numbers. Every string here is invented; the only host
// is example.com and no real judgment, name, address or key appears in this file.
import { describe, expect, it } from 'vitest'
import {
  isHttpsSourceUrl,
  MAX_MANUAL_PASSAGE,
  MAX_SOURCE_URL,
  sanitizeManualConfirmations,
  validateManualConfirmation,
} from './manualCitation'

const passage = 'The court held that the impugned order is without jurisdiction and is set aside.'
const valid = { passage, paragraphNumber: '12', sourceUrl: 'https://example.com/judgment/1', affirmed: true }

const withSource = (sourceUrl: unknown) => validateManualConfirmation({ ...valid, sourceUrl })
const withParagraph = (paragraphNumber: unknown) => validateManualConfirmation({ ...valid, paragraphNumber })
const withPassage = (value: unknown) => validateManualConfirmation({ ...valid, passage: value })

describe('isHttpsSourceUrl accepts only a clean absolute https link', () => {
  it('accepts absolute https links, with the scheme case handled consistently', () => {
    expect(isHttpsSourceUrl('https://example.com/judgment/1')).toBe(true)
    expect(isHttpsSourceUrl('https://example.com:8443/a?b=1#c')).toBe(true)
    // URL schemes are case-insensitive (RFC 3986), so HTTPS:// is the same https link.
    expect(isHttpsSourceUrl('HTTPS://example.com/judgment/1')).toBe(true)
  })

  it('rejects non-https schemes, including mixed-case ones', () => {
    const bad = [
      'http://example.com/judgment/1',
      'HTTP://example.com/judgment/1',
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'DaTa:text/plain,hello',
      'vbscript:msgbox(1)',
      'VbScRiPt:msgbox(1)',
      'file:///etc/passwd',
      'File:///etc/passwd',
      'ftp://example.com/x',
      'mailto:advocate@example.com',
      'not a link',
      '',
    ]
    for (const raw of bad) expect(isHttpsSourceUrl(raw), raw).toBe(false)
  })

  it('rejects protocol-relative and scheme-only tricks', () => {
    for (const raw of ['//example.com/x', '///example.com/x', 'https:example.com/x', 'https:///example.com/x']) {
      expect(isHttpsSourceUrl(raw), raw).toBe(false)
    }
  })

  it('rejects leading, trailing and embedded spaces and invisible spacing characters', () => {
    const bad = [
      ' https://example.com/x',
      'https://example.com/x ',
      'https://example.com/a b',
      'https://exa mple.com/x',
      'https://example.com/x\u00a0',
      '\u00a0https://example.com/x',
      'https://example.com/\u3000x',
      '\ufeffhttps://example.com/x',
    ]
    for (const raw of bad) expect(isHttpsSourceUrl(raw), JSON.stringify(raw)).toBe(false)
  })

  it('rejects control characters anywhere in the link', () => {
    const bad = [
      'https://example.com/x\u0000',
      '\u0000https://example.com/x',
      'https://example.com/\tx',
      'https://example.com/x\t',
      '\thttps://example.com/x',
      'https://example.com/x\n',
      'https://example.com/x\r',
      'https://example.com/x\u0007',
      'https://example.com/x\u001f',
      'https://example.com/x\u007f',
      'https://example.com/x\u0085',
      'https://example.com/x\u2028',
      'https://example.com/x\u2029',
    ]
    for (const raw of bad) expect(isHttpsSourceUrl(raw), JSON.stringify(raw)).toBe(false)
  })

  it('rejects userinfo tricks, including an empty userinfo marker', () => {
    for (const raw of [
      ['https://a', 'b'].join('@'),
      ['https://a', 'example.com/judgment/1'].join('@'),
      ['https://user', 'pass'].join(':') + ['@example.com/judgment/1'][0].replace('@', '@'),
      'https://@example.com/judgment/1',
    ]) {
      expect(isHttpsSourceUrl(raw), raw).toBe(false)
    }
  })

  it('rejects a very long link at and past the limit', () => {
    const prefix = 'https://example.com/'
    expect(isHttpsSourceUrl(prefix + 'a'.repeat(MAX_SOURCE_URL - prefix.length))).toBe(true)
    expect(isHttpsSourceUrl(prefix + 'a'.repeat(MAX_SOURCE_URL - prefix.length + 1))).toBe(false)
    expect(isHttpsSourceUrl(prefix + 'a'.repeat(20000))).toBe(false)
  })
})

describe('validateManualConfirmation source link edges', () => {
  it('keeps trimming ordinary surrounding spaces but rejects embedded space and control characters', () => {
    expect(validateManualConfirmation({ ...valid, sourceUrl: '  https://example.com/x  ' })).toEqual({
      ok: true,
      entry: { passage, paragraphNumber: '12', sourceUrl: 'https://example.com/x', affirmed: true },
    })
    for (const raw of [
      'https://example.com/a b',
      '\thttps://example.com/x',
      'https://example.com/x\n',
      'https://example.com/x\u0000',
      'https://example.com/x\u0007',
      '//example.com/x',
      'https://a@b',
      'https://example.com/' + 'a'.repeat(5000),
    ]) {
      expect(withSource(raw), JSON.stringify(raw)).toEqual({ ok: false, problem: 'source_url' })
    }
  })

  it('refuses a non-string link and a missing link', () => {
    expect(withSource(null)).toEqual({ ok: false, problem: 'source_url' })
    expect(withSource(42)).toEqual({ ok: false, problem: 'source_url' })
    expect(withSource(undefined)).toEqual({ ok: false, problem: 'source_url' })
  })
})

describe('passage limits are counted by code points', () => {
  it('accepts 3999 and 4000 ASCII characters and refuses 4001', () => {
    expect(withPassage('a'.repeat(3999)).ok).toBe(true)
    expect(withPassage('a'.repeat(4000)).ok).toBe(true)
    expect(withPassage('a'.repeat(4001))).toEqual({ ok: false, problem: 'passage_too_long' })
  })

  it('counts an emoji as one code point, not two UTF-16 units', () => {
    expect(MAX_MANUAL_PASSAGE).toBe(4000)
    expect(withPassage('😀'.repeat(3999)).ok).toBe(true)
    expect(withPassage('😀'.repeat(4000)).ok).toBe(true)
    expect(withPassage('😀'.repeat(4001))).toEqual({ ok: false, problem: 'passage_too_long' })
    expect(withPassage('a' + '😀'.repeat(4000))).toEqual({ ok: false, problem: 'passage_too_long' })
  })

  it('counts Hindi base letters and combining marks as separate code points', () => {
    // Each 'कि' is two code points: क (U+0915) and the combining vowel sign ि (U+093F).
    const pair = '\u0915\u093f'
    expect(withPassage(pair.repeat(1999) + '\u0915').ok).toBe(true) // 3999 code points
    expect(withPassage(pair.repeat(2000)).ok).toBe(true) // 4000 code points
    expect(withPassage(pair.repeat(2000) + '\u0915')).toEqual({ ok: false, problem: 'passage_too_long' }) // 4001
  })

  it('refuses empty, whitespace-only and non-string passages', () => {
    for (const raw of ['', ' ', '   ', '\t', '\n', ' \t\n\r ', '\u00a0', '\u3000', '\u2028']) {
      expect(withPassage(raw), JSON.stringify(raw)).toEqual({ ok: false, problem: 'passage' })
    }
    for (const raw of [null, undefined, 7, {}, []]) {
      expect(withPassage(raw)).toEqual({ ok: false, problem: 'passage' })
    }
  })
})

describe('paragraph numbers', () => {
  it('accepts a positive ASCII whole number, trimmed of ordinary spaces', () => {
    for (const raw of ['1', '12', ' 12 ', '0012']) {
      const result = withParagraph(raw)
      expect(result.ok, raw).toBe(true)
    }
    expect(withParagraph(' 12 ')).toEqual({
      ok: true,
      entry: { passage, paragraphNumber: '12', sourceUrl: valid.sourceUrl, affirmed: true },
    })
  })

  it('refuses empty, zero, negative and non-numeric paragraph numbers', () => {
    const bad = [
      '', ' ', '   ', '0', '00', '000', '-0', '-1', '-12', '+1', '+12',
      'abc', 'para 1', '12a', 'a12', '1.5', '12/13', '12 13', '1,2',
      '12\n13', '\t12', '12\t', '12\n', '12\u0000',
    ]
    for (const raw of bad) expect(withParagraph(raw), JSON.stringify(raw)).toEqual({ ok: false, problem: 'paragraph' })
    for (const raw of [null, 12, undefined]) {
      expect(withParagraph(raw)).toEqual({ ok: false, problem: 'paragraph' })
    }
  })

  it('refuses Devanagari and other non-ASCII digits', () => {
    for (const raw of ['\u0967', '\u0967\u0968', '\u0966', '\uff11\uff12', '\u0661\u0662']) {
      expect(withParagraph(raw), JSON.stringify(raw)).toEqual({ ok: false, problem: 'paragraph' })
    }
  })

  it('refuses a paragraph number past the length limit', () => {
    expect(withParagraph('1'.repeat(81))).toEqual({ ok: false, problem: 'paragraph' })
  })
})

describe('sanitizeManualConfirmations drops hostile stored records', () => {
  const record = (over: Record<string, unknown> = {}) => ({
    authorityId: 'a-1', paragraphNumber: '12', sourceUrl: 'https://example.com/judgment/1',
    passageHash: 'a'.repeat(64), affirmed: true, confirmedAt: '2031-03-14T10:00:00Z', ...over,
  })

  it('keeps a clean record and drops bad links, bad paragraph numbers and bad hashes', () => {
    const good = record()
    const bad = [
      record({ sourceUrl: 'https://a@b' }),
      record({ sourceUrl: 'HTTPS://exa mple.com/x' }),
      record({ sourceUrl: 'https://example.com/\tx' }),
      record({ sourceUrl: 'https://example.com/' + 'a'.repeat(5000) }),
      record({ paragraphNumber: '0' }),
      record({ paragraphNumber: '\u0967\u0968' }),
      record({ paragraphNumber: 'abc' }),
      record({ passageHash: 'x' }),
    ]
    expect(sanitizeManualConfirmations([good, ...bad])).toEqual([good])
  })

  it('reads only the newest well-formed record for one authority', () => {
    const older = record({ confirmedAt: '2031-03-14T09:00:00Z' })
    const newer = record({ confirmedAt: '2031-03-14T12:00:00Z' })
    expect(sanitizeManualConfirmations([older, newer])).toEqual([newer])
    expect(sanitizeManualConfirmations([newer, older])).toEqual([newer])
  })
})
