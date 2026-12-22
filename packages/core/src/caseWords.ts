// C4-2: the one function that writes register words into a paper. Waits for PR 98. No other code may do it.
import type { CaseMatter, CasePerson, CaseStamp, CaseVersion } from './caseTypes'

export interface WordsToPut {
  entryId: string; version: CaseVersion
  /** date is allowed for an order: a row of dates with the order's date and text. */
  as: 'fact' | 'date' | 'impugned_order'
  /** The item of the paper whose words are replaced, or null to add a new one. */
  replaces: string | null
}
export interface PutResult { matter: CaseMatter; items: { entryId: string; itemId: string }[]; hiddenAdded: string[] }
/** Adds the words as confirmed items (source 'advocate', no quote, no basis), writes their links into caseRegister and,
 *  in the same step, brings every hidden person of the case whose name stands in those words and is on no party of the
 *  paper, as a hidden word (the rule of carryParties, newPaperParties.ts). The matter given is never changed. */
export const putRegisterWords = (_matter: CaseMatter, _items: readonly WordsToPut[], _people: readonly CasePerson[],
  _stamp: CaseStamp): PutResult => { throw new Error('not built yet') }
/** The guard before a request: the case's names that stand in the outgoing texts and are not on the paper's list are
 *  added as hidden words. The same matter object back, and added empty, when the paper holds no caseRegister. */
export const withCaseNames = (_matter: CaseMatter, _texts: readonly string[], _people: readonly CasePerson[],
  _newId: () => string): { matter: CaseMatter; added: string[] } => { throw new Error('not built yet') }
