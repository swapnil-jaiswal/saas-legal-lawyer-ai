// C5a: what may be taken from the register. Waits for PR 98 and C4. Writes only through putRegisterWords.
import type { CaseMatter, CaseRecord, CaseStamp, CaseVersion, EntryKind } from './caseTypes'

export type TakeRefusal = 'other_side_says' | 'disputed' | 'conflict' | 'withdrawn' | 'unreadable'
export interface TakeRow { entryId: string; itemKind: EntryKind | null
  /** null when the entry is in conflict or unreadable. */
  version: CaseVersion | null
  /** tick: a tick box. order: only the two choices of an order. none: shown with the refusal. */
  way: 'tick' | 'order' | 'none'; refusal: TakeRefusal | null
  /** New or changed since this paper last took from the register; such rows come first. */
  fresh: boolean }
/** One row for every entry. matter null: a paper that does not exist yet, so no row is fresh. */
export const takeRows = (_record: CaseRecord, _matter: CaseMatter | null): TakeRow[] => { throw new Error('not built yet') }
export interface Take { entryId: string; versionId: string; as: 'fact' | 'date' | 'impugned_order' }
export type TakeResult = { ok: true; matter: CaseMatter; hiddenAdded: string[] }
  | { ok: false; reason: 'changed' | 'not_allowed' | 'order_held'; entryIds: string[] }
/** record: read again at the press of Create. All or nothing. changed: the version in force is not the one ticked.
 *  order_held: the paper has an order and replaceOrder is false. */
export const takeFromRegister = (_i: { matter: CaseMatter; record: CaseRecord; takes: readonly Take[]; replaceOrder: boolean
  stamp: CaseStamp }): TakeResult => { throw new Error('not built yet') }
/** Writes a 'given' link on the source item after it entered the register. */
export const linkGiven = (_matter: CaseMatter, _i: { itemKind: EntryKind; itemId: string; entryId: string; version: CaseVersion
  at: string }): CaseMatter => { throw new Error('not built yet') }
