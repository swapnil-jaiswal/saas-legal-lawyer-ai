// The admin's short note about one advocate (court or chamber). The relay checks it before it is stored and the site
// before it is sent, with this one function. Pure, no I/O.
import { announcementText } from './announcement'

export const NOTE_MAX_CHARS = 120

/** The note as it may be stored and shown: one plain line, by the same rules as an announcement (no newline, markup or
 *  link), at most NOTE_MAX_CHARS code points. '' stays '' (no note). null when it is not allowed. */
export function noteText(raw: string): string | null {
  const text = announcementText(raw)
  if (text === null || [...text].length > NOTE_MAX_CHARS) return null
  return text
}
