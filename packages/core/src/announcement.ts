// The announcement line (plan AL, item 12): the one check both the relay (on /v1/admin/announce and before /v1/me
// answers) and the site (before it renders) run. Piece AL-2 builds it.
import { ANNOUNCEMENT_MAX_CHARS } from './apiAdminLater'

/** Control, format, private-use, unassigned and line/paragraph-separator code points: an announcement is one plain
 *  line of text, so no newline, bidi control, zero-width character, soft hyphen, BOM, tag character or separator. */
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u
/** Combining marks are allowed (Devanagari vowel signs, virama, anusvara; NFKC splits nukta letters, so up to three in a row), but not stacked. */
const MARKS_RUN = /\p{M}{4}/u
/** Markup characters refused after NFKC (so fullwidth forms are caught too). */
const MARKUP = /[<>‹›〈〉]/
/** Dots a browser treats as the dot in a host name (ideographic and halfwidth forms; NFKC keeps U+3002). */
const HOST_DOTS = /[\u3002\uFF0E\uFF61]/g
/** A domain with a path, a port, a query or a fragment, whatever its TLD (bit.ly/x, evil.ru/x, x.co.in/a, evil.top?q).
 *  Indian-English abbreviations (Mr.Sharma, S.No, No.of, w.e.f., Rs.500) are never followed by one of those. */
const PATH_DOMAIN = /[\p{L}\p{M}\p{N}-]+\.[\p{L}\p{M}]{2,}(?:[/?#]|:\d)/iu
/** A bare domain: labels joined by dots ending in a known TLD, with no letter, mark, digit or hyphen after it, so
 *  "visit evil.com.", "(evil.com)", "evil.com!" and evil.co.uk are caught. The list leaves out word-like endings that
 *  abbreviations use (no, of, it, is), so Mr.Sharma, S.No, No.of, w.e.f. and Rs.500 pass (LW-1 N2, LR reviews). */
const BARE_DOMAIN = new RegExp(
  '[\\p{L}\\p{M}\\p{N}-]+(?:\\.[\\p{L}\\p{M}\\p{N}-]+)*\\.(?:'
    + ['com', 'net', 'org', 'in', 'co', 'io', 'app', 'dev', 'gov', 'nic', 'edu', 'info', 'biz', 'me', 'xyz', 'online',
      'site', 'example', 'uk', 'us', 'au', 'ca', 'de', 'fr', 'eu', 'ai', 'tv', 'ru', 'ly', 'gl', 'shop', 'top', 'link',
      'click', 'bank', 'cc', 'to', 'tk', 'gg', 'live', 'store', 'pro', 'cloud', 'travel', 'xn--[a-z0-9-]+', 'भारत',
      'рф'].join('|')
    + ')(?![\\p{L}\\p{M}\\p{N}-])',
  'iu',
)
/** The link words refused in any case. */
const LINK_WORDS: readonly string[] = ['http:', 'https:', 'javascript:', 'data:', 'mailto:', 'www.']

/** The text as it may be stored and shown: NFKC-normalised and trimmed; '' stays '' (no announcement). null when it
 *  is not plain text on one line: a control, format, private-use, unassigned or separator character, three or more
 *  combining marks (four or more) in a row, markup ('<' '>' '‹' '›' '〈' '〉'), '//', a URL scheme (`http:`, `https:`, `javascript:`,
 *  `data:`, `mailto:` in any case), `www.`, a domain shape, or longer than ANNOUNCEMENT_MAX_CHARS code points. */
export function announcementText(raw: string): string | null {
  const text = raw.normalize('NFKC').trim()
  if (text === '') return ''
  if (FORBIDDEN.test(text) || MARKUP.test(text) || MARKS_RUN.test(text)) return null
  let count = 0
  for (const _ch of text) {
    count += 1
    if (count > ANNOUNCEMENT_MAX_CHARS) return null
  }
  if (text.includes('//')) return null
  const lower = text.toLowerCase()
  for (const word of LINK_WORDS) {
    if (lower.includes(word)) return null
  }
  const hosts = text.replace(HOST_DOTS, '.')
  if (PATH_DOMAIN.test(hosts) || BARE_DOMAIN.test(hosts)) return null
  return text
}

/** The short id /v1/me sends with the text: 8 lowercase hex characters (FNV-1a 32-bit of the text's UTF-8), so a
 *  dismissal ends when the text changes. Pure and synchronous. */
export function announcementId(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let hash = 0x811c9dc5
  for (const byte of bytes) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
