// Words the advocate hides from the model that are not parties: a school, an office, a village. Each one is kept in the
// matter's register with `hidden: true`, so the one mask map covers it on every path. It is never printed, never shown
// as a party and never counted as one.
import type { Party } from './matter'

export type HideProblem = 'too_short' | 'common_word' | 'already_hidden' | 'looks_like_code'

export const isHiddenWord = (party: Party): boolean => party.hidden === true

/** The parties the advocate registered, without the hidden words. Same array back when none is hidden. */
export const realParties = (parties: readonly Party[]): readonly Party[] =>
  parties.some(isHiddenWord) ? parties.filter((party) => !isHiddenWord(party)) : parties

/** The hidden words, in the order they were hidden. */
export const hiddenWordsOf = (parties: readonly Party[]): readonly Party[] => parties.filter(isHiddenWord)

/** The register after an edit of the real parties: the hidden words stay, after them. */
export const withRealParties = (before: readonly Party[], real: readonly Party[]): Party[] =>
  [...real, ...hiddenWordsOf(before)]

export const addHiddenWord = (_parties: readonly Party[], _text: string, _newId: () => string):
  { ok: true; parties: Party[] } | { ok: false; problem: HideProblem } => { throw new Error('not built yet') }

export const removeHiddenWord = (parties: readonly Party[], id: string): Party[] =>
  parties.filter((party) => !(isHiddenWord(party) && party.id === id))

/** Names of places and offices found in the text ("Zentapur school"), offered for hiding. Never leaves the browser. */
export const suggestPlaces = (_text: string): string[] => { throw new Error('not built yet') }
