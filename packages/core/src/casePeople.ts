// C4-1: the people list of a case. Waits for PR 98. Imports masking.ts and never edits it.
import type { CasePerson, CaseStamp } from './caseTypes'
import type { Party } from './matter'

/** The list with every party and hidden word of a paper on it. A name already there gains only the new spellings.
 *  Never removes and never turns hiding back on for a name the advocate took off. Same array back when nothing is new. */
export const peopleWithParties = (_people: readonly CasePerson[], _parties: readonly Party[], _stamp: CaseStamp): readonly CasePerson[] => { throw new Error('not built yet') }
/** The people whose names are hidden now (CasePerson.hide). */
export const hiddenPeople = (_people: readonly CasePerson[]): CasePerson[] => { throw new Error('not built yet') }
/** Takes a word off the list or puts it back, as a change after every change in force. */
export const setPersonHidden = (_people: readonly CasePerson[], _personId: string, _hide: boolean, _stamp: CaseStamp): CasePerson[] => { throw new Error('not built yet') }
/** The names suggested in typed words that are not on the list yet (suggestNames of masking.ts). */
export const namesToOffer = (_texts: readonly string[], _people: readonly CasePerson[]): string[] => { throw new Error('not built yet') }
