// The announcement line (plan AL, item 12): the one check both the relay (on /v1/admin/announce and before /v1/me
// answers) and the site (before it renders) run. Piece AL-2 builds it.
import { ANNOUNCEMENT_MAX_CHARS } from './apiAdminLater'

/** Bidi control characters: an announcement is one plain line of text and never changes how its neighbours read. */
const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/
/** Line and paragraph separators, which break a line as a newline does. */
const LINE_SEPARATORS = /[\u2028\u2029]/
/** The link words refused in any case. */
const LINK_WORDS: readonly string[] = ['http:', 'https:', 'javascript:', 'data:', 'mailto:', 'www.']

/** The text as it may be stored and shown: trimmed; '' stays '' (no announcement). null when it is not plain text on
 *  one line: a line break or control character, '<' or '>', a URL scheme (`http:`, `https:`, `javascript:`, `data:`,
 *  `mailto:` in any case), `www.`, or longer than ANNOUNCEMENT_MAX_CHARS code points. */
export function announcementText(raw: string): string | null {
  const text = raw.trim()
  if (text === '') return ''
  let count = 0
  for (const ch of text) {
    count += 1
    if (count > ANNOUNCEMENT_MAX_CHARS) return null
    // for..of steps whole code points, never half a surrogate pair.
    const cp = ch.codePointAt(0) as number
    if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f)) return null
    if (LINE_SEPARATORS.test(ch) || BIDI_CONTROLS.test(ch)) return null
    if (ch === '<' || ch === '>') return null
  }
  const lower = text.toLowerCase()
  for (const word of LINK_WORDS) {
    if (lower.includes(word)) return null
  }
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
