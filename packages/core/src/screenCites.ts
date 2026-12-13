// The citation markers of a paragraph, written for the screen. The stored text keeps {{cite:<authorityId>#<passageId>}};
// an advocate reading a section sees the case instead of the code. The Word file has its own path (exportRefs.ts) and
// nothing here reaches it. Pure: no I/O.
import { CITE_MARKER_SOURCE } from './citations'
import type { AuthorityEntry } from './citations'

/** Every marker as the case's title and citation in square brackets; an authority no longer listed prints `unknown`. */
export const citesForScreen = (text: string, entries: readonly AuthorityEntry[], unknown: string): string =>
  text.replace(new RegExp(CITE_MARKER_SOURCE, 'g'), (_marker, authorityId: string) => {
    const authority = entries.find((entry) => entry.authority.id === authorityId)?.authority
    if (authority === undefined) return `[${unknown}]`
    const words = [authority.title.trim(), authority.citation.trim()].filter((part) => part !== '')
    return words.length === 0 ? `[${unknown}]` : `[${words.join(', ')}]`
  })
