// S1-11 WIRING: the reading panel's state, in one hook.
//
// The panel, the one document it is reading, and the readings kept on the draft. What leaves the browser is exactly
// what the panel showed and the advocate confirmed: the hook masks nothing itself (the panel's preview and the shared
// client do), it sends nothing before Confirm (onRun is called only after it), and it keeps no page text anywhere but
// in this hook's memory for the next follow-up question. Nothing is logged.
//
// The file itself is read in this browser (readDocumentFile). The transport posts to POST /v1/reading with the
// session's id token, over the same relay client and the same fetch the rest of the workspace uses. Limits for the
// file (pagesPerDocument, followUpWarnRemaining) come from /v1/me, never from a guess.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MaskEntry, MaskMap } from '@arzi/core/masking'
import { compareForm, previewMask, visibleNameParts } from '@arzi/core/masking'
import { maskDocument, maskQuestion, planParts, questionMap, surnameWords } from '@arzi/core/reading/docMask'
import { DEFAULT_PAGES_PER_DOCUMENT, MAX_DOCUMENT_BYTES, READING_PART_MAX_BYTES, READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import { DOCUMENT_USED_UP } from '@arzi/core/reading/docUsedUp'
import type { MaskedPage, ReadDocument, ReadOutcome, ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import { utf8Bytes } from '@arzi/core/reserve'
import { API_PREFIX, ERROR_STATUS } from '@arzi/core/api'
import type { ErrorBody, ErrorCode } from '@arzi/core/api'
import { isLimitKind, parseReadingEstimateResponse } from '@arzi/core/limits'
import type { LimitStop, ReadingEstimateRequest, ReadingEstimateResponse } from '@arzi/core/limits'
import { translate } from '@arzi/core/i18n'
import type { UsageCounter } from '@arzi/core/types'
import { READING_PATH } from '@arzi/core/apiReading'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { IsoDateTime } from '@arzi/core/types'
import type { ReadingTransport, RunReadingOutcome } from '../contractReading'
import { createReadingPendingStore, hasPendingForDoc, maskInputKey, runReading } from '../reading/readingClient'
import type { PreparedMasks, ReadingPendingStore } from '../reading/readingClient'
import { maskFocus } from '../reading/focusMask'
import { buildReadingDocx } from '../reading/readingDocx'
import { readDocumentFile } from '../reading/pdfRead'
import type { ReadDocumentFile } from '../contractReading'
import { createRelayClient } from '../lib/relayClient'
import { askFlow } from '../features/reading/askFlow'
import type { AskChoice, AskDecision } from '../features/reading/askFlow'
// N5: a refused reading is told from its code, in the advocate's words, in both languages.
import { isKnownFaultCode, relayFault } from '@arzi/core/relayFaults'
import type { RelayFault } from '@arzi/core/relayFaults'
import { browserDownload } from './exportDeps'
import { indiaDateText as indiaDateOf } from '../i18n/indiaDate'
import { indiaTimeText as indiaTimeOf } from '../i18n/indiaTimeText'
import { needsCostNotice } from './CostNotice'
import type { CostNoticeProps } from './CostNotice'
import { useUiLang } from '../i18n/language'
import { STOP_WAITING_AFTER_MS } from './useDrafting'

/** The sentences of a failed run. The panel has its own words for a file it could not read at all. */
const RUN_FAILED = 'reading.run_failed'
// A finished reading is not a spent month or a failed run: it says so in its own words (reading.run_document_used_up).
const RUN_DOCUMENT_USED_UP = 'reading.run_document_used_up'
const RUN_NO_DOCUMENT = 'reading.run_no_document'
const RUN_UNMASKED = 'reading.run_unmasked'
const RUN_MONTH_USED_UP = 'reading.month_used_up_plain'
// The workspace's own words for a register moved elsewhere while the text was waiting; the same sentence the model
// and lookup senders show when their check refuses.
const RUN_REGISTER_MOVED = 'workspace.msg.register_moved'
// Decision 10: the second paper of a review is over the comparison limit, refused in this browser before approval.
const RUN_REFERENCE_TOO_LONG = 'reading.error.reference_too_long'
// P7: the focus of a summary became longer than the cap once names were hidden; nothing was sent.
const RUN_FOCUS_TOO_LONG = 'reading.error.focus_too_long'
// The question to ask is over the server's limit once names were hidden; nothing was sent.
const RUN_QUESTION_TOO_LONG = 'reading.error.question_too_long'
// M2: the document cannot be sent in parts at all, so the notice names the pages that fit and offers no Try again.
const RUN_TOO_MANY_PARTS = 'reading.error.too_many_parts'
const RUN_PAGE_TOO_LONG = 'reading.error.page_too_long'
/** How long the estimate request may take before the reading goes on without a notice. */
export const ESTIMATE_TIMEOUT_MS = 5_000

/** True when the stored register held a name the text was not masked with, so the post was refused here. */
const registerMovedNow = (outcome: Extract<RunReadingOutcome, { ok: false }>): boolean =>
  outcome.stage === 'refused' && outcome.code === 'unmasked_name'

/** The month's summaries and reviews, as the relay gave them with /v1/me. */
export interface ReadingMonthState {
  month: string | null
  summaryReview: UsageCounter | null
}

/** What the panel and the result view share with the hook without a prop of their own: the month's count, whether the
 *  last run failed (so the earlier result says so) and the text each follow-up question was sent as. */
export interface ReadingSharedState {
  month: string | null
  summaryReview: UsageCounter | null
  failed: boolean
  sentQuestions: Readonly<Record<string, string>>
  /** Bumped when Try again asks the panel to show a new preview instead of sending. */
  repreview: number
  /** Bumped when one reading's word was replaced, so a test can reset the whole shared state. */
  revision: number
  /** The failed run's document, which may be tried again on the last unit of the month; null when none failed. */
  retryDoc: ReadDocument | null
}

const EMPTY_SHARED: ReadingSharedState = { month: null, summaryReview: null, failed: false, sentQuestions: {},
  repreview: 0, revision: 0, retryDoc: null }
let sharedState: ReadingSharedState = EMPTY_SHARED
const sharedListeners = new Set<() => void>()

const setSharedState = (next: ReadingSharedState): void => {
  sharedState = next
  for (const listener of [...sharedListeners]) listener()
}

/** The selection the panel holds now: the papers it has read, the task chosen and the words hidden for the document.
 *  Try again reads this so a failed run is rebuilt from what is on screen, never from a stale copy of the request. */
export interface ReadingSelection {
  doc: ReadDocument | null
  docHidden: readonly string[]
  task: 'summary' | 'review'
  refDoc: ReadDocument | null
  /** The second paper chosen for a Review is still being read: a retry must not send the one-paper request. */
  refPending: boolean
  /** The second paper chosen for a Review could not be read: a retry must not send the one-paper request. */
  refFailed: boolean
  /** The focus text in the panel now, trimmed; '' when there is none or the task is not a summary. Try again sends
   *  this and never the focus of the failed request, so an edited or removed focus is not sent from a stale copy. */
  focus: string
}

// Published by the panel without re-rendering anything: the hook reads it only when Try again is pressed.
let panelSelection: ReadingSelection | null = null

export const readingPanelSelection = {
  current(): ReadingSelection | null {
    return panelSelection
  },
  show(selection: ReadingSelection): void {
    panelSelection = selection
  },
  clear(selection: ReadingSelection): void {
    if (panelSelection === selection) panelSelection = null
  },
}

export const readingShared = {
  subscribe(listener: () => void): () => void {
    sharedListeners.add(listener)
    return () => {
      sharedListeners.delete(listener)
    }
  },
  get(): ReadingSharedState {
    return sharedState
  },
  update(patch: Partial<Omit<ReadingSharedState, 'revision'>>): void {
    setSharedState({ ...sharedState, ...patch, revision: sharedState.revision + 1 })
  },
  reset(): void {
    panelSelection = null
    setSharedState({ ...EMPTY_SHARED, revision: sharedState.revision + 1 })
  },
}

/** True when the month's whole allowance of summaries and reviews is used. A damaged or missing count never blocks. */
export const monthUsedUp = (state: Pick<ReadingMonthState, 'summaryReview'>): boolean => {
  const summary = state.summaryReview
  if (summary === null) return false
  const { used, limit } = summary
  return Number.isFinite(used) && Number.isFinite(limit) && limit >= 0 && used >= limit
}

export interface UseReadingOptions {
  relayBaseUrl: string
  getIdToken(): string | null
  fetchImpl: typeof fetch
  /** The register's map, rebuilt when a name or a hidden word changes. */
  maskMap: MaskMap
  /** The workspace's own check: writes the words typed here and reads the stored register. False: a name the text
   *  was not masked with is stored, so nothing is sent. Handed over from MatterWorkspace, never written again here. */
  registerIsCurrent?(names: ReadonlySet<string>): Promise<boolean>
  /** The readings the draft holds, already sanitized on load (drafts.ts readingsOf). */
  readings: readonly ReadingRecord[]
  /** Applies a change to the readings of the newest draft body. An empty list removes the field (drafts.ts withReadings). */
  onReadings(change: (current: readonly ReadingRecord[]) => ReadingRecord[]): void
  /** After every finished relay call: the app refreshes /v1/me, as it does for the model and the lookups. */
  onRelayCall?(): void
  /** The draft's own language for an answer, when it has one. */
  language?: 'hi'
  now?(): IsoDateTime
  newUuid?(): string
  /** The reader of a picked file. The real one by default; a test may stand in for it. */
  readFile?: ReadDocumentFile
  /** The kept-parts store this hook owns. A test may pass one to observe what is kept across a sign-out. */
  pending?: ReadingPendingStore
  /** Guards the texts about to leave with the case register names; null: do not send. */
  guardTexts?(texts: readonly string[], retry?: () => void): MaskMap | null
  /** Plain message shown instead of sending while the linked case record cannot be read or is loading. */
  caseBlockedMessage?: string | null
}

export interface ReadingController {
  open: boolean
  onToggle(): void
  busy: boolean
  /** Set once a request has gone STOP_WAITING_AFTER_MS with no answer: gives it up, frees the panel and drops a late answer. */
  stopWaiting: (() => void) | null
  /** The catalogue key of the sentence to show when a run failed, or null. */
  noticeKey: string | null
  /** The values that sentence fills in (a limit's name and time), or null when it takes none. */
  noticeParams: Readonly<Record<string, string | number>> | null
  /** A run the relay refused, in the advocate's words: what happened, the text safe, whether it counted, what now. */
  fault: RelayFault | null
  /** The notice before a document of more than 50 pages is read, or null. */
  costNotice: CostNoticeProps | null
  /** Sends the last run or question once more, and only on the advocate's press: nothing repeats by itself. */
  retryNotice(): void
  /** PLAN3 3c: true only while this hook still holds that stopped run (kept parts, same document, same sitting) and
   *  the time it gave has come. After a reload or another document read since it is false: the document is chosen
   *  again and read from the start. */
  canGoOn(recordId: string): boolean
  /** PLAN3 3c: goes on with the SAME run: same document, task, second paper and focus, same docId, and only the
   *  missing parts are sent. Does nothing when canGoOn is false or a run is already going. */
  goOn(recordId: string): void
  /** How many pages of one document may be read, from /v1/me. */
  maxPages: number
  /** How many questions left before the screen warns, from /v1/me. */
  warnAt: number
  readFile(file: File): Promise<ReadOutcome>
  preview(doc: ReadDocument, docHidden: string[], baseMap?: MaskMap, extraTexts?: readonly string[],
    retry?: () => void): {
    pages: MaskedPage[]; unmaskedHits: string[]; surnameWords: string[]; maskMap: MaskMap; held?: boolean }
  /** Says why a preview was held: the case record is not ready, or the name questions wait for an answer. */
  onHeld(): void
  onRun(args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review'; refDoc?: ReadDocument;
    focus?: string }): void
  /** False when the question was refused and not taken, so the box keeps the typed words. */
  onAsk(question: string, recordId: string): boolean
  onCopy(text: string): void
  onDownload(record: ReadingRecord, result: ReadingResult): void
}

/** True when two hidden-word lists hold the same words in the same order. */
const sameHidden = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((word, index) => word === right[index])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

const isErrorCode = (code: string): code is ErrorCode => Object.hasOwn(ERROR_STATUS, code)

type QuestionParty = { id: string; name: string; aliases: string[]; hidden?: true }

/** The register as visibleNameParts reads it, built from the map that masks the text: hidden words are no names. */
const partiesOfMap = (map: MaskMap): QuestionParty[] =>
  map.entries.flatMap((entry, index) => {
    if (typeof entry.original !== 'string' || entry.original.trim() === '') return []
    return [{
      id: `${entry.token}:${String(index)}`, name: entry.original, aliases: [] as string[],
      ...(entry.hidden === true ? { hidden: true as const } : {}),
    }]
  })

/** The document text still in memory and the exact masked pages the advocate approved for it. */
interface LiveReading {
  id: string
  doc: ReadDocument
  docHidden: string[]
  /** The document-only snapshot of the masked pages and their warnings that were approved, or null when never
   *  approved. A summary's focus is kept in the ticked run snapshot, not here, so follow-ups compare like with like. */
  approved: string | null
  /** Decision 10: the second paper of a review, kept beside the first for this sitting only, never in the record. */
  refDoc?: ReadDocument
}

interface QuestionState {
  masked: ReturnType<typeof maskQuestion>
  visibleParts: string[]
  warnings: ('phone' | 'aadhaar_like')[]
  signature: string
}

/** What a follow-up question would carry out now: the masked text, the visible name parts and the number kinds. */
const questionStateFor = (map: MaskMap, question: string, docHidden: string[]): QuestionState => {
  const askedMap = questionMap(map, docHidden)
  const masked = maskQuestion(question, askedMap)
  const visibleParts = [...new Set(visibleNameParts(masked.text, partiesOfMap(askedMap)).map((part) => part.word))]
  const warnings = previewMask(masked.text, askedMap).warnings
  return { masked, visibleParts, warnings,
    signature: JSON.stringify([masked.text, masked.doubtful, visibleParts, warnings]) }
}

/** The masked pages as they would leave now, with the warnings they show under this register. */
interface DocumentSnapshot {
  pages: MaskedPage[]
  unmaskedHits: string[]
  surnameWords: string[]
  maskMap: MaskMap
  signature: string
  /** Content key of the pages, map and hidden words this snapshot was masked from (see maskInputKey). */
  key: string
}

/** The one snapshot of a document's masked pages and their warnings, for preview, retry and send. */
const snapshotDocument = (map: MaskMap, doc: ReadDocument, docHidden: string[]): DocumentSnapshot => {
  // Read before masking, so a page changed while masking is still seen as changed by whoever reuses this snapshot.
  const key = maskInputKey(doc, map, docHidden)
  const masked = maskDocument(doc, map, docHidden)
  const surnames = surnameWords(masked.pages, masked.map)
  // The warnings are read with the real map, hidden words included, so the end of a hidden landline is seen here too.
  const numbers = masked.pages.map((page) => [page.ref.kind, page.ref.n,
    previewMask(page.text, masked.map).warnings])
  return {
    pages: masked.pages, unmaskedHits: masked.unmaskedHits, surnameWords: surnames, maskMap: masked.map,
    signature: JSON.stringify([masked.pages, masked.unmaskedHits, surnames, numbers]), key,
  }
}

const documentSnapshotWith = (map: MaskMap, doc: ReadDocument, docHidden: string[]): DocumentSnapshot | null => {
  try {
    return snapshotDocument(map, doc, docHidden)
  } catch {
    return null
  }
}

/** One press's masked pages, kept so the same document is masked once for approval, the ticked snapshot and send. */
interface PreparedRun {
  main: DocumentSnapshot | null
  ref: DocumentSnapshot | null
  refDoc?: ReadDocument
  /** The trimmed focus the snapshot was taken with ('' for none). */
  focus: string
  /** The signature Try again compares against, or null when masking failed. */
  ticked: string | null
}

/** True when a prepared mask is still the mask of these exact pages, map, hidden words, focus and second paper. */
const runMatchesPrepared = (prepared: PreparedRun, doc: ReadDocument, docHidden: string[],
  reference: ReadDocument | undefined, focus: string | undefined, map: MaskMap): boolean => {
  if (prepared.main === null) return false
  if (prepared.main.key !== maskInputKey(doc, map, docHidden)) return false
  if (prepared.focus !== (focus ?? '')) return false
  if (reference === undefined) return prepared.refDoc === undefined
  if (prepared.refDoc !== reference) return false
  return prepared.ref === null || prepared.ref.key === maskInputKey(reference, prepared.main.maskMap, docHidden)
}

interface AskSnapshot {
  qs: QuestionState
  /** The masked pages to preview when they no longer match the approved ones; null when still approved. */
  pages: MaskedPage[] | null
  signature: string
  /** The signature of the document as this snapshot read it, or null when it could not be masked. */
  approved: string | null
  choice: AskChoice
}

/** Reads the body as JSON, giving undefined for an empty or non-JSON body. */
const readJson = async (response: Response): Promise<unknown> => {
  const text = await response.text()
  if (text.trim() === '') return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

const asErrorBody = (body: unknown): ErrorBody | null => {
  if (!isRecord(body) || !isRecord(body['error'])) return null
  const { code, message } = body['error'] as { code?: unknown; message?: unknown }
  if (typeof code !== 'string' || !isErrorCode(code)) return null
  return { error: { code, message: typeof message === 'string' ? message : '' } }
}

/** The pages of a document: every page it holds, also those that could not be read (a scan settles the cost question). */
const documentPages = (doc: ReadDocument): number => {
  if (!isRecord(doc) || !Array.isArray(doc.pages)) return 0
  return doc.pages.length
}

/** The stop a refusal carries (a first part or a follow-up refused by a limit), or null when none is readable. */
const stopOfOutcome = (outcome: Extract<RunReadingOutcome, { ok: false }>): LimitStop | null => {
  const raw = (outcome as { stop?: unknown }).stop
  if (!isRecord(raw) || !isLimitKind(raw['limit'])) return null
  const untilMs = raw['untilMs']
  if (untilMs !== null && (typeof untilMs !== 'number' || !Number.isInteger(untilMs) || untilMs < 0)) return null
  return { limit: raw['limit'], untilMs }
}

/** A time on the clock in India (midnight in Hindi is आधी रात को, as in 1.16.0); '' when unreadable. */
const indiaTimeText = (untilMs: number, lang: 'en' | 'hi'): string =>
  indiaTimeOf(untilMs, lang) ?? '';
/** A day on the clock in India, or '' when the value cannot be read. */
const indiaDateText = (untilMs: number, lang: 'en' | 'hi'): string => indiaDateOf(untilMs, lang) ?? '';

/** What the advocate asks for in one run. */
interface RunAsk { doc: ReadDocument; task: 'summary' | 'review'; refDoc?: ReadDocument; focus?: string }
/** `stopped`: a limit stopped this reading, so a part of it is already saved on the draft under this id. */
interface LastRun extends RunAsk { id: string; failed: boolean; stopped: boolean
  /** The names this run was approved with: Go on hides each of them again, also one that has left the register. */
  map: MaskMap | null
  /** The words hidden when the parts now kept were read: with another list, every part is sent and paid again. */
  hidden: readonly string[] }

/** A stopped reading that Go on goes on with: its record, and the names its parts were approved with. */
interface GoingOn { id: string; map: MaskMap | null }

/** True when `ask` goes on with the last run under its own id. A stopped reading is saved on the draft, so only the
 *  very same request goes on with it: another task, focus or second paper is a reading of its own. */
const goesOnWith = (last: LastRun | null, ask: RunAsk): last is LastRun => last !== null && last.doc === ask.doc
  && (last.stopped
    ? last.task === ask.task && last.refDoc === ask.refDoc && (last.focus ?? '') === (ask.focus ?? '')
    : last.failed)

/** The account a sign-in token belongs to, without keeping the token: the payload's email or subject when readable. */
const accountOf = (token: string | null): string => {
  if (token === null || token === '') return ''
  const parts = token.split('.')
  if (parts.length !== 3) return token
  try {
    const base64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/')
    const payload: unknown = JSON.parse(atob(base64))
    if (isRecord(payload)) {
      for (const key of ['email', 'sub', 'uid']) {
        const value = payload[key]
        if (typeof value === 'string' && value !== '') return value
      }
    }
  } catch {
    // A token the browser cannot read is still a different account from another token.
  }
  return token
}

/** The shape the relay promised for a reading; the model's own output is judged by parseReadingOutput later. */
const isReadingResponse = (body: unknown): body is ReadingResponse => {
  if (!isRecord(body)) return false
  if (typeof body['task'] !== 'string' || typeof body['requestId'] !== 'string' || body['requestId'] === '') return false
  if (!Object.hasOwn(body, 'output') || typeof body['truncated'] !== 'boolean') return false
  const followUps = body['followUps']
  return isRecord(followUps) && isCount(followUps['used']) && isCount(followUps['limit']) && isCount(followUps['remaining'])
}

/** The pages that fit, as the shared client returned them with a too_long refusal (absent on older outcomes: 0). */
const fitsPagesOf = (outcome: Extract<RunReadingOutcome, { ok: false }>): number => {
  const raw = (outcome as { fitsPages?: unknown }).fitsPages
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : 0
}

/** The real page number of the first page too long for one part (absent on older outcomes: 1). */
const longPageOf = (outcome: Extract<RunReadingOutcome, { ok: false }>): number => {
  const raw = (outcome as { longPage?: unknown }).longPage
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 1 ? raw : 1
}

interface RunNotice { key: string; params: Readonly<Record<string, string | number>> | null }
const failedNotice = (): RunNotice => ({ key: RUN_FAILED, params: null })

/** The sentence of a failed run, as a catalogue key. Never a message with text from the file in it. */
const noticeFor = (outcome: Extract<RunReadingOutcome, { ok: false }>): RunNotice => {
  const code = outcome.code ?? ''
  if (outcome.stage === 'too_long' && (code === 'too_many_parts' || code === 'page_too_long')) {
    // M2: the pages that fit are part of the sentence, and neither key is reading.run_failed: trying again cannot work.
    if (code === 'page_too_long') return { key: RUN_PAGE_TOO_LONG, params: { page: longPageOf(outcome) } }
    const pages = fitsPagesOf(outcome)
    return { key: pages === 1 ? `${RUN_TOO_MANY_PARTS}_one` : RUN_TOO_MANY_PARTS, params: { pages } }
  }
  if (code === 'unmasked') return { key: RUN_UNMASKED, params: null }
  if (code === DOCUMENT_USED_UP) return { key: RUN_DOCUMENT_USED_UP, params: null }
  if (code === 'reference_too_long') return { key: RUN_REFERENCE_TOO_LONG, params: null }
  if (code === 'focus_too_long') return { key: RUN_FOCUS_TOO_LONG, params: null }
  if (code === 'question_too_long') return { key: RUN_QUESTION_TOO_LONG, params: null }
  if (code === 'limit_reached') return { key: 'reading.limit_stopped_plain', params: null }
  return failedNotice()
}

/** N5: a run the relay refused, in the advocate's words. Null for a file this browser could not read, or a stage name. */
const faultFor = (outcome: Extract<RunReadingOutcome, { ok: false }>): RelayFault | null => {
  // A 200 whose answer could not be used was still sent, so the app cannot tell whether it counted.
  if (outcome.stage === 'bad_output') return relayFault('reading', 'invalid_output')
  if (outcome.stage !== 'refused') return null
  const code = outcome.code
  // The relay answers a used-up follow-up allowance with the same 429 quota_exceeded as a spent month; what was asked
  // tells the two apart only when the month's count the app holds tells which one is true, never the message text.
  const asked = (outcome as { asked?: unknown }).asked
  const summary = readingShared.get().summaryReview
  const month = summary === null ? null : monthUsedUp({ summaryReview: summary }) ? 'used_up' as const : 'left' as const
  const fault = typeof code === 'string' && isKnownFaultCode(code)
    ? relayFault('reading', code, asked === 'followup' ? 'followup' : asked === 'summary' ? 'summary'
      : asked === 'review' ? 'review' : undefined, month)
    : null
  if (fault === null) return null
  // Once any part of this run (or a kept saved part) was answered, a later refusal cannot say nothing was used.
  if ((outcome as { partsCharged?: unknown }).partsCharged === true && fault.counted === 'not_counted') {
    return { ...fault, counted: 'unknown', keys: { ...fault.keys, counted: 'relay_fault.reading.counted.unknown' } }
  }
  return fault
}

/** A Word note's own file name: the document's name with a .docx ending, never a folder or a long path. */
const noteFileName = (name: string): string => {
  const base = name.split(/[\\/]/).pop() ?? ''
  const stem = base.replace(/\.[^.]+$/, '').trim()
  return `${stem === '' ? 'reading' : stem}.docx`
}

const PARTY_TOKEN = /^\[\[PARTY_(\d+)\]\]$/

/** The page texts of a document that go to the guard: every read page text, in page order. */
const docTexts = (doc: ReadDocument | null | undefined): string[] =>
  doc !== null && doc !== undefined && Array.isArray(doc.pages)
    ? doc.pages.map((page) => (typeof page?.text === 'string' ? page.text : ''))
    : []

/** The chained map: every entry of the map in use, then the guard's new names, numbered past its highest token. An
 *  original already in the map keeps its token, so a chained second paper masks exactly as before and a guard name
 *  never takes the number of a party already there. */
const chainMaskMap = (base: MaskMap, added: MaskMap): MaskMap => {
  const entries: MaskEntry[] = []
  const held = new Set<string>()
  let highest = 0
  for (const entry of Array.isArray(base.entries) ? base.entries : []) {
    if (entry === null || typeof entry !== 'object' || typeof entry.original !== 'string') continue
    const key = compareForm(entry.original)
    if (key !== '') held.add(key)
    entries.push(entry)
    const match = typeof entry.token === 'string' ? PARTY_TOKEN.exec(entry.token) : null
    if (match !== null) {
      const number = Number(match[1])
      if (Number.isFinite(number) && number > highest) highest = number
    }
  }
  let next = highest + 1
  for (const entry of Array.isArray(added.entries) ? added.entries : []) {
    if (entry === null || typeof entry !== 'object' || typeof entry.original !== 'string') continue
    const key = compareForm(entry.original)
    if (key === '' || held.has(key)) continue
    held.add(key)
    const match = typeof entry.token === 'string' ? PARTY_TOKEN.exec(entry.token) : null
    if (match === null) {
      entries.push(entry)
      continue
    }
    entries.push({ ...entry, token: `[[PARTY_${String(next)}]]` })
    next += 1
  }
  // Only the guard's own list counts: a word left readable in an older map may be hidden by now.
  const skip = [...new Set(skipListOf(added))]
  return skip.length === 0 ? { entries } : { entries, skip }
}

/** The guard's left-out words of a map: masking keeps them and the last check ignores them. */
const skipListOf = (map: MaskMap): string[] =>
  (Array.isArray(map.skip) ? map.skip : []).filter((word): word is string => typeof word === 'string' && word !== '')

export const useReading = (o: UseReadingOptions): ReadingController => {
  const { relayBaseUrl, getIdToken, fetchImpl, maskMap, readings, onReadings, onRelayCall, language } = o
  const guardTextsRef = useRef(o.guardTexts)
  guardTextsRef.current = o.guardTexts
  const guardTextsOption = o.guardTexts
  const caseBlocked = o.caseBlockedMessage ?? null
  // The register of the newest render, for a callback handed out earlier and called after the register changed.
  const maskMapRef = useRef(maskMap)
  maskMapRef.current = maskMap
  // The readings of the newest body, for a result that needs the index it lands at after an await.
  const readingsRef = useRef(readings)
  readingsRef.current = readings
  // The record keeps each choice at once, the live document only after its question was answered: both lists count.
  const keptHidden = useCallback((recordId: string, live: readonly string[]): string[] =>
    [...new Set([...(readingsRef.current.find((entry) => entry.id === recordId)?.docHidden ?? []), ...live])], [])
  // The interface language of the Word note's headings: the same words the copied text carries.
  const uiLang = useUiLang()
  const newUuid = useMemo((): (() => string) => o.newUuid ?? (() => crypto.randomUUID()), [o.newUuid])
  const now = useMemo((): (() => IsoDateTime) => o.now ?? (() => new Date().toISOString()), [o.now])
  // The sign-in token as a run sees it, or null when signed out (a token that cannot be read is no token).
  const currentToken = useCallback((): string | null => {
    try {
      const token = getIdToken()
      return token === null || token === '' ? null : token
    } catch {
      return null
    }
  }, [getIdToken])
  const readDocument: ReadDocumentFile = o.readFile ?? readDocumentFile

  const mapFor = useCallback((doc: ReadDocument, extra: readonly string[] = [], baseMap?: MaskMap,
    refDoc?: ReadDocument | null, retry?: () => void): MaskMap | null => {
    // The chained map in use (the base map of a second paper, else the register's own), exactly as before when there
    // is no case register guard. With the guard, its new names are added to that map and no token of it moves. Every
    // text of the request goes through the guard first: both papers, the focus and the question. When the guard holds
    // the request for the name questions card, retry runs the same action once the card is answered.
    const base = baseMap ?? maskMapRef.current
    const guard = guardTextsRef.current
    if (guard === undefined) return base
    const texts: string[] = [...docTexts(doc), ...docTexts(refDoc), ...extra.filter((text) => text !== '')]
    const guarded = guard(texts, retry)
    if (guarded === null) return null
    return chainMaskMap(base, guarded)
  }, [])

  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  // Set once one request has been waited for too long, and what gives that request up.
  const [waitedLong, setWaitedLong] = useState(false)
  const giveUp = useRef<(() => void) | null>(null)
  const stopWaiting = useCallback((): void => { giveUp.current?.() }, [])
  const [noticeKey, setNoticeKey] = useState<string | null>(null)
  const [noticeParams, setNoticeParams] = useState<Readonly<Record<string, string | number>> | null>(null)
  const showNotice = useCallback((key: string | null, params: Readonly<Record<string, string | number>> | null = null): void => {
    setNoticeKey(key)
    setNoticeParams(params)
  }, [])
  // The limit notice for a refusal of the first part or a follow-up: the limit's name and its time.
  const stopNotice = useCallback((stop: LimitStop | null): { key: string; params: Readonly<Record<string, string | number>> | null } => {
    if (stop === null) return { key: 'reading.limit_stopped_plain', params: null }
    const limit = translate(uiLang, `reading.limit.${stop.limit}`)
    if (stop.untilMs === null) return { key: 'reading.limit_stopped_admin', params: { limit } }
    // A day limit names the date from which one can go on, as the drafting banner does; the hour keeps its time.
    if (stop.limit === 'day_dollars' || stop.limit === 'day_drafts') {
      return { key: 'reading.limit_stopped_from',
        params: { limit, date: indiaDateText(stop.untilMs, uiLang) } }
    }
    return { key: 'reading.limit_stopped_until', params: { limit, time: indiaTimeText(stop.untilMs, uiLang) } }
  }, [uiLang])
  // N5: the relay's refusal in the advocate's words, cleared by the next run or question.
  const [fault, setFault] = useState<RelayFault | null>(null)
  // The case record of a linked paper cannot be read or is loading: every press says why it is held back.
  const showBlocked = useCallback((): void => {
    setFault(null)
    // No sentence from the caller: a plain one, never a silent refusal.
    showNotice(caseBlocked !== null && caseBlocked !== '' ? caseBlocked : 'case_names.answer_first')
  }, [caseBlocked, showNotice])
  // The cost notice before a document of more than 50 pages is read, and the run it will send once accepted.
  const [costNotice, setCostNotice] = useState<Omit<CostNoticeProps, 'onGoOn' | 'onCancel'> | null>(null)
  const pendingCost = useRef<{ doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review';
    refDoc?: ReadDocument; focus?: string; goingOn?: GoingOn } | null>(null)
  // An estimate in flight belongs to the open panel: a close cancels it (its answer is dropped, nothing is sent).
  const costSeq = useRef(0)
  const estimateInFlight = useRef(false)
  // The last run or question, so Try again repeats that one call and no other. It repeats only when pressed.
  const lastAction = useRef<null
    | { kind: 'run'; doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review'; ticked: string | null;
      tickedKey: string | null; refDoc?: ReadDocument; focus?: string }
    | { kind: 'ask'; live: LiveReading; record: ReadingRecord; asked: string;
      docHidden: string[]; checked: string }
  >(null)
  const [maxPages, setMaxPages] = useState<number>(DEFAULT_PAGES_PER_DOCUMENT)
  const [warnAt, setWarnAt] = useState(0)
  const busyRef = useRef(false)
  // The workspace's own stored-register check, read through a ref so a new arrow from a render never restarts anything.
  const registerIsCurrentRef = useRef(o.registerIsCurrent)
  registerIsCurrentRef.current = o.registerIsCurrent
  // The document whose text is still in memory: a follow-up question is asked on it, and nothing else stores it.
  const currentDoc = useRef<LiveReading | null>(null)
  // The last run of this sitting: the document it read, its id, and whether it failed. A retry of the same document
  // keeps the id, so the month is charged one unit for it.
  const lastRun = useRef<LastRun | null>(null)
  // The kept parts of stopped readings, owned by this hook: they die with it, and are dropped when the document,
  // masking, account or purpose changes (the client compares all of them before reusing anything).
  const pendingReadings = useRef(o.pending ?? createReadingPendingStore())
  // The text each follow-up question left the browser as, kept for this sitting beside the result it belongs to.
  const sentAtAsk = useRef<Map<string, string>>(new Map())

  // PLAN3 3c: a stopped reading's Go on appears at the time the stop gave, without the advocate reloading: when that
  // time comes, one re-render is asked for. A stop with no time, or a time too far away, arms nothing.
  const [goOnClock, setGoOnClock] = useState(0)
  const goOnArmed = useRef<string | null>(null)
  useEffect(() => {
    const at = Date.parse(now())
    let next: { key: string; delay: number } | null = null
    for (const record of readings) {
      const stop = record.results[0]?.stopped
      if (stop === undefined || stop.untilMs === null || !Number.isFinite(stop.untilMs)) continue
      const delay = stop.untilMs - at
      if (delay <= 0 || delay > 2_000_000_000) continue
      const key = `${record.id}:${stop.untilMs}`
      if (goOnArmed.current === key) continue
      if (next === null || delay < next.delay) next = { key, delay }
    }
    if (next === null) return
    goOnArmed.current = next.key
    const { key } = next
    const timer = setTimeout(() => {
      if (goOnArmed.current === key) goOnArmed.current = null
      setGoOnClock((count) => count + 1)
    }, next.delay + 50)
    return () => {
      clearTimeout(timer)
      if (goOnArmed.current === key) goOnArmed.current = null
    }
  }, [readings, now, goOnClock])

  // The screen's shared state is told of a run only while this hook lives: an answer that arrives after the draft was
  // left is still saved on it, but never marks the draft opened next.
  const alive = useRef(true)
  const tell = useCallback((patch: Parameters<typeof readingShared.update>[0]): void => {
    if (alive.current) readingShared.update(patch)
  }, [])
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  // A hook that goes away leaves nothing of its own in the shared state for the next screen.
  useEffect(() => () => {
    // An estimate still on its way is dropped, as on a close: its late failure must not send the document.
    costSeq.current += 1
    pendingReadings.current.pending.clear()
    pendingReadings.current.running.clear()
    pendingCost.current = null
    sentAtAsk.current.clear()
    readingShared.reset()
  }, [])

  // Closing the panel clears an unanswered cost question, so it can never be answered for a later document, and
  // cancels one still being asked for: its late answer neither opens a dialog nor sends the reading.
  useEffect(() => {
    if (!open) {
      costSeq.current += 1
      if (estimateInFlight.current) {
        estimateInFlight.current = false
        busyRef.current = false
        setBusy(false)
      }
      pendingCost.current = null
      setCostNotice(null)
    }
  }, [open])

  // The sent text of every follow-up already on the draft: remembered exactly when asked in this sitting, and rebuilt
  // with the register and the words hidden for the document for a reading opened from the draft.
  useEffect(() => {
    const sent: Record<string, string> = {}
    for (const record of readings) {
      record.results.forEach((result, index) => {
        if (result.task !== 'followup' || result.question === null) return
        let text = result.question
        try {
          text = maskQuestion(result.question, questionMap(maskMap, record.docHidden)).text
        } catch {
          // A masker that cannot read a stored question leaves it as typed, never drops the line.
        }
        sent[`${record.id}:${index}`] = text
      })
    }
    for (const [key, text] of sentAtAsk.current) sent[key] = text
    readingShared.update({ sentQuestions: sent })
  }, [readings, maskMap])

  const transportFor = useCallback((map: MaskMap): ReadingTransport => {
    const root = relayBaseUrl.replace(/\/+$/, '')
    const url = `${root}${API_PREFIX}${READING_PATH.slice(API_PREFIX.length)}`
    // The names the text was masked with, taken from the map at masking time and never from what is on screen later.
    const names = new Set(map.entries.map((entry) => compareForm(entry.original)))
    return {
      post: async (body: ReadingRequest) => {
        // The same last check as the other senders, just before every post: the words typed here are written and the
        // stored register is read. A name the text was not masked with stops the post before anything leaves.
        const current = registerIsCurrentRef.current
        if (current !== undefined) {
          let ok: boolean
          try {
            ok = await current(names)
          } catch {
            // A check that could not run is not a moved register: the post fails as a try that may be repeated, and
            // the run keeps its docId and failed state. Only a real false means the names changed.
            return { ok: false, status: 0, code: 'register_check_failed', message: 'Could not check the names in this draft.' }
          }
          if (!ok) {
            return { ok: false, status: 0, code: 'unmasked_name', message: 'The names in this draft changed.' }
          }
        }
        let token: string | null
        try {
          token = getIdToken()
        } catch {
          return { ok: false, status: 0, code: 'unauthenticated', message: 'Could not read the sign-in token' }
        }
        // Without a token the relay would refuse anyway, so nothing is sent.
        if (token === null || token === '') {
          return { ok: false, status: 401, code: 'unauthenticated', message: 'Sign in again.' }
        }
        // One request at a time, with an abort of its own: "Stop waiting" gives up this one and no other. Its answer,
        // whenever it comes, is never looked at.
        const own = new AbortController()
        const send = async (): ReturnType<ReadingTransport['post']> => {
          let response: Response
          try {
            response = await fetchImpl(url, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify(body),
              signal: own.signal,
            })
          } catch {
            // The thrown error may quote the request, so it is not passed on.
            return { ok: false, status: 0, code: 'network', message: 'Could not reach the relay' }
          }
          const parsed = await readJson(response)
          if (response.ok) {
            if (!isReadingResponse(parsed)) {
              return { ok: false, status: response.status, code: 'invalid_output', message: 'The relay sent a reply the client could not read' }
            }
            return { ok: true, body: parsed }
          }
          const failure = asErrorBody(parsed)
          if (failure === null) {
            // The parsed body rides beside the failure so a limit_reached answer can be read in full.
            return Object.assign({ ok: false as const, status: response.status, code: 'internal',
              message: response.statusText || 'The relay refused the request' }, { body: parsed })
          }
          return Object.assign({ ok: false as const, status: response.status, code: failure.error.code,
            message: failure.error.message || 'The relay refused the request' }, { body: parsed })
        }
        const late = new Promise<Awaited<ReturnType<ReadingTransport['post']>>>((resolve) => {
          giveUp.current = () => {
            own.abort()
            resolve({ ok: false, status: 0, code: 'upstream_timeout', message: 'No answer came.' })
          }
        })
        // The clock is read on each tick, as for a section: timers stand still while a laptop sleeps.
        const from = Date.now()
        const clock = setInterval(() => { if (Date.now() - from >= STOP_WAITING_AFTER_MS) setWaitedLong(true) }, 1000)
        try {
          return await Promise.race([send(), late])
        } finally {
          clearInterval(clock)
          giveUp.current = null
          setWaitedLong(false)
        }
      },
    }
  }, [relayBaseUrl, getIdToken, fetchImpl])

  // M1: the sent flag is set exactly when the first post is made, so a throw before that point (masking, planning,
  // a missing id) keeps the plain error and is never told the app cannot tell whether the call counted.
  const transportWithSent = useCallback((map: MaskMap, sent: { sent: boolean }): ReadingTransport => {
    const inner = transportFor(map)
    return { post: (body) => { sent.sent = true; return inner.post(body) } }
  }, [transportFor])

  // The limits and the month's count, read when the panel opens and after every call: pagesPerDocument for the file,
  // followUpWarnRemaining for the warning and the month's used summaries and reviews for Confirm. A relay that cannot
  // answer leaves the safe defaults and the last known count in place.
  const loadLimits = useCallback((): void => {
    const relay = createRelayClient({ baseUrl: relayBaseUrl, getIdToken, fetchImpl })
    void relay.me().then((result) => {
      if (!result.ok) return
      const data = result.data as Partial<typeof result.data> | null
      const limits = data !== null && typeof data === 'object' ? data.limits : undefined
      if (limits !== undefined && limits !== null) {
        const { pagesPerDocument, followUpWarnRemaining } = limits
        if (Number.isFinite(pagesPerDocument) && pagesPerDocument > 0) setMaxPages(pagesPerDocument)
        if (Number.isFinite(followUpWarnRemaining) && followUpWarnRemaining >= 0) setWarnAt(followUpWarnRemaining)
      }
      const usage = data !== null && typeof data === 'object' ? data.usage : undefined
      const summary = usage !== undefined && usage !== null ? usage.summaryReview : undefined
      if (summary !== undefined && summary !== null && Number.isFinite(summary.used) && Number.isFinite(summary.limit)) {
        readingShared.update({
          month: typeof data?.month === 'string' ? data.month : null,
          summaryReview: { used: summary.used, limit: summary.limit,
            remaining: Number.isFinite(summary.remaining) ? summary.remaining : Math.max(0, summary.limit - summary.used) },
        })
      }
    }).catch(() => {
      // A meter that cannot be read is no reason to refuse to read a file: the defaults stand.
    })
  }, [relayBaseUrl, getIdToken, fetchImpl])

  const onToggle = useCallback((): void => {
    setOpen((wasOpen) => {
      if (!wasOpen) loadLimits()
      return !wasOpen
    })
  }, [loadLimits])

  const readFile = useCallback(async (file: File): Promise<ReadOutcome> => {
    if (file.size > MAX_DOCUMENT_BYTES) return { ok: false, reason: 'too_large' }
    const bytes = new Uint8Array(await file.arrayBuffer())
    return readDocument({ name: file.name, type: file.type, bytes }, { maxPages, maxBytes: MAX_DOCUMENT_BYTES })
  }, [readDocument, maxPages])

  // M3: the parts and bytes the shared client will really plan, so a Hindi paper is estimated at its byte cost.
  const estimatePlanOf = useCallback((doc: ReadDocument, docHidden: string[], refDoc?: ReadDocument):
    { plannedParts: number; totalBytes: number } | null => {
    try {
      const masked = maskDocument(doc, maskMapRef.current, docHidden)
      const pages = masked.pages.filter((page) => typeof page.text === 'string' && page.text !== '')
      if (pages.length === 0) return null
      // A review's second paper rides on every part and leaves each part that much less room, as the client plans it.
      const reference = refDoc === undefined ? []
        : maskDocument(refDoc, masked.map, docHidden).pages.filter((page) => typeof page.text === 'string')
      const referenceBytes = reference.reduce((sum, page) => sum + utf8Bytes(page.text), 0)
      const plan = planParts(pages, READING_PART_MAX_CHARS - reference.reduce((sum, page) => sum + page.text.length, 0),
        READING_PART_MAX_BYTES - referenceBytes)
      if (!plan.ok) return null
      const totalBytes = pages.reduce((sum, page) => sum + utf8Bytes(page.text), referenceBytes * plan.parts.length)
      if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0) return null
      return { plannedParts: plan.parts.length, totalBytes }
    } catch {
      return null
    }
  }, [])

  // The estimate before a long document is read: any failure, refusal, unknown path, damaged answer or timeout is no
  // reason to stop the reading, so it returns null and the reading goes on without a notice.
  const requestEstimate = useCallback(async (pages: number, purpose: 'summary' | 'review',
    planned: { plannedParts: number; totalBytes: number } | null = null):
    Promise<ReadingEstimateResponse | null> => {
    const root = relayBaseUrl.replace(/\/+$/, '')
    let token: string | null
    try {
      token = getIdToken()
    } catch {
      return null
    }
    if (token === null || token === '') return null
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller.abort()
        resolve(null)
      }, ESTIMATE_TIMEOUT_MS)
    })
    const request: ReadingEstimateRequest & { plannedParts?: number; totalBytes?: number } = {
      pages, purpose,
      ...(planned === null ? {} : { plannedParts: planned.plannedParts, totalBytes: planned.totalBytes }),
    }
    // The timer covers the whole call: the request, reading the answer body and parsing it.
    const call = (async (): Promise<ReadingEstimateResponse | null> => {
      try {
        const response = await fetchImpl(`${root}${READING_PATH}/estimate`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(request),
          signal: controller.signal,
        })
        if (!response.ok) return null
        const parsed = await readJson(response)
        return parseReadingEstimateResponse(parsed)
      } catch {
        return null
      }
    })()
    try {
      return await Promise.race([call, timeout])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [relayBaseUrl, getIdToken, fetchImpl])

  const preview = useCallback((doc: ReadDocument, docHidden: string[], baseMap?: MaskMap,
    extraTexts?: readonly string[], retry?: () => void): { pages: MaskedPage[]; unmaskedHits: string[];
      surnameWords: string[]; maskMap: MaskMap; held?: boolean } => {
    // The second paper is masked from the first paper's extended map when one is given, exactly as the send masks it.
    // The texts of the other parts of the request (second paper, focus) go through the guard with this one, so the
    // map the preview shows is the map the send uses.
    const base = baseMap ?? maskMap
    let guarded: MaskMap | null = base
    if (guardTextsOption !== undefined) {
      const texts = [...docTexts(doc), ...(Array.isArray(extraTexts)
        ? extraTexts.filter((text) => typeof text === 'string' && text !== '') : [])]
      const added = guardTextsOption(texts, retry)
      guarded = added === null ? null : chainMaskMap(base, added)
    }
    // Held for the name questions card: nothing is shown, and the holder never reads this as an empty document.
    if (guarded === null) return { pages: [], unmaskedHits: [], surnameWords: [], maskMap: base, held: true }
    const masked = snapshotDocument(guarded, doc, docHidden)
    // The surnames that still stand alone: listed beside the preview, never hidden by themselves. The map that masks
    // them goes with the preview, so its own number warnings read hidden words too.
    return { pages: masked.pages, unmaskedHits: masked.unmaskedHits, surnameWords: masked.surnameWords,
      maskMap: masked.maskMap }
  }, [maskMap, guardTextsOption])

  /** The snapshot of this document and its warnings, from a map that already went through the guard, masked once for
   *  send and for Try again. With a second paper of a review, one snapshot covers both papers, because the one tick
   *  in the panel covered both. A summary's focus is part of the same snapshot: its masked text, doubtful words,
   *  visible name parts and number warnings. */
  const prepareRun = useCallback((guarded: MaskMap, doc: ReadDocument, docHidden: string[], refDoc?: ReadDocument,
    focus?: string): PreparedRun => {
    const main = documentSnapshotWith(guarded, doc, docHidden)
    const asked = typeof focus === 'string' ? focus.trim() : ''
    if (main === null) return { main: null, ref: null, refDoc, focus: asked, ticked: null }
    let ticked: string | null = main.signature
    if (asked !== '') {
      let fm: ReturnType<typeof maskFocus>
      try {
        fm = maskFocus(asked, main.maskMap)
      } catch {
        return { main, ref: null, refDoc, focus: asked, ticked: null }
      }
      ticked = JSON.stringify([ticked, fm.masked, fm.doubtful, fm.visibleParts, fm.warnings,
        fm.unmaskedHits, fm.tooLong])
    }
    if (refDoc === undefined) return { main, ref: null, refDoc, focus: asked, ticked }
    const ref = documentSnapshotWith(main.maskMap, refDoc, docHidden)
    return { main, ref, refDoc, focus: asked, ticked: ref === null ? null : JSON.stringify([ticked, ref.signature]) }
  }, [])

  /**
   * The question and the selected pages as they would leave now. The pages are still the approved ones while the
   * current register masks them to the very same text and warnings; otherwise they are shown afresh and need a new
   * tick.
   */
  const snapshotFor = useCallback((live: LiveReading, asked: string, docHidden: string[],
    retry?: () => void): AskSnapshot | null => {
    // The guard refused the texts of this question: nothing may be sent, whatever the screen shows.
    const map = mapFor(live.doc, [asked], undefined, undefined, retry)
    if (map === null) return null
    const qs = questionStateFor(map, asked, docHidden)
    const current = documentSnapshotWith(map, live.doc, docHidden)
    const stillApproved = live.approved !== null && current !== null && current.signature === live.approved
    const pages: MaskedPage[] | null = stillApproved ? null : (current === null ? [] : current.pages)
    const choice: AskChoice = {
      masked: qs.masked.text, doubtful: qs.masked.doubtful,
      ...(qs.visibleParts.length > 0 ? { visibleParts: qs.visibleParts } : {}),
      ...(qs.warnings.length > 0 ? { warnings: qs.warnings } : {}),
      ...(pages !== null ? { pages } : {}),
    }
    const pagesSig = stillApproved ? 'approved' : (current === null ? 'unavailable' : current.signature)
    return { qs, pages, signature: JSON.stringify([qs.signature, pagesSig]),
      approved: current === null ? null : current.signature, choice }
  }, [mapFor])

  /** A signed-out press refuses before any masking: the same outcome runReading would give for want of a token, with
   *  the kept parts untouched. The notice, fault, failed flag and retry document are what today's refusal leaves. */
  const refuseSignedOutRun = useCallback((args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review';
    refDoc?: ReadDocument; focus?: string }, reference: ReadDocument | undefined,
    focus: string | undefined): void => {
    showNotice(null)
    setFault(null)
    readingShared.update({ failed: false })
    // A ticked snapshot already held for the very same request still stands while the pages and map are unchanged;
    // a changed page means the old tick no longer stands, and Try again asks for a fresh one. Nothing is masked here.
    const prior = lastAction.current
    const inputMap = mapFor(args.doc, focus === undefined ? [] : [focus], undefined, reference) ?? maskMapRef.current
    const sameInput = prior !== null && prior.kind === 'run' && prior.doc === args.doc && prior.task === args.task
      && sameHidden(prior.docHidden, args.docHidden) && (prior.refDoc ?? undefined) === (reference ?? undefined)
      && prior.focus === focus && prior.tickedKey !== null
      && prior.tickedKey === maskInputKey(args.doc, inputMap, args.docHidden)
    const ticked = sameInput ? prior.ticked : null
    lastAction.current = { kind: 'run', doc: args.doc, docHidden: [...args.docHidden], task: args.task, ticked,
      tickedKey: sameInput ? prior.tickedKey : null,
      ...(reference === undefined ? {} : { refDoc: reference }),
      ...(focus === undefined ? {} : { focus }) }
    askFlow.clear()
    const last = lastRun.current
    const goingOn = goesOnWith(last, args)
    const docId = goingOn ? last.id : newUuid()
    lastRun.current = { doc: args.doc, task: args.task, id: docId, failed: true, stopped: goingOn && last.stopped,
      map: goingOn ? last.map : null, hidden: goingOn ? last.hidden : [...args.docHidden],
      ...(args.refDoc === undefined ? {} : { refDoc: args.refDoc }),
      ...(args.focus === undefined ? {} : { focus: args.focus }) }
    readingShared.update({ failed: true, retryDoc: args.doc })
    setFault(relayFault('reading', 'unauthenticated'))
    onRelayCall?.()
    loadLimits()
  }, [loadLimits, mapFor, newUuid, onRelayCall, showNotice])

  const sendRun = useCallback((args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review';
    refDoc?: ReadDocument; focus?: string }, preparedRun?: PreparedRun | null, baseMap?: MaskMap,
    again?: () => void): void => {
    // Decision 10: the second paper goes with a review and nothing else; summary and follow-up never see it.
    const reference = args.task === 'review' ? args.refDoc : undefined
    // The optional focus goes with a summary and nothing else; blank means none, so the request is today's.
    const focus = args.task === 'summary' && typeof args.focus === 'string' && args.focus.trim() !== ''
      ? args.focus.trim() : undefined
    if (caseBlocked !== null) { showBlocked(); return }
    // Signed out: refuse at once, before any masking, and leave the kept parts as they are.
    let token: string | null
    try {
      token = getIdToken()
    } catch {
      token = null
    }
    if (token === null || token === '') {
      refuseSignedOutRun(args, reference, focus)
      return
    }
    // Both papers, the focus and nothing else: every text that leaves goes through the guard before the map is used.
    const map = mapFor(args.doc, focus === undefined ? [] : [focus], baseMap, reference,
      again ?? (() => { sendRun(args); }))
    if (map === null) { showBlocked(); return }
    busyRef.current = true
    setBusy(true)
    showNotice(null)
    setFault(null)
    readingShared.update({ failed: false })
    // One mask of the document per press: reuse the snapshot made for approval (or the one Try again just checked)
    // only while the pages, map, hidden words, focus and second paper are still the same; a change masks afresh.
    let prepared = preparedRun ?? null
    if (prepared !== null && !runMatchesPrepared(prepared, args.doc, args.docHidden, reference, focus, map)) {
      prepared = null
    }
    if (prepared === null) prepared = prepareRun(map, args.doc, args.docHidden, reference, focus)
    // The first paper's own pages and warnings are what a later follow-up compares its page approval with; the focus
    // is part of the ticked run snapshot only, so Try again compares like with like. The ticked snapshot covers both
    // papers of a review when there is a second one.
    const approved = prepared.main?.signature ?? null
    const ticked = prepared.ticked
    lastAction.current = { kind: 'run', doc: args.doc, docHidden: [...args.docHidden], task: args.task, ticked,
      tickedKey: prepared.main?.key ?? null,
      ...(reference === undefined ? {} : { refDoc: reference }),
      ...(focus === undefined ? {} : { focus }) }
    askFlow.clear()
    // One document is one docId, and one unit of the month, whatever the number of parts. A run that failed is
    // started again on the same document, in the same sitting, with the same id: the retry of a document costs no
    // second unit, and the panel still holds the one document it read.
    const last = lastRun.current
    const goingOn = goesOnWith(last, args)
    const docId = goingOn ? last.id : newUuid()
    const docHidden = [...args.docHidden]
    // Signed in: a different document clears every kept entry before this reading starts.
    if (last === null || last.doc !== args.doc) {
      pendingReadings.current.pending.clear()
    }
    // A stopped reading stays stopped until it is read in full, also when a try to go on fails in between.
    lastRun.current = { doc: args.doc, task: args.task, id: docId, failed: false, stopped: goingOn && last.stopped,
      map, hidden: docHidden,
      ...(args.refDoc === undefined ? {} : { refDoc: args.refDoc }),
      ...(args.focus === undefined ? {} : { focus: args.focus }) }
    const sentFlag = { sent: false }
    // The pages already masked for this press, with their content keys: runReading reuses them only while the same
    // pages, map and hidden words are in hand, so what is sent is always the document as it is now.
    const masksFor: PreparedMasks | undefined = prepared.main === null ? undefined : {
      main: { key: prepared.main.key,
        masked: { pages: prepared.main.pages, map: prepared.main.maskMap, unmaskedHits: prepared.main.unmaskedHits } },
      ...(reference !== undefined && prepared.ref !== null
        ? { reference: { key: prepared.ref.key,
          masked: { pages: prepared.ref.pages, map: prepared.ref.maskMap, unmaskedHits: prepared.ref.unmaskedHits } } }
        : {}),
    }
    void runReading({
      task: args.task, docId, doc: args.doc, map, docHidden, newRequestId: newUuid,
      ...(reference === undefined ? {} : { refDoc: reference }),
      ...(focus === undefined ? {} : { focus }),
      ...(language === undefined ? {} : { language }),
    }, {
      transport: transportWithSent(map, sentFlag),
      // The advocate approved exactly these pages in the panel before onRun was called, both papers under the one
      // tick; nothing else is asked. Approve receives both page sets when there is a second paper.
      approve: async (): Promise<boolean> => true,
      pending: pendingReadings.current,
      account: accountOf(token),
      ...(masksFor === undefined ? {} : { masks: masksFor }),
    }).then((outcome) => {
      if (!outcome.ok) {
        if (registerMovedNow(outcome)) {
          // Nothing was sent: the stored register holds a name the pages were not masked with. The fresh preview is
          // opened and a new tick is needed, in the words the workspace already uses for a moved register.
          setFault(null)
          showNotice(RUN_REGISTER_MOVED)
          setOpen(true)
          // An earlier part may already be counted: the next Confirm of this document keeps its one id, also on
          // the month's last unit.
          if (lastRun.current !== null) lastRun.current = { ...lastRun.current, failed: true }
          tell({ retryDoc: args.doc, repreview: readingShared.get().repreview + 1 })
          return
        }
        if (lastRun.current !== null) lastRun.current = { ...lastRun.current, failed: true }
        tell({ failed: true, retryDoc: lastRun.current?.doc ?? args.doc })
        const fault = faultFor(outcome)
        const stop = stopOfOutcome(outcome)
        setFault(fault)
        if (stop !== null) {
          const notice = stopNotice(stop)
          showNotice(notice.key, notice.params)
        } else if (fault === null) {
          const notice = noticeFor(outcome)
          showNotice(notice.key, notice.params)
        } else {
          showNotice(null)
        }
        if (outcome.stage === 'refused') onRelayCall?.()
        return
      }
      tell({ failed: false, retryDoc: null })
      if (lastRun.current !== null) {
        lastRun.current = { ...lastRun.current, failed: false, stopped: outcome.result.stopped !== undefined }
      }
      // The second paper stays in memory beside the first for this sitting only; the record never holds it.
      currentDoc.current = { id: docId, doc: args.doc, docHidden, approved,
        ...(reference === undefined ? {} : { refDoc: reference }) }
      // One record: no second paper, no reference text. Only the result may name a reference place and quote.
      const record: ReadingRecord = {
        id: docId, name: args.doc.name, createdAt: now(), docHidden,
        results: [outcome.result], followUps: outcome.followUps,
      }
      onReadings((current) => current.some((entry) => entry.id === record.id)
        // Going on replaces the stopped result alone: the questions already asked of it, and their count, stay.
        ? current.map((entry) => (entry.id !== record.id ? entry : { ...record,
          results: [outcome.result, ...entry.results.slice(1)],
          followUps: entry.followUps.used > record.followUps.used ? entry.followUps : record.followUps }))
        : [...current, record])
      setOpen(false)
      onRelayCall?.()
    }).catch(() => {
      tell({ failed: true, retryDoc: args.doc })
      if (sentFlag.sent) {
        setFault(relayFault('reading', 'internal'))
        showNotice(null)
      } else {
        setFault(null)
        showNotice(RUN_FAILED)
      }
    }).finally(() => {
      busyRef.current = false
      setBusy(false)
      // The month's count moved or a refusal came back: read it again, as the app refreshes /v1/me after a call.
      loadLimits()
    })
  }, [getIdToken, language, loadLimits, newUuid, now, onReadings, transportWithSent, onRelayCall, prepareRun,
    refuseSignedOutRun, showNotice, stopNotice, caseBlocked, mapFor, showBlocked, tell])

  // Sends a run. One that goes on with a stopped reading (`goingOn`) may have waited for its estimate, the cost
  // question or a question about names, so what it hides is worked out here, at the moment it is sent, and never when Go on was pressed.
  const sendNow = useCallback((args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review';
    refDoc?: ReadDocument; focus?: string }, prepared?: PreparedRun | null, goingOn?: GoingOn): void => {
    if (goingOn === undefined) { sendRun(args, prepared); return }
    // A name changed or taken out of the register since the tick was hidden in what the advocate approved, so it stays
    // hidden in the parts still to be sent. Names added since are hidden too. More is hidden than approved, never less.
    const approved = goingOn.map
    const current = new Set(maskMapRef.current.entries.map((entry) => entry.original))
    const baseMap = approved !== null && approved.entries.some((entry) => !current.has(entry.original))
      ? chainMaskMap(approved, maskMapRef.current) : undefined
    sendRun({ ...args, docHidden: keptHidden(goingOn.id, args.docHidden) }, null, baseMap,
      () => {
        // An answer that comes late or twice goes on with nothing: that reading is finished, replaced or gone.
        const last = lastRun.current
        if (!alive.current || busyRef.current || last === null || last.id !== goingOn.id || !last.stopped) return
        if (!readingsRef.current.some((entry) => entry.id === goingOn.id)) return
        sendNowRef.current(args, null, goingOn)
      })
  }, [sendRun, keptHidden])
  const sendNowRef = useRef(sendNow)
  sendNowRef.current = sendNow

  const onCostGoOn = useCallback((): void => {
    const pending = pendingCost.current
    if (pending === null || busyRef.current) return
    pendingCost.current = null
    setCostNotice(null)
    sendNow(pending, null, pending.goingOn)
  }, [sendNow])

  const onCostCancel = useCallback((): void => {
    pendingCost.current = null
    setCostNotice(null)
  }, [])

  const onRun = useCallback((args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review';
    refDoc?: ReadDocument; focus?: string }, prepared?: PreparedRun | null, goingOn?: GoingOn): void => {
    if (caseBlocked !== null) { showBlocked(); return }
    if (busyRef.current) return
    // A new request replaces any unanswered cost question: the old notice can never be answered for this document.
    pendingCost.current = null
    setCostNotice(null)
    // A document that was already counted may be tried again after a fault or a limit stop, also on the last unit.
    const again = goesOnWith(lastRun.current, args)
    if (!again && monthUsedUp(readingShared.get())) {
      setFault(null)
      showNotice(RUN_MONTH_USED_UP)
      return
    }
    // Signed out: refuse before the estimate and any masking; the kept parts stay for Retry after sign-in.
    if (currentToken() === null) {
      const reference = args.task === 'review' ? args.refDoc : undefined
      const focus = args.task === 'summary' && typeof args.focus === 'string' && args.focus.trim() !== ''
        ? args.focus.trim() : undefined
      refuseSignedOutRun(args, reference, focus)
      return
    }
    // Going on with a stopped reading was agreed to when it began, and only what is missing is sent: no second question.
    // Words hidden since then make every part go again, so the cost of a long document is shown first.
    const agreed = again && lastRun.current?.stopped === true && sameHidden(lastRun.current.hidden, args.docHidden)
    // Every page the document holds counts, also one that could not be read.
    const pages = documentPages(args.doc)
    if (agreed || !needsCostNotice(pages)) {
      sendNow(args, prepared, goingOn)
      return
    }
    const seq = costSeq.current
    busyRef.current = true
    setBusy(true)
    estimateInFlight.current = true
    void requestEstimate(pages, args.task, estimatePlanOf(args.doc, args.docHidden,
      args.task === 'review' ? args.refDoc : undefined)).then((estimate) => {
      // The panel was closed while the estimate was on its way: nothing is shown for it and nothing is sent.
      if (costSeq.current !== seq) return
      estimateInFlight.current = false
      if (estimate === null) {
        busyRef.current = false
        setBusy(false)
        sendNow(args, prepared, goingOn)
        return
      }
      busyRef.current = false
      setBusy(false)
      pendingCost.current = { doc: args.doc, docHidden: [...args.docHidden], task: args.task,
        ...(args.refDoc === undefined ? {} : { refDoc: args.refDoc }),
        ...(args.focus === undefined ? {} : { focus: args.focus }),
        ...(goingOn === undefined ? {} : { goingOn }) }
      setCostNotice({ pages, estimateMicroUsd: estimate.aboutMicroUsd, leftMicroUsd: estimate.leftMicroUsd,
        fileName: args.doc.name })
    }).catch(() => {
      if (costSeq.current !== seq) return
      estimateInFlight.current = false
      busyRef.current = false
      setBusy(false)
      sendNow(args, prepared, goingOn)
    })
  }, [requestEstimate, estimatePlanOf, sendNow, showNotice, currentToken, refuseSignedOutRun, caseBlocked, showBlocked])

  // One question, sent with the pages it shares most words with. The question is masked word by word first, so a
  // surname or a first name alone is hidden as the party's token. A word that two parties share, or an ordinary word
  // of a name, is the advocate's choice: nothing is sent, the question is shown as it would go out, and the same
  // question is sent once they choose. Whatever text left the browser is the text the screen shows.
  // False when nothing was started, so the question stays in its box.
  const askNow = useCallback((live: LiveReading, record: ReadingRecord, asked: string,
    docHidden: string[]): boolean => {
    if (caseBlocked !== null) { showBlocked(); return false }
    const map = mapFor(live.doc, [asked], undefined, undefined,
      () => { askNow(live, record, asked, docHidden); })
    if (map === null) { showBlocked(); return false }
    const snap = snapshotFor(live, asked, docHidden,
      () => { askNow(live, record, asked, docHidden); })
    if (snap === null) { showBlocked(); return false }
    const checked = snap.signature
    // The pages just approved at this send or tick stay approved for the next unchanged question.
    const approvedNow = snap.approved ?? live.approved
    busyRef.current = true
    setBusy(true)
    const asking = { recordId: record.id, question: asked }
    askFlow.asking(asking)
    showNotice(null)
    setFault(null)
    readingShared.update({ failed: false })
    lastAction.current = { kind: 'ask', live, record, asked, docHidden: [...docHidden], checked }
    const posted = { sent: false }
    void runReading({
      task: 'followup', docId: record.id, doc: live.doc, map, docHidden, question: asked,
      newRequestId: newUuid, ...(language === undefined ? {} : { language }),
    }, {
      transport: transportWithSent(map, posted),
      approve: async (): Promise<boolean> => true,
    }).then((outcome) => {
      if (!outcome.ok) {
        if (registerMovedNow(outcome)) {
          // Nothing was sent: the fresh question preview opens and waits for a new tick, in the workspace's own words.
          setFault(null)
          showNotice(RUN_REGISTER_MOVED)
          const latestRecord = readingsRef.current.find((entry) => entry.id === record.id)
          const latestLive = currentDoc.current !== null && currentDoc.current.id === record.id
            ? currentDoc.current : live
          const latestHidden = [...(latestRecord?.docHidden ?? docHidden)]
          openPreviewRef.current(record.id, latestLive, asked, latestHidden, true)
          return
        }
        tell({ failed: true })
        const fault = faultFor(outcome)
        const stop = stopOfOutcome(outcome)
        setFault(fault)
        if (stop !== null) {
          const notice = stopNotice(stop)
          showNotice(notice.key, notice.params)
        } else if (fault === null) {
          const notice = noticeFor(outcome)
          showNotice(notice.key, notice.params)
        } else {
          showNotice(null)
        }
        if (outcome.stage === 'refused') onRelayCall?.()
        return
      }
      tell({ failed: false })
      // The question as it was in the request: shown only when it is not what the advocate typed.
      const sent = maskQuestion(asked, questionMap(map, docHidden)).text
      const latest = readingsRef.current.find((entry) => entry.id === record.id) ?? record
      sentAtAsk.current.set(`${record.id}:${latest.results.length}`, sent)
      askFlow.sent(record.id, sent === asked ? null : sent)
      const latestLive = currentDoc.current !== null && currentDoc.current.id === record.id ? currentDoc.current : live
      currentDoc.current = { ...latestLive, docHidden: [...docHidden], approved: approvedNow }
      onReadings((current) => current.map((entry) => entry.id !== record.id ? entry : {
        ...entry,
        docHidden: [...docHidden],
        results: [...entry.results, outcome.result],
        followUps: outcome.followUps,
      }))
      onRelayCall?.()
    }).catch(() => {
      tell({ failed: true })
      if (posted.sent) {
        setFault(relayFault('reading', 'internal'))
        showNotice(null)
      } else {
        setFault(null)
        showNotice(RUN_FAILED)
      }
    }).finally(() => {
      busyRef.current = false
      // Only this call's own mark: a call of a draft closed meanwhile never clears the one on its way now.
      if (askFlow.get().asking === asking) askFlow.asking(null)
      setBusy(false)
      loadLimits()
    })
    return true
  }, [snapshotFor, language, loadLimits, newUuid, onReadings, transportWithSent, onRelayCall, showNotice, stopNotice,
    caseBlocked, mapFor, showBlocked, tell])

  const openPreviewRef = useRef<(recordId: string, live: LiveReading, asked: string, docHidden: string[],
    forceTick: boolean) => void>(() => undefined)

  // A question waits for the advocate's tick or choice. On Send or Hide the register is read again: when the preview
  // changed since it was shown, nothing is sent, the fresh preview replaces it and its tick starts again.
  const openAskPreview = useCallback((recordId: string, live: LiveReading, asked: string, docHidden: string[],
    forceTick: boolean, taken?: AskSnapshot): void => {
    const redo = (): void => { openAskPreview(recordId, live, asked, docHidden, forceTick) }
    const snap = taken ?? snapshotFor(live, asked, docHidden, redo)
    if (snap === null) { showBlocked(); return }
    const choice: AskChoice = forceTick ? { ...snap.choice, forceTick: true } : snap.choice
    askFlow.wait(recordId, choice, (decision: AskDecision) => {
      if (decision === 'cancel') return
      const latestRecord = readingsRef.current.find((entry) => entry.id === recordId)
      const latestLive = currentDoc.current !== null && currentDoc.current.id === recordId
        ? currentDoc.current : live
      const latestHidden = [...(latestRecord?.docHidden ?? docHidden)]
      const nowSnap = snapshotFor(latestLive, asked, latestHidden,
        () => { openPreviewRef.current(recordId, latestLive, asked, latestHidden, true) })
      if (nowSnap === null) {
        showBlocked()
        return
      }
      if (nowSnap.signature !== snap.signature) {
        openPreviewRef.current(recordId, latestLive, asked, latestHidden, true)
        return
      }
      if (latestRecord === undefined) return
      if (decision === 'hide') {
        const hiding = [...latestHidden]
        for (const word of nowSnap.qs.masked.doubtful) if (!hiding.includes(word)) hiding.push(word)
        // The words the advocate hid stay hidden for this document, whether or not the next call answers.
        onReadings((current) => current.map((entry) => entry.id !== recordId ? entry : { ...entry, docHidden: hiding }))
        askFlow.sent(recordId, null)
        askNow(latestLive, latestRecord, asked, hiding)
        return
      }
      askFlow.sent(recordId, null)
      askNow(latestLive, latestRecord, asked, latestHidden)
    })
  }, [snapshotFor, onReadings, askNow, showBlocked])
  openPreviewRef.current = openAskPreview

  const onAsk = useCallback((question: string, recordId: string): boolean => {
    if (caseBlocked !== null) { showBlocked(); return false }
    if (busyRef.current) return false
    const asked = question.trim()
    if (asked === '') return false
    // The reading the question was typed under. Its document text is only in memory while the draft is open here.
    const record = readingsRef.current.find((entry) => entry.id === recordId && entry.results.length > 0)
    const live = currentDoc.current
    if (record === undefined || live === null || live.id !== record.id) {
      showNotice(RUN_NO_DOCUMENT)
      return false
    }
    const docHidden = [...record.docHidden]
    const snap = snapshotFor(live, asked, docHidden, () => { void onAsk(question, recordId) })
    if (snap === null) {
      showBlocked()
      return false
    }
    if (snap.qs.masked.doubtful.length > 0 || snap.qs.visibleParts.length > 0 || snap.qs.warnings.length > 0
      || snap.pages !== null) {
      // Nothing is sent yet. The question waits for the advocate: hide the doubtful words for this document, or tick
      // that the visible name part, number or changed pages were checked, or send it as it is.
      openAskPreview(record.id, live, asked, docHidden, false, snap)
      return true
    }
    askFlow.sent(record.id, null)
    return askNow(live, record, asked, docHidden)
  }, [snapshotFor, openAskPreview, askNow, showNotice, caseBlocked, showBlocked])

  const onCopy = useCallback((text: string): void => {
    // A browser that refuses the clipboard changes nothing on the screen.
    void navigator.clipboard?.writeText(text).catch(() => undefined)
  }, [])

  // Try again: that one run or question is sent once more, and only because the advocate pressed. A retry of a
  // document keeps its id, so the month is still charged one unit for it. The text that would leave now must be the
  // very text that was previewed and ticked; when it is not, nothing is sent and the fresh preview is shown.
  const retryNotice = useCallback((): void => {
    if (caseBlocked !== null) { showBlocked(); return }
    const last = lastAction.current
    setFault(null)
    showNotice(null)
    if (last === null) return
    if (last.kind === 'run') {
      // The panel's current papers, task and hidden words govern the retry. A hook used without a panel keeps the
      // confirmed request itself. A selection that changed since Confirm (a paper removed, the task changed, a word
      // hidden in the preview) never sends: the fresh preview is shown and the advocate ticks it once more. A
      // summary's focus is part of the ticked snapshot, so it is compared and sent with the rest.
      const selection = readingPanelSelection.current()
      const doc = selection === null ? last.doc : selection.doc
      const docHidden = selection === null ? [...last.docHidden] : [...selection.docHidden]
      const task = selection === null ? last.task : selection.task
      const refDoc = task !== 'review' ? undefined
        : selection === null ? last.refDoc : selection.refDoc ?? undefined
      // A selected second paper that is still being read or failed to read blocks the retry: the one-paper request
      // must not go out while the panel shows the second-paper block. Remove it or confirm a fresh two-paper preview.
      if (selection !== null && task === 'review' && (selection.refPending || selection.refFailed)) {
        setOpen(true)
        readingShared.update({ repreview: readingShared.get().repreview + 1 })
        return
      }
      // With a panel, the focus on screen now is the one that may go; it equals the ticked one only when unchanged.
      const panelFocus = selection === null ? undefined : selection.focus.trim()
      const focus = task !== 'summary' ? undefined
        : panelFocus === undefined ? last.focus : panelFocus === '' ? undefined : panelFocus
      const unchanged = selection === null || (selection.doc === last.doc && selection.task === last.task
        && (task !== 'summary' || (panelFocus ?? '') === (last.focus ?? ''))
        && (last.task !== 'review' || (selection.refDoc ?? null) === (last.refDoc ?? null))
        && sameHidden(selection.docHidden, last.docHidden))
      const runArgs = doc === null ? null : { doc, docHidden, task, ...(refDoc === undefined ? {} : { refDoc }),
        ...(focus === undefined ? {} : { focus }) }
      // Every text of the request goes through the guard before the map is used: the same map a send would use.
      const guarded = unchanged && doc !== null
        ? mapFor(doc, focus === undefined ? [] : [focus], undefined, refDoc, () => { retryNotice() }) : null
      // The guard refused the texts of this run: nothing is sent and the blocked sentence is shown.
      if (unchanged && doc !== null && guarded === null) {
        showBlocked()
        return
      }
      // Signed out: refuse at once, before any masking, with the same outcome as Run; the kept parts stay. A page or
      // register changed since the tick means the old tick no longer stands, so the fresh preview is shown instead.
      if (currentToken() === null) {
        const inputSame = unchanged && runArgs !== null && doc !== null && last.ticked !== null
          && last.tickedKey !== null && guarded !== null
          && last.tickedKey === maskInputKey(doc, guarded, docHidden)
        if (inputSame && runArgs !== null) {
          onRun(runArgs)
          return
        }
        setOpen(true)
        readingShared.update({ repreview: readingShared.get().repreview + 1 })
        return
      }
      const now = unchanged && doc !== null && guarded !== null
        ? prepareRun(guarded, doc, docHidden, refDoc, focus) : null
      if (unchanged && runArgs !== null && now !== null && now.ticked !== null && now.ticked === last.ticked) {
        onRun(runArgs, now)
        return
      }
      setOpen(true)
      readingShared.update({ repreview: readingShared.get().repreview + 1 })
      return
    }
    const record = readingsRef.current.find((entry) => entry.id === last.record.id) ?? last.record
    const live = currentDoc.current !== null && currentDoc.current.id === record.id ? currentDoc.current : last.live
    const docHidden = [...record.docHidden]
    const now = snapshotFor(live, last.asked, docHidden, () => { retryNotice() })
    if (now === null) {
      showBlocked()
      return
    }
    if (now.signature === last.checked) {
      askNow(live, record, last.asked, docHidden)
      return
    }
    openAskPreview(record.id, live, last.asked, docHidden, true)
  }, [onRun, askNow, openAskPreview, prepareRun, currentToken, snapshotFor, showNotice, caseBlocked, mapFor,
    showBlocked])

  // PLAN3 3c: Go on is offered only while the hook still holds the stopped run itself: the kept parts in this hook,
  // the same document still in memory under the same docId, and the stopped result on this draft. A reload, or
  // another document read since, drops one of these, so there is nothing to go on with and the document is chosen
  // again. The time the stop gave must have come; a stop with no time (the administrator renews) offers it while the
  // hook holds the run, worded so it is clear it works once the administrator has renewed it.
  const canGoOn = useCallback((recordId: string): boolean => {
    const last = lastRun.current
    const live = currentDoc.current
    const record = readingsRef.current.find((entry) => entry.id === recordId)
    if (last === null || live === null || record === undefined) return false
    if (last.id !== recordId || !last.stopped || live.id !== recordId || live.doc !== last.doc) return false
    if (!hasPendingForDoc(pendingReadings.current, recordId)) return false
    const stop = record.results[0]?.stopped
    if (stop === undefined) return false
    if (stop.untilMs === null) return true
    const at = Date.parse(now())
    return Number.isFinite(at) && at >= stop.untilMs
  }, [now])

  const goOn = useCallback((recordId: string): void => {
    if (busyRef.current) return
    if (!canGoOn(recordId)) return
    const last = lastRun.current
    const live = currentDoc.current
    if (last === null || live === null || last.id !== recordId || live.id !== recordId) return
    // The very same run: the document object and task, second paper and focus of the stopped run, so sendRun keeps
    // its docId and the client sends only the missing parts. Nothing here is rebuilt from the screen.
    onRun({ doc: live.doc, docHidden: keptHidden(recordId, live.docHidden), task: last.task,
      ...(last.refDoc === undefined ? {} : { refDoc: last.refDoc }),
      ...(last.focus === undefined ? {} : { focus: last.focus }) }, null, { id: recordId, map: last.map })
  }, [canGoOn, onRun, keptHidden])

  const onDownload = useCallback((record: ReadingRecord, result: ReadingResult): void => {
    void buildReadingDocx(record.name, result, uiLang).then((blob) => {
      const url = browserDownload.createUrl(blob)
      try {
        browserDownload.click(url, noteFileName(record.name))
      } finally {
        browserDownload.revokeUrl(url)
      }
    }).catch(() => {
      showNotice(RUN_FAILED)
    })
  }, [uiLang, showNotice])

  return {
    open, onToggle, busy, stopWaiting: busy && waitedLong ? stopWaiting : null, noticeKey, noticeParams, fault,
    costNotice: costNotice === null ? null : { ...costNotice, onGoOn: onCostGoOn, onCancel: onCostCancel },
    retryNotice, canGoOn, goOn, maxPages, warnAt,
    readFile, preview, onHeld: showBlocked, onRun, onAsk, onCopy, onDownload,
  }
}
