// S1-8 CLIENT: one document read in this browser, part by part, every point checked against the document itself.
// Contract: ../contractReading.ts. Decisions: packages/core/src/reading/contract.ts.
//
// The order is the whole point: mask first, let the advocate see every page that would leave the browser and approve
// them once, then send part by part and stop at the first refusal. Nothing here calls fetch (the transport is given,
// already signed), nothing is stored, and no name, question or page text is logged.
//
// Every page sent goes through findUnmasked as well as mask(): a word the masker could not hide is refused here rather
// than sent, and the same guard is applied to a follow-up question before it goes out.
import type { MaskMap } from '@arzi/core/masking'
import { findUnmasked, maskDeep } from '@arzi/core/masking'
import type { ReadingRequest, ReadingWirePage, ReadingWireTask } from '@arzi/core/apiReading'
import { parseLimitReached } from '@arzi/core/limits'
import type { LimitStop, ReadingStopped } from '@arzi/core/limits'
import type { MaskedPage, PlaceRef, ReadDocument, ReadingPoint, ReadingResult } from '@arzi/core/reading/contract'
import { MAX_FOCUS_CHARS, READING_PART_MAX_BYTES, READING_PART_MAX_CHARS, READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import { utf8Bytes } from '@arzi/core/reserve'
import { maskDocument, maskQuestion, pickPartForQuestion, planParts } from '@arzi/core/reading/docMask'
import { checkPoints, parseReadingOutput, readingOutputState } from '@arzi/core/reading/readingResult'
import type { ReadingTransport, RunReadingArgs, RunReadingOutcome } from '../contractReading'
import { maskFocus } from './focusMask'

// The wire name of each task. A follow-up has its own task, and a join is never a task of its own from the caller.
const WIRE: Readonly<Record<'summary' | 'review' | 'followup', ReadingWireTask>> = {
  summary: 'reading_summary',
  review: 'reading_review',
  followup: 'reading_followup',
}

/** The longest question the server takes (apps/relay/src/routes/reading.ts). */
const MAX_QUESTION_CHARS = 1_000

// The refusals raised in this browser carry a code from the same set the relay uses, so one screen reads one list.
const REFUSED = {
  unmasked: 'A word in this document is still readable, so nothing was sent.',
  nothing_readable: 'Nothing in this document can be sent.',
  no_question: 'Ask a question first.',
  question_too_long: 'The question is too long.',
  focus_too_long: 'The description of your case is too long.',
  network: 'Could not reach the relay',
  cut_off: 'The answer was cut off before its end.',
} as const

const refused = (code: string, message: string): RunReadingOutcome =>
  ({ ok: false, stage: 'refused', code, message })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// A place that can be sent and checked: a page or a para, numbered from 1. Damaged data is dropped, never thrown.
const usableRef = (ref: unknown): ref is PlaceRef => {
  if (!isRecord(ref)) return false
  const n = ref['n']
  return (ref['kind'] === 'page' || ref['kind'] === 'para') && typeof n === 'number' && Number.isInteger(n) && n >= 1
}

// A part reply is untrusted text and the join forwards its fields back to the relay. After masking, every string value
// (and every key, since the relay prints the result as JSON) is read again by the guard: a registered name the masker
// could not hide refuses the join here rather than going out.
const holdsName = (value: unknown, map: MaskMap, depth = 0): boolean => {
  if (depth > 32) return true
  if (typeof value === 'string') return findUnmasked(value, map).length > 0
  if (Array.isArray(value)) return value.some((item) => holdsName(item, map, depth + 1))
  if (isRecord(value)) {
    return Object.entries(value).some(([key, item]) =>
      findUnmasked(key, map).length > 0 || holdsName(item, map, depth + 1))
  }
  return false
}

// A page of the masked document with something in it: an empty page would spend a place in a part and say nothing.
const sendable = (page: MaskedPage): boolean => usableRef(page.ref) && typeof page.text === 'string'

const wirePage = (page: MaskedPage): ReadingWirePage => ({ ref: page.ref.kind, n: page.ref.n, text: page.text })

// A count from the relay, read as a whole number and nothing else. A damaged count is read as none rather than as a
// limit that would let more follow-ups be asked than the plan allows.
const whole = (value: unknown): number =>
  (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0)

const followUpsOf = (body: unknown): { used: number; limit: number } => {
  const counter = isRecord(body) ? body['followUps'] : undefined
  return isRecord(counter) ? { used: whole(counter['used']), limit: whole(counter['limit']) } : { used: 0, limit: 0 }
}

// A reading stopped by a limit keeps its part replies for Go on, under the same docId: only the missing parts are sent
// and the join uses every part reply already read. The kept parts belong to one owner (the reading hook instance or,
// for a direct caller, the map object of that masking) and carry the signature of the document, masking, purpose,
// reference, focus and account they were read under: a different run never reuses them.
type PendingReading = { docId: string; task: 'summary' | 'review'; outputs: unknown[]; partsDone: number; of: number;
  signature: string }
export interface ReadingPendingStore {
  pending: Map<string, PendingReading>
  running: Map<string, Promise<RunReadingOutcome>>
}
export const createReadingPendingStore = (): ReadingPendingStore => ({ pending: new Map(), running: new Map() })
// Kept entries are keyed by document, task and signature, so a Summary and a Review of one paper (or a changed focus
// or second paper) each keep their own paid parts. At most this many entries stay for one document; the oldest goes.
const MAX_KEPT_PER_DOC = 4
const pendingKey = (docId: string, task: 'summary' | 'review', signature: string): string =>
  `${docId}:${task}:${signature}`
const keepPending = (store: ReadingPendingStore, entry: PendingReading): void => {
  const key = pendingKey(entry.docId, entry.task, entry.signature)
  store.pending.delete(key)
  let kept = 0
  for (const old of store.pending.values()) if (old.docId === entry.docId) kept += 1
  if (kept >= MAX_KEPT_PER_DOC) {
    for (const [oldKey, old] of store.pending) {
      if (old.docId !== entry.docId) continue
      store.pending.delete(oldKey)
      kept -= 1
      if (kept < MAX_KEPT_PER_DOC) break
    }
  }
  store.pending.set(key, entry)
}
const dropPending = (store: ReadingPendingStore, docId: string, task: 'summary' | 'review', signature: string): void => {
  store.pending.delete(pendingKey(docId, task, signature))
}
// True when this document still has kept parts matching the given task and signature; with neither given it keeps
// the old check under any task or signature, so callers that pass docId alone (useReading) still work.
export const hasPendingForDoc = (store: ReadingPendingStore, docId: string,
  task?: 'summary' | 'review', signature?: string): boolean => {
  for (const entry of store.pending.values()) {
    if (entry.docId !== docId) continue
    if (task !== undefined && entry.task !== task) continue
    if (signature !== undefined && entry.signature !== signature) continue
    return true
  }
  return false
}
// Direct callers without a store keep their parts only for the lifetime of the mask map they were masked with.
const defaultStores = new WeakMap<MaskMap, ReadingPendingStore>()
const storeFor = (map: MaskMap, store: ReadingPendingStore | undefined): ReadingPendingStore => {
  if (store !== undefined) return store
  const found = defaultStores.get(map)
  if (found !== undefined) return found
  const created = createReadingPendingStore()
  defaultStores.set(map, created)
  return created
}

// A short non-reversible fingerprint: kept state compares runs without keeping any page or name text.
const hashText = (text: string): string => {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    h1 = Math.imul(h1 ^ code, 16777619)
    h2 = (Math.imul(h2 ^ code, 2246822519) + code) >>> 0
  }
  return `${(h1 >>> 0).toString(16)}.${h2.toString(16)}.${text.length}`
}
const docFingerprint = (doc: ReadDocument | null | undefined): string => {
  if (!isRecord(doc) || !Array.isArray(doc.pages)) return 'none'
  return doc.pages.map((page) => {
    const ref = isRecord(page) && isRecord(page.ref) ? `${String(page.ref.kind)}:${String(page.ref.n)}` : '?'
    const status = isRecord(page) && typeof page.status === 'string' ? page.status : '?'
    const text = isRecord(page) && typeof page.text === 'string' ? hashText(page.text) : '?'
    return `${ref}:${status}:${text}`
  }).join(',')
}
// Everything maskDocument reads: the pages, the map's entries and kept codes and the words hidden for this document. A masked
// result is reused only when this key is the same, so a page, a register entry or a hidden word changed in between
// is noticed and the document is masked again.
const mapKeyOf = (map: MaskMap | null | undefined): string => {
  const entries = isRecord(map) && Array.isArray(map.entries) ? map.entries : []
  const keep = isRecord(map) && Array.isArray(map.keepIds) ? map.keepIds : []
  return [...entries.map((entry) => `${hashText(String(entry.original ?? ''))}:${String(entry.token)}:${entry.hidden === true}`),
    'keep', ...keep.map((id) => hashText(String(id)))].join(',')
}
const hiddenKeyOf = (docHidden: readonly string[] | null | undefined): string => {
  const words = Array.isArray(docHidden) ? docHidden.filter((word): word is string => typeof word === 'string') : []
  return words.map(hashText).join(',')
}
export const maskInputKey = (doc: ReadDocument, map: MaskMap, docHidden: readonly string[]): string =>
  hashText(JSON.stringify([docFingerprint(doc), mapKeyOf(map), hiddenKeyOf(docHidden)]))
const runFingerprint = (task: string, doc: ReadDocument, refDoc: ReadDocument | null | undefined, map: MaskMap,
  docHidden: readonly string[], maskedFocus: string | null, account: string, referencePages: readonly MaskedPage[],
  language: string):
  string => {
  const mapSig = map.entries.map((entry) => `${hashText(String(entry.original))}:${entry.token}:${entry.hidden === true}`)
    .join(',')
  const refSig = referencePages.map((page) => `${page.ref.kind}:${page.ref.n}:${hashText(page.text)}`).join(',')
  return hashText(JSON.stringify([task, docFingerprint(doc), docFingerprint(refDoc), mapSig,
    docHidden.map(hashText).join(','), maskedFocus === null ? null : hashText(maskedFocus), hashText(account), refSig, language]))
}

// The refusal body that may hold a limit_reached answer: a transport may carry it beside the failure, or the failure
// itself may be the body. Anything damaged or absent reads as null, so the refusal is handled as before.
const stopOf = (reply: unknown): LimitStop | null => {
  if (!isRecord(reply)) return null
  if (isRecord(reply['body'])) return parseLimitReached(reply['body'])
  if (isRecord(reply['error'])) return parseLimitReached(reply)
  if (reply['code'] === 'limit_reached') {
    return parseLimitReached({ error: { code: 'limit_reached' }, limit: reply['limit'], untilMs: reply['untilMs'] })
  }
  return null
}

// A mask made for the caller already (the reading hook's approved snapshot), with the key of what was masked. It is
// used only when that key still matches the pages, map and hidden words in hand; otherwise the pages are masked here
// as before, so what is sent is always the document as it is now.
export interface MaskedForSend { pages: MaskedPage[]; map: MaskMap; unmaskedHits: string[] }
export interface PreparedDocumentMask { key: string; masked: MaskedForSend }
export interface PreparedMasks { main?: PreparedDocumentMask; reference?: PreparedDocumentMask }
export type RunReadingDeps = { transport: ReadingTransport;
  approve(pages: MaskedPage[], reference?: MaskedPage[]): Promise<boolean>
  pending?: ReadingPendingStore; account?: string; masks?: PreparedMasks }
export const runReading = (args: RunReadingArgs, deps: RunReadingDeps): Promise<RunReadingOutcome> => {
  // Signed out: refuse before the store is read or changed, so kept parts are not compared against no account and
  // nothing is deleted or sent until a real sign-in token can go with the request.
  if (deps.account === '') return Promise.resolve(refused('unauthenticated', 'Sign in again.'))
  const store = storeFor(args.map, deps.pending)
  const key = `${args.docId}:${args.task}`
  const running = store.running.get(key)
  if (running !== undefined) return running
  const run = runReadingNow(args, deps, store)
  store.running.set(key, run)
  const cleanup = (): void => {
    if (store.running.get(key) === run) store.running.delete(key)
  }
  run.then(cleanup, cleanup)
  return run
}

const runReadingNow = async (args: RunReadingArgs, deps: RunReadingDeps,
  store: ReadingPendingStore): Promise<RunReadingOutcome> => {
  const extra = deps
  const { task, docId, doc, question } = args
  // A map with no list of entries cannot hide anything, so it is read as an empty one and the guard below decides.
  const map: MaskMap = args.map !== null && args.map !== undefined && Array.isArray(args.map.entries)
    ? args.map
    : { entries: [] }
  const docHidden = Array.isArray(args.docHidden)
    ? args.docHidden.filter((word): word is string => typeof word === 'string')
    : []

  // Nothing to read: a damaged document is refused before a part or a question is made.
  if (!isRecord(doc) || !Array.isArray((doc as ReadDocument).pages)) {
    return refused('nothing_readable', REFUSED.nothing_readable)
  }

  // 1. Mask the pages with the register and the words hidden for this document only. A mask handed in by the caller
  //    is used only while its key still matches these exact pages, map and hidden words; a change means masking here.
  let masked: ReturnType<typeof maskDocument>
  const preparedMain = extra.masks?.main
  if (preparedMain !== undefined && preparedMain.key === maskInputKey(doc, map, docHidden)) {
    masked = preparedMain.masked
  } else {
    try {
      masked = maskDocument(doc, map, docHidden)
    } catch {
      return refused('nothing_readable', REFUSED.nothing_readable)
    }
  }
  // The guard wins over the masker: a name it can still read never leaves the browser.
  if (masked.unmaskedHits.length > 0) return refused('unmasked', REFUSED.unmasked)

  // Only a page that was read has text to send; maskDocument already left the others out.
  const pages = masked.pages.filter(sendable)
  if (pages.length === 0) return refused('nothing_readable', REFUSED.nothing_readable)

  // 1b. Decision 10: the optional second paper, Review only. Absent (or another task) and nothing below changes
  //     today's request. It is masked with the paper's OWN map and hidden words (one name, one token in both
  //     papers), guarded the same way, and capped before any approval is asked for or anything is sent.
  const refArg: ReadDocument | undefined = task === 'review' && args.refDoc !== undefined && args.refDoc !== null
    ? args.refDoc : undefined
  let refDoc: ReadDocument | null = null
  let referencePages: MaskedPage[] = []
  // The second paper's own map extends the first paper's: a spelling found only there adds a token that must unmask.
  let refMap: MaskMap | null = null
  if (refArg !== undefined) {
    if (!isRecord(refArg) || !Array.isArray(refArg.pages)) {
      return refused('nothing_readable', REFUSED.nothing_readable)
    }
    refDoc = refArg
    let refMasked: ReturnType<typeof maskDocument>
    const preparedRef = extra.masks?.reference
    if (preparedRef !== undefined && preparedRef.key === maskInputKey(refArg, masked.map, docHidden)) {
      refMasked = preparedRef.masked
    } else {
      try {
        refMasked = maskDocument(refArg, masked.map, docHidden)
      } catch {
        return refused('nothing_readable', REFUSED.nothing_readable)
      }
    }
    if (refMasked.unmaskedHits.length > 0) return refused('unmasked', REFUSED.unmasked)
    refMap = refMasked.map
    referencePages = refMasked.pages.filter(sendable)
    if (referencePages.length === 0) return refused('nothing_readable', REFUSED.nothing_readable)
    const chars = referencePages.reduce((total, page) => total + page.text.length, 0)
    const bytes = referencePages.reduce((total, page) => total + utf8Bytes(page.text), 0)
    if (chars > READING_REFERENCE_MAX_CHARS || bytes > READING_PART_MAX_BYTES) {
      return { ok: false, stage: 'too_long', code: 'reference_too_long' }
    }
  }
  const refOriginal: ReadDocument | null = refDoc
  const hasReference = refOriginal !== null
  // The reference rides with every review part, so the paper's parts leave room for its characters and bytes inside
  // both caps.
  const referenceChars = referencePages.reduce((total, page) => total + page.text.length, 0)
  const referenceBytes = referencePages.reduce((total, page) => total + utf8Bytes(page.text), 0)

  // 2. Plan the parts by characters and by UTF-8 bytes. A document that cannot be sent whole or in parts is refused
  //    with the reason, before any approval is asked for and before anything is sent.
  const plan = planParts(pages, READING_PART_MAX_CHARS - referenceChars, READING_PART_MAX_BYTES - referenceBytes)
  if (!plan.ok) {
    // With a second paper, plan the first paper again on its own: reference_too_long is returned only when that plan
    // succeeds, so a plain English second paper that halves the character budget is named, and a first paper that is
    // too long by itself keeps its own reason (never blamed on a large second paper).
    const ownPlan = refOriginal === null && referenceChars === 0 && referenceBytes === 0
      ? plan : planParts(pages, READING_PART_MAX_CHARS, READING_PART_MAX_BYTES)
    if (refOriginal !== null && ownPlan.ok) {
      return { ok: false, stage: 'too_long', code: 'reference_too_long' }
    }
    const reason = ownPlan.ok ? plan : ownPlan
    if (!reason.ok) {
      // M2: too_many_parts carries the pages that fit; page_too_long carries the real number of the long page, since
      // the pages before it are not the answer the advocate needs. The stage stays too_long.
      const tooLong = reason.reason === 'page_too_long'
        ? { ok: false as const, stage: 'too_long' as const, code: 'page_too_long' as const,
            longPage: reason.longPage }
        : { ok: false as const, stage: 'too_long' as const, code: 'too_many_parts' as const,
            fitsPages: reason.fitsPages }
      return tooLong
    }
    const fallback = { ok: false as const, stage: 'too_long' as const, code: plan.reason, fitsPages: plan.fitsPages }
    return fallback
  }

  const parts = plan.parts
  const first = parts[0] ?? []

  // 3. A follow-up asks about one part of a long document, and says which pages it looked at. The question is masked
  //    with the same map as the pages, then read again by the guard: a hidden word in a question never goes out. A
  //    shortened name (a surname or a first name alone) is masked word by word, so the question carries the party's
  //    token and not the name the advocate typed.
  const ask = typeof question === 'string' ? question.trim() : ''
  let maskedQuestion: string | null = null
  if (task === 'followup') {
    if (ask === '') return refused('no_question', REFUSED.no_question)
    maskedQuestion = maskQuestion(ask, masked.map).text
    if (findUnmasked(maskedQuestion, masked.map).length > 0) return refused('unmasked', REFUSED.unmasked)
    // Hiding a short name behind its mark makes the question longer: the server's limit holds for the hidden text.
    if (maskedQuestion.length > MAX_QUESTION_CHARS) return refused('question_too_long', REFUSED.question_too_long)
  }
  const partIndex = task === 'followup' ? pickPartForQuestion(parts, ask) : 0
  const chosen: MaskedPage[] = task === 'followup' ? (parts[partIndex] ?? first) : []
  // The advocate's optional focus on a summary: masked with the same register map as the pages and read through
  // the full masked result — unmasked hits, doubtful name parts, visible name parts and number warnings — before
  // approval. The panel shows those warnings and waits for its tick; here the guard refuses an unmasked hit and a
  // masked text past the relay's cap, so nothing is sent after approval that the relay would refuse.
  const rawFocus = task === 'summary' && typeof args.focus === 'string' ? args.focus.trim() : ''
  let maskedFocus: string | null = null
  if (rawFocus.length > 0) {
    if (rawFocus.length > MAX_FOCUS_CHARS) return refused('focus_too_long', REFUSED.focus_too_long)
    const focus = maskFocus(rawFocus, masked.map)
    if (focus.unmaskedHits.length > 0) return refused('unmasked', REFUSED.unmasked)
    if (focus.tooLong) return refused('focus_too_long', REFUSED.focus_too_long)
    maskedFocus = focus.masked
  }
  const focusField = maskedFocus === null ? {} : { focus: maskedFocus }
  // Every page that would be sent, in the order it would be sent, before the first call.
  const approving: MaskedPage[] = task === 'followup' ? chosen : parts.flat()

  // 4. Approval once, for both papers when a second one was added: the reference is the second argument in the same
  //    call. A reader that throws has not approved, and a missing page list sends nothing.
  const askApproval = async (): Promise<boolean> => {
    if (approving.length === 0) return false
    try {
      const answer = hasReference ? await deps.approve(approving, referencePages) : await deps.approve(approving)
      return answer === true
    } catch {
      return false
    }
  }
  if (!(await askApproval())) return { ok: false, stage: 'not_approved' }

  // 5. Send, part by part in page order, and stop at the first refusal. Nothing sent earlier is dressed up as a
  //    result: a refusal in the third part is the whole answer. An answer cut at the output limit is still a result:
  //    it is marked not complete, and no further part or join is sent after it.
  const outputs: unknown[] = []
  let followUps = { used: 0, limit: 0 }

  const once = async (body: ReadingRequest): Promise<{ ok: true; output: unknown; truncated: boolean }
    | { ok: false; outcome: RunReadingOutcome; cut?: boolean; stop?: LimitStop }> => {
    let reply: Awaited<ReturnType<typeof deps.transport.post>>
    try {
      reply = await deps.transport.post(body)
    } catch {
      return { ok: false, outcome: refused('network', REFUSED.network) }
    }
    if (!isRecord(reply)) return { ok: false, outcome: { ok: false, stage: 'bad_output', code: 'invalid_output' } }
    if (reply.ok !== true) {
      const code = typeof reply.code === 'string' ? reply.code : 'internal'
      const message = typeof reply.message === 'string' ? reply.message : ''
      const stop = stopOf(reply)
      // What was asked rides on the refusal, so a follow-up's used-up questions are not read as a spent month.
      if (stop !== null) {
        // The stop rides on the refusal itself so the first part or a follow-up refused by a limit can name the limit
        // and its time; the hook reads it and shows the proper sentence, never the bare code.
        const outcome: RunReadingOutcome = { ok: false, stage: 'refused', code, message }
        Object.assign(outcome, { stop, asked: task })
        return { ok: false, outcome, stop }
      }
      const outcome: RunReadingOutcome = { ok: false, stage: 'refused', code, message }
      Object.assign(outcome, { asked: task })
      return { ok: false, outcome }
    }
    followUps = followUpsOf(reply.body)
    const answer = reply.body
    if (!isRecord(answer)) return { ok: false, outcome: { ok: false, stage: 'bad_output', code: 'invalid_output' } }
    // A cut answer is kept only when its text still reads as a result; the result is marked not complete. Half a JSON
    // object never becomes a point, and a cut with nothing readable still reaches the advocate as cut off.
    const truncated = answer['truncated'] === true
    const state = readingOutputState(task, answer['output'])
    if (state === 'malformed' || state === 'unusable') {
      if (truncated) return { ok: false, outcome: refused('truncated', REFUSED.cut_off), cut: true }
      return { ok: false, outcome: { ok: false, stage: 'bad_output', code: 'invalid_output' }, cut: false }
    }
    return { ok: true, output: answer['output'], truncated }
  }

  const language = args.language === 'hi' ? { language: 'hi' as const } : {}

  // A summary or a review sends every part in page order and then one join; a follow-up sends the one part it picked.
  const collect = async (): Promise<{ ok: true; output: unknown; truncated: boolean; stopped?: ReadingStopped;
      unsent?: PlaceRef[]; joinHeld?: boolean }
    | { ok: false; outcome: RunReadingOutcome }> => {
    if (task === 'followup') {
      return once({
        task: WIRE.followup,
        docId,
        requestId: args.newRequestId(),
        part: { index: 0, count: 1 },
        pages: chosen.map(wirePage),
        ...(maskedQuestion === null ? {} : { question: maskedQuestion }),
        ...language,
      })
    }
    const reference = hasReference ? { reference: referencePages.map(wirePage) } : {}
    const signature = runFingerprint(task, doc, refArg, masked.map, docHidden, maskedFocus,
      extra.account ?? '', referencePages, args.language ?? 'en')
    // Go on: a stopped reading keeps its part replies under the same docId, so only the missing parts go out. The kept
    // parts are used only when the document, masking, purpose, reference, focus and account are the very same ones.
    // Entries under another task or signature stay in the store: a summary and a review of one paper do not erase each
    // other, and a signed-out run never deletes what was already paid for.
    const savedEntry = store.pending.get(pendingKey(docId, task, signature))
    const saved = savedEntry !== undefined && savedEntry.docId === docId
      && savedEntry.signature === signature && savedEntry.task === task
      && savedEntry.of === parts.length && savedEntry.partsDone > 0 && savedEntry.partsDone <= parts.length
      && savedEntry.outputs.length === savedEntry.partsDone ? savedEntry : null
    if (saved !== null) outputs.push(...saved.outputs)
    const firstIndex = saved === null ? 0 : saved.partsDone
    // A refusal after any part was answered (this run or a kept saved part) cannot claim nothing was used up: the
    // relay already took the document's unit on that part.
    const charged = (outcome: RunReadingOutcome): RunReadingOutcome =>
      outcome.ok ? outcome : Object.assign({ ...outcome }, { partsCharged: true })
    for (let index = firstIndex; index < parts.length; index += 1) {
      const sent = await once({
        task: WIRE[task],
        docId,
        requestId: args.newRequestId(),
        part: { index, count: parts.length },
        pages: (parts[index] ?? []).map(wirePage),
        ...reference,
        ...(task === 'summary' ? focusField : {}),
        ...language,
      })
      // A limit refusal on one part keeps the parts already read: the result says where it stopped, and Go on sends
      // only the missing parts with the same docId before the join.
      if (!sent.ok && sent.stop !== undefined) {
        const partsDone = outputs.length
        // Nothing was kept: a real refusal, as before, so the advocate is told the limit stopped the reading and no
        // empty reading is saved.
        if (partsDone === 0) return sent
        keepPending(store, { docId, task, outputs: [...outputs], partsDone, of: parts.length, signature })
        const stopped: ReadingStopped = { ...sent.stop, partsDone, of: parts.length }
        const points = outputs.flatMap((one) => (isRecord(one) && Array.isArray(one['points']) ? one['points'] as unknown[] : []))
        return { ok: true, output: { points }, truncated: true, stopped }
      }
      // A failure that is not a cut answer ends the run as before, but the parts that already finished stay in the
      // store under the same docId: Try again then sends only the parts still missing and the join, never a finished
      // part again (which was already paid for and would be charged a second time).
      if (!sent.ok && !(sent.cut === true && outputs.length > 0)) {
        if (outputs.length > 0) {
          keepPending(store, { docId, task, outputs: [...outputs], partsDone: outputs.length, of: parts.length, signature })
        }
        return outputs.length > 0 || saved !== null ? { ...sent, outcome: charged(sent.outcome) } : sent
      }
      if (sent.ok) {
        outputs.push(sent.output)
        // Save right after each finished part: a throw before the next failure branch must never lose a paid reply.
        keepPending(store, { docId, task, outputs: [...outputs], partsDone: outputs.length, of: parts.length, signature })
      }
      if (!sent.ok || sent.truncated) {
        if (sent.ok || sent.cut === true) dropPending(store, docId, task, signature)
        const points = outputs.flatMap((one) => (isRecord(one) && Array.isArray(one['points']) ? one['points'] as unknown[] : []))
        // No further part is sent, so its pages were never read, nor were those of a cut part that gave nothing.
        const unsent = parts.slice(sent.ok ? index + 1 : index).flat().map((page) => page.ref)
        return { ok: true, output: { points }, truncated: true, unsent }
      }
    }
    // More than one part: the parts are joined in one call, and the joined answer is the result. A part reply is
    // untrusted text: every forwarded text field is masked with the effective map (the first paper's chained with the
    // second's) before it goes back, and when a registered name is still readable after masking, no join is
    // sent: the parts already read are kept, marked not complete.
    // A join cut off with nothing readable still keeps the parts already read.
    if (parts.length > 1) {
      const effective = refMap ?? masked.map
      const forwarded = maskDeep(outputs, effective)
      if (holdsName(forwarded, effective)) {
        dropPending(store, docId, task, signature)
        const points = outputs.flatMap((one) => (isRecord(one) && Array.isArray(one['points']) ? one['points'] as unknown[] : []))
        // The guard stopped the join: the parts read are kept and the result says so in its own words, never as a
        // cut-off answer.
        return { ok: true, output: { points }, truncated: true, joinHeld: true }
      }
      const joined = await once({
        task: 'reading_join',
        docId,
        requestId: args.newRequestId(),
        part: { index: 0, count: 1 },
        pages: [],
        partResults: forwarded,
        purpose: task,
        ...(task === 'summary' ? focusField : {}),
        ...language,
      })
      if (!joined.ok && joined.stop !== undefined) {
        // Every part was paid for. Keep them, and Go on then sends only the join with the same docId.
        const partsDone = parts.length
        keepPending(store, { docId, task, outputs: [...outputs], partsDone, of: parts.length, signature })
        const stopped: ReadingStopped = { ...joined.stop, partsDone, of: parts.length }
        const points = outputs.flatMap((one) => (isRecord(one) && Array.isArray(one['points']) ? one['points'] as unknown[] : []))
        return { ok: true, output: { points }, truncated: true, stopped }
      }
      if (!joined.ok && joined.cut === true) {
        dropPending(store, docId, task, signature)
        const points = outputs.flatMap((one) => (isRecord(one) && Array.isArray(one['points']) ? one['points'] as unknown[] : []))
        return { ok: true, output: { points }, truncated: true }
      }
      if (joined.ok) {
        dropPending(store, docId, task, signature)
        // A join that came back empty, or was cut, gives less than the parts did. Every part was read whole, so their
        // own points are shown instead: the advocate is never told nothing was found, nor left with half the list.
        const points = outputs.flatMap((one) => (isRecord(one) && Array.isArray(one['points']) ? one['points'] as unknown[] : []))
        if (points.length > 0 && (joined.truncated || readingOutputState(task, joined.output) === 'empty')) {
          return { ok: true, output: { points }, truncated: joined.truncated }
        }
        return joined
      }
      // Every part finished and was paid for: keep them, so Try again sends only the join with the same docId.
      keepPending(store, { docId, task, outputs: [...outputs], partsDone: parts.length, of: parts.length, signature })
      return { ...joined, outcome: charged(joined.outcome) }
    }
    dropPending(store, docId, task, signature)
    return { ok: true, output: outputs[0] ?? null, truncated: false }
  }

  const answered = await collect()
  if (!answered.ok) return answered.outcome

  // 6. Check every point against the ORIGINAL document. The map that unmasks is the extended one, so a word hidden for
  //    this document only comes back as the advocate typed it. When a second paper was sent, its own map (a superset
  //    of the first paper's) also hides the spellings the second paper added, so its reference quotes unmask too.
  const points: ReadingPoint[] = parseReadingOutput(task, answered.output) ?? []
  const lookedAt: PlaceRef[] | null = task === 'followup' && parts.length > 1
    ? chosen.map((page) => page.ref)
    : null
  const checkArgs: Parameters<typeof checkPoints>[0] = {
    task,
    question: task === 'followup' ? ask : null,
    points,
    doc,
    map: refMap ?? masked.map,
    lookedAt,
  }
  // The ORIGINAL second paper, never the masked one: the reference quote is checked against its own text.
  if (refOriginal !== null) checkArgs.refDoc = refOriginal
  const checked = checkPoints(checkArgs)
  const result = answered.unsent === undefined || answered.unsent.length === 0 ? checked
    : { ...checked, unread: [...checked.unread, ...answered.unsent].sort((a, b) => a.n - b.n) }
  if (answered.stopped !== undefined) {
    // incomplete stays set: headings of the parts never read must say so on screen, in the copied text and in Word.
    // The screen itself shows the stop notice instead of the cut-off line.
    return { ok: true, result: { ...result, incomplete: true, stopped: answered.stopped } as ReadingResult, followUps }
  }
  if (answered.joinHeld === true) {
    // incomplete stays set (headings without a point were not assessed); joinHeld names the guard stop, so the
    // screen, the copied text and Word say the join was held back, never that the answer was cut off.
    return { ok: true, result: { ...result, incomplete: true, joinHeld: true } as ReadingResult, followUps }
  }
  if (!answered.truncated) return { ok: true, result, followUps }
  return { ok: true, result: { ...result, incomplete: true } as ReadingResult, followUps }
}
