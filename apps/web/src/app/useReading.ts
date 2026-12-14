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
import type { MaskMap } from '@arzi/core/masking'
import { previewMask, visibleNameParts } from '@arzi/core/masking'
import { maskDocument, maskQuestion, questionMap, surnameWords } from '@arzi/core/reading/docMask'
import { DEFAULT_PAGES_PER_DOCUMENT, MAX_DOCUMENT_BYTES } from '@arzi/core/reading/contract'
import { DOCUMENT_USED_UP } from '@arzi/core/reading/docUsedUp'
import type { MaskedPage, ReadDocument, ReadOutcome, ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import { API_PREFIX, ERROR_STATUS } from '@arzi/core/api'
import type { ErrorBody, ErrorCode } from '@arzi/core/api'
import type { UsageCounter } from '@arzi/core/types'
import { READING_PATH } from '@arzi/core/apiReading'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { IsoDateTime } from '@arzi/core/types'
import type { ReadingTransport, RunReadingOutcome } from '../contractReading'
import { runReading } from '../reading/readingClient'
import { buildReadingDocx } from '../reading/readingDocx'
import { readDocumentFile } from '../reading/pdfRead'
import type { ReadDocumentFile } from '../contractReading'
import { createRelayClient } from '../lib/relayClient'
import { askFlow } from '../features/reading/askFlow'
// N5: a refused reading is told from its code, in the advocate's words, in both languages.
import { isKnownFaultCode, relayFault } from '@arzi/core/relayFaults'
import type { RelayFault } from '@arzi/core/relayFaults'
import { browserDownload } from './exportDeps'
import { useUiLang } from '../i18n/language'

/** The sentences of a failed run. The panel has its own words for a file it could not read at all. */
const RUN_FAILED = 'reading.run_failed'
// A finished reading is not a spent month or a failed run: it says so in its own words (reading.run_document_used_up).
const RUN_DOCUMENT_USED_UP = 'reading.run_document_used_up'
const RUN_NO_DOCUMENT = 'reading.run_no_document'
const RUN_UNMASKED = 'reading.run_unmasked'
const RUN_MONTH_USED_UP = 'reading.month_used_up_plain'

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
}

const EMPTY_SHARED: ReadingSharedState = { month: null, summaryReview: null, failed: false, sentQuestions: {},
  repreview: 0, revision: 0 }
let sharedState: ReadingSharedState = EMPTY_SHARED
const sharedListeners = new Set<() => void>()

const setSharedState = (next: ReadingSharedState): void => {
  sharedState = next
  for (const listener of [...sharedListeners]) listener()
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
}

export interface ReadingController {
  open: boolean
  onToggle(): void
  busy: boolean
  /** The catalogue key of the sentence to show when a run failed, or null. */
  noticeKey: string | null
  /** A run the relay refused, in the advocate's words: what happened, the text safe, whether it counted, what now. */
  fault: RelayFault | null
  /** Sends the last run or question once more, and only on the advocate's press: nothing repeats by itself. */
  retryNotice(): void
  /** How many pages of one document may be read, from /v1/me. */
  maxPages: number
  /** How many questions left before the screen warns, from /v1/me. */
  warnAt: number
  readFile(file: File): Promise<ReadOutcome>
  preview(doc: ReadDocument, docHidden: string[]): { pages: MaskedPage[]; unmaskedHits: string[]; surnameWords: string[] }
  onRun(args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review' }): void
  onAsk(question: string): void
  onCopy(text: string): void
  onDownload(record: ReadingRecord, result: ReadingResult): void
}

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

/** The shape the relay promised for a reading; the model's own output is judged by parseReadingOutput later. */
const isReadingResponse = (body: unknown): body is ReadingResponse => {
  if (!isRecord(body)) return false
  if (typeof body['task'] !== 'string' || typeof body['requestId'] !== 'string' || body['requestId'] === '') return false
  if (!Object.hasOwn(body, 'output') || typeof body['truncated'] !== 'boolean') return false
  const followUps = body['followUps']
  return isRecord(followUps) && isCount(followUps['used']) && isCount(followUps['limit']) && isCount(followUps['remaining'])
}

/** The sentence of a failed run, as a catalogue key. Never a message with text from the file in it. */
const noticeFor = (outcome: Extract<RunReadingOutcome, { ok: false }>): string => {
  const code = outcome.code ?? ''
  if (code === 'unmasked') return RUN_UNMASKED
  if (code === DOCUMENT_USED_UP) return RUN_DOCUMENT_USED_UP
  return RUN_FAILED
}

/** N5: a run the relay refused, in the advocate's words. Null for a file this browser could not read, or a stage name. */
const faultFor = (outcome: Extract<RunReadingOutcome, { ok: false }>): RelayFault | null => {
  if (outcome.stage !== 'refused') return null
  const code = outcome.code
  return typeof code === 'string' && isKnownFaultCode(code) ? relayFault('reading', code) : null
}

/** A Word note's own file name: the document's name with a .docx ending, never a folder or a long path. */
const noteFileName = (name: string): string => {
  const base = name.split(/[\\/]/).pop() ?? ''
  const stem = base.replace(/\.[^.]+$/, '').trim()
  return `${stem === '' ? 'reading' : stem}.docx`
}

export const useReading = (o: UseReadingOptions): ReadingController => {
  const { relayBaseUrl, getIdToken, fetchImpl, maskMap, readings, onReadings, onRelayCall, language } = o
  // The readings of the newest body, for a result that needs the index it lands at after an await.
  const readingsRef = useRef(readings)
  readingsRef.current = readings
  // The interface language of the Word note's headings: the same words the copied text carries.
  const uiLang = useUiLang()
  const newUuid = useMemo((): (() => string) => o.newUuid ?? (() => crypto.randomUUID()), [o.newUuid])
  const now = useMemo((): (() => IsoDateTime) => o.now ?? (() => new Date().toISOString()), [o.now])
  const readDocument: ReadDocumentFile = o.readFile ?? readDocumentFile

  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [noticeKey, setNoticeKey] = useState<string | null>(null)
  // N5: the relay's refusal in the advocate's words, cleared by the next run or question.
  const [fault, setFault] = useState<RelayFault | null>(null)
  // The last run or question, so Try again repeats that one call and no other. It repeats only when pressed.
  const lastAction = useRef<null
    | { kind: 'run'; doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review'; ticked: string | null }
    | { kind: 'ask'; live: { doc: ReadDocument; docHidden: string[] }; record: ReadingRecord; asked: string;
      docHidden: string[]; checked: string }
  >(null)
  const [maxPages, setMaxPages] = useState<number>(DEFAULT_PAGES_PER_DOCUMENT)
  const [warnAt, setWarnAt] = useState(0)
  const busyRef = useRef(false)
  // The document whose text is still in memory: a follow-up question is asked on it, and nothing else stores it.
  const currentDoc = useRef<{ id: string; doc: ReadDocument; docHidden: string[] } | null>(null)
  // The last run of this sitting: the document it read, its id, and whether it failed. A retry of the same document
  // keeps the id, so the month is charged one unit for it.
  const lastRun = useRef<{ doc: ReadDocument; id: string; failed: boolean } | null>(null)
  // The text each follow-up question left the browser as, kept for this sitting beside the result it belongs to.
  const sentAtAsk = useRef<Map<string, string>>(new Map())

  // A hook that goes away leaves nothing of its own in the shared state for the next screen.
  useEffect(() => () => {
    sentAtAsk.current.clear()
    readingShared.reset()
  }, [])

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

  const transport = useMemo<ReadingTransport>(() => {
    const root = relayBaseUrl.replace(/\/+$/, '')
    const url = `${root}${API_PREFIX}${READING_PATH.slice(API_PREFIX.length)}`
    return {
      post: async (body: ReadingRequest) => {
        let token: string | null
        try {
          token = getIdToken()
        } catch {
          return { ok: false, status: 0, code: 'network', message: 'Could not read the sign-in token' }
        }
        // Without a token the relay would refuse anyway, so nothing is sent.
        if (token === null || token === '') {
          return { ok: false, status: 401, code: 'unauthenticated', message: 'Sign in again.' }
        }
        let response: Response
        try {
          response = await fetchImpl(url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(body),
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
          return { ok: false, status: response.status, code: 'internal', message: response.statusText || 'The relay refused the request' }
        }
        return { ok: false, status: response.status, code: failure.error.code, message: failure.error.message || 'The relay refused the request' }
      },
    }
  }, [relayBaseUrl, getIdToken, fetchImpl])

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
    const bytes = new Uint8Array(await file.arrayBuffer())
    return readDocument({ name: file.name, type: file.type, bytes }, { maxPages, maxBytes: MAX_DOCUMENT_BYTES })
  }, [readDocument, maxPages])

  const preview = useCallback((doc: ReadDocument, docHidden: string[]): { pages: MaskedPage[]; unmaskedHits: string[]; surnameWords: string[] } => {
    const masked = maskDocument(doc, maskMap, docHidden)
    // The surnames that still stand alone: listed beside the preview, never hidden by themselves.
    return { pages: masked.pages, unmaskedHits: masked.unmaskedHits, surnameWords: surnameWords(masked.pages, masked.map) }
  }, [maskMap])

  /** The masked pages exactly as the masker would send them now, as one string to compare two moments by. */
  const runText = useCallback((doc: ReadDocument, docHidden: string[]): string | null => {
    try {
      return JSON.stringify(maskDocument(doc, maskMap, docHidden).pages)
    } catch {
      return null
    }
  }, [maskMap])

  /** What a follow-up question would carry out now: the masked text, the visible name parts and the number kinds. */
  const questionState = useCallback((question: string, docHidden: string[]): { masked: ReturnType<typeof maskQuestion>;
    visibleParts: string[]; warnings: ('phone' | 'aadhaar_like')[]; signature: string } => {
    const map = questionMap(maskMap, docHidden)
    const masked = maskQuestion(question, map)
    const visibleParts = [...new Set(visibleNameParts(masked.text, partiesOfMap(map)).map((part) => part.word))]
    const warnings = previewMask(masked.text, map).warnings
    return { masked, visibleParts, warnings, signature: JSON.stringify([masked.text, visibleParts, warnings]) }
  }, [maskMap])

  const onRun = useCallback((args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review' }): void => {
    if (busyRef.current) return
    // A document that was already counted may be tried again after a fault, also on the last unit of the month.
    const again = lastRun.current !== null && lastRun.current.doc === args.doc && lastRun.current.failed
    if (!again && monthUsedUp(readingShared.get())) {
      setFault(null)
      setNoticeKey(RUN_MONTH_USED_UP)
      return
    }
    busyRef.current = true
    setBusy(true)
    setNoticeKey(null)
    setFault(null)
    readingShared.update({ failed: false })
    lastAction.current = { kind: 'run', doc: args.doc, docHidden: [...args.docHidden], task: args.task,
      ticked: runText(args.doc, args.docHidden) }
    askFlow.clear()
    // One document is one docId, and one unit of the month, whatever the number of parts. A run that failed is
    // started again on the same document, in the same sitting, with the same id: the retry of a document costs no
    // second unit, and the panel still holds the one document it read.
    const last = lastRun.current
    const docId = last !== null && last.doc === args.doc && last.failed ? last.id : newUuid()
    lastRun.current = { doc: args.doc, id: docId, failed: false }
    const docHidden = [...args.docHidden]
    void runReading({
      task: args.task, docId, doc: args.doc, map: maskMap, docHidden, newRequestId: newUuid,
      ...(language === undefined ? {} : { language }),
    }, {
      transport,
      // The advocate approved exactly these pages in the panel before onRun was called; nothing else is asked.
      approve: async (): Promise<boolean> => true,
    }).then((outcome) => {
      if (!outcome.ok) {
        if (lastRun.current !== null) lastRun.current = { ...lastRun.current, failed: true }
        readingShared.update({ failed: true })
        setFault(faultFor(outcome))
        setNoticeKey(faultFor(outcome) === null ? noticeFor(outcome) : null)
        if (outcome.stage === 'refused') onRelayCall?.()
        return
      }
      readingShared.update({ failed: false })
      currentDoc.current = { id: docId, doc: args.doc, docHidden }
      const record: ReadingRecord = {
        id: docId, name: args.doc.name, createdAt: now(), docHidden,
        results: [outcome.result], followUps: outcome.followUps,
      }
      onReadings((current) => current.some((entry) => entry.id === record.id) ? [...current] : [...current, record])
      setOpen(false)
      onRelayCall?.()
    }).catch(() => {
      readingShared.update({ failed: true })
      setNoticeKey(RUN_FAILED)
    }).finally(() => {
      busyRef.current = false
      setBusy(false)
      // The month's count moved or a refusal came back: read it again, as the app refreshes /v1/me after a call.
      loadLimits()
    })
  }, [maskMap, language, loadLimits, newUuid, now, onReadings, transport, onRelayCall, runText])

  // One question, sent with the pages it shares most words with. The question is masked word by word first, so a
  // surname or a first name alone is hidden as the party's token. A word that two parties share, or an ordinary word
  // of a name, is the advocate's choice: nothing is sent, the question is shown as it would go out, and the same
  // question is sent once they choose. Whatever text left the browser is the text the screen shows.
  const askNow = useCallback((live: { doc: ReadDocument; docHidden: string[] }, record: ReadingRecord, asked: string,
    docHidden: string[]): void => {
    busyRef.current = true
    setBusy(true)
    setNoticeKey(null)
    setFault(null)
    readingShared.update({ failed: false })
    lastAction.current = { kind: 'ask', live, record, asked, docHidden: [...docHidden],
      checked: questionState(asked, docHidden).signature }
    void runReading({
      task: 'followup', docId: record.id, doc: live.doc, map: maskMap, docHidden, question: asked,
      newRequestId: newUuid, ...(language === undefined ? {} : { language }),
    }, {
      transport,
      approve: async (): Promise<boolean> => true,
    }).then((outcome) => {
      if (!outcome.ok) {
        readingShared.update({ failed: true })
        setFault(faultFor(outcome))
        setNoticeKey(faultFor(outcome) === null ? noticeFor(outcome) : null)
        if (outcome.stage === 'refused') onRelayCall?.()
        return
      }
      readingShared.update({ failed: false })
      // The question as it was in the request: shown only when it is not what the advocate typed.
      const sent = maskQuestion(asked, questionMap(maskMap, docHidden)).text
      const latest = readingsRef.current.find((entry) => entry.id === record.id) ?? record
      sentAtAsk.current.set(`${record.id}:${latest.results.length}`, sent)
      askFlow.sent(record.id, sent === asked ? null : sent)
      onReadings((current) => current.map((entry) => entry.id !== record.id ? entry : {
        ...entry,
        docHidden: [...docHidden],
        results: [...entry.results, outcome.result],
        followUps: outcome.followUps,
      }))
      onRelayCall?.()
    }).catch(() => {
      readingShared.update({ failed: true })
      setNoticeKey(RUN_FAILED)
    }).finally(() => {
      busyRef.current = false
      setBusy(false)
      loadLimits()
    })
  }, [maskMap, language, loadLimits, newUuid, onReadings, transport, onRelayCall, questionState])

  const onAsk = useCallback((question: string): void => {
    if (busyRef.current) return
    const asked = question.trim()
    if (asked === '') return
    // The newest reading of the draft. Its document text is only in memory while the draft is open in this browser.
    const record = [...readings].reverse().find((entry) => entry.results.length > 0)
    const live = currentDoc.current
    if (record === undefined || live === null || live.id !== record.id) {
      setNoticeKey(RUN_NO_DOCUMENT)
      return
    }
    const docHidden = [...record.docHidden]
    const { masked, visibleParts, warnings } = questionState(asked, docHidden)
    if (masked.doubtful.length > 0 || visibleParts.length > 0 || warnings.length > 0) {
      // Nothing is sent yet. The question waits for the advocate: hide the doubtful words for this document, or tick
      // that the visible name part or number was checked, or send it as it is.
      askFlow.wait(record.id, {
        masked: masked.text, doubtful: masked.doubtful,
        ...(visibleParts.length > 0 ? { visibleParts } : {}),
        ...(warnings.length > 0 ? { warnings } : {}),
      }, (decision) => {
        askFlow.sent(record.id, null)
        if (decision === 'hide') {
          const hiding = [...docHidden]
          for (const word of masked.doubtful) if (!hiding.includes(word)) hiding.push(word)
          // The words the advocate hid stay hidden for this document, whether or not the next call answers.
          onReadings((current) => current.map((entry) => entry.id !== record.id ? entry : { ...entry, docHidden: hiding }))
          askNow(live, record, asked, hiding)
          return
        }
        if (decision === 'cancel') return
        askNow(live, record, asked, docHidden)
      })
      return
    }
    askFlow.sent(record.id, null)
    askNow(live, record, asked, docHidden)
  }, [readings, questionState, onReadings, askNow])

  const onCopy = useCallback((text: string): void => {
    // A browser that refuses the clipboard changes nothing on the screen.
    void navigator.clipboard?.writeText(text).catch(() => undefined)
  }, [])

  // Try again: that one run or question is sent once more, and only because the advocate pressed. A retry of a
  // document keeps its id, so the month is still charged one unit for it. The text that would leave now must be the
  // very text that was previewed and ticked; when it is not, nothing is sent and the panel shows the new preview.
  const retryNotice = useCallback((): void => {
    const last = lastAction.current
    setFault(null)
    setNoticeKey(null)
    if (last === null) return
    if (last.kind === 'run') {
      const now = runText(last.doc, last.docHidden)
      if (now !== null && now === last.ticked) {
        onRun({ doc: last.doc, docHidden: last.docHidden, task: last.task })
        return
      }
      setOpen(true)
      readingShared.update({ repreview: readingShared.get().repreview + 1 })
      return
    }
    const now = questionState(last.asked, last.docHidden)
    if (now.signature === last.checked) {
      askNow(last.live, last.record, last.asked, last.docHidden)
      return
    }
    onAsk(last.asked)
  }, [onRun, askNow, onAsk, runText, questionState])

  const onDownload = useCallback((record: ReadingRecord, result: ReadingResult): void => {
    void buildReadingDocx(record.name, result, uiLang).then((blob) => {
      const url = browserDownload.createUrl(blob)
      try {
        browserDownload.click(url, noteFileName(record.name))
      } finally {
        browserDownload.revokeUrl(url)
      }
    }).catch(() => {
      setNoticeKey(RUN_FAILED)
    })
  }, [uiLang])

  return {
    open, onToggle, busy, noticeKey, fault, retryNotice, maxPages, warnAt,
    readFile, preview, onRun, onAsk, onCopy, onDownload,
  }
}
