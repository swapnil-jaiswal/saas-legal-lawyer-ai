// C3a-1: writing entries. Pure: the record given is never changed. Contract: caseTypes.ts.
import type { CaseItemLink, CaseMatter, CaseRecord, CaseStamp, CaseVersion, EntryContent, EntryKind, EntrySource, Standing,
  VersionReason } from './caseTypes'

export type EntryProblem = 'empty' | 'no_standing' | 'no_source' | 'no_by_whom' | 'no_reason' | 'entry_limit'
  | 'version_limit' | 'unknown_entry' | 'unreadable' | 'in_conflict' | 'other_kind'
export type EntryResult = { ok: true; record: CaseRecord; entryId: string; versionId: string } | { ok: false; problem: EntryProblem }
/** What the form holds; standing null until the advocate chooses. */
export interface EntryInput { content: EntryContent; standing: Standing | null; by: { who: string; where: string } | null
  source: EntrySource | null }

export const emptyCase = (_id: string, _name: string, _stamp: CaseStamp): CaseRecord => { throw new Error('not built yet') }
export const addEntry = (_record: CaseRecord, _input: EntryInput, _stamp: CaseStamp): EntryResult => { throw new Error('not built yet') }
/** A new version after the one in force. A conflict is refused here ('in_conflict'): settleEntry is its only way. */
export const addVersion = (_record: CaseRecord, _entryId: string, _input: EntryInput, _reason: VersionReason | null,
  _stamp: CaseStamp): EntryResult => { throw new Error('not built yet') }
/** The version in force again, with reason 'withdrawn'. */
export const withdrawEntry = (_record: CaseRecord, _entryId: string, _stamp: CaseStamp): EntryResult => { throw new Error('not built yet') }
/** One version that follows every version in force. Allowed past every limit; refused only for an unreadable entry. */
export const settleEntry = (_record: CaseRecord, _entryId: string, _chosen: CaseVersion | EntryInput, _reason: VersionReason,
  _stamp: CaseStamp): EntryResult => { throw new Error('not built yet') }
export interface PaperOffer { itemKind: EntryKind; itemId: string; content: EntryContent; link: CaseItemLink | null }
/** The confirmed facts, then the confirmed dates, then the order when it has text. Proposed items never. */
export const offersFromPaper = (_matter: CaseMatter): PaperOffer[] => { throw new Error('not built yet') }
