// The first and the second party of a paper: the definition's two sides, and the plain words that say a side is
// missing. A paper whose definition has both a first (petitioner) and a second (respondent) side is held back before
// download while either side has no named party. A person already filed as "Other person" while a side is empty is
// asked about in the same item; nothing is chosen for the advocate.
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1, PartyRole } from './matter'
import { realParties } from './hiddenWords'
import { printsCauseTitle } from './buildDocument'
import { hasDraftText } from './visibleText'
import { ALL_DEFINITIONS } from './doctypes/index'

export type SideRole = 'petitioner' | 'respondent'

export interface PartySideGap {
  /** The register role the missing side stores. */
  role: SideRole
  /** The side word of this paper, lower case (petitioner, respondent, plaintiff, defendant, sender, addressee...). */
  side: string
  /** Plain words the check shows: "No respondent is named yet". */
  line: string
}

export interface PartySideAsk {
  /** The id of the person already filed as Other person. */
  partyId: string
  name: string
  /** The missing side the question asks about. */
  role: SideRole
  side: string
  /** Plain words the check shows: "Ram Prasad is filed as Other person. Is this the petitioner?" */
  line: string
}

export interface PartySideReport {
  missing: PartySideGap[]
  asks: PartySideAsk[]
}

const OTHER_WORD = 'Other person'

// The two sides of a definition that has a first and a second party. A definition with only one of the two sides (a
// paper that needs no second party) has no such pair and is never held back for a side.
export const firstAndSecondSide = (definition: DocTypeDefinition):
  { first: { role: SideRole; side: string }; second: { role: SideRole; side: string } } | null => {
  const first = definition.parties.find((one) => one.role === 'petitioner')
  const second = definition.parties.find((one) => one.role === 'respondent')
  if (first === undefined || second === undefined) return null
  return {
    first: { role: 'petitioner', side: first.label.toLowerCase() },
    second: { role: 'respondent', side: second.label.toLowerCase() },
  }
}

// The sides of this paper that have no named party, and the "Other person" people waiting for an answer while a side
// is empty. A blank row and a row still waiting for its role are not named parties of any side; a hidden word is no
// party at all. An old draft without the flags reads exactly as it always did.
export const partySideReport = (m: MatterBodyV1, definition: DocTypeDefinition | null): PartySideReport => {
  if (definition === null || !printsCauseTitle(definition)) return { missing: [], asks: [] }
  const pair = firstAndSecondSide(definition)
  if (pair === null) return { missing: [], asks: [] }
  const real = realParties(m.parties).filter((party) => party.roleChosen !== false && hasDraftText(m, party.name))
  const named = (role: PartyRole): boolean => real.some((party) => party.role === role)
  const missing: PartySideGap[] = []
  for (const side of [pair.first, pair.second]) {
    if (named(side.role)) continue
    missing.push({ role: side.role, side: side.side, line: `No ${side.side} is named yet` })
  }
  if (missing.length === 0) return { missing, asks: [] }
  // Each other person is asked about the next empty side: the first about the first party (the petitioner, or the
  // sender), the second about the second side. More people than empty sides keep the last empty side.
  const asks: PartySideAsk[] = real
    .filter((party) => party.role === 'other_person')
    .sort((a, b) => a.order - b.order)
    .map((party, index) => {
      const askSide = missing[index] ?? missing[missing.length - 1]!
      const name = party.name.trim()
      return { partyId: party.id, name, role: askSide.role, side: askSide.side,
        line: `${name} is filed as ${OTHER_WORD}. Is this the ${askSide.side}?` }
    })
  return { missing, asks }
}

// The side word each definition's first side uses (petitioner, plaintiff, applicant, appellant, sender). A side word
// carries its own role from the paper's definition, never by guessing that only "petitioner" is the first side.
const FIRST_SIDE_WORDS: ReadonlySet<string> = new Set([
  ...ALL_DEFINITIONS.flatMap((definition) => {
    const pair = firstAndSecondSide(definition)
    return pair === null ? [] : [pair.first.side]
  }),
  // A revision's typed first-side label, the petitioner side (causeLabels.ts).
  'revisionist',
])

/** The kind and role a detail line of the party sides item stands for, or null for any other line. */
export const sideOfDetail = (line: string, definition?: DocTypeDefinition | null):
  { kind: 'missing' | 'ask'; role: SideRole; side: string; name?: string } | null => {
  const roleOf = (side: string): SideRole => {
    const pair = definition == null ? null : firstAndSecondSide(definition)
    if (pair !== null) {
      return side === pair.first.side ? 'petitioner' : side === pair.second.side ? 'respondent' : 'respondent'
    }
    return FIRST_SIDE_WORDS.has(side) ? 'petitioner' : 'respondent'
  }
  const missing = /^No (.+) is named yet$/.exec(line)
  if (missing !== null) {
    const side = missing[1] ?? ''
    return { kind: 'missing', role: roleOf(side), side }
  }
  const ask = /^(.+) is filed as Other person\. Is this the (.+)\?$/.exec(line)
  if (ask !== null) {
    const side = ask[2] ?? ''
    return { kind: 'ask', role: roleOf(side), side, name: ask[1] ?? '' }
  }
  return null
}
