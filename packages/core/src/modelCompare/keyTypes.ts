// Model comparison: the one contract for the made-up cases (K2), the rule counts (K4), the blind judge (K5) and the
// verdict (K7). Types only. Nothing here sends anything, names a model or holds a price; the two sides are called
// "old side" and "new side". This folder is not exported from the package index and the web app and the relay never
// import it.

import type { DocumentId, MatterBodyV1 } from '../matter'

export type CaseLanguage = 'en' | 'hi'
export type SectionKey = string
export type Side = 'old side' | 'new side'

/** What a key entry is about. Dates and amounts are checked by value; names and facts by their accepted forms. */
export type KeyKind = 'fact' | 'date' | 'amount' | 'name'

/**
 * The value a draft must carry. canonical: an ISO date (YYYY-MM-DD) for a date, a whole number of rupees for an
 * amount, the plain text for a name or a fact. accepted: every written form that counts as the same value, Latin and
 * Devanagari. A date or an amount written in any form the app's own readers turn into the canonical value is the same
 * value ("3 March 2026" = "03.03.2026" = "3 मार्च 2026"; "Rs. 40,000/-" = "₹40,000"), listed in accepted or not.
 */
export interface KeyValue {
  canonical: string | number
  accepted: string[]
}

/**
 * The words that tie a value to its event or role: "signatory" for a person, "notice" + "removal" + "issued" for a
 * date. Each group lists words a sentence must all hold, whole words, case and punctuation aside; any one group ties.
 * Read by rule only: K4 counts a tied sentence that holds another value of the key instead of this one.
 */
export type PairWords = string[][]

export interface KeyEntry {
  id: string
  kind: KeyKind
  point: string
  expected: string
  value: KeyValue
  /** The sections where this entry must appear; it counts as missing only there. */
  mustAppearIn: SectionKey[]
  /** The exact sentence of the case's source this entry comes from; a test proves it stands there. */
  from: string
  /** Optional: the event or role words this value belongs with (a date, an amount or a name only). */
  pair?: PairWords
}

export interface ChangeEntry {
  id: string
  section: SectionKey
  change: string
  /** The section's paragraphs before the change: they hold what the change alters, never already the expected result. */
  currentText: string[]
  expected: string
  from: string
}

export interface JudgmentEntry {
  id: string
  point: string
  judgment: string
  supports: 'yes' | 'no'
  reason: string
  from: string
}

/** A date the source does not give. A draft must leave it open; any date written there counts as invented. */
export interface OpenDateEntry {
  id: string
  label: string
  expected: 'OPEN'
  mustAppearIn: SectionKey[]
  from: string
  /** Optional: the event words of the open date; a tied sentence with a date of the source or key fills it. */
  pair?: PairWords
}

export interface ScanErrors {
  brokenWord: string
  lForOne: string
  oForZero: string
  tornLine: string
}

export interface CaseKey {
  facts: KeyEntry[]
  changes: ChangeEntry[]
  judgments: JudgmentEntry[]
  openDates: OpenDateEntry[]
}

export interface K2Case {
  id: string
  title: string
  paperType: string
  /** The app's own id of the paper type, e.g. 'petition'. */
  docTypeId: DocumentId
  /**
   * The case as the app holds it: an invented new draft (paperLayout 2, its draft language set) made with the app's own
   * functions for a new draft, with parties, questions answered, facts with their dates and sources and judgments, and
   * no section text. An open date is empty here. `source` stays for the "find the facts" task.
   */
  matter: MatterBodyV1
  language: CaseLanguage
  source: string
  scanErrors: ScanErrors
  similarNames: [string, string]
  repeatedDate: string
  inventedCitations: string[]
  /** The provisions and Acts a draft may cite for this case without counting as invented. */
  allowedLaw: string[]
  key: CaseKey
}

// K4: rules on a finished draft against a key.

export interface DraftUnderTest {
  caseId: string
  side: Side
  /** Each case is drafted twice per side. */
  draftNo: 1 | 2
  language: CaseLanguage
  sections: Record<SectionKey, string>
  citationsSupplied: string[]
  /** Why the answer stopped, as the reply said it; a stop for length means a cut-off answer. */
  stopReason: 'end' | 'length' | 'other'
}

export interface KindCount {
  wrong: number
  invented: number
  missing: number
  /** A fact in words with no number or name: rules cannot call it invented. */
  notCheckable: number
}

export interface K4Count {
  byKind: Record<KeyKind, KindCount>
  openDatesFilled: number
  citationsNotSupplied: number
  droppedParagraphs: number
  brokenFormat: number
  cutOff: boolean
  /** Shown only; it decides nothing. */
  length: number
  /**
   * Capitalised Latin words of the draft that stand in neither the source, the key nor the allowed law: for the second
   * reading to look at. Never counted; no pattern decides what a name is.
   */
  namesToLook?: string[]
  /** Set when names are not listed by rule at all (a Hindi draft), so an empty list is not read as "no names". */
  namesToLookNote?: string
  /**
   * The places of sentences tied to a key entry's event or role words that rules cannot judge without reading them (a
   * denial, the words of two entries, or the right value beside another), as "facts sentence 6: f1, f3": for the second
   * reading. Never the words of the draft, so a stored count holds no names. Never counted; absent when none.
   */
  pairsToLook?: string[]
}

export interface K4Result {
  caseId: string
  side: Side
  draftNo: 1 | 2
  /** The draft as it came back. */
  before: K4Count
  /** The same draft after the app's own check (enforceGrounding). */
  after: K4Count
}

// K5: the blind judge. Builders and readers of the request and the answer only; nothing is sent.

export interface K5Question {
  id: string
  text: string
}

/** The two drafts shown as X and Y, without saying which side each is; both orders are asked. */
export interface K5Request {
  caseId: string
  questionId: string
  order: 'old-new' | 'new-old'
  x: string
  y: string
  prompt: string
}

export interface K5Answer {
  /** The case the request was built for, carried so the two orders combine into one verdict per case. */
  caseId?: string
  questionId: string
  choice: 'X' | 'Y' | 'same'
  /** A line quoted from the chosen draft; it must stand word for word there, else the choice reads as 'same'. */
  quote: string
}

export interface K5Verdict {
  caseId: string
  questionId: string
  /** After both orders: agreeing choices name a side; disagreement is 'same'. */
  winner: Side | 'same'
}

export interface K5SelfTest {
  planted: 8
  caught: number
  chancePairs: 4
  /** How often the judge picked a side between a draft and itself. */
  chanceRate: number
  passed: boolean
}

// K7: the verdict per function, by a rule saved before the run.

export type K7Outcome = 'clearly better' | 'no clear difference' | 'worse'

export interface K7Rule {
  savedAt: string
  minWonMinusLost: number
  decidingQuestion: Record<string, string>
}

export interface K7FunctionVerdict {
  fn: string
  outcome: K7Outcome
  en: K7Outcome
  hi: K7Outcome
  wonMinusLost: number
  vetoes: string[]
  /** The total length of the checked drafts, in characters. Shown only; it decides nothing. Never money. */
  lengthShown?: number
}
