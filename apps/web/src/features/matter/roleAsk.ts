// The role a name found in the text most likely has in this paper, read from the facts alone. The facts say it when
// the sentence holding the name also names one of the paper's sides ("Mirel Tandakar, the petitioner, ..."); when no
// sentence says it, no role is offered first. It is only an order: nothing is chosen until the advocate presses.
import type { DocTypeDefinition } from '@arzi/core/doctype'
import type { PartyRole } from '@arzi/core/matter'

export interface RoleChoice {
  role: PartyRole
  /** The catalogue key of the role's word in this paper. */
  labelKey: string
}

// The sides a paper with no definition known still offers: its first and second party.
export const DEFAULT_SIDES: readonly { role: PartyRole; label: string }[] = [
  { role: 'petitioner', label: 'Petitioner' },
  { role: 'respondent', label: 'Respondent' },
]

// The side word is found in the sentence as the paper's own label, its plural allowed, and never as part of a longer
// word. "Respondent" in "the respondents submit" counts; "petitioner" inside another word does not.

export const likelyRole = (name: string, text: string,
  sides: readonly { role: PartyRole; label: string }[]): PartyRole | null => {
  const wanted = name.trim().toLowerCase()
  if (wanted === '') return null
  const sentences = text.split(/[.!?\n;]+/).filter((one) => one.toLowerCase().includes(wanted))
  for (const sentence of sentences) {
    // Both sides can be spoken of in one sentence: the side word nearest the name is the one the facts say.
    const at = sentence.toLowerCase().indexOf(wanted)
    let best: { role: PartyRole; distance: number } | null = null
    for (const side of sides) {
      const escaped = side.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      for (const match of sentence.matchAll(new RegExp(`(?:^|[^A-Za-z])${escaped}(?:s|es)?(?=[^A-Za-z]|$)`, 'gi'))) {
        const distance = Math.abs((match.index ?? 0) - at)
        if (best === null || distance < best.distance) best = { role: side.role, distance }
      }
    }
    if (best !== null) return best.role
  }
  return null
}

// The role buttons for a name: the paper's own sides, the likely one first when the facts say it, and Someone else
// last. Never chosen silently: every role is a press.
export const roleChoicesFor = (name: string, text: string, definition: DocTypeDefinition | null,
  labelKeyFor: (role: PartyRole, definition: DocTypeDefinition | null) => string):
  { choices: RoleChoice[]; someoneElseKey: string } => {
  const sides = definition !== null && definition.parties.length > 0 ? definition.parties : DEFAULT_SIDES
  const likely = likelyRole(name, text, sides)
  const ordered = [...sides].sort((a, b) => (a.role === likely ? -1 : 0) - (b.role === likely ? -1 : 0))
  const choices: RoleChoice[] = ordered.map((side) => ({ role: side.role, labelKey: labelKeyFor(side.role, definition) }))
  // A definition that already names an Other person side keeps it where it stands; Someone else is offered only when
  // its role is not already among the sides.
  if (!choices.some((one) => one.role === 'other_person')) {
    choices.push({ role: 'other_person', labelKey: 'parties.ask.someone_else' })
  }
  return { choices, someoneElseKey: 'parties.ask.someone_else' }
}
