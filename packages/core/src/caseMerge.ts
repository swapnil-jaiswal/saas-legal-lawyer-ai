// C2a-2: two copies of one case into one. Pure; no clock, no limit. Contract: caseTypes.ts, decisions 3 to 5.
import type { CaseRecord } from './caseTypes'

/** Union of entries, versions, people, papers and changes by id, each list in id order, so the result is the same in
 *  any order and merging twice changes nothing. The same version id with different content: both are kept, ordered by
 *  their sorted-key JSON. Throws TypeError when the ids of the two cases differ. */
export const mergeCaseRecords = (_a: CaseRecord, _b: CaseRecord): CaseRecord => { throw new Error('not built yet') }
/** Same data whatever the order of keys and lists: nothing to write or upload. */
export const sameCaseRecord = (_a: CaseRecord, _b: CaseRecord): boolean => { throw new Error('not built yet') }
export interface CaseOverLimit { entries: number; longest: number }
/** The counts when the case is past CASE_ENTRIES_MAX or an entry is past CASE_VERSIONS_MAX, else null. */
export const caseOverLimit = (_record: CaseRecord): CaseOverLimit | null => { throw new Error('not built yet') }
