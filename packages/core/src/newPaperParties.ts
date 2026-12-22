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
import { buildMaskMapFromParties, compareForm, findUnmasked, mask } from './masking'
import type { Party } from './matter'
import type { CarryPartiesFn, ConfirmedRoles } from './newPaperTypes'

/** A new party object from the allow list; an optional key the source does not have stays absent. */
const copyOf = (party: Party): Party => {
  const out: Party = { id: party.id, role: party.role, order: party.order, name: party.name, aliases: [...party.aliases],
    description: party.description }
  if (party.age !== undefined) out.age = party.age
  if (party.parentage !== undefined) out.parentage = party.parentage
  if (party.address !== undefined) out.address = party.address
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

/** The party as a hidden word when a text names it, else null. The guard is asked too: it reads more than mask() does,
 *  and a name it can read must come along. */
const hiddenIfNamed = (party: Party, texts: readonly string[]): Party | null => {
  const map = buildMaskMapFromParties([party])
  if (!texts.some((text) => mask(text, map) !== text || findUnmasked(text, map).length > 0)) return null
  // A hidden word is masked whole. The names the register mask reads out of a party's field (a relative, the name
  // before "through", an address) are therefore listed as aliases, or they would become readable.
  const aliases = [...party.aliases]
  const held = new Set([party.name, ...aliases].map(compareForm))
  for (const { original } of map.entries) {
    const key = compareForm(original)
    if (held.has(key)) continue
    held.add(key)
    aliases.push(original)
  }
  return { id: party.id, role: 'other_person', order: party.order, name: party.name, aliases,
    description: HIDDEN_WORD_DESCRIPTION, hidden: true }
}

export const carryParties: CarryPartiesFn = ({ parties, ticked, roles, carriedTexts }) => {
  const real = realParties(parties)
  const hidden = hiddenWordsOf(parties).map(copyOf)
  if (ticked) return [...real.map((party) => withRole(party, roles)), ...hidden]
  return [...hidden, ...real.flatMap((party) => hiddenIfNamed(party, carriedTexts) ?? [])]
}
