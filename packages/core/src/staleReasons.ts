// Why a section is out of date. SectionDraft.staleBecause stays one string: a party name mark stands after any older
// reason, past a fixed separator, so that the older one is still found by those who look for it.
import { CASE_STALE_REASON } from './caseTypes'
import type { SectionDraft } from './matter'

/** A section that still names a party as the register no longer does. */
export const PARTY_NAME_REASON = 'a party named here was renamed or removed'
/** A section whose stated basis changed after it was approved; it waits for approval again. */
export const BASIS_STALE_REASON = 'a basis changed'
const BOTH = ` | ${PARTY_NAME_REASON}`

/** The reasons in a stored string, the older one first. Any other text is one reason, whatever it holds. */
export const reasonsOf = (reason: string | null): string[] => reason === null ? []
  : reason.endsWith(BOTH) ? [reason.slice(0, -BOTH.length), PARTY_NAME_REASON] : [reason]

export const namesParty = (reason: string | null): boolean => reasonsOf(reason).includes(PARTY_NAME_REASON)

/**
 * The section with the party mark. The case register's reason is left exactly as it stands, and the party is then not
 * marked: the register's block on the download reads that very string.
 */
export const withParty = (section: SectionDraft): SectionDraft => {
  const older = section.status === 'stale' ? section.staleBecause : null
  if (older === CASE_STALE_REASON) return section
  return { ...section, status: 'stale',
    staleBecause: older === null ? PARTY_NAME_REASON : namesParty(older) ? older : `${older}${BOTH}` }
}

/** True when another reason may still be written: the section is current, or holds the party mark alone. */
export const takesReason = (section: SectionDraft): boolean =>
  section.status !== 'stale' || section.staleBecause === PARTY_NAME_REASON

/** The section marked for a changed fact or case entry, beside a party mark; the register's reason stands alone. */
export const withReason = (section: SectionDraft, reason: string): SectionDraft => !takesReason(section) ? section
  : { ...section, status: 'stale', staleBecause:
    section.status !== 'stale' || reason === CASE_STALE_REASON ? reason : `${reason}${BOTH}` }
