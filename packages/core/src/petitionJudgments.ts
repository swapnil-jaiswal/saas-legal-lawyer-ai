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

/** Text of every petition section in force. */
const allSectionsText = (matter: MatterBodyV1): string => {
  const sections = matter.sections as Record<string, MatterBodyV1['sections'][keyof MatterBodyV1['sections']] | undefined>
  const texts: string[] = []
  for (const draft of Object.values(sections)) {
    const revision = revisionInForce(draft)
    if (revision === null) continue
    const text = revision.paragraphs.map((paragraph) => paragraph.text).join('\n')
    if (text.trim() !== '') texts.push(text)
  }
  return texts.join('\n')
}

/**
 * Marked passages that are not cited anywhere in the petition in force yet. Empty while the Grounds do not exist:
 * before they are drafted the offer to add judgments is the thing the screen shows.
 */
export const marksOutsidePetition = (matter: MatterBodyV1): MarkedOutsidePetition[] => {
  if (petitionGroundsText(matter) === null) return []
  const text = allSectionsText(matter)
  const out: MarkedOutsidePetition[] = []
  for (const entry of matter.authorities) {
    for (const passage of entry.passages) {
      if (text.includes(`{{cite:${entry.authority.id}#${passage.id}}}`)) continue
      out.push({ authorityId: entry.authority.id, title: entry.authority.title, passageId: passage.id })
    }
  }
  return out
}

/** The facts the card condition reads, passed in so the core predicate and the screen share one rule. */
export interface JudgmentsOfferFacts {
  sectionId: string
  canGenerate: boolean
  hasAuthorityList: boolean
  groundsHaveWords: boolean
  markedPassages: boolean
  offerAnswered: boolean
}

/** Whether a Grounds card offers judgments before it is drafted, from the facts the screen holds. */
export const offersJudgments = (facts: JudgmentsOfferFacts): boolean =>
  facts.canGenerate && facts.hasAuthorityList && (GROUNDS_KEYS as readonly string[]).includes(facts.sectionId)
  && !facts.groundsHaveWords && !facts.markedPassages && !facts.offerAnswered

/**
 * Whether the card of this section offers judgments before it is drafted: a Grounds section with no words in force
 * yet and no judgment carrying a marked passage. Other sections never show the offer.
 */
export const shouldOfferJudgments = (matter: MatterBodyV1, sectionId: string): boolean =>
  offersJudgments({
    sectionId,
    canGenerate: true,
    hasAuthorityList: true,
    groundsHaveWords: groundsDrafted(matter),
    markedPassages: hasMarkedPassage(matter),
    offerAnswered: false,
  })
