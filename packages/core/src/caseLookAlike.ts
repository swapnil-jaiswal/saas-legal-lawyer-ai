// C3a-2: items that look the same. It only points; it never merges. Comparison form: compareForm of masking.ts.
import type { CaseRecord, EntryContent } from './caseTypes'

/** The ids of the readable entries of the same kind with the same words, or for a date the same date and event. */
export const lookAlikesOf = (_content: EntryContent, _record: CaseRecord): string[] => { throw new Error('not built yet') }
/** Every pair in the record, each once, smaller id first. Run after a merge. Withdrawn entries are left out. */
export const lookAlikePairs = (_record: CaseRecord): [string, string][] => { throw new Error('not built yet') }
