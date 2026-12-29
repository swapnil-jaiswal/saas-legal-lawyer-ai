// Contract of "Check my final Word file": what changed in the file the advocate edited in Word, set beside the open
// draft. Lead-owned: no piece edits this file. All of it runs in the browser: no model call, no relay call, nothing
// stored.
//
// Decisions:
// 1. It compares, it never judges. It says which citation, date, amount or other number is new or gone, and never that
//    one is right. Names, other words and removed paragraphs are not compared, and the panel says so.
// 2. Values are counted over the whole text, so a paragraph that only moved gives no finding, and one value written two
//    ways ("Rs. 5,00,000/-" and "Rs 5 lakh", "12.03.2030" and "12 March 2030") is one value.
// 3. Finding nothing is no proof. The panel always says what was not read.
// 4. A 'number' is every run of digits, Devanagari digits included, that no citation, date or amount of its line holds: a
//    section number, the first day of "2 to 5 March 2030", a sum without a rupee sign. The number typed at the start of
//    a paragraph or sub-paragraph is not one, and neither is the number of a paragraph reference ("para 9") nor a page number behind the
//    dot leaders of an index, since these move when a paragraph is added.
// 5. A paragraph number is checked only when the paragraphs of the edited file begin with typed numbers.

export type FinalWordValueKind = 'citation' | 'date' | 'amount' | 'number'

export type FinalWordFinding =
  /** The edited file states the value more often ('added') or less often ('gone') than the draft. */
  | { kind: FinalWordValueKind; change: 'added' | 'gone'
      /** The value as that text writes it. */
      words: string
      /** The paragraph that holds it: of the edited file for 'added', of the draft for 'gone'. */
      line: string
      /** True when the other text also states the value, only fewer times. */
      elsewhere: boolean }
  /** A place left to fill in the edited file: ____, ...., [ ], [●], XXXX or {{. */
  | { kind: 'blank'; words: string; line: string }
  /** The edited file points to a paragraph number that no paragraph of it carries. */
  | { kind: 'reference'; words: string; line: string }
  /** A name code (such as [[PARTY_3]]) is left in the finished file, whole or damaged. */
  | { kind: 'namecode'; change: 'added'; words: string; line: string; elsewhere: false }

export interface FinalWordReport {
  /** Gone and added values, then blanks, then references; within each group in the order of the text. */
  findings: FinalWordFinding[]
  /** True when fewer than three in ten of the draft's paragraphs stand in the edited file: probably another file. */
  unlike: boolean
  /** False when the edited file has fewer than three paragraphs that begin with a typed number. */
  referencesChecked: boolean
  /** True when the file is too long to compare: nothing was checked, and the panel must say so. */
  tooLong?: boolean
}

/** Both texts hold one paragraph a line, read by the same reader. */
export type CheckFinalWord = (draft: string, edited: string) => FinalWordReport
