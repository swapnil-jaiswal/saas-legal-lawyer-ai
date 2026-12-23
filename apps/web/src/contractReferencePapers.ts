// Contract of reference papers in the web app, parts P1 and P2. Planner-owned: no piece edits this file.
// The data and its rules are in packages/core/src/referencePapers/contract.ts, the plan in docs/REFERENCE_PAPERS.md.
import type { ReadFailure } from '@arzi/core/reading/contract'
import type { DecisionOutcome, DraftBlock, PaperEntry, ReferencePaper, UnitDecision } from '@arzi/core/referencePapers/contract'
import type { UiLang, TranslateFn } from '@arzi/core/signaturesNext'
import type { MeResponse } from '@arzi/core/api'
import type { RelayResult } from './contract'
import type { PdfDeps, ReadFileLimits } from './contractReading'

// ---- S-7 THE ADVOCATE'S SWITCH (app/papersSwitch.ts) ----
/** What the last finished /v1/me answer said, and for which account. */
export interface KnownPapersSwitch { sub: string; on: boolean }
/** On only for an ok answer whose referencePapers is exactly true. A failed read of any kind is off. */
export type PapersSwitchFromMe = (sub: string, result: RelayResult<MeResponse>) => KnownPapersSwitch
/** False while nothing is known, while signed out, and for any account but the one the answer was for. */
export type PapersSwitchOn = (known: KnownPapersSwitch | null, sub: string | null) => boolean
// S-8 (App.tsx) keeps the KnownPapersSwitch, sets it from every finished /v1/me answer, a failed or rejected one too, and
// hands MatterWorkspace `referencePapers` only while PapersSwitchOn says so. While a new answer is on its way the last one
// of the same account stands, or the panel would blink after every drafting call.
// P1-6 (MatterWorkspace.tsx) is the one place that joins the two switches:
//   enabled = readReferencePapersSetting().enabled && referencePapers === true
// and passes that `enabled` to the hook, the panels and the gate. Nothing else reads either switch.

// ---- P1-3 SWITCH (app/referencePapersSetting.ts) ----
/** VITE_REFERENCE_PAPERS at build time. On only for the exact value 'on' (any case, spaces trimmed); missing, empty or
 *  anything else is off. */
export type ReadReferencePapersSetting = (env?: Record<string, string | undefined>) => { enabled: boolean }

// ---- P1-3 FILE (referencePapers/paperFile.ts) ----
/** The text of each read unit, by its number. Memory only: never stored, logged or put in a message. */
export type UnitTexts = ReadonlyMap<number, string>
export type PaperFileOutcome =
  | { ok: true; paper: ReferencePaper; texts: UnitTexts }
  | { ok: false; reason: ReadFailure | 'no_pages'; pageCount?: number }
/** readDocumentFile, then paperFromDocument. The fingerprint is taken from the bytes BEFORE the reader gets them, as
 *  pdfjs may empty the buffer. `texts` holds read units only. Never throws: a reader that throws is 'damaged'. */
export type ReadPaperFile = (file: { name: string; type: string; bytes: Uint8Array }, limits: ReadFileLimits,
  own: { id: string; at: string }, deps?: PdfDeps) => Promise<PaperFileOutcome>

// ---- P1-4 HOOK (app/useReferencePapers.ts) ----
export type PaperNotice =
  | { kind: 'refused'; name: string; reason: ReadFailure | 'no_pages'; pageCount?: number }
  | { kind: 'same_file'; name: string; existing: string }
  | { kind: 'other_file'; name: string }
  | { kind: 'read_differently'; name: string; key: string }
  // A file chosen while the switch was on, dropped because the switch flipped off (or back on) while it was read.
  | { kind: 'switched_off'; name: string }
  // A Replace whose paper was removed while the new file was read.
  | { kind: 'paper_removed'; name: string }
export interface UseReferencePapersArgs {
  /** Off: the hook reads nothing, calls nothing and returns an empty view. Turned off during a visit: a file still being
   *  read is dropped, and texts already read stay in memory in case it comes back on, until the draft or account changes. */
  enabled: boolean
  /** A change of draft or account drops every text in memory and every reading still running. */
  draftId: string
  stored: unknown                                                       // body.referencePapers
  /** Applies a change to the entries of the NEWEST body, as onReadings does. */
  onEntries(change: (entries: PaperEntry[]) => PaperEntry[]): void
  limits: ReadFileLimits
  readPaperFile: ReadPaperFile
  now(): string
  newUuid(): string
}
export interface ReferencePapersView {
  entries: PaperEntry[]
  loaded: ReadonlySet<string>                                           // keys whose text is in memory
  reading: string[]                                                     // names of files being read now
  notices: PaperNotice[]                                                // one for each file that changed nothing
  /** Files are read one after another and added in the order chosen. One refused file never stops the next. */
  add(files: readonly File[]): Promise<void>
  remove(key: string): void
  move(key: string, by: -1 | 1): void
  replace(key: string, file: File): Promise<void>
  chooseAgain(key: string, file: File): Promise<void>
  acceptNewReading(key: string): void                                   // after a 'read_differently' notice
  /** P2. Runs a function of paperDecisions.ts on the newest paper; a refusal is returned and changes nothing. */
  change(key: string, run: (paper: ReferencePaper) => DecisionOutcome): DecisionOutcome | null
  clearNotices(): void
}
export type UseReferencePapers = (args: UseReferencePapersArgs) => ReferencePapersView

// ---- P1-5 LIST PANEL and P2-4 COVERAGE PANEL (features/referencePapers/) ----
export interface PapersPanelProps { t: TranslateFn2; view: ReferencePapersView }
export interface CoveragePanelProps {
  lang: UiLang; t: TranslateFn2; entries: readonly PaperEntry[]
  onDecide(key: string, decision: UnitDecision): DecisionOutcome | null
  onUndecide(key: string, n: number): void
  onUseSetAside(key: string, index: number): DecisionOutcome | null
  onDeleteSetAside(key: string, index: number): void
  now(): string
}
/** The interface words with the language already chosen, as every panel gets them. */
export type TranslateFn2 = (key: Parameters<TranslateFn>[1], params?: Parameters<TranslateFn>[2]) => string

// ---- P2-5 GATE (app/referencePapersGate.ts) ----
export interface PapersGateArgs { enabled: boolean; stored: unknown; loaded: ReadonlySet<string>; reading: number }
/** [] lets drafting go on. Switch off: [] at once, before `stored` is looked at. No papers and nothing being read: []. */
export type PapersGate = (args: PapersGateArgs) => DraftBlock[]
