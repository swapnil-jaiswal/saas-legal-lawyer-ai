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
/** Words written before a dot in ordinary legal text: a domain-looking match whose label is one of these is not a
 *  link (Mr.Sharma/Ms.Verma, Mob.No:12345, File No.Admin/12/2026, Crl.App. No.12/2026, Natl.Bank; LC-opus M1/M2). */
const ABBREVIATIONS: ReadonlySet<string> = new Set([
  'mr', 'mrs', 'ms', 'dr', 'sh', 'shri', 'smt', 'adv', 'ld', 'no', 'nos', 'ref', 'file', 'crl', 'civ', 'misc', 'mob', 'ph',
  'tel', 'ct', 'rev', 'natl', 'co-op', 'sec', 'art', 'ex', 'para', 'rs', 'st', 'govt', 'dept', 'estt', 'vs', 'viz', 's',
  'sr', 'reg', 'regd', 'roll', 'item', 'dy', 'spl', 'prof', 'jt', 'jr', 'insp', 'supdt', 'asstt', 'er', 'hon', 'retd',
  'dist', 'distt', 'hr', 'gen', 'bar', 'vol',
  'डॉ', 'श्री', 'श्रीमती',
])
/** A domain with a path, a port, a query or a fragment, whatever its TLD (bit.ly/x, evil.ru/x, x.co.in/a, evil.top?q=1,
 *  evil.win:443, evil.win\pay). A '?' counts only with text after it, so "Is Mr.Sharma?" passes. */
const PATH_DOMAIN = /([\p{L}\p{M}\p{N}-]+)\.([\p{L}\p{M}]{2,})(?:[/\\#]|\?(?=\S)|:\d{2,5}(?![\d-]))/giu
/** The TLDs refused for a bare domain (no path). Endings that ordinary text uses after a dot (no, of, it, is, to, pro,
 *  app, de, fr) are left out: their path forms are still refused above. */
const BARE_TLDS = [
  'com', 'net', 'org', 'in', 'co', 'io', 'dev', 'gov', 'nic', 'edu', 'info', 'biz', 'me', 'xyz', 'online', 'site',
  'example', 'uk', 'us', 'au', 'ca', 'eu', 'ai', 'tv', 'ru', 'ly', 'gl', 'shop', 'top', 'link', 'click', 'bank', 'cc',
  'tk', 'gg', 'live', 'store', 'cloud', 'travel', 'xn--[a-z0-9-]+', 'भारत', 'рф',
]
/** A bare domain: a label, a dot and a listed TLD, with no letter, mark, digit or hyphen after it, so "visit evil.com.",
 *  "(evil.com)", "evil.com!" and evil.co.uk are caught. */
const BARE_DOMAIN = new RegExp(`([\\p{L}\\p{M}\\p{N}-]+)\\.(${BARE_TLDS.join('|')})(?![\\p{L}\\p{M}\\p{N}-])`, 'giu')
/** A numeric host: four dotted numbers followed by a path, port or query, or a bare one with a three-digit part. Dates
 *  (01.01.2027) have three parts, and paragraph numbers such as 4.1.2.3 have no three-digit part (LD-opus M2). A bare
 *  quad with no three-digit part (1.1.1.1) passes: an accepted residual, as the line is plain text and never a link. */
const IPV4 = /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}[/\\:?#]|(?<![\d.])(?=[\d.]*\d{3})\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/gu
/** An explicit paragraph label right before a dotted number: after it the number is a citation, not a host. Only
 *  words Para/Paragraph (with or without a full stop) and the pilcrow count; a number that follows a path, port or
 *  query is a host whatever comes before it. */
const PARAGRAPH_LABEL = /(?:¶\s*|(?<![A-Za-z])para(?:graph)?\.?\s*)$/iu
/** Endings that are hosts, never words after an abbreviation: a match ending in one of these is always a link, whatever
 *  its label (no.com/x, mr.com, s.id/x, file.io/x, app.x.com; LD reviews). in, to, dev and online are left out because
 *  ordinary text uses them ("Sec.In force", "F.No.TO/123", "Sh.Dev Kumar", "The Ex.Online hearing"). */
const HOST_TLDS: ReadonlySet<string> = new Set([
  'com', 'net', 'org', 'co', 'io', 'ly', 'gl', 'gd', 'id', 'st', 'me', 'be', 'gy', 'cc', 'tk', 'ai', 'link', 'top',
  'click', 'shop', 'xyz', 'site', 'info', 'biz', 'app', 'uk', 'us', 'ru', 'eu', 'win', 'live', 'store', 'cloud', 'gg',
])
const ASCII_LABEL = /^[a-z0-9-]+$/i

/** True when a domain-looking match is ordinary text: its label is a known abbreviation, a single letter that follows a
 *  dot (initials such as P.S.Saket), or a non-Latin word before a non-Latin TLD (a Hindi sentence ending in '.'). */
const isOrdinary = (text: string, index: number, label: string, tld: string, bare: boolean): boolean => {
  if (HOST_TLDS.has(tld.toLowerCase()) || tld.toLowerCase().startsWith('xn--')) return false
  const lower = label.toLowerCase()
  if (ABBREVIATIONS.has(lower)) return true
  if ([...label].length === 1 && text[index - 1] === '.') return true
  if (bare && !ASCII_LABEL.test(tld) && !ASCII_LABEL.test(label)) return true
  return false
}

/** True when the text holds a link-shaped host: a domain with a path, port, query or fragment, a bare domain with a
 *  listed TLD, or a numeric host. A bare four-part number with a three-digit part is a host unless an explicit
 *  paragraph label stands right before it ("See Para 101.1.2.3 of the order"): then it is a citation. */
const hasHost = (text: string): boolean => {
  for (const match of text.matchAll(IPV4)) {
    const matched = match[0]
    const last = matched[matched.length - 1]
    // A path, port or query makes it a host whatever precedes it; a bare quad yields only after a paragraph label.
    if (last === '/' || last === '\\' || last === ':' || last === '?' || last === '#') return true
    if (!PARAGRAPH_LABEL.test(text.slice(0, match.index ?? 0))) return true
  }
  for (const match of text.matchAll(PATH_DOMAIN)) {
    if (!isOrdinary(text, match.index ?? 0, match[1] ?? '', match[2] ?? '', false)) return true
  }
  for (const match of text.matchAll(BARE_DOMAIN)) {
    if (!isOrdinary(text, match.index ?? 0, match[1] ?? '', match[2] ?? '', true)) return true
  }
  return false
}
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
  if (hasHost(hosts)) return null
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
