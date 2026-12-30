// Judgments in the petition. Only passages the advocate marked travel to the model, and only a Grounds draft that
// carries a passage's {{cite:<authorityId>#<passageId>}} marker counts that passage as in the petition.
import type { MatterBodyV1 } from './matter'
import { revisionInForce } from './sections'

const GROUNDS_KEYS = ['grounds', 'grounds_of_appeal'] as const

/** One marked passage whose cite marker is not in the Grounds in force yet. */
export interface MarkedOutsidePetition {
  authorityId: string
  title: string
  passageId: string
}

const sectionText = (matter: MatterBodyV1, key: string): string | null => {
  const sections = matter.sections as Record<string, MatterBodyV1['sections'][keyof MatterBodyV1['sections']] | undefined>
  const revision = revisionInForce(sections[key])
  if (revision === null) return null
  const text = revision.paragraphs.map((paragraph) => paragraph.text).join('\n')
  return text.trim() === '' ? null : text
}

/** The drafted Grounds text in force, or null when the Grounds hold no words yet. */
export const petitionGroundsText = (matter: MatterBodyV1): string | null => {
  for (const key of GROUNDS_KEYS) {
    const text = sectionText(matter, key)
    if (text !== null) return text
  }
  return null
}

/** True when the Grounds already exist as drafted words. */
export const groundsDrafted = (matter: MatterBodyV1): boolean => petitionGroundsText(matter) !== null

/** True when at least one judgment on the list has a marked passage. */
export const hasMarkedPassage = (matter: MatterBodyV1): boolean =>
  matter.authorities.some((entry) => entry.passages.length > 0)

/**
 * Marked passages that are not cited in the Grounds in force yet. Empty while the Grounds do not exist: before they
 * are drafted the offer to add judgments is the thing the screen shows.
 */
export const marksOutsidePetition = (matter: MatterBodyV1): MarkedOutsidePetition[] => {
  const text = petitionGroundsText(matter)
  if (text === null) return []
  const out: MarkedOutsidePetition[] = []
  for (const entry of matter.authorities) {
    for (const passage of entry.passages) {
      if (text.includes(`{{cite:${entry.authority.id}#${passage.id}}}`)) continue
      out.push({ authorityId: entry.authority.id, title: entry.authority.title, passageId: passage.id })
    }
  }
  return out
}

/**
 * Whether the card of this section offers judgments before it is drafted: a Grounds section with no words in force
 * yet and no judgment carrying a marked passage. Other sections never show the offer.
 */
export const shouldOfferJudgments = (matter: MatterBodyV1, sectionId: string): boolean => {
  if (!(GROUNDS_KEYS as readonly string[]).includes(sectionId)) return false
  return sectionText(matter, sectionId) === null && !hasMarkedPassage(matter)
}
