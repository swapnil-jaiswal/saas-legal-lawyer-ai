// C1: which papers make a case. Pure. Contract: caseTypes.ts, decisions 1 and 2.
// Once F1 is joined, the piece takes the root through caseOf from './newPaperCase' and never repeats its rule.
import type { CaseMatter, CasePaperState, PaperRecord } from './caseTypes'

/** body.caseRegister when it can be read, else null. A damaged link is left out of `links`. Never throws. */
export const paperStateOf = (_body: Record<string, unknown>): CasePaperState | null => { throw new Error('not built yet') }
/** The body with this state under caseRegister; every other key is the same value. */
export const withPaperState = (_matter: CaseMatter, _state: CasePaperState): CaseMatter => { throw new Error('not built yet') }
/** The case of a paper, or null for a deleted draft, a conflict copy (conflictCopies.ts) and a paper taken out. A
 *  standalone draft answers its own id. */
export const caseIdOfPaper = (_record: PaperRecord, _all: readonly PaperRecord[]): string | null => { throw new Error('not built yet') }
/** The live papers of a case, in the order given. */
export const papersOfCase = (_caseId: string, _all: readonly PaperRecord[]): PaperRecord[] => { throw new Error('not built yet') }
export type JoinRefusal = 'in_a_case' | 'has_papers' | 'conflict_copy' | 'deleted'
/** null: the draft may join. in_a_case: it holds state 'in' or a caseLink not taken out. has_papers: others root in it. */
export const joinRefusal = (_record: PaperRecord, _all: readonly PaperRecord[]): JoinRefusal | null => { throw new Error('not built yet') }
/** Links a paper. caseId equal to draftId: the first paper, no caseLink written. Otherwise caseLink is
 *  { root: caseId, sourceDraftId: caseId }, except that a caseLink already naming this root is kept as it is. */
export const linkPaper = (_matter: CaseMatter, _draftId: string, _caseId: string): CaseMatter => { throw new Error('not built yet') }
/** Sets state 'taken_out' and keeps caseLink and every item link. */
export const takeOutPaper = (_matter: CaseMatter): CaseMatter => { throw new Error('not built yet') }
export const undoTakeOut = (_matter: CaseMatter): CaseMatter => { throw new Error('not built yet') }
/** "Delete this case": the body without caseRegister and without caseLink. */
export const withoutCase = (_matter: CaseMatter): CaseMatter => { throw new Error('not built yet') }
