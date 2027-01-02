// Contract of the full final Word check (1.64.0). Lead-owned: no piece edits this file.
// Everything runs in the browser: no model call, no relay call, nothing stored or sent.
//
// Decisions (reports/final-word-1640-plan.md on l2/ready-list):
// 1. One reader reads both files: the edited file, and the draft's own file freshly written by the app.
// 2. Every part of the package is sorted into text, not-text (a fixed list) or could-not-be-checked. Every character
//    of every leaf text element of a text part is accounted for, and a second, separate counter checks the sum.
// 3. The comparison is a general diff of the two piece lists, in order. No rule on names, amounts, numbers, page lines
//    or first lines; nothing is stripped or made equal, except: the same letter in NFC and NFD is equal (canonical
//    equivalence only, never NFKC), and the shown value of a calculated field is read, not compared. A field is
//    calculated only when its code is PAGE, NUMPAGES, SECTIONPAGES or PAGEREF, it is not locked, it has an end,
//    and everything between separate and end is text runs only whose trimmed text is empty or one number
//    (digits of any script, a well-formed roman number, or one latin letter, repeated or not, optionally between two hyphens).
// 4. From the result alone both piece lists can be rebuilt exactly (rebuildPieces). Every test checks this.
// 5. "No differences" only when no item and no could-not-be-checked entry exists on either side.

/** What one piece of a part is. Pieces in order, joined, are the part. */
export type PieceKind =
  | 'text'          // characters of w:t, w:delText, m:t, a:t and the other leaf text elements
  | 'tab'           // w:tab, w:ptab
  | 'line_break'    // w:br (no type or type textWrapping), w:cr
  | 'page_break'    // w:br type page
  | 'column_break'  // w:br type column
  | 'symbol'        // w:sym: text is the character of its w:char code (private-use when Word stores it so)
  | 'no_break_hyphen' // w:noBreakHyphen: text '\u2011'
  | 'soft_hyphen'   // w:softHyphen: text '\u00ad'
  | 'field_start'   // a field begins: fldChar begin or fldSimple; text ''
  | 'field_end'     // the field ends; text ''
  | 'paragraph_end' // end of w:p; text '\n'
  | 'cell_end'      // end of w:tc; text ''
  | 'row_end'       // end of w:tr; text ''
  | 'box_start'     // a text box, shape text or drawing text begins (w:txbxContent, wps:txbx, a:txBody); text ''
  | 'box_end'
  | 'note_start'    // a footnote or endnote of the notes part begins; text ''
  | 'note_end'
  | 'note_ref'      // w:footnoteReference / w:endnoteReference in the host text; text ''
  | 'comment_start' // a comment of the comments part begins, or commentRangeStart in the host text; text ''
  | 'comment_end'   // the comment ends, or commentRangeEnd in the host text; text ''

export interface FieldInfo {
  /** The field instruction as stored (instrText runs joined, or fldSimple's w:instr), exactly. */
  instruction: string
  /** The first word of the instruction, upper case: 'PAGE', 'HYPERLINK', 'REF' ... ('' when there is none). */
  code: string
  /** True only when all are true: the code is PAGE, NUMPAGES, SECTIONPAGES or PAGEREF; the field is not locked
   *  (w:fldLock "true", "1" or "on" on fldSimple or on fldChar begin); it has an end; and everything between
   *  separate and end is text runs only (no paragraph end, tab, break, symbol, box, note, nested field) whose
   *  joined trimmed text is empty or one number (digits of any script, a well-formed roman number, or one latin letter, repeated or not,
   *  optionally between two hyphens). Its shown value is read, not compared; its instruction is compared after
   *  spaces joined, trimmed, code and switches upper case, and a `\* MERGEFORMAT` removed. Every other field
   *  (DATE, TIME, CREATEDATE ... too) is compared like ordinary text: instruction and shown words. */
  calculated: boolean
}

export interface PieceMark {
  /** Tracked change around the piece: w:ins, w:del, w:moveTo, w:moveFrom. */
  tracked?: 'inserted' | 'deleted' | 'moved_to' | 'moved_from'
  /** w:vanish on the run. */
  hidden?: boolean
  /** The piece is part of a field's shown result, or is the field's own start/end: index into ReadPart.fields. */
  field?: number
  /** paragraph_end only: the paragraph has automatic numbering (w:numPr with numId other than 0, directly or
   *  through its paragraph style). */
  numbered?: boolean
  /** paragraph_end only, when numbered: the numbering as Word resolves it (numPr or style, numId to abstractNum,
   *  lvlOverride, w:ilvl default 0). format = w:numFmt (default "decimal", "unknown" when numId cannot be
   *  resolved), text = w:lvlText (default ""), start = w:start (default 1), first = first paragraph of that list
   *  and level or the first after a paragraph of a lower level in the same list. form = the visible form of the
   *  start number (for example "1." or "I."), for the screen. */
  numbering?: { level: number; format: string; text: string; start: number; first: boolean; form?: string }
  /** Note refs only: the number of its note in the order the body first refers to the notes (1-based), 0 when
   *  the notes part has no such note. */
  note?: number
  /** note_ref only: which notes part its id belongs to. */
  notePart?: 'footnotes' | 'endnotes'
  /** symbol only: w:font of w:sym. */
  symFont?: string
  /** The run's font when it is an old Hindi font (Shusha, Kruti Dev and kin), as w:rFonts names it. */
  oldFont?: string
  /** note_start/note_end/note_ref: the note's id; comment_*: the comment's id; box_*: the box number in the part. */
  id?: string
}

export interface Piece {
  kind: PieceKind
  /** Exactly the characters this piece stands for, as stored (entities decoded, never normalised). */
  text: string
  mark?: PieceMark
  /** Set only by the comparison, never by the reader: this piece is the rest of the piece before it, cut where a
   *  difference begins or ends. Rebuilding joins it back to the piece before it. */
  joined?: true
}

/**
 * Where a text part sits in the paper. Headers and footers are keyed by the section that refers to them, never by
 * file name, because Word renames them when it saves: 'header:1:default', 'footer:2:first', 'header:1:even'.
 * A header or footer no section uses is 'unused:<path>'.
 */
export type PartKey =
  | 'body'
  | `header:${number}:${'default' | 'first' | 'even'}`
  | `footer:${number}:${'default' | 'first' | 'even'}`
  | 'footnotes'
  | 'endnotes'
  | 'comments'
  /** The words of the automatic numbers (w:lvlText), when they hold any letters: "Ground %1:". */
  | 'numbering'
  | `unused:${string}`

/** Every character of a text part, counted. */
export interface PartCount {
  /** Characters of character data inside leaf text elements, as the reader met them. */
  total: number
  /** Of those: the characters of the part's 'text' pieces (deleted text included). The made characters of
   *  paragraph ends, tabs, breaks, symbols and hyphens are no character data and are not counted.
   *  The proof: total === read + instructions + alternateCopies + layout, and total === raw. */
  read: number
  /** Of those: in known layout elements that hold numbers or words of placement, never text of the paper
   *  (LAYOUT_ELEMENTS: wp:posOffset, wp:align, wp14:pctWidth, wp14:pctHeight and the rest). */
  layout: number
  /** Of those: in field instructions (w:instrText, w:delInstrText, fldSimple's w:instr is an attribute and not here). */
  instructions: number
  /** Of those: in the second and further copies of alternate content (mc:Fallback). */
  alternateCopies: number
  /** The same sum from the separate raw counter (rawTextCount) over the part's bytes. */
  raw: number
}

export interface ReadPart {
  key: PartKey
  /** The package path, e.g. 'word/header2.xml'. Shown in could-not entries, never compared. */
  path: string
  pieces: Piece[]
  fields: FieldInfo[]
  /** The text of each second copy of alternate content, in order, as pieces: proved equal to the first copy. */
  alternateCopies: Piece[][]
  count: PartCount
}

export type CouldNotReason =
  | 'unknown_part'        // a part outside the known lists that holds text
  | 'unknown_element'     // a leaf element with text the reader does not know, in a text part
  | 'damaged_part'        // a text part that is not well-formed XML or not in a known encoding
  | 'count_differs'       // the reader's sum and the raw counter's sum differ for a part
  | 'alternate_differs'   // alternate content whose copies hold different text
  | 'internal'            // any error inside the check

export interface CouldNot {
  reason: CouldNotReason
  /** The package path; for unknown_element also the element name, e.g. 'word/document.xml, w14:foo'. */
  where: string
}

/** The reading of one whole file. */
export type WordRead =
  | {
      ok: true
      /** Text parts in paper order: body, headers and footers by section, footnotes, endnotes, comments, unused. */
      parts: ReadPart[]
      /** Paths of parts that are not text of the paper: styles, settings, fonts, theme, pictures and the rest. */
      notText: string[]
      couldNot: CouldNot[]
      /** Old Hindi fonts met, each once, in order. */
      oldFonts: string[]
    }
  | { ok: false; reason: 'damaged' | 'no_document' | 'empty' }

/** The package as the web side unzipped it: every entry of the zip directory, with its bytes, or null when that one
 *  entry could not be inflated. */
export type PackageParts = ReadonlyMap<string, Uint8Array | null>

export type ReadWordParts = (parts: PackageParts) => WordRead

/** The separate counter: strips comments, processing instructions and tags by pattern, unwraps CDATA, decodes
 *  entities, and counts what is left, except runs made only of white space that hold a line end (the layout
 *  between tags). It knows nothing of elements. Null when the bytes are not text it can decode. */
export type RawTextCount = (bytes: Uint8Array) => number | null

// ---------------------------------------------------------------------------------------------------------------
// The comparison.

export type ItemKind =
  | 'changed'           // words removed, added or replaced
  | 'tracked_deleted'   // text marked as deleted in Word (always an item)
  | 'tracked_inserted'  // text inserted with tracking that is also in the compared text: shown as an item too
  | 'comment'           // a comment of the edited file (always an item)
  | 'number_added'      // automatic numbering switched on for a paragraph
  | 'number_removed'
  | 'field_changed'     // a field's kind or a text field's instruction changed
  | 'part_added'        // a whole text part only the edited file has
  | 'part_removed'

/** Marks put on top of an item. They never hide, sort or group anything. */
export type ItemMark = 'date' | 'amount' | 'citation' | 'number' | 'hidden' | 'small'

export interface WordItem {
  /** 0-based, in the order of the list: part order, then place in the part. */
  index: number
  kind: ItemKind
  part: PartKey
  /** 1-based paragraph of the part where the item begins, on each side (the nearest one when a side is empty). */
  paragraph: { draft: number; file: number }
  /** The note, comment or text box the item stands in, when it does. For a note, its id in the notes part. */
  inside?: { kind: 'note' | 'comment' | 'box'; id: string }
  /** The pieces of the draft side and of the file side, exactly as read. */
  draft: Piece[]
  file: Piece[]
  marks: ItemMark[]
  /** For a comment: the words of the edited file it is anchored to. */
  anchoredTo?: string
  /** For field_changed: the field on each side, with its instruction as stored. */
  fields?: { draft?: FieldInfo; file?: FieldInfo }
}

/** One stretch of a compared part: equal on both sides, or an item. Equal stretches keep both sides' pieces, since
 *  equal in comparison (NFC, a calculated field's value) need not be equal as stored. */
export type Stretch =
  | { same: true; draft: Piece[]; file: Piece[] }
  | { same: false; item: number }

export interface ComparedPart {
  key: PartKey
  stretches: Stretch[]
}

export interface WordCompare {
  /** 'none' only when items and couldNot are both empty and both files were read whole. */
  state: 'differences' | 'none' | 'could_not'
  items: WordItem[]
  parts: ComparedPart[]
  /** Of both sides, with the side named. */
  couldNot: (CouldNot & { side: 'draft' | 'file' })[]
  /** Share of the draft's words that stand in the file, in order (0 to 100, rounded down). */
  matchPercent: number
  /** matchPercent below UNLIKE_BELOW: the screen says so first and offers to show the differences anyway. */
  unlike: boolean
  notes: {
    /** Paragraphs with automatic numbering on either side: their numbers are not compared. */
    numberedParagraphs: number
    oldFonts: string[]
    unusedParts: string[]
    counts: { side: 'draft' | 'file'; key: PartKey; path: string; count: PartCount }[]
    notText: string[]
    /** Calculated fields met, whose values were read and not compared. */
    calculatedFields: number
  }
}

/** Below this share of matching words the file is said not to look like this draft's paper. Fixed, tested. */
export const UNLIKE_BELOW = 40

export type CompareWord = (draft: WordRead & { ok: true }, file: WordRead & { ok: true }) => WordCompare

/** Both sides' parts, rebuilt from the result alone: for every key, the pieces (and fields) in order. The proof:
 *  deep-equal to the pieces each side's reader gave, for every test and every generated file. */
export type RebuildPieces = (result: WordCompare) => {
  draft: { key: PartKey; pieces: Piece[] }[]
  file: { key: PartKey; pieces: Piece[] }[]
}

/** Leaf elements with character data that is placement, not text of the paper, by local name and namespace family:
 *  counted as layout, never compared. Any other leaf element with character data in a text part is read as text
 *  (TEXT_ELEMENTS) or is could-not-be-checked. */
export const LAYOUT_ELEMENTS: readonly string[] = [
  'wp:posOffset', 'wp:align', 'wp14:pctWidth', 'wp14:pctHeight', 'wp14:pctPosHOffset', 'wp14:pctPosVOffset',
]

/** Leaf elements whose character data is text of the paper (or a field instruction). */
export const TEXT_ELEMENTS: readonly string[] = ['w:t', 'w:delText', 'm:t', 'a:t', 'w:instrText', 'w:delInstrText']

/** The word of a calculated field shown on both sides in place of its value. Only PAGE, NUMPAGES, SECTIONPAGES and
 *  PAGEREF are ever calculated; the other codes are kept for the screen's words and are compared as text. */
export const CALCULATED_FIELDS: Readonly<Record<string, string>> = {
  PAGE: 'page_number',
  NUMPAGES: 'number_of_pages',
  SECTIONPAGES: 'section_pages',
  PAGEREF: 'page_of',
  DATE: 'date',
  TIME: 'time',
  SAVEDATE: 'saved_date',
  PRINTDATE: 'printed_date',
  CREATEDATE: 'created_date',
  EDITTIME: 'editing_time',
  NUMWORDS: 'number_of_words',
  NUMCHARS: 'number_of_characters',
}
