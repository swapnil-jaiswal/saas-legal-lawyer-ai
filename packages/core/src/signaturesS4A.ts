// The exact signatures of the case diary pieces (stream S4A). The contract of each is the head comment of the module
// that fulfils it: caseDiary.ts, caseDiaryMerge.ts, caseDiaryTracker.ts.
import type { IsoDate, IsoDateTime } from './types'
import type { DiaryEntry, DiaryEntryInput, DiaryEntryPatch, DiaryLegacy, DiaryRow } from './caseDiary'

/** caseDiary.ts */
export type ReadDiaryFn = (value: unknown) => DiaryEntry[]
export type OpenEntriesFn = (entries: readonly DiaryEntry[]) => DiaryEntry[]
export type AddDiaryEntryFn = (entries: readonly DiaryEntry[], input: DiaryEntryInput, now: IsoDateTime,
  newId: () => string) => DiaryEntry[]
export type ChangeDiaryEntryFn = (entries: readonly DiaryEntry[], id: string, patch: DiaryEntryPatch,
  now: IsoDateTime) => DiaryEntry[]
export type RemoveDiaryEntryFn = (entries: readonly DiaryEntry[], id: string, now: IsoDateTime) => DiaryEntry[]
export type UndoRemoveFn = (entries: readonly DiaryEntry[], id: string, now: IsoDateTime) => DiaryEntry[]
export type LastRemovedFn = (entries: readonly DiaryEntry[]) => DiaryEntry | null
export type DiaryRowsFn = (entries: readonly DiaryEntry[], legacy: DiaryLegacy) => DiaryRow[]

/** caseDiaryMerge.ts */
export type MergeDiaryFn = (local: readonly DiaryEntry[], remote: readonly DiaryEntry[]) => DiaryEntry[]

/** caseDiaryTracker.ts */
export type DiaryNextDateFn = (entries: readonly DiaryEntry[]) => IsoDate | null

/**
 * The two fields of a draft's meta the diary may fill. nextDateFrom is read as 'diary' only when it holds exactly that
 * word: every other value, and an absent one, means the advocate owns the next date and the diary never writes it.
 */
export interface DiaryMetaNextDate {
  nextDate: IsoDate | null
  nextDateFrom?: string
}

/** What the caller writes to the meta, and only this: the diary never writes a due date or any other field. */
export interface DiaryNextDatePatch {
  nextDate: IsoDate | null
  nextDateFrom: 'diary'
}

export type NextDatePatchFn = (meta: DiaryMetaNextDate, entries: readonly DiaryEntry[]) => DiaryNextDatePatch | null
