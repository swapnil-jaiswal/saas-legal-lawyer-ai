// C6a: what changed since a paper took its words. Pure. Contract: caseTypes.ts.
import type { CaseMatter, CaseRecord, CaseStamp, CaseItemLink, EntryContent, EntryKind, FlagChoice } from './caseTypes'

export type FlagReason = 'corrected' | 'later' | 'varied_by_order' | 'withdrawn' | 'standing' | 'conflict' | 'unreadable' | 'own_words'
export interface CaseFlag { link: CaseItemLink; reason: FlagReason
  /** null when the item is no longer in the paper. */
  paperWords: EntryContent | null
  /** null when the entry is in conflict or unreadable. */
  registerWords: EntryContent | null; versionId: string | null
  /** Empty for a filed paper, for own_words and where the register must be settled first. */
  choices: readonly FlagChoice[]
  decided: boolean
  /** True only for 'corrected' on a filed paper. */
  considerCorrection: boolean }
/** One flag at most for each link; a paper taken out has none. When several versions were added since, the reason is the
 *  strictest: withdrawn, standing, corrected, varied_by_order, later. own_words: only the paper's words changed. */
export const flagsOf = (_matter: CaseMatter, _record: CaseRecord, _filed: boolean): CaseFlag[] => { throw new Error('not built yet') }
/** Carries out a choice through putRegisterWords and records it. A choice not in flag.choices gives the matter back. */
export const decideFlag = (_i: { matter: CaseMatter; record: CaseRecord; flag: CaseFlag; choice: FlagChoice; stamp: CaseStamp }): CaseMatter => { throw new Error('not built yet') }
/** Says "No" to "Also put this in the case register?" for the words the paper holds now. */
export const declineOwnWords = (_matter: CaseMatter, _link: CaseItemLink): CaseMatter => { throw new Error('not built yet') }
/** Marks sections stale with CASE_STALE_REASON. fact: the drafts that name it. date and order: every section a model
 *  drafted, because each request carries all dates and the order. An approved or drafted section changes; no text does. */
export const markRestingOn = (_matter: CaseMatter, _itemKind: EntryKind, _itemId: string): CaseMatter => { throw new Error('not built yet') }
export interface RegisterBlocks { undecided: number; redraft: string[] }
/** For the export gate: flags without a choice (own_words never counts) and the ids of the sections stale with
 *  CASE_STALE_REASON. A filed paper and a paper outside a case have none. */
export const registerBlocks = (_matter: CaseMatter, _record: CaseRecord | null, _filed: boolean): RegisterBlocks => { throw new Error('not built yet') }
