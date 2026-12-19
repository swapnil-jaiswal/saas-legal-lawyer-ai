// The announcement line (plan AL, item 12): the one check both the relay (on /v1/admin/announce and before /v1/me
// answers) and the site (before it renders) run. Piece AL-4 builds it.

/** The text as it may be stored and shown: trimmed; '' stays '' (no announcement). null when it is not plain text on
 *  one line: a line break or control character, '<' or '>', a URL scheme (`http:`, `https:`, `javascript:`, `data:`,
 *  `mailto:` in any case), `www.`, or longer than ANNOUNCEMENT_MAX_CHARS code points. */
export function announcementText(raw: string): string | null {
  void raw
  throw new Error('not built yet')
}

/** The short id /v1/me sends with the text: 8 lowercase hex characters (FNV-1a 32-bit of the text's UTF-8), so a
 *  dismissal ends when the text changes. Pure and synchronous. */
export function announcementId(text: string): string {
  void text
  throw new Error('not built yet')
}
