// P4-CORE-ANNEX: check the annexures before download, and the one rule that labels them.
// Pure TypeScript: no I/O, no clock, no ids. Every label is built from the template by the label maker the caller
// passes in, so no court's naming is written here.
import type * as E from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type * as M from './matter'
import type { CheckAnnexuresFn } from './signatures45'
import { SECTION_CATALOGUE } from './sections'
import { asRead, printedTexts, readings } from './printedTexts'
import { isNewPaperLayout } from './paperLayout'

// The one placeholder a label pattern may hold.
const SLOT = '{n}'

// How many labels we build to look for in the text. A draft never refers to more annexures than this, and the bound
// is a scan limit, not a court-format value: every label itself still comes from the template and the formatter.
const LABEL_SCAN_TO = 500

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Devanagari digits, one code point each, name the same numbers as the Latin ones, so a text or a stored label that
// writes a number in them names the same annexure as one that writes it in the template's own digits. The comparison
// reads them as Latin digits; the filed text and every stored label keep the digits they were written with.
const DEVANAGARI_DIGITS = /[\u0966-\u096F]/g
const latinDigits = (text: string): string =>
  text.replace(DEVANAGARI_DIGITS, (digit) => String.fromCharCode(0x30 + digit.charCodeAt(0) - 0x0966))

// White space of any kind, a line break and letter case between the words of a label do not matter, so a label is read
// the way the file prints it (asRead) and in lower case, and each gap between its words matches any run of white space.
// The digits are read as the Latin ones, so a label the template writes in Devanagari digits matches either spelling.
const labelWords = (label: string): string[] =>
  asRead(latinDigits(label)).trim().toLowerCase().split(' ').filter((word) => word !== '')

// What may stand between two words of a label: white space, a colon, a hyphen or a dash, a slash, an opening bracket or
// a quotation mark, in any mix ("Annexure-1", "Annexure : 1", "Annexure 'A'"), but never a possessive. It may be
// missing after a full stop and before a digit, and nowhere else: that is the shape of a pattern that writes a full
// stop before the number, so such a label reads with the full stop written or left out. A gap is never missing before a
// letter, so no letter label is read out of a longer word, and a full stop of its own ends a sentence and is no gap.
const DASHES = '\\-\\u2010-\\u2015'
const QUOTES = '\'"\\u2018\\u2019\\u201C\\u201D'
const BETWEEN = `[\\s\\u0085\\u180E:/(\\[${QUOTES}${DASHES}]`
const GAP = `(?:(?!['\\u2019]s(?![\\w]))${BETWEEN}+|(?<=\\.)|(?=\\d))`
// One spelling for every way a label is written: only its letters and digits, with a Devanagari digit read as the
// Latin one it names.
const labelKey = (text: string): string => latinDigits(text).replace(/[^\p{L}\p{M}\p{N}]+/gu, '')

// A word of a label, split into its letters and digits and the punctuation between them, so every separator a label
// carries is read the one way GAP already reads a gap.
const WORD_PARTS = /[\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+/gu
const LETTER_OR_DIGIT = /[\p{L}\p{M}\p{N}]/u

// The words and digits of a label, in one case and with the digits read as Latin ones: two labels name the same
// annexure exactly when this is the same for both, and the label itself is never changed by the comparison.
export const labelIdentity = (label: string): string => labelKey(labelWords(label).join(''))
// A word of a label as it may be written: a run of punctuation inside it is read as itself or as a gap, so the label
// the template prints and the way the advocate writes it in a sentence are read alike. "P/1", "P-1", "P.1" and "P 1"
// are one label, and the full stop a pattern puts before the number may be written or left out, with the gap before
// the number written or not. The literal spelling is always read first, so no label the template prints stops being
// found.
const wordPattern = (word: string): string =>
  (word.match(WORD_PARTS) ?? []).map((part) => (LETTER_OR_DIGIT.test(part) ? escapeRegex(part)
    : `(?:${escapeRegex(part)}|${BETWEEN}*)`)).join('')
// A word of a label that is a separator of its own, such as the "-" of "Annexure - {n}": GAP already stands for every
// separator, so it is not asked for a second time. Written that way, one pattern reads "Annexure - II" and
// "Annexure-II" alike, and a pattern where the separator sits inside a word ("Annexure-{n}", or a short word and the
// number with a full stop between them) reads both the same way round.
const SEPARATOR_WORD = /^[^\p{L}\p{M}\p{N}]+$/u
const patternWords = (words: readonly string[]): string[] => {
  const kept = words.filter((word) => !SEPARATOR_WORD.test(word))
  return kept.length === 0 ? [...words] : kept
}
const BEFORE_LABEL = '(?<![\\w])'
// A label sits in a text only as a whole: number 1 is never read out of number 11, out of "1A", out of "1/2" or of "1.2".
const AFTER_LABEL = '(?![\\w]|[-./][\\w])'

// The labels the template builds, as one matcher over the texts and the label each way of writing it belongs to. Longest
// first, so label 1 is never read out of label 11.
interface LabelScan { matcher: RegExp; labelOfText: ReadonlyMap<string, string>; lists: ListScan | null }

const scanCache = new WeakMap<(n: number) => string, LabelScan | null>()
const labelScan = (labelOf: (n: number) => string): LabelScan | null => {
  if (scanCache.has(labelOf)) return scanCache.get(labelOf) ?? null
  const built = buildLabelScan(labelOf)
  scanCache.set(labelOf, built)
  return built
}
const buildLabelScan = (labelOf: (n: number) => string): LabelScan | null => {
  const forms: { length: number; pattern: string; words: string[] }[] = []
  const labelOfText = new Map<string, string>()
  for (let n = 1; n <= LABEL_SCAN_TO; n += 1) {
    const parts = labelWords(labelOf(n))
    if (parts.length === 0) continue
    const read = labelKey(parts.join(''))
    // The short word a number in words may begin with is not the annexure a letter style would call NO.
    if (read === '' || parts.at(-1) === 'no' || labelOfText.has(read)) continue
    labelOfText.set(read, labelOf(n))
    const words = patternWords(parts)
    forms.push({ length: parts.join('').length, pattern: words.map(wordPattern).join(GAP), words })
  }
  if (forms.length === 0) return null
  forms.sort((a, b) => b.length - a.length)
  // Every label of one template shares its fixed words before the number, so
  // one matcher tries that prefix once and then numbers only the differing words. A matcher with each label written
  // out in full tries every label at every character of the text.
  let shared = forms[0]?.words.length ?? 0
  for (const form of forms) {
    let at = 0
    while (at < shared && at < form.words.length && form.words[at] === forms[0]?.words[at]) at += 1
    shared = at
  }
  // A form naming only the shared words is left in the plain list, where its place in the order stands as before.
  if (forms.some((form) => form.words.length <= shared)) shared = 0
  let body = forms.map((form) => form.pattern).join('|')
  if (shared > 0) {
    const prefix = (forms[0]?.words.slice(0, shared) ?? []).map(wordPattern).join(GAP)
    const rest = forms.map((form) => form.words.slice(shared).map(wordPattern).join(GAP))
    body = `${prefix}${GAP}(?:${rest.join('|')})`
  }
  // The matcher is global and kept with the scan, so it is shared: it is only used through matchAll (which works on a
  // copy) after lastIndex is set to 0, never with test or exec.
  return { matcher: new RegExp(`${BEFORE_LABEL}(?:${body})${AFTER_LABEL}`, 'g'),
    labelOfText, lists: listScan(labelOf) }
}

// Several annexures named at once: "Annexures P-1 and P-2", "Annexure Nos. 1, 2 and 4", "Annexures 1 to 3". The words
// before the number may stand in the plural; the numbers follow one another with a comma, a joining word or a range.
interface ListScan { head: RegExp; item: RegExp; full: ReadonlyMap<string, number>; bare: ReadonlyMap<string, number>;
  /** Writes every spelling of the letters before a number ("P 1", "P1") the way the template writes them. */
  prefixed: (read: string) => string;
  /** The same write on text that keeps its case, so a letter label can be compared with the letters the template prints. */
  prefixedRaw: (raw: string) => string;
  labelOf: (n: number) => string }

// The letters a number is written in, in the case the text shows them.
const LETTER_OR_MARK = /[\p{L}\p{M}]/u
// The letters at the end of a piece of text (a label or a token as written), after its last separator.
const trailingLetters = (text: string): string =>
  (text.trim().replace(/[^\p{L}\p{M}\p{N}]+$/u, '').match(/[\p{L}\p{M}]+$/u) ?? [''])[0]
// The letters of the number in a label as the template prints it: its last word, after its last separator.
const printedNumberLetters = (label: string): string => trailingLetters(label)
// Writes a matched prefix of a label in the case the match was written, keeping the shape of the template's prefix.
const recasePrefix = (matched: string, shape: string): string => {
  const letters = [...matched].filter((ch) => LETTER_OR_MARK.test(ch))
  let at = 0
  return [...shape].map((ch) => (LETTER_OR_MARK.test(ch) ? letters[at++] ?? ch : ch)).join('')
}

// How far one list of numbers is followed, in characters.
const LIST_REACH = 4000
const NUMBER_WORD = /^nos?\.?$/
const LIST_JOIN = /^\s*(,\s*(?:and|or|&)|,|&|and(?=\s)|or(?=\s)|to(?=\s)|-|\u2013|\u2014)\s*/u

const listScan = (labelOf: (n: number) => string): ListScan | null => {
  // A separator of its own is no word of the label: the words before the number are asked for once, "Annexures - 1"
  // and "Annexures 1" alike.
  const words = patternWords(labelWords(labelOf(1)))
  const second = patternWords(labelWords(labelOf(2)))
  const before = words.slice(0, -1)
  const first = words.at(-1) ?? ''
  const next = second.at(-1) ?? ''
  if (before.length === 0 || before.join(' ') !== second.slice(0, -1).join(' ')) return null
  // What every number of this template starts with, such as the "p-" of "p-1".
  let shared = 0
  while (shared < first.length - 1 && shared < next.length - 1 && first[shared] === next[shared]) shared += 1
  const full = new Map<string, number>()
  const bare = new Map<string, number>()
  for (let n = 1; n <= LABEL_SCAN_TO; n += 1) {
    const tail = labelWords(labelOf(n)).at(-1) ?? ''
    if (!full.has(tail)) full.set(tail, n)
    const closed = tail.replace(/-/g, '')
    if (!full.has(closed)) full.set(closed, n)
    if (!bare.has(tail.slice(shared))) bare.set(tail.slice(shared), n)
  }
  // A full stop after an ordinary word ends a sentence; it belongs to the label only after a short form.
  const word = (w: string): string =>
    `${escapeRegex(w.replace(/\.$/, ''))}(s?)${w.endsWith('.') || NUMBER_WORD.test(w) ? '\\.?' : ''}`
  // "No." may be written or left out before a number in digits, whatever the template prints.
  const named = before.filter((w) => !NUMBER_WORD.test(w))
  const numbered = /\d/.test(first) && named.length > 0
  const heads = named.length === 0 ? `${before.map(word).join(GAP)}${GAP}`
    : `${named.map(word).join(GAP)}${GAP}(?:no(s?)\\.${numbered ? '?' : ''}${GAP})?`
  // A later item may repeat the words of the label, or only its "No.".
  const again = `(?:${heads.replace(/\(s\?\)/g, 's?')}|no(?:s?)\\.${GAP}|${numbered ? `nos?\\.?${GAP}` : '(?!)'})?`
  const prefix = first.slice(0, shared)
  const letters = prefix.replace(/[^\p{L}]+$/u, '')
  const spelled = numbered && /^\p{L}+$/u.test(letters) ? new RegExp(`${BEFORE_LABEL}${letters}${BETWEEN}*(?=\\d)`, 'gu') : null
  const spelledRaw = spelled === null ? null : new RegExp(spelled.source, 'giu')
  return { prefixed: (read) => (spelled === null ? read : read.replace(spelled, prefix)),
    prefixedRaw: (raw) => (spelledRaw === null ? raw : raw.replace(spelledRaw, (matched) => recasePrefix(matched, prefix))),
    // Global and shared with every read of this template: used only through matchAll after lastIndex = 0.
    head: new RegExp(`${BEFORE_LABEL}${heads}`, 'g'),
    item: new RegExp(`^[(\\[${QUOTES}]*${again}[(\\[${QUOTES}]*([^\\s,;:&()\u2013\u2014]+)[)\\]${QUOTES}]*`, 'u'), full, bare, labelOf }
}

const hasUpperCase = (text: string): boolean => text !== text.toLowerCase()
// Common words that a sentence writes after the word Annexure, and that are short letter labels of a long list.
const ORDINARY_WORDS = new Set(['is', 'in', 'of', 'on', 'or', 'as', 'at', 'be', 'by', 'do', 'to', 'it', 'if',
  'so', 'my', 'we', 'he', 'me', 'us', 'am', 'an', 'the', 'and', 'are', 'was', 'for', 'not', 'but',
  'had', 'has', 'his', 'her', 'its', 'our', 'you', 'all', 'any', 'can', 'may', 'who', 'why', 'how'])
// A number written in letters must keep the case the template prints for it: the word "is" of a sentence is no label IS.
// A template that prints its number in lower case (roman ii) is read in any case, as it always was. A common word
// that is also a label of a long list counts only when the list of the matter carries that label.
const caseKept = (rawText: string, label: string, known: ReadonlySet<string>): boolean => {
  const written = trailingLetters(rawText)
  if (written.length === 0) return true
  const printed = printedNumberLetters(label)
  if (!hasUpperCase(printed) || printed === written) return true
  if (!ORDINARY_WORDS.has(written)) return true
  return known.has(labelIdentity(label))
}

const listedLabels = (text: string, raw: string, scan: ListScan, known: ReadonlySet<string>): string[] => {
  const out: string[] = []
  const read = scan.prefixed(text)
  const rawText = scan.prefixedRaw(raw)
  scan.head.lastIndex = 0
  for (const match of read.matchAll(scan.head)) {
    const plural = match.slice(1).some((ending) => ending === 's')
    const from0 = match.index + match[0].length
    let rest = read.slice(from0, from0 + LIST_REACH)
    let rawRest = rawText.slice(from0, from0 + LIST_REACH)
    let previous: number | null = null
    let range = false
    let opening = true
    for (;;) {
      const item = scan.item.exec(rest)
      if (item === null) break
      const captured = item[1] ?? ''
      const token = captured.replace(/[.'"\u2019\u201D\]]+$/u, '')
      const rawToken = rawRest.slice(item[0].indexOf(captured), item[0].indexOf(captured) + captured.length)
      // "1-3" is one token: a range of two numbers, unless the whole token is a number of this template.
      const pair = /^(.*?\d)-(.+)$/.exec(token) ?? /^(.+?)-([^-]+)$/.exec(token)
      const numberOf = (text: string): number | undefined => scan.full.get(text) ?? (plural || opening || range ? scan.bare.get(text) : undefined)
      const whole = numberOf(token)
      const from = whole ?? (pair === null ? undefined : numberOf(pair[1] ?? ''))
      const to = whole ?? (pair === null ? undefined : numberOf(pair[2] ?? '') ?? scan.bare.get(pair[2] ?? ''))
      if (from === undefined || to === undefined) break
      if (whole !== undefined) {
        if (!caseKept(rawToken, scan.labelOf(whole), known)) break
      } else if (pair !== null) {
        const rawPair = /^(.*?\d)-(.+)$/.exec(rawToken) ?? /^(.+?)-([^-]+)$/.exec(rawToken)
        if (rawPair === null || !caseKept(rawPair[1] ?? '', scan.labelOf(from), known)
          || !caseKept(rawPair[2] ?? '', scan.labelOf(to), known)) break
      }
      const start: number = range && previous !== null && previous < from ? previous : from
      for (let n = start; n <= Math.max(from, to); n += 1) out.push(scan.labelOf(n))
      previous = to
      opening = false
      rest = rest.slice(item[0].length)
      rawRest = rawRest.slice(item[0].length)
      const join = LIST_JOIN.exec(rest)
      if (join === null) break
      range = /^(?:to|-|\u2013|\u2014)$/u.test((join[1] ?? '').trim())
      rest = rest.slice(join[0].length)
      rawRest = rawRest.slice(join[0].length)
    }
  }
  return out
}

// True when a text speaks of an annexure at all, in the template's own word, a usual short form or a usual misspelling,
// so the place can be shown to the advocate even when its number could not be read. No number depends on it.
const wordCache = new WeakMap<(n: number) => string, RegExp>()
const annexureWord = (labelOf: (n: number) => string): RegExp => {
  const cached = wordCache.get(labelOf)
  if (cached !== undefined) return cached
  const built = buildAnnexureWord(labelOf)
  wordCache.set(labelOf, built)
  return built
}
const buildAnnexureWord = (labelOf: (n: number) => string): RegExp => {
  const own = (labelWords(labelOf(1))[0] ?? '').replace(/[^\p{L}\p{M}]+/gu, '')
  const words = ['ann?e?x(?:t?ure?s?|es|s)?', 'ann\\.?(?=\\s*(?:no|\\d))', 'अनुलग्नक(?:ों)?',
    // The annexure step and the hearing sheet call it this in Hindi, so the advocate writes it in sentences too.
    'संलग्नक(?:ों)?', ...(own.length > 1 ? [`${own}s?`] : [])]
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${words.join('|')})(?![\\p{L}\\p{M}])`, 'u')
}

// Every label one text names, once each, in the order they are read. The text is read with its Devanagari digits as
// Latin ones, so a number is matched however it is written, and the text itself is never changed.
const labelsIn = (text: string, scan: LabelScan, known: ReadonlySet<string>): string[] => {
  const found = new Set<string>()
  for (const reading of readings(text)) {
    const raw = latinDigits(reading.replace(/[\u2010\u2011]/g, '-'))
    const read = raw.toLowerCase()
    scan.matcher.lastIndex = 0
    for (const match of read.matchAll(scan.matcher)) {
      const label = scan.labelOfText.get(labelKey(match[0]))
      if (label === undefined) continue
      const rawMatch = raw.length === read.length ? raw.slice(match.index, match.index + match[0].length) : match[0]
      if (caseKept(rawMatch, label, known)) found.add(label)
    }
    if (scan.lists !== null) for (const label of listedLabels(read, raw, scan.lists, known)) found.add(label)
  }
  return [...found]
}

// The labels the template builds, numbered from 1 to the scan limit. The caller owns the template and the formatter,
// so this file still names no court.
const makers = new WeakMap<(n: number, style: unknown) => string, Map<string, (n: number) => string>>()
const MAKERS_PER_FORMAT = 32
// A style is keyed by its own plain fields (text, number, true or false, null). A style that carries anything else,
// such as a nested object or a function, is never kept, since its key could not tell two such styles apart.
const plainStyleKey = (style: unknown): string | null => {
  if (style === null || style === undefined) return String(style)
  if (typeof style !== 'object') return typeof style === 'function' ? null : `${typeof style}:${String(style)}`
  if (Array.isArray(style)) return null
  const fields: [string, unknown][] = []
  for (const name of Object.keys(style).sort()) {
    const value = (style as Record<string, unknown>)[name]
    if (value !== null && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return null
    fields.push([name, value])
  }
  return JSON.stringify(fields)
}
export const annexureLabelMaker = <S>(pattern: string, format: (n: number, style: S) => string,
  style: S): ((n: number) => string) => {
  const make = (n: number): string => pattern.split(SLOT).join(format(n, style))
  const styleKey = plainStyleKey(style)
  if (styleKey === null) return make
  const key = `${pattern}\u0000${styleKey}`
  let byKey = makers.get(format as (n: number, style: unknown) => string)
  if (byKey === undefined) {
    byKey = new Map()
    makers.set(format as (n: number, style: unknown) => string, byKey)
  }
  const kept = byKey.get(key)
  if (kept !== undefined) return kept
  // Bounded: a long sitting with many styles starts the list again rather than keep every one.
  if (byKey.size >= MAKERS_PER_FORMAT) byKey.clear()
  byKey.set(key, make)
  return make
}

// One text that names an annexure, with the place the advocate finds it at. The place is plain words for every kind of
// text ("List of dates, row 2"); sectionId and paragraphId say the same place to the code, and sectionId is null where
// the place is not a paragraph of the body (the annexure list, the case details, a written answer).
interface ReferenceText { text: string; place: string; sectionId: M.SectionId | null; paragraphId: string }

// A place in a text in force that names an annexure. One place counts once per label. An empty label: the text speaks of
// an annexure, and its number could not be read.
export interface AnnexureReference { label: string; place: string; sectionId: M.SectionId | null; paragraphId: string }

const SECTION_IDS = new Set<string>(SECTION_CATALOGUE.map((spec) => spec.id))
const asSectionId = (id: string): M.SectionId | null => (SECTION_IDS.has(id) ? id as M.SectionId : null)

// The rows of the annexure list that are readable rows at all: an entry that is not an object or holds no text id is
// a damaged row and is dropped on its own (annexureRuleFormat.ts, decisions 2 and 7), never a throw.
const annexureRows = (m: M.MatterBodyV1): M.Annexure[] => {
  if (!Array.isArray(m.annexures)) return []
  const rows: M.Annexure[] = []
  for (const entry of m.annexures as readonly unknown[]) {
    if (entry === null || typeof entry !== 'object') continue
    if (typeof (entry as { id?: unknown }).id !== 'string') continue
    rows.push(entry as M.Annexure)
  }
  return rows
}

// The label of one row as text, or nothing when a damaged row holds no text there.
const rowLabel = (annexure: M.Annexure): string => (typeof annexure.label === 'string' ? annexure.label : '')

// The label the index or the list of dates prints for one annexure, read from the list itself: the row's own business,
// never a reference to it.
const labelOfAnnexure = (m: M.MatterBodyV1, id: string | null): string => {
  if (id === null || !Array.isArray(m.annexures)) return ''
  const row = m.annexures.find((annexure) => annexure !== null && typeof annexure === 'object' && annexure.id === id)
  return row === undefined || row === null || typeof row.label !== 'string' ? '' : row.label
}

// The one text of a row that is the label the row prints in its own column, or -1 when the row prints no own label.
// The index prints its own label first and a row of the list of dates prints it last, in the order printedTexts reads
// them. Neither column is a text that names another annexure's number, so neither is a reference.
const ownLabelPlace = (m: M.MatterBodyV1, sectionId: string, itemId: string, texts: readonly string[]): number => {
  if (sectionId === 'index') {
    const label = labelOfAnnexure(m, itemId)
    return label !== '' && texts[0] === label ? 0 : -1
  }
  if (sectionId === 'list_of_dates') {
    const entry = m.chronology.find((row) => row.id === itemId)
    const label = labelOfAnnexure(m, entry?.annexureId ?? null)
    const last = texts.length - 1
    return label !== '' && texts[last] === label ? last : -1
  }
  return -1
}

// The texts one document prints, in the order it prints them, with each row's own label column left out. Every
// component is read as printed: the one list must not depend on which template a caller happens to hold, and a number
// kept one time too many never changes a document behind a sentence.
const printedReferences = (m: M.MatterBodyV1, document: M.DocumentId): ReferenceText[] => {
  // The printed texts read the list themselves, so a damaged entry is left out before they are asked: the good rows
  // print exactly as they did.
  const kept = annexureRows(m)
  const body = kept.length === (Array.isArray(m.annexures) ? m.annexures.length : 0) ? m : { ...m, annexures: kept }
  const rows = new Map<string, { place: string; sectionId: string; itemId: string; texts: string[] }>()
  const order: string[] = []
  for (const printed of printedTexts(body, document, null)) {
    const key = `${printed.sectionId}\u0000${printed.itemId}`
    const row = rows.get(key)
    if (row === undefined) {
      rows.set(key, { place: printed.place, sectionId: printed.sectionId, itemId: printed.itemId, texts: [printed.text] })
      order.push(key)
    } else {
      row.texts.push(printed.text)
    }
  }
  const out: ReferenceText[] = []
  for (const key of order) {
    const row = rows.get(key)
    if (row === undefined) continue
    const own = ownLabelPlace(body, row.sectionId, row.itemId, row.texts)
    row.texts.forEach((text, at) => {
      if (at === own) return
      out.push({ text, place: row.place, sectionId: asSectionId(row.sectionId), paragraphId: row.itemId })
    })
  }
  return out
}

// The place each written answer is shown at, in the interview's own words.
const ANSWER_PLACES: Readonly<Record<M.InterviewKey, string>> = {
  territorial_jurisdiction: 'Territorial jurisdiction, written answer',
  maintainability_alternative_remedy: 'Maintainability and alternative remedy, written answer',
  delay: 'Delay, written answer',
  earlier_proceedings: 'Earlier proceedings, written answer',
  necessary_parties: 'Necessary parties, written answer',
  urgency: 'Urgency, written answer',
  deponent_authority: "Deponent's authority, written answer",
  filed_under: 'Filed under, written answer',
  appeal_late: 'Late appeal, written answer',
}

// The texts the advocate typed that a draft later repeats: a section drafted from one of them prints the number it
// names, so the annexure behind that number must not change while the text holds it.
const typedReferences = (m: M.MatterBodyV1): ReferenceText[] => {
  const out: ReferenceText[] = []
  m.facts.forEach((fact, at) => out.push({ text: fact.text, place: `Facts, row ${String(at + 1)}`,
    sectionId: 'facts', paragraphId: fact.id }))
  if (m.bareFacts.trim() !== '') {
    out.push({ text: m.bareFacts, place: 'Bare facts, typed text', sectionId: 'facts', paragraphId: 'bare_facts' })
  }
  if (m.impugnedOrder !== null && m.impugnedOrder.text.trim() !== '') {
    out.push({ text: m.impugnedOrder.text, place: 'Impugned order, typed text', sectionId: 'facts', paragraphId: 'impugned_order' })
  }
  if (m.reliefSought.trim() !== '') {
    out.push({ text: m.reliefSought, place: 'Relief sought, typed text', sectionId: 'prayer', paragraphId: 'relief_sought' })
  }
  if (m.stay.interimRelief.trim() !== '') {
    out.push({ text: m.stay.interimRelief, place: 'Interim relief, typed text', sectionId: 'stay_application',
      paragraphId: 'interim_relief' })
  }
  for (const answer of m.interview) {
    if (answer.notApplicable || answer.answer.trim() === '') continue
    out.push({ text: answer.answer, place: ANSWER_PLACES[answer.key], sectionId: null, paragraphId: answer.key })
  }
  const answered = m.questions.filter((question) => question.status === 'answered' && question.answer !== null)
  answered.forEach((question, at) => {
    const row = String(at + 1)
    if (question.text.trim() !== '') {
      out.push({ text: question.text, place: `Answered questions, row ${row}, question`, sectionId: null,
        paragraphId: `${question.id}-question` })
    }
    out.push({ text: question.answer ?? '', place: `Answered questions, row ${row}, answer`, sectionId: null,
      paragraphId: question.id })
  })
  return out
}

// A reply names the annexures of the paper it answers (a counter affidavit those "to the writ petition").
// Those are the other side's: they are not on this list and they take no number from it. Only a numbered annexure
// followed at once by "to" or "of" and the full name of that paper is read so. Every other wording still counts, a bare
// "petition" and the Hindi forms included: they are also said of this side's own papers ("the petition to vacate the
// stay", "सत्य प्रति शपथपत्र के"), and a missed annexure is worse than one asked about too often.
const ANSWERED_PAPER: Readonly<Record<string, string>> = {
  counter_affidavit: String.raw`writ\s+petition`,
  writ_rejoinder_affidavit: String.raw`counter[\s-]+affidavit`,
  replication: String.raw`written\s+statement`,
  rejoinder: 'replication',
}
const ANNEXURE_NUMBER = String.raw`(?:[A-Z]{1,3}[-/ ]?)?[0-9\u0966-\u096F]{1,4}`
// The written statement is never the document drafted here, so its annexures take no number from this list.
// "The reply" is not read so: a counter affidavit, a replication or an answer to an application calls itself that, and
// its own annexure would be missed.
const OTHER_PAPER = String.raw`written\s+statements?`
const withoutAnswered = (docTypeId: string | undefined): ((reference: ReferenceText) => ReferenceText) => {
  const paper = docTypeId === undefined ? undefined : ANSWERED_PAPER[docTypeId]
  // Some High Courts call the respondent's own reply to a writ a written statement.
  const papers = paper === undefined ? OTHER_PAPER : docTypeId === 'counter_affidavit' ? paper : `${paper}|${OTHER_PAPER}`
  const mark = String.raw`(?<![\p{L}\p{N}])(?:annexures?|annex\.)[\s.:\-\u2013]*(?:(?:nos?|numbers?)[\s.:\-\u2013]*)?`
    + `${ANNEXURE_NUMBER}(?:\\s*(?:,|and|&)\\s*${ANNEXURE_NUMBER}|\\s+to\\s+${ANNEXURE_NUMBER}`
    + `|\\s*[-\\u2013\\u2014]\\s*${ANNEXURE_NUMBER})*`
  const theirs = new RegExp(mark + String.raw`\s+(?:to|of)\s+the\s+(?:(?:said|aforesaid|aforementioned)\s+)?(?:` + papers + ')'
    + String.raw`(?![\p{L}\p{N}])`, 'giu')
  return (reference) => ({ ...reference, text: reference.text.replace(theirs, ' ') })
}

// The text speaks of an annexure unless the word is only followed by an ordinary word of a sentence, as in
// "The Annexure is filed."; a number, a possessive or another word still shows the place.
const speaksOfAnnexure = (reading: string, word: RegExp): boolean => {
  for (const match of reading.matchAll(new RegExp(word.source, 'gu'))) {
    const next = /^\s+([\p{L}\p{M}]+)/u.exec(reading.slice(match.index + match[0].length))?.[1]?.toLowerCase()
    if (next === undefined || !ORDINARY_WORDS.has(next)) return true
  }
  return false
}

// The texts of a matter that can name an annexure: every text the documents print, and every text the advocate typed
// that a draft repeats.
const referenceTexts = (m: M.MatterBodyV1): ReferenceText[] => {
  const own = m.docTypeId === undefined || m.docTypeId === 'petition' || m.docTypeId === 'stay' ? [] : [m.docTypeId]
  return [...['petition', 'stay', ...own].flatMap((document) => printedReferences(m, document)), ...typedReferences(m)]
    .map(withoutAnswered(m.docTypeId))
}

// The scan every caller shares: every text the documents print, and every text the advocate typed that a draft
// repeats, read the way the file prints them. The list, the numbering, the import of a PDF and the check all read this
// one list, so no place can number an annexure differently.
export const annexureReferences = (m: M.MatterBodyV1, labelOf: (n: number) => string): AnnexureReference[] => {
  const scan = labelScan(labelOf)
  const references: AnnexureReference[] = []
  if (scan === null) return references
  const texts = referenceTexts(m)
  const seen = new Set<string>()
  const word = annexureWord(labelOf)
  const known = new Set(annexureRows(m).map((annexure) => labelIdentity(rowLabel(annexure))))
  for (const text of texts) {
    const labels = labelsIn(text.text, scan, known)
    if (labels.length === 0 && readings(text.text).some((reading) => speaksOfAnnexure(reading.toLowerCase(), word))) labels.push('')
    for (const label of labels) {
      const key = `${label}\u0000${text.place}\u0000${text.paragraphId}`
      if (seen.has(key)) continue
      seen.add(key)
      references.push({ label, place: text.place, sectionId: text.sectionId, paragraphId: text.paragraphId })
    }
  }
  return references
}

// What the list needs to know after the rule has run: the labels in force, the places that refer to a label, whether
// the labels differ from the list order, and the number a new annexure must take.
export interface AnnexureNumbering {
  annexures: M.Annexure[]
  references: readonly AnnexureReference[]
  referencedLabels: readonly string[]
  labelsInForce: boolean
  differs: boolean
  nextNumber: number
}

/** The highest number a list carries. The matter keeps the highest one ever used, so a removed number never comes back. */
export const highestNumber = (annexures: readonly M.Annexure[], labelOf: (n: number) => string): number => {
  const numbers = numbersByLabel(labelOf)
  return annexures.reduce((highest, annexure) => Math.max(highest, numberOfLabel(numbers, annexure.label) ?? 0), 0)
}

// The numbers the template's labels carry, so a stored label can be read back as the number it was written with.
// The map must reach past any list a file holds: a number it cannot read back is a number a new row may be given twice.
const NUMBER_SCAN_TO = 2000

// A label read as its words and their digits, without the number word a template may write or leave out: a stored
// "Annexure 2" and a template that writes the same label with the number word "No." between them name the same number
// of the same list. Letters and roman numbers are read the same way, in one case and without spacing.
const numberKeyOfLabel = (label: string): string =>
  labelWords(label.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')).filter((word) => !NUMBER_WORD.test(word)).join('')

// The number a stored label carries, or undefined: the exact spelling of the template first, then its words.
const numberOfLabel = (numbers: ReadonlyMap<string, number>, label: string): number | undefined =>
  numbers.get(label) ?? numbers.get(numberKeyOfLabel(label))

const numbersCache = new WeakMap<(n: number) => string, Map<string, number>>()
const numbersByLabel = (labelOf: (n: number) => string): Map<string, number> => {
  const cached = numbersCache.get(labelOf)
  if (cached !== undefined) return cached
  const built = buildNumbersByLabel(labelOf)
  numbersCache.set(labelOf, built)
  return built
}
const buildNumbersByLabel = (labelOf: (n: number) => string): Map<string, number> => {
  const numbers = new Map<string, number>()
  for (let n = 1; n <= NUMBER_SCAN_TO; n += 1) {
    const label = labelOf(n)
    if (label.length === 0) continue
    if (!numbers.has(label)) numbers.set(label, n)
    const key = numberKeyOfLabel(label)
    if (key !== '' && !numbers.has(key)) numbers.set(key, n)
  }
  return numbers
}

// The one rule every caller uses.
// A label that exists stays with its annexure, whatever the texts say: a move changes the order of the list and of the
// index, never a number, and removing one leaves a gap. No reader finds every way a text can name an annexure, so no
// number may depend on what was found. Only the advocate's own second press (renumberInOrder) changes a number. A new
// annexure takes the next number that was never used: not in the list, not in a text that was read, and not by an
// annexure that was removed since (`used`, kept in the matter), because a text nobody could read may still name it.
export const numberAnnexures = (annexures: readonly M.Annexure[], references: readonly AnnexureReference[],
  labelOf: (n: number) => string, used = 0): AnnexureNumbering => {
  const referencedLabels: string[] = []
  for (const reference of references) {
    if (reference.label !== '' && !referencedLabels.includes(reference.label)) referencedLabels.push(reference.label)
  }
  const labelsInForce = references.length > 0

  const numbers = numbersByLabel(labelOf)
  let highest = used
  // A stored label counts whatever way the template writes it now, so a row written under an earlier label pattern
  // still holds its number under one that now names the number word too, and no new row is given it again. The stored
  // label itself never changes here.
  const note = (label: string): void => {
    const n = numberOfLabel(numbers, label)
    if (n !== undefined && n > highest) highest = n
  }
  // A number a sentence names is used even when no row carries it yet.
  for (const label of referencedLabels) note(label)

  const keep: boolean[] = []
  const taken = new Set<string>()
  for (const annexure of annexures) {
    const label = annexure.label
    // Two spellings of one number, in either script, are one label: the second row takes a number of its own.
    const identity = labelIdentity(label)
    const known = label !== '' && !taken.has(identity)
    if (known) {
      taken.add(identity)
      note(label)
    }
    keep.push(known)
  }

  const resolved = annexures.map((annexure, index) => {
    if (keep[index] === true) return { ...annexure, label: annexure.label }
    highest += 1
    return { ...annexure, label: labelOf(highest) }
  })

  return {
    annexures: resolved, references, referencedLabels, labelsInForce,
    differs: resolved.some((annexure, index) => labelIdentity(annexure.label) !== labelIdentity(labelOf(index + 1))),
    nextNumber: highest + 1,
  }
}

// The list as the screen shows it and the file prints it. Stored labels are shown as they are, also when the last text
// that referred to them is gone: they change only when the list itself is changed. Only a list with a missing or a
// repeated label is completed here.
export const annexuresToRead = (annexures: M.Annexure[], references: readonly AnnexureReference[],
  labelOf: (n: number) => string, used = 0): M.Annexure[] => {
  // A missing or a repeated number is read the same way the list itself reads it: two spellings of one number are one
  // label, so both have to be completed.
  const labels = new Set(annexures.map((annexure) => labelIdentity(annexure.label)))
  if (labels.size === annexures.length && !labels.has('')) return annexures
  // A stored label stays with its row. A missing or repeated label takes the next number no row carries, past the
  // numbers of removed annexures: a number only a sentence names is not reserved here, because the row being
  // completed may be the very annexure that sentence names.
  const numbers = numbersByLabel(labelOf)
  const keep: boolean[] = []
  const takenLabels = new Set<string>()
  const takenNumbers = new Set<number>()
  for (const annexure of annexures) {
    const identity = labelIdentity(annexure.label)
    const known = annexure.label !== '' && !takenLabels.has(identity)
    if (known) {
      takenLabels.add(identity)
      const n = numberOfLabel(numbers, annexure.label)
      if (n !== undefined) takenNumbers.add(n)
    }
    keep.push(known)
  }
  let next = Math.max(used, highestNumber(annexures, labelOf)) + 1
  return annexures.map((annexure, index) => {
    if (keep[index] === true) return { ...annexure, label: annexure.label }
    while (takenNumbers.has(next)) next += 1
    const label = labelOf(next)
    takenNumbers.add(next)
    return { ...annexure, label }
  })
}

// The advocate's second press: number the list in this order again. Every number whose annexure changes is named, so
// the caller can point at the sentences that must be corrected.
export interface AnnexureRenumbering {
  annexures: M.Annexure[]
  changed: readonly { label: string; wasId: string | null; nowId: string | null }[]
}

export const renumberInOrder = (annexures: readonly M.Annexure[],
  labelOf: (n: number) => string): AnnexureRenumbering => {
  // A number is the same number however its digits are written, so the list before and after is read through the words
  // and digits of every label: a stored Devanagari label and the template's Latin one are one number.
  const ownerBefore = new Map<string, { id: string; label: string }>()
  for (const annexure of annexures) {
    const identity = labelIdentity(annexure.label)
    if (annexure.label !== '' && !ownerBefore.has(identity)) ownerBefore.set(identity, { id: annexure.id, label: annexure.label })
  }
  const resolved = annexures.map((annexure, index) => ({ ...annexure, label: labelOf(index + 1) }))
  const ownerAfter = new Map<string, { id: string; label: string }>()
  for (const annexure of resolved) {
    const identity = labelIdentity(annexure.label)
    if (!ownerAfter.has(identity)) ownerAfter.set(identity, { id: annexure.id, label: annexure.label })
  }

  const numbers = numbersByLabel(labelOf)
  const identities = [...new Set([...ownerBefore.keys(), ...ownerAfter.keys()])]
  const rank = (identity: string): number =>
    numberOfLabel(numbers, (ownerBefore.get(identity) ?? ownerAfter.get(identity))?.label ?? '') ?? Number.MAX_SAFE_INTEGER
  identities.sort((a, b) => rank(a) - rank(b))
  const changed: { label: string; wasId: string | null; nowId: string | null }[] = []
  for (const identity of identities) {
    const before = ownerBefore.get(identity) ?? null
    const after = ownerAfter.get(identity) ?? null
    if (before?.id === after?.id) continue
    // The number in the template's own spelling, so the caller can point at the sentences that print it.
    const number = numberOfLabel(numbers, (before ?? after)?.label ?? '')
    changed.push({ label: number === undefined ? (before ?? after)?.label ?? '' : labelOf(number),
      wasId: before?.id ?? null, nowId: after?.id ?? null })
  }
  return { annexures: resolved, changed }
}

const queryFor = (status: E.AnnexureStatus, label: string): string | null => {
  switch (status) {
    case 'attached':
      return null
    case 'not_attached':
      return `${label} is on the list, but no copy is attached. Attach a copy before the draft is downloaded.`
    case 'scanned_not_read':
      return `${label} is attached as a scanned file, so its text could not be read. Check the page it belongs to by hand.`
    case 'referenced_not_listed':
      return `The text refers to ${label}, which is not on the annexure list. Add it to the list with its copy, or take the reference out of the text.`
    case 'listed_not_referenced':
      return `${label} is on the annexure list, but no section refers to it. Refer to it in the text, or take it off the list.`
  }
}

// A Hindi mark in a sentence, "अनुलग्नक 2" or "संलग्नक संख्या २", read for the check before download ONLY: numbering and
// renumbering read no number from it, and no sentence is ever rewritten. It is read only where the marks of the court
// format are an annexure word and a plain number, and only when what stands around the number leaves no doubt. A list,
// a range, a letter or sub-mark, a count ("5 पृष्ठ", "कुल अनुलग्नक 5", "याचिका के साथ अनुलग्नक 5 हैं"), a date and an
// annexure of another paper ("प्रति शपथपत्र का अनुलग्नक 2") give nothing.
const PLAIN_MARK = /^(?:annexure|annex\.?|अनुलग्नक|संलग्नक)[\s.:\-\u2013\u2014]*(?:no\.?|संख्या|क्रमांक|सं\.?)?[\s.:\-\u2013\u2014]*1$/iu
const SPACE = '[ \\t\\u00a0]'
// What may follow the number. Anything not named here leaves the mark unread.
const HINDI_AFTER = [
  `${SPACE}{0,3}\\.?\\s{0,3}$`,
  '\\s{0,3}[।;)\\]\'"\\u2019\\u201D?!]',
  '\\s{0,3}:(?!\\s{0,3}\\d)',
  '\\s{0,3},(?!\\s{0,3}(?:\\d|और|तथा|एवं|व\\s|या))',
  `${SPACE}{1,3}\\((?![^\\s)]{1,2}\\))`,
  '\\s{1,3}(?:(?:के|का|की|में|पर|को|देखें|देखिए|द्वारा|असत्य|सत्य)|से(?!\\s{0,3}(?:\\d|लेकर|अधिक|ज़्यादा|ज्यादा|कम))'
    + '|(?:और|तथा|एवं|व|या)(?!\\s{0,3}\\d))(?![\\p{L}\\p{M}])',
  `\\s{1,3}नहीं(?=${SPACE}{0,3}(?:(?:है|था|थी|हैं|थे|लगाया|लगाई|लगाए|गया|गई|गए|मिला|मिली|मिले|होना|हुआ|हुई)(?![\\p{L}\\p{M}])|[।;!?]|$))`,
  `\\s{1,3}मौजूद(?=${SPACE}{0,3}(?:नहीं|है|था|थी|हैं|थे)(?![\\p{L}\\p{M}]))`,
].join('|')
const HINDI_MARK = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?<!(?:कुल|का|के|की|साथ|में)${SPACE}{1,3})(?:अनुलग्नक|संलग्नक)`
  + `(?:${SPACE}{0,3}(?:संख्या|क्रमांक|सं\\.?|नं\\.?)${SPACE}{0,3}[:\\-\\u2013]?${SPACE}{0,3}|${SPACE}{0,3}[-\\u2010\\u2011\\u2013]${SPACE}{0,3}|${SPACE}{1,3})`
  + `([1-9]\\d{0,2})(?=${HINDI_AFTER})`, 'gu')

// The places that name a number in a Hindi mark, under the label of the row that carries it, or under the court format's
// label where no row does. Nothing where a row's own number cannot be told (no label, or a label in letters): that row
// may be the one the mark names.
const hindiMarks = (m: M.MatterBodyV1, labelOf: (n: number) => string): AnnexureReference[] => {
  if (!PLAIN_MARK.test(latinDigits(labelOf(1)).trim())) return []
  const listed = new Set<number>()
  // A label that ends in its number. "Annexure 1A" keeps a mark for 1 from being reported, and is not the row it names.
  const rowOf = new Map<number, string>()
  for (const annexure of annexureRows(m)) {
    const number = /(\d+)\D*$/.exec(latinDigits(rowLabel(annexure)))?.[1]
    if (number === undefined) return []
    listed.add(Number(number))
    if (/\d\s*$/.test(latinDigits(rowLabel(annexure))) && !rowOf.has(Number(number))) rowOf.set(Number(number), rowLabel(annexure))
  }
  const out: AnnexureReference[] = []
  for (const { text, place, sectionId, paragraphId } of referenceTexts(m)) {
    for (const match of latinDigits(text.replace(/\p{Default_Ignorable_Code_Point}+/gu, '')).matchAll(HINDI_MARK)) {
      const n = Number(match[1])
      const label = rowOf.get(n) ?? (listed.has(n) ? '' : labelOf(n))
      if (n <= LABEL_SCAN_TO && label !== '') out.push({ label, place, sectionId, paragraphId })
    }
  }
  return out
}

export const checkAnnexures: CheckAnnexuresFn = (m: M.MatterBodyV1, t: CourtTemplateV1, format) => {
  const { labelPattern, style } = t.annexures
  const labelOf = annexureLabelMaker(labelPattern, format, style)

  // Every place any text of the matter names a label, in the order the texts are read: the drafted sections, the list
  // of dates, the annexure list and the texts the advocate typed. The places are kept by the words and digits of the
  // label, so a number written in Devanagari digits is the same number as the template's Latin one.
  const places = new Map<string, AnnexureReference[]>()
  for (const reference of [...annexureReferences(m, labelOf), ...hindiMarks(m, labelOf)]) {
    if (reference.label === '') continue
    const identity = labelIdentity(reference.label)
    const found = places.get(identity)
    if (found === undefined) places.set(identity, [reference])
    // One place counts once per label, also when it writes the mark in both languages.
    else if (!found.some((one) => one.place === reference.place && one.paragraphId === reference.paragraphId)) {
      found.push(reference)
    }
  }
  // The report points at a section and a paragraph; a place outside the body is still counted as a place that names the
  // label, and the plain words of its place are shown by the list, so it adds no pointer here.
  const pointers = (named: readonly AnnexureReference[]): E.AnnexureReportItem['referencedIn'] =>
    named.flatMap((reference) => reference.sectionId === null ? []
      : [{ sectionId: reference.sectionId, paragraphId: reference.paragraphId }])

  const listedByLabel = new Map<string, M.Annexure>()
  const listed = annexureRows(m)
  for (const annexure of listed) {
    const identity = labelIdentity(rowLabel(annexure))
    if (!listedByLabel.has(identity)) listedByLabel.set(identity, annexure)
  }

  // A new draft may hold a row under an older spelling of the same number (a label written
  // before the template's pattern changed). Its stored label is never changed here; for the check alone, a sentence that names
  // the number names this row too. An old draft keeps its report as it was.
  const numbers = numbersByLabel(labelOf)
  const namedByNumber = new Map<number, AnnexureReference[]>()
  if (isNewPaperLayout(m)) {
    for (const named of places.values()) {
      const refLabel = named[0]?.label ?? ''
      const n = refLabel === '' ? undefined : numberOfLabel(numbers, refLabel)
      if (n === undefined) continue
      const list = namedByNumber.get(n) ?? []
      for (const reference of named) {
        if (!list.some((one) => one.sectionId === reference.sectionId && one.paragraphId === reference.paragraphId
          && one.place === reference.place)) list.push(reference)
      }
      namedByNumber.set(n, list)
    }
  }
  const namedNew = (label: string): readonly AnnexureReference[] => {
    if (namedByNumber.size === 0) return []
    const n = numberOfLabel(numbers, label)
    return n === undefined ? [] : namedByNumber.get(n) ?? []
  }
  // A new draft: a place that names a number a listed row carries is that row's own sentence, not a missing annexure,
  // also when the row keeps the older spelling of the number. An old draft keeps the report it had.
  const listedNumbers = new Set<number>()
  if (isNewPaperLayout(m)) {
    for (const annexure of listed) {
      const n = numberOfLabel(numbers, rowLabel(annexure))
      if (n !== undefined) listedNumbers.add(n)
    }
  }

  const items: E.AnnexureReportItem[] = []
  for (const annexure of listed) {
    const label = rowLabel(annexure)
    const identity = labelIdentity(label)
    if (listedByLabel.get(identity) !== annexure) continue
    const named = places.get(identity) ?? namedNew(label)
    const status: E.AnnexureStatus = !annexure.attached
      ? 'not_attached'
      : annexure.scanned
        ? 'scanned_not_read'
        : named.length === 0
          ? 'listed_not_referenced'
          : 'attached'
    items.push({ annexureId: annexure.id, label, status, referencedIn: pointers(named),
      query: queryFor(status, label) })
  }
  for (const [identity, named] of places) {
    if (listedByLabel.has(identity)) continue
    const label = named[0]?.label ?? ''
    const n = listedNumbers.size === 0 ? undefined : numberOfLabel(numbers, label)
    if (n !== undefined && listedNumbers.has(n)) continue
    items.push({ annexureId: null, label, status: 'referenced_not_listed', referencedIn: pointers(named),
      query: queryFor('referenced_not_listed', label) })
  }

  return { items, complete: items.every((i) => i.status === 'attached') }
}
