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
import type { CarryPartiesFn } from './newPaperTypes'

export const carryParties: CarryPartiesFn = () => { throw new Error('not built yet') }
