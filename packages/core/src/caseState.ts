// C2a-1: reading stored versions. Pure, never throws on damaged data. Contract: caseTypes.ts.
import type { CaseEntry, CaseRecord, CaseVersion, Change, EntryContent, EntryState } from './caseTypes'

/** The version when every field is of the contract's shape, else null. Unknown extra keys make it null as well. */
export const readVersion = (_value: unknown): CaseVersion | null => { throw new Error('not built yet') }
/** The record with its outer shape checked, or null when it is not a case record at all. Versions stay as received. */
export const readCaseRecord = (_value: unknown): CaseRecord | null => { throw new Error('not built yet') }
/** Same words, dates and particulars: the comparison behind "identical content". */
export const sameContent = (_a: EntryContent, _b: EntryContent): boolean => { throw new Error('not built yet') }
/** unreadable: any version unreadable, a parent missing, a circle, an id twice with different content, or no version.
 *  Two versions in force with identical content, standing, by and reason count as one, and two withdrawals as one:
 *  the one with the smaller id is shown. */
export const entryState = (_entry: CaseEntry): EntryState => { throw new Error('not built yet') }
/** The changes no other change follows, in id order. */
export const changesInForce = <T>(_changes: readonly Change<T>[]): Change<T>[] => { throw new Error('not built yet') }
