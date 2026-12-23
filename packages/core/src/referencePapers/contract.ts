// Contract of reference papers, parts P1 (papers attached to a case) and P2 (coverage and the block on pages that were
// not read). Planner-owned: no piece edits this file. The plan is docs/REFERENCE_PAPERS.md.
//
// Decisions:
// 1. The body keeps `referencePapers`, a list beside `readings`: the file's name, its fingerprint, how many pages it
//    has, which were not read, and the advocate's decisions. The text read from the file is NEVER in the body, in any
//    browser store, in Drive or in a backup. It is held in memory while the draft is open and read again from the file
//    when the advocate chooses it again. The fingerprint shows that it is the same file.
// 2. Text the advocate TYPES for a page is their own work and can't be read again from anywhere, so it is kept in the
//    body, and goes to their own Drive and backups as facts do. The screen says so beside the box.
// 3. Nothing is dropped silently. An entry this build can't use (damaged, or written by a newer version) is HELD: shown
//    as a line, written back exactly as it was stored, and removed only when the advocate removes it.
// 4. A replaced file may number its pages differently, so no decision carries over. Each goes to `setAside` and blocks
//    drafting until the advocate uses it again or deletes it.
// 5. Everything is behind two switches, both off by default: the build's and the one the admin sets for each advocate.
//    Unless both are on, nothing here reads, changes or shows the field.
import type { IsoDateTime } from '../types'
import type { DocumentSource, PageStatus, PlaceRef, ReadDocument } from '../reading/contract'
import type { UiLang } from '../signaturesNext'

export const REFERENCE_PAPER_VERSION = 1 as const

/** A PDF has pages; a Word or text file has paragraphs. Both are numbered from 1 and are called units here. */
export type UnitKind = PlaceRef['kind']
export interface UnreadUnit { n: number; status: Exclude<PageStatus, 'read'> }
export type UnitDecision =
  | { kind: 'typed'; n: number; text: string; at: IsoDateTime }     // only for a unit that was not read
  | { kind: 'not_needed'; n: number; at: IsoDateTime }              // only for a unit that was not read
  | { kind: 'left_out'; n: number; at: IsoDateTime }                // only for a unit that was read

export interface ReferencePaper {
  v: typeof REFERENCE_PAPER_VERSION
  id: string                    // opaque UUID, unique in the list, kept when the file is replaced
  name: string                  // the file name the advocate chose
  source: DocumentSource
  fingerprint: string           // SHA-256 of the file's bytes, 64 lower case hex characters
  addedAt: IsoDateTime
  unitKind: UnitKind
  unitCount: number             // a whole number, 1 or more
  unread: UnreadUnit[]          // ascending by n, each n once, within 1..unitCount
  decisions: UnitDecision[]     // ascending by n, at most one for a unit
  setAside: UnitDecision[]      // decisions made on a file that was replaced since, oldest file first
}

/** One stored entry, in the advocate's order. `key` is the paper's id, or 'held-<index in the stored list>'. */
export type PaperEntry =
  | { kind: 'paper'; key: string; paper: ReferencePaper }
  | { kind: 'held'; key: string; reason: 'damaged' | 'newer'; name: string | null; raw: unknown }

// ---- P1-1 STORE (referencePapers/paperStore.ts) ----
/** Never throws. undefined or null: []. Not a list: one damaged entry holding the whole value. An entry with a whole
 *  number `v` above 1 is 'newer'; one that breaks any rule above, or repeats an earlier id, is 'damaged'. `name` is the
 *  stored name when it is text, else null. A decision that breaks its own rule makes the whole entry damaged. */
export type PaperEntriesOfFn = (body: { referencePapers?: unknown }) => PaperEntry[]
/** The body with these entries. No entries removes the key. A held entry is written back as its `raw`. The list is new;
 *  the body passed in is not changed. */
export type WithPaperEntriesFn = <B extends { referencePapers?: unknown }>(body: B, entries: readonly PaperEntry[]) => B

// ---- P1-2 LIST (referencePapers/paperList.ts). No function changes what it was given. ----
export type PaperFromDocumentFn = (args: { doc: ReadDocument; fingerprint: string; id: string; at: IsoDateTime }) =>
  { ok: true; paper: ReferencePaper } | { ok: false; reason: 'no_pages' }
export type PaperListOutcome =
  | { ok: true; entries: PaperEntry[] }
  | { ok: false; reason: 'same_file'; key: string }     // the entry that already holds this file
  | { ok: false; reason: 'unknown_paper' }
/** At the end of the list. A file with the fingerprint of a paper in the list is refused, whatever its name. */
export type AddPaperFn = (entries: readonly PaperEntry[], paper: ReferencePaper) => PaperListOutcome
/** Without that entry, a paper or a held one. An unknown key: the same entries. */
export type RemoveEntryFn = (entries: readonly PaperEntry[], key: string) => PaperEntry[]
/** One place up (-1) or down (1). At an end, or an unknown key: the same order. */
export type MoveEntryFn = (entries: readonly PaperEntry[], key: string, by: -1 | 1) => PaperEntry[]
/** A better file in the same place: id and addedAt stay, everything else is the new file's. decisions becomes [], and
 *  setAside becomes the old setAside followed by the old decisions. Any paper holding this file, this one too, refuses. */
export type ReplacePaperFn = (entries: readonly PaperEntry[], key: string, next: ReferencePaper) => PaperListOutcome
/** The file chosen again. 'read_differently': same bytes, but this build finds other units or statuses than were stored;
 *  the caller then shows it and offers applyNewReading. */
export type SameFileFn = (stored: ReferencePaper, fresh: ReferencePaper) => 'same' | 'read_differently' | 'other_file'
/** As ReplacePaperFn for the SAME bytes read differently: the fingerprints must be equal, else 'unknown_paper'. */
export type ApplyNewReadingFn = ReplacePaperFn

// ---- P2-1 DECISIONS (referencePapers/paperDecisions.ts). No function changes what it was given. ----
export type DecisionRefusal = 'unknown_unit' | 'unit_was_read' | 'unit_not_read' | 'empty_text' | 'already_decided'
export type DecisionOutcome = { ok: true; paper: ReferencePaper } | { ok: false; reason: DecisionRefusal }
/** Checked in this order: unknown_unit; unit_was_read (typed, not_needed on a read unit) or unit_not_read (left_out on
 *  an unread one); empty_text; already_decided. Typed over typed is an edit and is allowed; any other second decision is
 *  refused, so typed text is never lost by pressing another button. The typed text is kept exactly as typed. */
export type DecideFn = (paper: ReferencePaper, decision: UnitDecision) => DecisionOutcome
/** Takes the decision on this unit back. No decision there: the same paper. */
export type UndecideFn = (paper: ReferencePaper, n: number) => ReferencePaper
/** Applies setAside[index] with DecideFn's rules and takes it off setAside; refused, it stays. No such index:
 *  unknown_unit. */
export type UseSetAsideFn = (paper: ReferencePaper, index: number) => DecisionOutcome
export type DeleteSetAsideFn = (paper: ReferencePaper, index: number) => ReferencePaper

// ---- P2-2 COVERAGE (referencePapers/paperCoverage.ts) ----
/** Every unit is in exactly one of the five lists, each ascending. */
export interface PaperCoverage {
  key: string; name: string; unitKind: UnitKind; total: number
  fromFile: number[]      // read, and not left out: sent with the file's own text
  typed: number[]         // sent with the advocate's text
  notRead: number[]       // unresolved
  notNeeded: number[]
  leftOut: number[]
  sentCount: number       // fromFile + typed
  setAside: number        // how many earlier decisions wait
}
export type CoverageOfFn = (paper: ReferencePaper) => PaperCoverage
export interface CoverageTotals { papers: number; total: number; sent: number; notRead: number }
/** Pages and paragraphs are never added together: one total for each kind that is present. Held entries count in none. */
export type CoverageTotalsFn = (entries: readonly PaperEntry[]) => { page: CoverageTotals | null; para: CoverageTotals | null }

export type DraftBlock =
  | { kind: 'still_reading' }                                                  // a chosen file is not in the list yet
  | { kind: 'held'; key: string; name: string | null; reason: 'damaged' | 'newer' }
  | { kind: 'not_read'; key: string; name: string; unitKind: UnitKind; units: number[] }
  | { kind: 'set_aside'; key: string; name: string; count: number }
  | { kind: 'file_needed'; key: string; name: string }                         // its text is not in memory
export interface DraftBlockArgs { entries: readonly PaperEntry[]; loaded: ReadonlySet<string>; reading: number }
/** Why drafting must wait; [] when it may go on. still_reading first, then paper by paper in list order, and within a
 *  paper in the order of the union. file_needed only when the paper has units in fromFile and its key is not loaded. */
export type DraftBlocksFn = (args: DraftBlockArgs) => DraftBlock[]

// ---- P2-3 WORDS (referencePapers/coverageText.ts) ----
/** "12", "12 and 13", "12, 13 and 88". Three or more in a row become a range: "5 to 9 and 12". Hindi: 'और' and 'से'. */
export type NumberListFn = (lang: UiLang, numbers: readonly number[]) => string
/** 'before' says "will be sent" and is the only one P1 and P2 use; 'after' says "sent" and is for the sending part. */
export type CoverageMoment = 'before' | 'after'
/** One line for each list that is not empty, in this order: sent, not read, typed, not needed, left out. The first line
 *  is always there: "147 of 150 pages sent." then "Not read: 12, 13 and 88." Words from i18n-areas/reference_papers. */
export type CoverageLinesFn = (lang: UiLang, coverage: PaperCoverage, moment: CoverageMoment) => string[]
export type BlockLineFn = (lang: UiLang, block: DraftBlock) => string

/** The body of every stub until its piece is built. */
export const notBuilt = (piece: string): never => { throw new Error(`${piece}: not built yet`) }
