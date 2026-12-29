// F1: the register of a paper made from another draft. Contract and decisions: newPaperTypes.ts.
//
// - ticked: every real party with id, order, name, aliases, description, age, parentage, address, role and roleChosen.
//   A role in `roles` replaces the role and removes roleChosen; null keeps the role as a placeholder with
//   roleChosen: false; a party that `roles` does not name keeps both as they are. An own key only: no prototype lookup.
// - Hidden words come along always, with their fields unchanged, after the real parties. `roles` never touches them.
// - not ticked: no real party, but one whose name or alias stands in carriedTexts comes along as a hidden word with its
//   id, order, name and aliases, role 'other_person', and HIDDEN_WORD_DESCRIPTION. "Stands in" is read with mask() and
//   buildMaskMapFromParties of that one party, so any spelling the mask covers counts. Import masking.ts, never edit it.
// - An optional key the source does not have is absent in the result.
import { HIDDEN_WORD_DESCRIPTION, hiddenWordsOf, realParties } from './hiddenWords'
import { buildMaskMapFromParties, compareForm, findUnmasked, mask, visibleNameParts } from './masking'
import type { Party } from './matter'
import type { CarryPartiesFn, ConfirmedRoles } from './newPaperTypes'

/** A new party object from the allow list; an optional key the source does not have stays absent. */
const copyOf = (party: Party): Party => {
  const out: Party = { id: party.id, role: party.role, order: party.order, name: party.name, aliases: [...party.aliases],
    description: party.description }
  if (party.age !== undefined) out.age = party.age
  if (party.parentage !== undefined) out.parentage = party.parentage
  if (party.address !== undefined) out.address = party.address
  if (party.signingAs !== undefined) out.signingAs = party.signingAs
  if (party.signingFor !== undefined) out.signingFor = party.signingFor
  if (party.roleChosen === false) out.roleChosen = false
  if (party.hidden === true) out.hidden = true
  return out
}

const withRole = (party: Party, roles: ConfirmedRoles): Party => {
  const out = copyOf(party)
  const role = Object.hasOwn(roles, party.id) ? roles[party.id] : undefined
  if (role === null) out.roleChosen = false
  else if (role !== undefined) {
    out.role = role
    delete out.roleChosen
  }
  return out
}

const LOOSE_JOINER = '[\\u200b-\\u200d\\u2060\\ufeff\\u00ad]*'
const LOOSE_SEPARATOR = '[^\\p{L}\\p{N}]+'
const escapeForRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
// The words of a name as the guard compares them, so a spelling split by a comma or a line end is found in the text.
const guardWords = (name: string): string[] =>
  name.normalize('NFC').replace(/[\u200c-\u200d\u2060\u00ad]/gu, '')
    .replace(/['\u2018\u2019\u02bc`\u00b4]/gu, "'")
    .replace(/[\s\u00a0._/\-\u200b\ufeff]+/gu, ' ').trim().split(' ').filter((word) => word !== '')

/** The spellings of one name that stand in a text with any non-letter run or joiner between its words and that the
 *  masker left in place. */
const missedSpellings = (text: string, masked: string, name: string): string[] => {
  const words = guardWords(name)
  if (words.length === 0) return []
  const body = words.map((word) => Array.from(word).map(escapeForRegExp).join(LOOSE_JOINER)).join(LOOSE_SEPARATOR)
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}])${body}(?![\\p{L}\\p{M}])`, 'giu')
  return [...text.matchAll(pattern)].filter((match) => masked.includes(match[0]))
    .map((match) => match[0].replace(/\s+/gu, ' ').trim())
}

/** The party as a hidden word when a text names it, else null. The guard is asked too: it reads more than mask() does,
 *  and a name it can read must come along, with the spelling it read as an alias so the new paper masks it. The
 *  visible parts check is asked as well: a surname standing alone survives mask() and would otherwise lose the
 *  "part of a name is still visible" warning, so the party comes along with that word as an alias. */
const hiddenIfNamed = (party: Party, texts: readonly string[]): Party | null => {
  const map = buildMaskMapFromParties([party])
  let named = false
  const missed: string[] = []
  const parts: string[] = []
  for (const text of texts) {
    const found = findUnmasked(text, map)
    const masked = mask(text, map)
    if (found.length > 0 || masked !== text) named = true
    for (const original of found) missed.push(...missedSpellings(text, masked, original))
    for (const part of visibleNameParts(masked, [party])) {
      parts.push(part.word)
      named = true
    }
  }
  if (!named) return null
  // A hidden word is masked whole. The names the register mask reads out of a party's field (a relative, the name
  // before "through", an address) and the spellings the guard read that mask() missed are therefore listed as
  // aliases, or they would become readable. The visible single words found in the text go in as well.
  const signingFor = party.signingFor ?? ''
  const aliases = [...party.aliases, ...(signingFor.trim() === '' ? [] : [signingFor])]
  const held = new Set([party.name, ...aliases, signingFor].map(compareForm))
  const keep = (raw: string): void => {
    const key = compareForm(raw)
    if (key === '' || held.has(key)) return
    held.add(key)
    aliases.push(raw)
  }
  for (const { original } of map.entries) keep(original)
  for (const spelling of missed) keep(spelling)
  for (const word of parts) keep(word)
  return { id: party.id, role: 'other_person', order: party.order, name: party.name, aliases,
    description: HIDDEN_WORD_DESCRIPTION, hidden: true }
}

export const carryParties: CarryPartiesFn = ({ parties, ticked, roles, carriedTexts }) => {
  const real = realParties(parties)
  const hidden = hiddenWordsOf(parties).map(copyOf)
  if (ticked) return [...real.map((party) => withRole(party, roles)), ...hidden]
  return [...hidden, ...real.flatMap((party) => hiddenIfNamed(party, carriedTexts) ?? [])]
}
