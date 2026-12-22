// Contract of the case register (pieces C0 to C8). Planner-owned: no piece edits this file. Types and constants only.
//
// Decisions:
// 1. F1 owns the body key `caseLink` ({ root, sourceDraftId }, set only on a new paper; newPaperCase.ts). The register
//    never widens it. What a paper took from or gave to the register is in a second top-level body key,
//    `caseRegister` (CasePaperState). Both are extension keys: an older build keeps them on every save.
// 2. The id of a case is the root of F1: caseLink.root, else the draft's own id. The first paper therefore holds no
//    caseLink. Taking a paper out changes caseRegister.state only, so the step can be undone.
// 3. Versions, people and marks are stored as received. A reader decides whether a stored version can be read; a
//    writer never drops or repairs one. That is why CaseEntry.versions is unknown[].
// 4. No clock decides which version, person change or filed mark is in force: `after` does. Only a name, a title and
//    a purpose line follow the diary's rule, that the later change wins (ties: device, then value).
// 5. A deleted case is kept as an empty record with deleted: true, or another device would bring it back. Deleted wins
//    over every edit in a merge, and the merged record holds no entries, people or papers and a blank name.
// 6. A tick in the register list is the confirmation for that paper: the item arrives 'confirmed', without carriedFrom.
//    The plain copy of F1 is different: its items arrive 'proposed'.
import type { MatterBodyV1 } from './matter'
import type { DeviceId, DraftRecord, IsoDate, IsoDateTime } from './types'

export const CASE_ENTRIES_MAX = 500
export const CASE_VERSIONS_MAX = 50
/** The top-level body key of CasePaperState. */
export const CASE_PAPER_KEY = 'caseRegister'
/** SectionDraft.staleBecause of a section that rests on words replaced from the register. */
export const CASE_STALE_REASON = 'case register: the words this section rests on were changed'
/** A backup file that holds cases carries this version, so an older build refuses it with its own clear message. A
 *  file without cases stays version 1, byte for byte as before. */
export const BACKUP_VERSION_WITH_CASES = 2

/** The shape F1 stores under body.caseLink. */
export interface CaseLink { root: string; sourceDraftId: string }

export type Standing = 'ours' | 'admitted' | 'other_side_says' | 'disputed'
export type VersionReason = 'corrected' | 'later' | 'varied_by_order' | 'withdrawn'
export type OrderState = 'in_force' | 'stayed' | 'modified' | 'set_aside' | 'not_known'
export type OrderFinality = 'interim' | 'final' | 'not_known'
export type EntryKind = 'fact' | 'date' | 'order'
export interface FactContent { kind: 'fact'; text: string; asOn: IsoDate | null }
export interface DateContent { kind: 'date'; text: string; date: IsoDate | null; dateText: string; asOn: IsoDate | null }
export interface OrderContent { kind: 'order'; text: string; court: string; date: IsoDate | null; reference: string
  finality: OrderFinality; state: OrderState }
export type EntryContent = FactContent | DateContent | OrderContent
export type EntrySource =
  | { kind: 'paper'; draftId: string; title: string }
  | { kind: 'typed'; document: string; date: IsoDate | null; paragraph: string; page: string }
export interface CaseVersion {
  id: string
  content: EntryContent
  standing: Standing
  /** admitted: who admitted it and where, both needed. other_side_says: who says it. Otherwise null. */
  by: { who: string; where: string } | null
  source: EntrySource
  /** null on the first version only. */
  reason: VersionReason | null
  /** The ids of the versions this one follows; empty on the first version only. */
  after: string[]
  approvedAt: IsoDateTime
  device: DeviceId
}
/** Every version of one entry has the same content.kind. versions: as received, see decision 3. */
export interface CaseEntry { id: string; versions: unknown[] }

/** One step in the history of a value; in force is every change no other change follows. */
export interface Change<T> { id: string; value: T; after: string[]; at: IsoDateTime; device: DeviceId }
/** The later change wins; ties go to the greater device, then the greater value. */
export interface Stamped<T> { value: T; at: IsoDateTime; device: DeviceId }

/** hide: one 'true' among the changes in force hides the name; no change at all hides it too. */
export interface CasePerson { id: string; name: string; aliases: string[]; kind: 'party' | 'word'; hide: Change<boolean>[] }
export type FiledMark = 'as_it_stands' | 'changed_after_download' | 'not_set'
export interface CasePaper { draftId: string; title: Stamped<string>; purpose: Stamped<string> | null; filed: Change<FiledMark>[] }
export interface CaseRecord { schemaVersion: 1; id: string; name: Stamped<string>; people: CasePerson[]; entries: CaseEntry[]
  papers: CasePaper[]; deleted: boolean }

/** What an entry is worth now. Only 'usable' may be offered; its version is the single one in force. */
export type EntryState =
  | { kind: 'usable'; version: CaseVersion }
  | { kind: 'withdrawn'; version: CaseVersion }
  | { kind: 'conflict'; versions: CaseVersion[] }
  | { kind: 'unreadable' }

export type FlagChoice = 'use_new' | 'keep' | 'add_new' | 'take_out'
export interface CaseItemLink {
  /** itemId: the id of the fact or the row of dates; 'order' for the paper's impugned order. */
  itemKind: EntryKind; itemId: string
  entryId: string; versionId: string
  /** The words as taken or given. */
  words: EntryContent
  direction: 'taken' | 'given'
  at: IsoDateTime
  /** The last choice, good for that version of the register only. */
  decision: { versionId: string; choice: FlagChoice; at: IsoDateTime } | null
  /** The paper's words for which the advocate said "No" to "Also put this in the case register?". */
  declined: EntryContent | null
}
export interface CasePaperState { version: 1; state: 'in' | 'taken_out'; links: CaseItemLink[] }

/** What every writer needs; ids and time come from the caller, never from a module. */
export interface CaseStamp { at: IsoDateTime; device: DeviceId; newId(): string }

declare module './types' {
  export interface BackupPayload {
    /** The case records, as stored. Absent in a file made without a register. */
    cases?: CaseRecord[]
  }
}

export type PaperRecord = DraftRecord
export type CaseMatter = MatterBodyV1
