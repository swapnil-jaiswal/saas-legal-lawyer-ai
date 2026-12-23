// S1-4 MASK: masks a read document for sending and cuts it into parts that fit one request. Contract: ./contract.ts.
//
// The party register, the words hidden for the matter and the words hidden for this document only are masked. The
// masker is the one of core masking.ts, so a document word follows exactly the word boundary rules of mask(): it is
// masked whole and never inside another word. Every page is then read again by findUnmasked, and a name that is still
// readable is reported, never quietly sent: this module decides which names leave the browser, so when in doubt it
// refuses.
import type { MaskMap } from '../masking'
import { buildMaskMap, compareForm, findUnmasked, isCommonWord, mask, maskWithContext, namesOnly, numberSpellings } from '../masking'
import { isPageLine, isPageNumberLine, isRunningTitle } from '../pageLines'
import { utf8Bytes } from '../reserve'
import { READING_MAX_PARTS, READING_PART_MAX_BYTES } from './contract'
import type { MaskedPage, MaskDocumentFn, PickPartForQuestionFn } from './contract'

// The one token shape unmask() and findUnmasked() read. A new token is numbered past every one already in the map, so
// it can never stand for a party or for a hidden word of the matter.
const TOKEN = /^\[\[PARTY_(\d+)\]\]$/u
const TOKEN_REFERENCE = /\[\[PARTY_\d+\]\]/gu

// Damaged data is dropped, never thrown: a page whose text is not a string has nothing to mask or to count.
const textOf = (page: MaskedPage | undefined): string => (page !== undefined && typeof page.text === 'string' ? page.text : '')

const nextTokenNumber = (map: MaskMap): number => {
  let highest = 0
  for (const entry of map.entries) {
    const match = TOKEN.exec(entry.token)
    if (match === null) continue
    const number = Number(match[1])
    if (Number.isFinite(number) && number > highest) highest = number
  }
  return highest + 1
}

// The map of one document: the register's own entries, extended with the words hidden for this document only. The map
// it is given is never changed and never rebuilt: the party tokens stay the ones the advocate saw. A document word is
// skipped when the register or the matter's hidden words already hold the same phrase in any spelling, so no word is
// added twice and no token is duplicated. A document word is masked whole, as a hidden word is, and comes after every
// token of the map.
const documentMap = (map: MaskMap, docHidden: readonly string[]): MaskMap => {
  const held = new Set<string>()
  for (const entry of map.entries) held.add(compareForm(entry.original ?? ''))
  const typed = docHidden.filter((word): word is string => typeof word === 'string' && compareForm(word) !== '')
  const entries = [...map.entries]
  // buildMaskMap trims each phrase, folds the spaces inside it and drops a repeat of one phrase, so two spellings of
  // one document word do not each take a number.
  let next = nextTokenNumber(map)
  for (const entry of buildMaskMap(typed).entries) {
    const key = compareForm(entry.original)
    if (key === '' || held.has(key)) continue
    held.add(key)
    entries.push({ original: entry.original, token: `[[PARTY_${String(next)}]]`, hidden: true })
    next += 1
  }
  return { entries }
}

// ---- A name split over the end of a page ------------------------------------------------------------------
// A page ends inside a name as often as a line does ("... to Harbans" / "Tolwalkar of Chandpur ..."), and the pages of
// one document are read by the model in order, so two halves are one name to it. Neither half matches the register by
// itself, so the masker above cannot see the name at all. The seam between two neighbouring pages is therefore read as
// one text and the two halves are each hidden with the party's OWN token, which keeps the reading going: the model
// reads "[[PARTY_1]]" and "[[PARTY_1]]", never half a name. Only a seam that cannot be hidden that way is refused.

// A gap between the words of one name: the separators the masker allows inside a name, and nothing else.
const SEAM_GAP = '[\\s\\u00a0\\u200b\\ufeff._/\\-\\u2010-\\u2015]+'
// An apostrophe is one character however a word processor sets it.
const ANY_APOSTROPHE = "['\\u2018\\u2019\\u02bc`\\u00b4]"
// The joiners that may sit inside a word, and the edges of a word.
const JOINER_RUN = '[\\u200c-\\u200d\\u2060\\u00ad]*'
const TAIL_EDGE_PLAIN = '(?!' + JOINER_RUN + '[\\p{L}\\p{M}\\p{N}])'
const HEAD_EDGE_PLAIN = '(?<![\\p{L}\\p{M}\\p{N}])'
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
// One word of a name as it may be typed: joiners inside it, an apostrophe in any of its spellings.
const seamWord = (word: string): string =>
  Array.from(word)
    .map((char) => (char === "'" ? ANY_APOSTROPHE : escapeRegExp(char)))
    .join(JOINER_RUN)
const nameWords = (original: string): string[] => compareForm(original).split(' ').filter((word) => word !== '')
// A joined ending or plural after a name is no part of it, so a page seam leaves it beside the token:
// "Tolwalkarji" on the next page hides "Tolwalkar" and keeps "ji".
const seamNameEnd = (): string => {
  const endings = [...JOINED_ENDINGS, 'es', 's'].sort((left, right) => right.length - left.length)
    .map(escapeRegExp).join('|')
  return `(?=(?:[-\\u00ad]?(?:${endings}))?${TAIL_EDGE_PLAIN})`
}

const MARK = /^\p{M}$/u

// ---- The title or initials before the last words of a name over pages -------------------------------------------
// A last page may begin with a title ("Dr. Rao") or up to two initials ("A. B. Rao") before the name's last words.
// The titles are not listed again here: each word is tested against the masker's own list through namesOnly, so the
// two readers always agree on what a title is. The title or initial stays beside the token, never inside it.
const TITLE_PROBE_WORD = 'Zqswvprobe'
const TITLE_PROBE_MAP: MaskMap = { entries: [{ original: TITLE_PROBE_WORD, token: '[[PARTY_1]]' }] }
const titleWordCache = new Map<string, boolean>()
const knownTitleWord = (word: string): boolean => {
  const key = word.toLowerCase()
  const held = titleWordCache.get(key)
  if (held !== undefined) return held
  // "the" is an ordinary word in the masker's title list and never a title before a name word on a page.
  if (key === 'the') {
    titleWordCache.set(key, false)
    return false
  }
  const result = namesOnly(`${word} ${TITLE_PROBE_WORD}`, TITLE_PROBE_MAP)
  titleWordCache.set(key, result)
  return result
}
// Words that stand before a name as a title the masker's own list does not hold ("Sh.", "Hon'ble", "Advocate",
// "M/s", "श्रीमान", "अधिवक्ता"). Only these, a known title or dotted initials open an unread prefix before a name's
// last words: an ordinary word ("Then", "and", "The", "और") is no title and refuses nothing.
const OTHER_TITLES = new Set([
  'sh', 'honble', 'hble', 'advocate', 'adv', 'advt', 'm/s', 'श्रीमान', 'अधिवक्ता', 'माननीय', 'महोदय', 'महोदया',
])
const titleLikeWord = (word: string): boolean => {
  const key = word.toLowerCase().replace(/[.'\u2019`\u00b4]/gu, '')
  if (key === '' || key === 'the') return false
  if (OTHER_TITLES.has(key)) return true
  return knownTitleWord(key)
}
const TITLE_PREFIX = /^([\p{L}\p{M}]+)(\.?)(\s*)/u
const INITIAL_PREFIX = /^[\p{L}]\p{M}*\.\s*/u
// A short run of words before the last words of a name on the last page that is not a known title or initials
// ("Sh.", "Hon'ble", "A. B. C."): the words are read beside the last words so the run is refused, never left readable.
const LOOSE_WORD = /[\p{L}\p{M}]+(?:\/[\p{L}\p{M}]+)?(?:['\u2019][\p{L}\p{M}]+)*\.?/uy
const loosePrefixPositions = (startText: string): number[] => {
  const out: number[] = []
  let pos = 0
  for (let count = 0; count < 4; count += 1) {
    LOOSE_WORD.lastIndex = pos
    const match = LOOSE_WORD.exec(startText)
    if (match === null) break
    // One title-like word ("Sh.", "Hon'ble", "Advocate", "M/s", "श्रीमान", "अधिवक्ता") or a dotted initial may open
    // the run; after it only dotted initials.
    const initial = /^[\p{L}]\p{M}*\.$/u.test(match[0])
    if (count > 0 && !initial) break
    if (count === 0 && !initial && !titleLikeWord(match[0])) break
    let next = pos + match[0].length
    let spaces = 0
    while (next < startText.length && /[ \t\u00a0\r\n]/u.test(startText[next] as string)) { next += 1; spaces += 1 }
    if (spaces === 0) break
    out.push(next)
    pos = next
  }
  return out
}

/** A head match on the last page: the name's own words start at headAt (a title or initials may stand before them). */
interface HeadMatch {
  headAt: number
  end: number
  headText: string
  prefixed: boolean
}

interface HeadPrefix { pos: number; prefixed: boolean }

/**
 * The positions where a name's head words may start at the start of a page body: after a short run of punctuation,
 * after the known titles before the words and after up to two initials ("A. B.").
 */
const headPrefixes = (startText: string): HeadPrefix[] => {
  const out: HeadPrefix[] = []
  const seen = new Set<string>()
  const walk = (pos: number, initials: number, prefixed: boolean): void => {
    const key = `${String(pos)}:${String(initials)}:${prefixed ? 'p' : 'n'}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ pos, prefixed })
    const title = TITLE_PREFIX.exec(startText.slice(pos))
    if (title !== null) {
      const word = title[1] as string
      const dot = title[2] as string
      const space = title[3] as string
      if ((dot !== '' || space !== '') && knownTitleWord(word)) {
        const next = pos + title[0].length
        if (next > pos) walk(next, initials, true)
      }
    }
    if (initials < 2) {
      const initial = INITIAL_PREFIX.exec(startText.slice(pos))
      if (initial !== null) {
        const next = pos + initial[0].length
        if (next > pos) walk(next, initials + 1, true)
      }
    }
  }
  for (let skip = 0; skip <= 12 && skip <= startText.length; skip += 1) {
    if (skip > 0 && /\p{L}/u.test(startText[skip - 1] as string)) break
    walk(skip, 0, false)
  }
  return out.sort((left, right) => left.pos - right.pos || Number(left.prefixed) - Number(right.prefixed))
}

/**
 * Matches a name's head words at one of the allowed head positions; the head words themselves stay in the match and
 * the title or initials stay outside the token.
 */
const readHead = (head: RegExp, startText: string, prefixes: readonly HeadPrefix[]): HeadMatch | null => {
  for (const { pos, prefixed } of prefixes) {
    const matched = head.exec(startText.slice(pos))
    if (matched !== null) {
      return { headAt: pos, end: pos + matched[0].length, headText: matched[0], prefixed }
    }
  }
  return null
}

/** A last page whose name's last words stand after a short prefix that is no known title and no initials read. */
const looseHead = (head: RegExp, startText: string): HeadMatch | null => {
  for (const pos of loosePrefixPositions(startText)) {
    const matched = head.exec(startText.slice(pos))
    if (matched !== null) {
      return { headAt: pos, end: pos + matched[0].length, headText: matched[0], prefixed: true }
    }
  }
  return null
}

// A word the register itself writes with a stop ("Kavita K. एस."), so the stop is part of the name and belongs inside
// the token rather than left beside it.
const registerStopWords = (map: MaskMap): ReadonlySet<string> => {
  const cached = stopWordCache.get(map)
  if (cached !== undefined) return cached
  const words = new Set<string>()
  for (const entry of map.entries) {
    for (const match of entry.original.matchAll(/([\p{L}\p{M}]+)\./gu)) words.add((match[1] as string).toLowerCase())
  }
  stopWordCache.set(map, words)
  return words
}
const stopWordCache = new WeakMap<MaskMap, ReadonlySet<string>>()

// True when the name being hidden itself writes this word with a full stop after it in the register.
const nameWritesStop = (original: string, word: string): boolean => {
  const lower = word.toLowerCase()
  for (const match of original.matchAll(/([\p{L}\p{M}]+)\./gu)) {
    if ((match[1] as string).toLowerCase() === lower) return true
  }
  return false
}

// A full stop at a page edge belongs inside the token only when the registered name being hidden itself writes a stop
// after that word ("Kavita K. एस.", "Ramesh K. S. Rao", "कमल के. यादव"). Another name's stopped word ("Pvt." of one
// party beside "Pvt" of the other) says nothing about this name. Every other stop ends a sentence and stays outside
// the token, exactly as main leaves it.
const initialStop = (text: string, original: string): boolean => {
  const word = /(?:^|[^\p{L}\p{M}])([\p{L}\p{M}]+)$/u.exec(text)?.[1]
  if (word === undefined) return false
  return nameWritesStop(original, word)
}

/** One way to cut a name in two, with the half that ends a page and the half that begins the next. */
interface SeamSplit { tail: RegExp; head: RegExp; token: string; original: string }

/**
 * Every cut of every name of the map. A name of three words may be cut in two places, so each cut is kept: the page
 * may end after "Harbans" or after "Harbans Kumar". A one-word name, as a one-word alias often is, may be cut between
 * any two of its letters at a hyphen or a soft hyphen at the page end ("Qosh-" / "elle"). The tail is looked for at the
 * very end of a page's body and the head at the very start of the next one, a dozen characters of a paragraph number
 * or a bracket allowed beside them.
 */
const seamSplits = (map: MaskMap): SeamSplit[] => {
  const splits: SeamSplit[] = []
  const seen = new Set<string>()
  const add = (original: string, tail: string, head: string, insideWord: boolean, token: string): void => {
    const once = `${compareForm(original)}\u0000${tail}\u0000${head}\u0000${insideWord ? 'i' : 'w'}`
    if (seen.has(once)) return
    seen.add(once)
    splits.push({
      // A hyphen at the end of a page ends the first half, exactly as a hyphen at the end of a line does. A cut inside
      // one word needs that hyphen or soft hyphen; a cut between two words does not.
      tail: new RegExp(`${HEAD_EDGE_PLAIN}${tail}${seamNameEnd()}${insideWord
        ? '[-\\u00ad][^\\p{L}\\p{N}]{0,12}$' : '[^\\p{L}\\p{N}]{0,12}$'}`, 'iu'),
      head: new RegExp(`^[^\\p{L}]{0,12}${head}${seamNameEnd()}`, 'iu'),
      token, original,
    })
  }
  for (const entry of map.entries) {
    const words = nameWords(entry.original)
    if (words.length === 0) continue
    if (words.length === 1) {
      const chars = Array.from(words[0] as string)
      if (chars.length < 2) continue
      for (let cut = 1; cut < chars.length; cut += 1) {
        // A mark belongs to the letter before it, so a cut never falls between them.
        if (MARK.test(chars[cut] as string)) continue
        add(entry.original, seamWord(chars.slice(0, cut).join('')), seamWord(chars.slice(cut).join('')), true, entry.token)
      }
      continue
    }
    for (let cut = 1; cut < words.length; cut += 1) {
      const tail = words.slice(0, cut).map(seamWord).join(SEAM_GAP)
      const head = words.slice(cut).map(seamWord).join(SEAM_GAP)
      add(entry.original, tail, head, false, entry.token)
    }
  }
  return splits
}

// The lines a court paper prints at the top and the bottom of every page: a page number, a running title. They stand
// between the two halves of a name when a page ends inside it, and they are no part of the name.
const PAGE_NUMBER_LINE = /^[\s\u00a0]*[-\u2013(]?[\s\u00a0]*(?:page|pg\.?|p\.?)?[\s\u00a0]*(?:no\.?)?[\s\u00a0]*\d{1,4}(?:[\s\u00a0]*(?:of|\/)[\s\u00a0]*\d{1,4})?[\s\u00a0]*[-\u2013)\]]?[\s\u00a0]*$/iu
const RUNNING_TITLE_MAX = 80
// A stamped annexure line at the top or bottom of a page: "Annexure P-3", "Annexure P-12".
const ANNEXURE_LINE = /^annexure\s+[a-z]{0,2}[-\u2013]?\s*\d{1,4}[a-z]?\.?$/iu
const isFurniture = (line: string): boolean => {
  const trimmed = line.trim()
  // A blank line draws nothing, a page number names no party, a short line in capitals is a running title.
  if (trimmed === '' || !/\p{L}/u.test(trimmed)) return true
  if (PAGE_NUMBER_LINE.test(trimmed) || ANNEXURE_LINE.test(trimmed)) return true
  return trimmed.length <= RUNNING_TITLE_MAX && trimmed === trimmed.toUpperCase()
    && trimmed.split(/\s+/u).length <= 8 && /\p{Lu}/u.test(trimmed)
}
// A page has furniture at its top and at its bottom, never in the middle: four lines each side is generous.
const FURNITURE_LINES = 4

// The CR of a CRLF line end before the body boundary belongs to the line ending, not to the body.
const stripBoundaryCR = (text: string, start: number, end: number): number =>
  end > start && end < text.length && text[end] === '\n' && text[end - 1] === '\r' ? end - 1 : end

/** Where the body of a page begins and ends: its first and last lines, less the page furniture at either edge. */
const bodyWindow = (text: string): { start: number; end: number } => {
  let start = 0
  let end = text.length
  for (let n = 0; n < FURNITURE_LINES && start < end; n += 1) {
    const at = text.indexOf('\n', start)
    if (at === -1 || at >= end) break
    if (!isFurniture(text.slice(start, at))) break
    start = at + 1
  }
  for (let n = 0; n < FURNITURE_LINES && end > start; n += 1) {
    const at = text.lastIndexOf('\n', end - 1)
    if (at < start) {
      if (isFurniture(text.slice(start, end))) end = start
      break
    }
    if (!isFurniture(text.slice(at + 1, end))) break
    end = at
  }
  return { start, end: stripBoundaryCR(text, start, end) }
}

// A second window, beside the first: the shared page-line rule, with any line holding a word of a registered name
// kept out of the furniture. It is read only when the first window hides nothing at a seam, and it may stop earlier
// than the first window at a line that holds a name word: whatever it does not hide is left to the seam guard.
// Every word of every name in the register, in the form the seam compares.
const nameWordSet = (map: MaskMap): ReadonlySet<string> => {
  const words = new Set<string>()
  for (const entry of map.entries) {
    for (const word of nameWords(entry.original)) {
      for (const part of word.match(/[\p{L}\p{M}]+/gu) ?? []) words.add(compareForm(part))
    }
  }
  return words
}
// A line holds a word of a registered name: compare after stripping punctuation and [[...]] mask tokens.
const holdsNameWord = (line: string, names: ReadonlySet<string>): boolean => {
  if (names.size === 0) return false
  const plain = line.replace(/\[\[[^\]]*\]\]/gu, ' ')
  for (const match of plain.matchAll(/[\p{L}\p{M}]+/gu)) {
    if (names.has(compareForm(match[0]))) return true
  }
  return false
}
const isFurniture2 = (line: string, names: ReadonlySet<string>): boolean => {
  const trimmed = line.trim()
  // A blank line draws nothing, a line without a letter names no party.
  if (trimmed === '' || !/\p{L}/u.test(trimmed)) return true
  // The cheap furniture tests come first: a line that is no page line at all is no furniture, whatever words it holds.
  if (!(isPageNumberLine(trimmed) || isRunningTitle(trimmed) || ANNEXURE_LINE.test(trimmed))) return false
  return !holdsNameWord(trimmed, names)
}

/** Where the body of a page begins and ends under the second window. */
const bodyWindow2 = (text: string, names: ReadonlySet<string>): { start: number; end: number } => {
  let start = 0
  let end = text.length
  for (let n = 0; n < FURNITURE_LINES && start < end; n += 1) {
    const at = text.indexOf('\n', start)
    if (at === -1 || at >= end) break
    if (!isFurniture2(text.slice(start, at), names)) break
    start = at + 1
  }
  for (let n = 0; n < FURNITURE_LINES && end > start; n += 1) {
    const at = text.lastIndexOf('\n', end - 1)
    if (at < start) {
      if (isFurniture2(text.slice(start, end), names)) end = start
      break
    }
    if (!isFurniture2(text.slice(at + 1, end), names)) break
    end = at
  }
  return { start, end: stripBoundaryCR(text, start, end) }
}

/**
 * Hides both halves of a name cut by the end of one page with the party's own token. Both halves are replaced, so the
 * model reads one token on the page that ends and one on the page that begins, never a piece of the name. False when no
 * cut of any name meets this seam, which leaves the seam to the guard below.
 */
const hideSeam = (a: MaskedPage, b: MaskedPage, splits: readonly SeamSplit[], map: MaskMap,
  names: ReadonlySet<string>, edge: EdgeTokens, aIndex: number, bIndex: number): boolean => {
  const attempt = (left: { start: number; end: number }, right: { start: number; end: number }): boolean => {
    const endText = a.text.slice(0, left.end)
    const startText = b.text.slice(right.start)
    for (const split of splits) {
      const tail = split.tail.exec(endText)
      if (tail === null) continue
      const head = split.head.exec(startText)
      if (head === null) continue
      // A seam is hidden only when this cut covers every other name cut that fits the same seam: two names that
      // overlap without one holding the other are left to the seam guard, which refuses the request.
      if (splits.some((other) => {
        if (other === split) return false
        const otherTail = other.tail.exec(endText)
        if (otherTail === null) return false
        const otherHead = other.head.exec(startText)
        if (otherHead === null) return false
        return otherTail[0].length > tail[0].length || otherHead[0].length > head[0].length
      })) return false
      const at = tail.index ?? 0
      // Punctuation beside the name stays outside the token, so a full stop at a page edge is not lost and restores;
      // a hyphen or soft hyphen at the page end is the split mark itself and is hidden with the name word.
      let aTrail = /[^\p{L}\p{M}\p{N}\u00ad-]+$/u.exec(tail[0])?.[0].length ?? 0
      // An initial's own full stop ends the name and stays inside the token, so no extra stop is left beside it.
      if (aTrail > 0 && endText[left.end - aTrail] === '.'
        && initialStop(endText.slice(0, left.end - aTrail), split.original)) aTrail -= 1
      const aTo = left.end - aTrail
      const before = endText.slice(Math.max(0, at - 80), at)
      const after = startText.slice(head[0].length, head[0].length + 80)
      const chosen = maskWithContext(split.original, map, before, after)
      const token = TOKEN.test(chosen) ? chosen : split.token
      const aFrom = at
      const aTokens = edge.tokensOf(aIndex)
      const aWords = originalOfSlice(a.text, aFrom, aTo, aTokens)
      a.text = `${a.text.slice(0, aFrom)}${token}${a.text.slice(aTo)}`
      edge.setTokens(aIndex, aWords === null ? null : tokensAfter(aTokens, aFrom, aTo, token, aWords))
      // The dozen characters allowed before the second half are kept: a paragraph number or a bracket is no part of it.
      const lead = /^[^\p{L}]*/u.exec(head[0])?.[0].length ?? 0
      const bFrom = right.start + lead
      // An initial's own full stop belongs to its word and stays inside the token, never left beside it.
      let bTo = right.start + head[0].length
      if (startText[head[0].length] === '.' && initialStop(head[0], split.original)) bTo += 1
      const bTokens = edge.tokensOf(bIndex)
      const bWords = originalOfSlice(b.text, bFrom, bTo, bTokens)
      b.text = `${b.text.slice(0, bFrom)}${token}${b.text.slice(bTo)}`
      edge.setTokens(bIndex, bWords === null ? null : tokensAfter(bTokens, bFrom, bTo, token, bWords))
      return true
    }
    return false
  }
  // The first window first, as before; the second window only when the first hides nothing here.
  return attempt(bodyWindow(a.text), bodyWindow(b.text))
    || attempt(bodyWindow2(a.text, names), bodyWindow2(b.text, names))
}

// ---- A name run over three pages with a one-word middle page -----------------------------------------------
// A page may hold only the middle word of a three-word name: the first word ends the page before, the middle word is
// the whole body of this page and the last word starts the next one. Neither seam alone shows a whole cut of the name,
// so the three page bodies are read as one seam: the first word is the tail, the one word of the middle page is the
// middle and the rest is the head. The middle page must hold nothing but that word (page furniture beside it is fine),
// so no other text is touched. Ambiguous fits are left alone, exactly as the two-page seam leaves them to the guard.
interface TripleSplit {
  tail: RegExp; mid: RegExp; head: RegExp; token: string; original: string; midWord: string
  midWords: number
}

// Non-letter, non-mark, non-number characters allowed beside the middle word of a three-page name: the same allowance
// before the word and after it. Every character counts, the spaces beside the word too, so a space and eleven dots
// fit the narrow allowance while a space and twelve dots do not.
const TRIPLE_EDGE = 12
// The wider allowance the three-page join once had, used again only when no other registered name can start at the
// middle word: then the name is hidden with its own token, as before, rather than left readable. Spaces count here too.
const TRIPLE_EDGE_WIDE = 40

const tripleSplits = (map: MaskMap, edge: number = TRIPLE_EDGE): TripleSplit[] => {
  const splits: TripleSplit[] = []
  const seen = new Set<string>()
  for (const entry of map.entries) {
    const words = nameWords(entry.original)
    if (words.length < 3) continue
    // The middle page may hold one or more of the name's next words: try every tail cut and every end of the
    // middle run, each leaving at least one word for the last page.
    for (let cut = 1; cut < words.length - 1; cut += 1) {
      for (let midEnd = cut + 1; midEnd < words.length; midEnd += 1) {
        const tailWords = words.slice(0, cut)
        const midWords = words.slice(cut, midEnd)
        const midWord = words[cut] as string
        const headWords = words.slice(midEnd)
        const once = `${compareForm(entry.original)}\u0000${String(cut)}\u0000${String(midEnd)}`
        if (seen.has(once)) continue
        seen.add(once)
        splits.push({
          tail: new RegExp(`${HEAD_EDGE_PLAIN}${tailWords.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}[^\\p{L}\\p{N}]{0,12}$`, 'iu'),
          mid: new RegExp(`^[^\\p{L}\\p{M}\\p{N}]{0,${String(edge)}}${midWords.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}[^\\p{L}\\p{M}\\p{N}]{0,${String(edge)}}$`, 'iu'),
          head: new RegExp(`^${headWords.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}`, 'iu'),
          token: entry.token, original: entry.original, midWord, midWords: midWords.length,
        })
      }
    }
  }
  return splits.sort((left, right) => nameWords(right.original).length - nameWords(left.original).length)
}

// A full stop after the first part of a name at a page end ends the sentence there: the middle page is not read as
// the rest of that name when a different registered name can start with its word.
const SENTENCE_STOP = /[.।॥]/u
const stopsSentence = (tail: string): boolean =>
  SENTENCE_STOP.test(/[^\p{L}\p{M}\p{N}]+$/u.exec(tail)?.[0] ?? '')
// A stop on the middle page that the registered name itself does not write ends the run when the word is a whole
// word ("Dev."): the middle page is then no part of the name run, and the guard below refuses rather than sends it
// readable. A stop the registered name writes itself ("Kr.", "Pvt.", "के.") is no sentence end. A run of dots after
// the middle word is page dressing, not a sentence end. The three-page join keeps main's own rule: main joins a
// multi-letter middle word with its stop and leaves the stop beside the token, so it does here too.
const trailOfMid = (mid: string): string => /[^\p{L}\p{M}\p{N}]+$/u.exec(mid)?.[0] ?? ''
const middleStopOk = (mid: string, original: string): boolean => {
  const trail = trailOfMid(mid)
  if (!trail.includes('.')) return true
  if (/^[\s.]*$/u.test(trail) && trail.replace(/[^.]/gu, '').length > 1) return true
  const word = /([\p{L}\p{M}]+)[^\p{L}\p{M}\p{N}]*$/u.exec(mid)?.[1]
  if (word === undefined) return true
  // A stop the registered name writes itself is no sentence end.
  if (nameWritesStop(original, word)) return true
  if ((word.match(/\p{L}/gu) ?? []).length > 1) return false
  // A one-letter word of this name with a stop on the middle page: the stop stays beside the token when the name
  // itself writes no stop ("Mirel K Tandakar"), and inside it when the name writes the stop.
  return nameWords(original).includes(compareForm(word))
}
// The three-page rule: main joins over a multi-letter middle word with its stop, so a stop the name does not write
// never ends a three-page run here either.
const tripleStopOk = (mid: string, original: string): boolean => {
  const trail = trailOfMid(mid)
  if (!trail.includes('.')) return true
  if (/^[\s.]*$/u.test(trail) && trail.replace(/[^.]/gu, '').length > 1) return true
  const word = /([\p{L}\p{M}]+)[^\p{L}\p{M}\p{N}]*$/u.exec(mid)?.[1]
  if (word === undefined) return true
  if (nameWritesStop(original, word)) return true
  if ((word.match(/\p{L}/gu) ?? []).length > 1) return true
  return nameWords(original).includes(compareForm(word))
}
// Words of a name with their letter case kept, and one check that a page-edge word the register writes with a capital
// is no ordinary lower-case word on the page: lower-case ordinary words over pages stay as main leaves them.
const CASE_WORD = /[\p{L}\p{M}]+(?:['\u2019][\p{L}\p{M}]+)*/gu
const sameLetterCase = (original: string, matched: readonly string[]): boolean => {
  const source = original.match(CASE_WORD) ?? []
  const found = matched.flatMap((text) => text.match(CASE_WORD) ?? [])
  if (source.length !== found.length) return false
  return source.every((word, at) => {
    const page = found[at] as string
    if (/\p{Lu}/u.test(word) && !/\p{Lu}/u.test(page)) return false
    if (/\p{Ll}/u.test(word) && !/\p{Ll}/u.test(page)) return false
    return true
  })
}
// A sentence stop between the words matched on one page: punctuation after the last word is not inside the name.
const stopsInsideName = (matched: string): boolean =>
  // An initial's dot belongs to its letter, so "K. S. Rao" carries no sentence stop.
  SENTENCE_STOP.test(matched.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, '')
    .replace(/(^|[^\p{L}\p{M}\p{N}])[\p{L}]\p{M}*\./gu, '$1'))

/** Hides a name whose words end one page, fill a one-word middle page and begin the next page, all with its token.
 *  The narrow splits are tried first; the wide splits (the allowance the join once had) only when the narrow ones
 *  do not fit and no other registered name can start at the middle word, so the name is never left readable when
 *  it is the only one that fits. Anything still readable across the three pages is reported by triplesRead. */
const hideThreePage = (pages: readonly MaskedPage[], triples: readonly TripleSplit[], wideTriples: readonly TripleSplit[],
  map: MaskMap, names: ReadonlySet<string>, edge: EdgeTokens): void => {
  if (triples.length === 0) return
  const nameStarts = new Map<string, string[]>()
  for (const entry of map.entries) {
    if (entry.hidden === true || !TOKEN.test(entry.token)) continue
    const first = nameWords(entry.original ?? '')[0]
    if (first === undefined) continue
    const key = compareForm(entry.original ?? '')
    nameStarts.set(first, [...(nameStarts.get(first) ?? []), key])
  }
  const anotherStarts = (split: TripleSplit): boolean => {
    const starts = nameStarts.get(split.midWord) ?? []
    return starts.some((other) => other !== compareForm(split.original))
  }
  for (let at = 0; at < pages.length; at += 1) {
    const first = pages[at] as MaskedPage
    if (textOf(first) === '') continue
    let midIndex = -1
    for (let later = at + 1; later < pages.length; later += 1) {
      if (textOf(pages[later]) !== '') { midIndex = later; break }
    }
    if (midIndex === -1) break
    let lastIndex = -1
    for (let later = midIndex + 1; later < pages.length; later += 1) {
      if (textOf(pages[later]) !== '') { lastIndex = later; break }
    }
    if (lastIndex === -1) break
    const middle = pages[midIndex] as MaskedPage
    const last = pages[lastIndex] as MaskedPage
    const attempt = (splits: readonly TripleSplit[], uniqueOnly: boolean, leftWindow: { start: number; end: number },
      midWindow: { start: number; end: number }, rightWindow: { start: number; end: number }): boolean => {
      if (leftWindow.end <= leftWindow.start || midWindow.end <= midWindow.start
        || rightWindow.end <= rightWindow.start) return false
      const endText = first.text.slice(0, leftWindow.end)
      const midText = middle.text.slice(midWindow.start, midWindow.end)
      const startText = last.text.slice(rightWindow.start)
      const prefixes = headPrefixes(startText)
      const fits: { split: TripleSplit; tail: RegExpExecArray; mid: RegExpExecArray; head: HeadMatch }[] = []
      for (const split of splits) {
        const tail = split.tail.exec(endText)
        if (tail === null) continue
        const mid = split.mid.exec(midText)
        if (mid === null) continue
        const head = readHead(split.head, startText, prefixes)
        if (head === null) continue
        fits.push({ split, tail, mid, head })
      }
      if (fits.length === 0) return false
      // The wide pass joins only a name no other registered name can be mistaken for at the middle word.
      // A full stop after the first words on the first page ends a sentence there: after it the pages are read as one
      // name only when the middle page holds the single next word and no other registered name can start at it.
      // A fit whose own words carry a sentence stop inside one page is not joined over either.
      const sentenceOk = (fit: { split: TripleSplit; tail: RegExpExecArray }): boolean =>
        !stopsSentence(fit.tail[0]) || (fit.split.midWords === 1 && !anotherStarts(fit.split))
      const allowed = fits.filter((fit) => (uniqueOnly ? !anotherStarts(fit.split) : true)
        && sentenceOk(fit) && tripleStopOk(fit.mid[0], fit.split.original)
        && !stopsInsideName(fit.tail[0]) && !stopsInsideName(fit.head.headText))
      const surviving = allowed.filter((fit) => !allowed.some((other) => other !== fit
        && (other.tail[0].length > fit.tail[0].length || other.mid[0].length > fit.mid[0].length
          || other.head.end - other.head.headAt > fit.head.end - fit.head.headAt)))
      if (surviving.length !== 1) return false
      const chosen = surviving[0] as { split: TripleSplit; tail: RegExpExecArray; mid: RegExpExecArray; head: HeadMatch }
      const { split, tail, mid, head } = chosen
      const tailAt = tail.index ?? 0
      let tailTrail = /[^\p{L}\p{M}\p{N}\u00ad-]+$/u.exec(tail[0])?.[0].length ?? 0
      if (tailTrail > 0 && endText[leftWindow.end - tailTrail] === '.'
        && initialStop(endText.slice(0, leftWindow.end - tailTrail), split.original)) tailTrail -= 1
      const aFrom = tailAt
      const aTo = leftWindow.end - tailTrail
      const midAt = (mid.index ?? 0)
      const midLead = /^[^\p{L}\p{M}\p{N}]*/u.exec(mid[0])?.[0].length ?? 0
      // A hyphen or soft hyphen at the page end is the split mark itself and is hidden with the name word.
      let midTrail = /[^\p{L}\p{M}\p{N}\u00ad-]+$/u.exec(mid[0])?.[0].length ?? 0
      // The stop of an initial on a middle page belongs inside the token when the middle page holds more than one
      // word of the name, or when it holds only the initial and the next page starts an ordinary word rather than
      // another registered initial. An initial followed by another initial keeps its stop beside the token.
      const midWordCount = (mid[0].match(/[\p{L}\p{M}]+/gu) ?? []).length
      const headFirst = /[\p{L}\p{M}]+/u.exec(head.headText)?.[0] ?? ''
      if (midTrail > 0 && mid[0][mid[0].length - midTrail] === '.'
        && (midWordCount > 1 || !registerStopWords(map).has(headFirst.toLowerCase()))
        && initialStop(mid[0].slice(0, mid[0].length - midTrail), split.original)) {
        midTrail -= 1
      }
      const bFrom = midWindow.start + midAt + midLead
      const bTo = midWindow.start + midAt + mid[0].length - midTrail
      const cFrom = rightWindow.start + head.headAt
      // An initial's own full stop at the start of the last page stays inside the token, never left beside it.
      let cTo = rightWindow.start + head.end
      if (startText[head.end] === '.' && initialStop(head.headText, split.original)) cTo += 1
      const before = endText.slice(Math.max(0, aFrom - 80), aFrom)
      const after = startText.slice(head.end, head.end + 80)
      const chosenToken = maskWithContext(split.original, map, before, after)
      const token = TOKEN.test(chosenToken) ? chosenToken : split.token
      const aTokens = edge.tokensOf(at)
      const aWords = originalOfSlice(first.text, aFrom, aTo, aTokens)
      first.text = `${first.text.slice(0, aFrom)}${token}${first.text.slice(aTo)}`
      edge.setTokens(at, aWords === null ? null : tokensAfter(aTokens, aFrom, aTo, token, aWords))
      const bTokens = edge.tokensOf(midIndex)
      const bWords = originalOfSlice(middle.text, bFrom, bTo, bTokens)
      middle.text = `${middle.text.slice(0, bFrom)}${token}${middle.text.slice(bTo)}`
      edge.setTokens(midIndex, bWords === null ? null : tokensAfter(bTokens, bFrom, bTo, token, bWords))
      const cTokens = edge.tokensOf(lastIndex)
      const cWords = originalOfSlice(last.text, cFrom, cTo, cTokens)
      last.text = `${last.text.slice(0, cFrom)}${token}${last.text.slice(cTo)}`
      edge.setTokens(lastIndex, cWords === null ? null : tokensAfter(cTokens, cFrom, cTo, token, cWords))
      return true
    }
    if (attempt(triples, false, bodyWindow(first.text), bodyWindow(middle.text), bodyWindow(last.text))) continue
    if (attempt(triples, false, bodyWindow2(first.text, names), bodyWindow2(middle.text, names),
      bodyWindow2(last.text, names))) continue
    if (attempt(wideTriples, true, bodyWindow(first.text), bodyWindow(middle.text), bodyWindow(last.text))) continue
    attempt(wideTriples, true, bodyWindow2(first.text, names), bodyWindow2(middle.text, names),
      bodyWindow2(last.text, names))
  }
}

// ---- A name run over four pages, one word on each --------------------------------------------------------------
// A four-word name may be cut one word a page: the first word ends page 1, the second is the whole body of page 2, the
// third is the whole body of page 3 and the last word starts page 4. As with a three-page run, only page furniture
// may stand beside those words, a full stop after a middle word ends the run there, and another registered name that
// reads across the same page edges in order leaves the paper to main. A name over five pages stays as main leaves it.
interface QuadSplit {
  tail: RegExp; mid1: RegExp; mid2: RegExp; head: RegExp; token: string; original: string
}
const quadSplits = (map: MaskMap, edge: number = TRIPLE_EDGE): QuadSplit[] => {
  const splits: QuadSplit[] = []
  const seen = new Set<string>()
  for (const entry of map.entries) {
    const words = nameWords(entry.original)
    if (words.length < 4) continue
    for (let cut1 = 1; cut1 < words.length - 2; cut1 += 1) {
      for (let cut2 = cut1 + 1; cut2 < words.length - 1; cut2 += 1) {
        for (let cut3 = cut2 + 1; cut3 < words.length; cut3 += 1) {
          const tailWords = words.slice(0, cut1)
          const mid1Words = words.slice(cut1, cut2)
          const mid2Words = words.slice(cut2, cut3)
          const headWords = words.slice(cut3)
          const once = `${compareForm(entry.original)}\u0000${String(cut1)}\u0000${String(cut2)}\u0000${String(cut3)}`
          if (seen.has(once)) continue
          seen.add(once)
          const mid = (pick: string[]): RegExp =>
            new RegExp(`^[^\\p{L}\\p{M}\\p{N}]{0,${String(edge)}}${pick.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}[^\\p{L}\\p{M}\\p{N}]{0,${String(edge)}}$`, 'iu')
          splits.push({
            tail: new RegExp(`${HEAD_EDGE_PLAIN}${tailWords.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}[^\\p{L}\\p{N}]{0,12}$`, 'iu'),
            mid1: mid(mid1Words), mid2: mid(mid2Words),
            // A title or up to two initials may stand before the last words on the last page and stays beside the
            // token; readHead matches the name's own words and tells where they start.
            head: new RegExp(`^${headWords.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}`, 'iu'),
            token: entry.token, original: entry.original,
          })
        }
      }
    }
  }
  return splits.sort((left, right) => nameWords(right.original).length - nameWords(left.original).length)
}

const hideFourPage = (pages: readonly MaskedPage[], quads: readonly QuadSplit[], wideQuads: readonly QuadSplit[],
  map: MaskMap, names: ReadonlySet<string>, edge: EdgeTokens): void => {
  if (quads.length === 0) return
  // The longest middle slice any quad cut can hold: the whole name at most, with its joiners and the wide allowance
  // on both sides. A middle page body longer than this can hold no middle word of any cut, so the window is skipped
  // before any split is tried.
  let longest = 0
  for (const split of quads) longest = Math.max(longest, split.original.length)
  for (const split of wideQuads) longest = Math.max(longest, split.original.length)
  const midLimit = 2 * TRIPLE_EDGE_WIDE + 16 + 3 * longest
  // The body words of every page with the page they stand on, to ask whether another registered name reads in order
  // across the page edges of the window. Built only when a split has already fitted the four page edges, so an
  // ordinary paper never pays for it.
  let heldWords: { word: string; page: number; atStart: boolean; atEnd: boolean }[] | null = null
  const bodyWords = (): { word: string; page: number; atStart: boolean; atEnd: boolean }[] => {
    if (heldWords !== null) return heldWords
    const words: { word: string; page: number; atStart: boolean; atEnd: boolean }[] = []
    pages.forEach((page, index) => {
      const text = textOf(page)
      if (text === '') return
      const win = bodyWindow(text)
      if (win.end <= win.start) return
      // A token already made stands for its party's words, so the original words of the body are read back when they can be.
      const source = originalOfSlice(text, win.start, win.end, edge.tokensOf(index)) ?? text.slice(win.start, win.end)
      const found = [...source.matchAll(/[\p{L}\p{M}]+/gu)].map((match) => compareForm(match[0]))
      found.forEach((word, at) => {
        words.push({ word, page: index, atStart: at === 0, atEnd: at === found.length - 1 })
      })
    })
    heldWords = words
    return words
  }
  // Another registered name that shares a word is a risk only where it could fit the same page-edge words in order:
  // its words stand next to each other in the pages' bodies, cross at least one page boundary (or are a single word
  // at a page edge) and touch the pages of this window. Then the paper gets main's answer.
  const anotherFits = (split: QuadSplit, windowPages: readonly number[]): boolean => {
    const key = compareForm(split.original)
    const from = Math.min(...windowPages)
    const to = Math.max(...windowPages)
    const words2 = bodyWords()
    for (const entry of map.entries) {
      if (entry.hidden === true || !TOKEN.test(entry.token)) continue
      if (compareForm(entry.original ?? '') === key) continue
      const words = nameWords(entry.original ?? '')
      if (words.length === 0) continue
      for (let at = 0; at + words.length <= words2.length; at += 1) {
        if (!words.every((word, offset) => words2[at + offset]?.word === word)) continue
        const first = words2[at] as { page: number; atStart: boolean; atEnd: boolean }
        const last = words2[at + words.length - 1] as { page: number; atStart: boolean; atEnd: boolean }
        const spansPages = last.page > first.page
        const edgeWord = words.length === 1 && (first.atStart || first.atEnd)
        if (!spansPages && !edgeWord) continue
        if (last.page < from || first.page > to) continue
        return true
      }
    }
    return false
  }
  const nonEmpty = pages.map((page, index) => (textOf(page) === '' ? -1 : index)).filter((index) => index >= 0)
  // Only a four-page window is joined: a name over five pages, one word a page, is left as main leaves it.
  for (let at = 0; at + 3 < nonEmpty.length; at += 1) {
    const i1 = nonEmpty[at] as number
    const i2 = nonEmpty[at + 1] as number
    const i3 = nonEmpty[at + 2] as number
    const i4 = nonEmpty[at + 3] as number
    const p1 = pages[i1] as MaskedPage
    const p2 = pages[i2] as MaskedPage
    const p3 = pages[i3] as MaskedPage
    const p4 = pages[i4] as MaskedPage
    const attempt = (splits: readonly QuadSplit[], leftWindow: { start: number; end: number },
      mid1Window: { start: number; end: number }, mid2Window: { start: number; end: number },
      rightWindow: { start: number; end: number }): boolean => {
      if (leftWindow.end <= leftWindow.start || mid1Window.end <= mid1Window.start
        || mid2Window.end <= mid2Window.start || rightWindow.end <= rightWindow.start) return false
      const endText = p1.text.slice(0, leftWindow.end)
      const mid1Text = p2.text.slice(mid1Window.start, mid1Window.end)
      const mid2Text = p3.text.slice(mid2Window.start, mid2Window.end)
      if (mid1Text.length > midLimit || mid2Text.length > midLimit) return false
      const startText = p4.text.slice(rightWindow.start)
      const prefixes = headPrefixes(startText)
      const fits: { split: QuadSplit; tail: RegExpExecArray; mid1: RegExpExecArray; mid2: RegExpExecArray; head: HeadMatch }[] = []
      for (const split of splits) {
        // The cheap checks on the page ends come first; the scan of the whole paper for another name that fits the
        // same edge words runs only on a split that has already fitted all four page edges.
        const tail = split.tail.exec(endText)
        if (tail === null) continue
        const mid1 = split.mid1.exec(mid1Text)
        if (mid1 === null) continue
        const mid2 = split.mid2.exec(mid2Text)
        if (mid2 === null) continue
        const head = readHead(split.head, startText, prefixes)
        if (head === null) continue
        if (!sameLetterCase(split.original, [tail[0], mid1[0], mid2[0], head.headText])) continue
        const allowed = !stopsSentence(tail[0])
          && middleStopOk(mid1[0], split.original) && middleStopOk(mid2[0], split.original)
          && !stopsInsideName(tail[0]) && !stopsInsideName(head.headText)
        if (!allowed) continue
        fits.push({ split, tail, mid1, mid2, head })
      }
      if (fits.length === 0) return false
      const surviving = fits.filter((fit) => !fits.some((other) => other !== fit
        && (other.tail[0].length > fit.tail[0].length || other.mid1[0].length > fit.mid1[0].length
          || other.mid2[0].length > fit.mid2[0].length
          || other.head.end - other.head.headAt > fit.head.end - fit.head.headAt)))
      const free = surviving.filter((fit) => !anotherFits(fit.split, [i1, i2, i3, i4]))
      if (free.length !== 1) return false
      const { split, tail, mid1, mid2, head } = free[0] as typeof fits[number]
      const trailOf = (text: string, tokenAt: number, _tokens: TokenSpan[] | null): number => {
        let trail = /[^\p{L}\p{M}\p{N}\u00ad-]+$/u.exec(text)?.[0].length ?? 0
        if (trail > 0 && text[tokenAt - trail] === '.' && initialStop(text.slice(0, tokenAt - trail), split.original)) trail -= 1
        return trail
      }
      const aFrom = tail.index ?? 0
      const aTrail = trailOf(tail[0], tail[0].length, null)
      const aTo = leftWindow.end - aTrail
      // Middle page slices: furniture beside the word stays outside the token.
      const midSpan = (win: { start: number; end: number }, found: RegExpExecArray): { from: number; to: number } => {
        const lead = /^[^\p{L}\p{M}\p{N}]*/u.exec(found[0])?.[0].length ?? 0
        let trail = /[^\p{L}\p{M}\p{N}\u00ad-]+$/u.exec(found[0])?.[0].length ?? 0
        if (trail > 0 && found[0][found[0].length - trail] === '.'
          && initialStop(found[0].slice(0, found[0].length - trail), split.original)) {
          trail -= 1
        }
        const at = win.start + (found.index ?? 0)
        return { from: at + lead, to: at + found[0].length - trail }
      }
      const m1 = midSpan(mid1Window, mid1)
      const m2 = midSpan(mid2Window, mid2)
      const cFrom = rightWindow.start + head.headAt
      let cTo = rightWindow.start + head.end
      if (startText[head.end] === '.' && initialStop(head.headText, split.original)) cTo += 1
      const before = endText.slice(Math.max(0, aFrom - 80), aFrom)
      const after = startText.slice(head.end, head.end + 80)
      const chosenToken = maskWithContext(split.original, map, before, after)
      const token = TOKEN.test(chosenToken) ? chosenToken : split.token
      const replace = (page: MaskedPage, index: number, from: number, to: number): void => {
        const tokens = edge.tokensOf(index)
        const words = originalOfSlice(page.text, from, to, tokens)
        page.text = `${page.text.slice(0, from)}${token}${page.text.slice(to)}`
        edge.setTokens(index, words === null ? null : tokensAfter(tokens, from, to, token, words))
      }
      replace(p1, i1, aFrom, aTo)
      replace(p2, i2, m1.from, m1.to)
      replace(p3, i3, m2.from, m2.to)
      replace(p4, i4, cFrom, cTo)
      return true
    }
    if (attempt(quads, bodyWindow(p1.text), bodyWindow(p2.text), bodyWindow(p3.text), bodyWindow(p4.text))) continue
    if (attempt(quads, bodyWindow2(p1.text, names), bodyWindow2(p2.text, names),
      bodyWindow2(p3.text, names), bodyWindow2(p4.text, names))) continue
    if (attempt(wideQuads, bodyWindow(p1.text), bodyWindow(p2.text), bodyWindow(p3.text), bodyWindow(p4.text))) continue
    attempt(wideQuads, bodyWindow2(p1.text, names), bodyWindow2(p2.text, names),
      bodyWindow2(p3.text, names), bodyWindow2(p4.text, names))
  }
}

// The window of a page the seam guard reads: enough to hold the end of one page's body and the start of the next.
const SEAM_WINDOW = 120
// What may stand between the words of one name at a seam: a page number, a running title, a footer line, a bracket.
// Bounded, so a name is never looked for across a whole page, and the match itself must run over the seam.
const SEAM_SLACK = '[\\s\\S]{0,80}'
// A one-word name cut across the seam, at a hyphen or without one: the two halves sit at the end and the start.
const SEAM_CUT_GAP = '[^\\S\\n]*(?:[-\\u00ad][^\\S\\n]*)?\\n[^\\S\\n]*'

/**
 * The names the register holds that can still be read ACROSS a seam: the two pages as one text, with any short run of
 * page furniture allowed between the words of the name, and the match itself running from one page into the other. The
 * masker hides what it can; this is the guard that decides whether the rest may go, and it is deliberately looser than
 * the masker, exactly as findUnmasked is inside a page.
 */
const seamsRead = (pages: readonly MaskedPage[], map: MaskMap, names: ReadonlySet<string>): string[] => {
  const found: string[] = []
  const seen = new Set<string>()
  const watches: { original: string; regex: RegExp }[] = []
  for (const entry of map.entries) {
    const words = nameWords(entry.original)
    if (words.length === 0) continue
    const key = words.join(' ')
    if (seen.has(key)) continue
    seen.add(key)
    if (words.length === 1) {
      const chars = Array.from(words[0] as string)
      if (chars.length < 2) continue
      const variants: string[] = []
      for (let cut = 1; cut < chars.length; cut += 1) {
        if (MARK.test(chars[cut] as string)) continue
        variants.push(`${seamWord(chars.slice(0, cut).join(''))}${SEAM_CUT_GAP}${seamWord(chars.slice(cut).join(''))}`)
      }
      if (variants.length === 0) continue
      watches.push({
        original: entry.original,
        regex: new RegExp(`${HEAD_EDGE_PLAIN}(?:${variants.join('|')})${seamNameEnd()}`, 'iu'),
      })
      continue
    }
    watches.push({
      original: entry.original,
      regex: new RegExp(`${HEAD_EDGE_PLAIN}${words.map(seamWord).join(SEAM_SLACK)}${seamNameEnd()}`, 'iu'),
    })
  }
  if (watches.length === 0) return []
  // Read the seams through both windows and report what either finds.
  const windows: ((text: string) => { start: number; end: number })[] = [
    (text) => bodyWindow(text),
    (text) => bodyWindow2(text, names),
  ]
  for (const window of windows) {
    for (let at = 0; at < pages.length; at += 1) {
      // The next page that has text: a blank page between the halves changes nothing.
      const next = pages.slice(at + 1).find((page) => textOf(page) !== '')
      if (next === undefined) break
      const left = window(textOf(pages[at]))
      if (left.end <= left.start) continue
      const right = window(textOf(next))
      const before = textOf(pages[at]).slice(Math.max(left.start, left.end - SEAM_WINDOW), left.end)
      const after = textOf(next).slice(right.start, right.start + SEAM_WINDOW)
      const joined = `${before}\n${after}`
      for (const watch of watches) {
        if (found.includes(watch.original)) continue
        // The name must run from one page into the other: a name inside one page was the guard's business already.
        const straddles = [...joined.matchAll(new RegExp(watch.regex.source, 'giu'))]
          .some((match) => (match.index ?? 0) < before.length && (match.index ?? 0) + match[0].length > before.length + 1)
        if (straddles) found.push(watch.original)
      }
    }
  }
  return found
}

// A registered name word standing at the edge of some page's body (in either body window) is the only way a
// three-page run of the name can meet the pages: when none stands there, the three-page work is skipped.
const edgeTripleWords = (map: MaskMap): ReadonlySet<string> => {
  const words = new Set<string>()
  for (const entry of map.entries) for (const word of nameWords(entry.original)) words.add(word)
  return words
}
// The words of a body edge as the register writes them: letters and marks, with the joiners and any apostrophe inside
// a word kept with it ("D'Cruz" is one word), so a name word with an apostrophe is seen at the page edge.
const SEAM_EDGE_WORD = new RegExp(
  `[\\p{L}\\p{M}]+(?:${JOINER_RUN}(?:${ANY_APOSTROPHE}${JOINER_RUN})?[\\p{L}\\p{M}]+)*`, 'gu')
const edgeHasNameWord = (pages: readonly MaskedPage[], names: ReadonlySet<string>,
  words: ReadonlySet<string>): boolean => {
  if (words.size === 0) return false
  for (const page of pages) {
    const text = textOf(page)
    if (text === '') continue
    for (const window of [bodyWindow(text), bodyWindow2(text, names)]) {
      if (window.end <= window.start) continue
      const body = text.slice(window.start, window.end)
      for (const part of [body.slice(0, 120), body.slice(-120)]) {
        for (const token of part.match(SEAM_EDGE_WORD) ?? []) {
          if (words.has(compareForm(token))) return true
        }
      }
    }
  }
  return false
}

// A name whose words run over three pages in order and were not hidden with a token is reported here: its first
// words must end the first page's body, the middle page must hold only its next words (page furniture beside them is
// fine) and its last words must start the last page's body. This is the guard for the three-page joins the narrow fit
// and the sentence stop decline: a name it still reads is refused, never sent readable. A name whose first words open
// page 1 or whose last words stand inside page 3 is not read as a three-page run; a three-page name after a full stop
// is sent as on main. The names the register holds whose first words end the first page's body, whose next words are
// the middle page's only content and whose last words start the last page's body: only those are read as one name run
// over three pages and reported. Words that merely stand inside a sentence on an outer page are not that name.
const tripleWatches = (map: MaskMap): { original: string; splits: TripleSplit[] }[] => {
  const out: { original: string; splits: TripleSplit[] }[] = []
  const seen = new Set<string>()
  for (const entry of map.entries) {
    const words = nameWords(entry.original)
    if (words.length < 3) continue
    const key = words.join(' ')
    if (seen.has(key)) continue
    seen.add(key)
    const splits: TripleSplit[] = []
    for (let cut = 1; cut < words.length - 1; cut += 1) {
      for (let midEnd = cut + 1; midEnd < words.length; midEnd += 1) {
        const tailWords = words.slice(0, cut)
        const midWords = words.slice(cut, midEnd)
        const headWords = words.slice(midEnd)
        splits.push({
          tail: new RegExp(`${HEAD_EDGE_PLAIN}${tailWords.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}[^\\p{L}\\p{N}]{0,12}$`, 'iu'),
          mid: new RegExp(`^[^\\p{L}\\p{M}\\p{N}]{0,40}${midWords.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}[^\\p{L}\\p{M}\\p{N}]{0,40}$`, 'iu'),
          head: new RegExp(`^${headWords.map(seamWord).join(SEAM_GAP)}${seamNameEnd()}`, 'iu'),
          token: entry.token, original: entry.original, midWord: midWords[0] as string, midWords: midWords.length,
        })
      }
    }
    if (splits.length > 0) out.push({ original: entry.original, splits })
  }
  return out
}
const triplesRead = (pages: readonly MaskedPage[], map: MaskMap, names: ReadonlySet<string>): string[] => {
  const found: string[] = []
  const watches = tripleWatches(map)
  if (watches.length === 0) return []
  const windows: ((text: string) => { start: number; end: number })[] = [
    (text) => bodyWindow(text),
    (text) => bodyWindow2(text, names),
  ]
  for (const window of windows) {
    for (let at = 0; at < pages.length; at += 1) {
      if (textOf(pages[at]) === '') continue
      let midIndex = -1
      for (let later = at + 1; later < pages.length; later += 1) {
        if (textOf(pages[later]) !== '') { midIndex = later; break }
      }
      if (midIndex === -1) break
      let lastIndex = -1
      for (let later = midIndex + 1; later < pages.length; later += 1) {
        if (textOf(pages[later]) !== '') { lastIndex = later; break }
      }
      if (lastIndex === -1) break
      const firstWin = window(textOf(pages[at]))
      const midWin = window(textOf(pages[midIndex]))
      const lastWin = window(textOf(pages[lastIndex]))
      if (firstWin.end <= firstWin.start || midWin.end <= midWin.start || lastWin.end <= lastWin.start) continue
      const left = textOf(pages[at]).slice(firstWin.start, firstWin.end)
      const middle = textOf(pages[midIndex]).slice(midWin.start, midWin.end)
      const right = textOf(pages[lastIndex]).slice(lastWin.start, lastWin.end)
      const rightPrefixes = headPrefixes(right)
      for (const watch of watches) {
        if (found.includes(watch.original)) continue
        for (const split of watch.splits) {
          if (found.includes(watch.original)) break
          // The name's first words must end the first page's body; the name's last words must start the last one.
          const tail = split.tail.exec(left)
          if (tail === null) continue
          const head = readHead(split.head, right, rightPrefixes) ?? looseHead(split.head, right)
          if (head === null) continue
          const mid = split.mid.exec(middle)
          if (mid === null) continue
          if (!tripleStopOk(mid[0], split.original)) continue
          const tailText = tail[0]
          // A full stop after the first words ends a sentence: several words on the middle page after it are not
          // read as the rest of this name.
          if (stopsSentence(tailText) && split.midWords > 1) continue
          found.push(watch.original)
        }
      }
    }
  }
  return found
}

// A four-page run whose last page begins with a title or two initials is refused when it was not hidden with a token:
// the names whose words end page 1, fill pages 2 and 3 (page furniture beside them) and start page 4 after the title
// or initials are reported here, never sent readable. Only the papers whose last page starts with such a prefix are
// read: a plain four-page run keeps the answer main gives where another registered name fits the same edge words.
const quadsRead = (pages: readonly MaskedPage[], quads: readonly QuadSplit[], names: ReadonlySet<string>): string[] => {
  const found: string[] = []
  if (quads.length === 0) return found
  let longest = 0
  for (const split of quads) longest = Math.max(longest, split.original.length)
  const midLimit = 2 * TRIPLE_EDGE_WIDE + 16 + 3 * longest
  const watches: { original: string; splits: QuadSplit[] }[] = []
  const index = new Map<string, number>()
  for (const split of quads) {
    const held = index.get(split.original)
    if (held !== undefined) {
      (watches[held] as { original: string; splits: QuadSplit[] }).splits.push(split)
    } else {
      index.set(split.original, watches.length)
      watches.push({ original: split.original, splits: [split] })
    }
  }
  const windows: ((text: string) => { start: number; end: number })[] = [
    (text) => bodyWindow(text),
    (text) => bodyWindow2(text, names),
  ]
  for (const window of windows) {
    for (let at = 0; at < pages.length; at += 1) {
      if (textOf(pages[at]) === '') continue
      const later: number[] = []
      for (let next = at + 1; next < pages.length && later.length < 3; next += 1) {
        if (textOf(pages[next]) !== '') later.push(next)
      }
      if (later.length < 3) break
      const firstWin = window(textOf(pages[at]))
      const mid1Win = window(textOf(pages[later[0] as number]))
      const mid2Win = window(textOf(pages[later[1] as number]))
      const lastWin = window(textOf(pages[later[2] as number]))
      if (firstWin.end <= firstWin.start || mid1Win.end <= mid1Win.start
        || mid2Win.end <= mid2Win.start || lastWin.end <= lastWin.start) continue
      if (mid1Win.end - mid1Win.start > midLimit || mid2Win.end - mid2Win.start > midLimit) continue
      const left = textOf(pages[at]).slice(firstWin.start, firstWin.end)
      const middle1 = textOf(pages[later[0] as number]).slice(mid1Win.start, mid1Win.end)
      const middle2 = textOf(pages[later[1] as number]).slice(mid2Win.start, mid2Win.end)
      const right = textOf(pages[later[2] as number]).slice(lastWin.start, lastWin.end)
      const rightPrefixes = headPrefixes(right)
      for (const watch of watches) {
        if (found.includes(watch.original)) continue
        for (const split of watch.splits) {
          const tail = split.tail.exec(left)
          if (tail === null) continue
          const mid1 = split.mid1.exec(middle1)
          if (mid1 === null) continue
          const mid2 = split.mid2.exec(middle2)
          if (mid2 === null) continue
          const head = readHead(split.head, right, rightPrefixes) ?? looseHead(split.head, right)
          if (head === null) continue
          // Lower-case ordinary words over pages stay as main leaves them.
          if (!sameLetterCase(split.original, [tail[0], mid1[0], mid2[0], head.headText])) continue
          // A four-page run is refused when its last page opens with an unread title or initials, or when a stop
          // check declined it in hideFourPage: a name split over the four pages and not hidden is refused rather
          // than sent readable.
          const stopDeclined = stopsSentence(tail[0]) || !middleStopOk(mid1[0], split.original)
            || !middleStopOk(mid2[0], split.original) || stopsInsideName(tail[0])
            || stopsInsideName(head.headText)
          if (!head.prefixed && !stopDeclined) continue
          found.push(watch.original)
          break
        }
      }
    }
  }
  return found
}

/** The map of one document, built the same way maskDocument builds it: the register plus this document's hidden words.
 *  A follow-up question is masked with it, so the question and the pages always hide the same words with the same
 *  tokens. */
export const questionMap = (map: MaskMap, docHidden: readonly string[]): MaskMap => documentMap(map, docHidden)

// A hidden number stands in a document in more than one spelling ("24110 12345", "2411012345", in Devanagari digits).
// Each spelling takes a token of its own after every other token, so the answer shows the number as that page has it.
const withSpellings = (map: MaskMap, texts: readonly string[]): MaskMap => {
  const held = new Set(map.entries.map((entry) => compareForm(entry.original)))
  const entries = [...map.entries]
  let next = nextTokenNumber(map)
  for (const entry of map.entries) {
    if (entry.hidden !== true) continue
    for (const spelling of texts.flatMap((text) => numberSpellings(text, entry.original))) {
      const key = compareForm(spelling)
      if (key === '' || held.has(key)) continue
      held.add(key)
      entries.push({ original: spelling, token: `[[PARTY_${String(next)}]]`, hidden: true })
      next += 1
    }
  }
  return entries.length === map.entries.length ? map : { entries }
}

// ---- A hidden short name beside the rest of a longer registered name -----------------------------------------
// A short registered name at the edge of one page may be masked to its token, while the remaining words of a longer
// registered name or alias it is part of stand at the start of the next page (or the other way round). A join is made
// only where the words the token replaced at that place, read from the original page text, are exactly the missing
// beginning or end of one longer registered name. When that is not certain, or more than one longer name fits, the
// pages are left as the masking alone leaves them.

/** The words of the original page text that one token of a masked page replaced. */
interface TokenSpan { start: number; end: number; token: string; words: string }
/** The token spans of one page, or null when they could not be read with certainty. */
type PageTokens = TokenSpan[] | null

/** The token spans of the pages of one document, read the first time a seam asks for them. */
interface EdgeTokens {
  tokensOf(index: number): PageTokens
  setTokens(index: number, tokens: PageTokens): void
}

/** The original words of a masked slice, or null when a token straddles its edge. */
const originalOfSlice = (text: string, from: number, to: number, tokens: PageTokens): string | null => {
  if (tokens === null) return null
  let out = ''
  let at = from
  for (const span of tokens) {
    if (span.end <= from) continue
    if (span.start >= to) break
    if (span.start < from || span.end > to) return null
    out += text.slice(at, span.start) + span.words
    at = span.end
  }
  return out + text.slice(at, to)
}

/** The token spans after the slice from-to of the masked text was replaced by one token. */
const tokensAfter = (tokens: PageTokens, from: number, to: number, token: string, words: string): PageTokens => {
  if (tokens === null) return null
  const delta = token.length - (to - from)
  const out: TokenSpan[] = []
  for (const span of tokens) {
    if (span.end <= from) { out.push(span); continue }
    if (span.start >= to) { out.push({ ...span, start: span.start + delta, end: span.end + delta }); continue }
  }
  out.push({ start: from, end: from + token.length, token, words })
  return out.sort((left, right) => left.start - right.start)
}

// One token at a time in the masked text: the shape unmask reads, never a piece of one.
const TOKEN_AT = /^\[\[PARTY_\d+\]\]/u
const LETTERS_ONLY = /^[\p{L}\p{M}]{1,4}$/u

// The words the masker really replaced by each token of a page. Between two tokens the masked text is the original
// text, so walking the original and the masked page together finds every span; a token that the paper typed itself stays
// part of the text and becomes no span, so it is never rewritten. Null when a span cannot be read with certainty.
interface TokenBases { raws: Map<string, string[]>; forms: Map<string, string[]>; limit: number }

const tokenBases = (full: MaskMap): TokenBases => {
  const raws = new Map<string, string[]>()
  const forms = new Map<string, string[]>()
  let longest = 0
  for (const entry of full.entries) {
    if (!TOKEN.test(entry.token)) continue
    const original = entry.original ?? ''
    const form = compareForm(original)
    if (form === '') continue
    raws.set(entry.token, [...(raws.get(entry.token) ?? []), original])
    forms.set(entry.token, [...(forms.get(entry.token) ?? []), form])
    longest = Math.max(longest, original.length)
  }
  return { raws, forms, limit: longest * 3 + 16 }
}

const maskTokenSpans = (original: string, masked: string, bases: TokenBases): PageTokens => {
  if (original === masked) return []
  const { raws, forms, limit } = bases
  const fitsEntry = (slice: string, token: string): boolean => {
    if (raws.get(token)?.includes(slice) === true) return true
    const form = compareForm(slice)
    return (forms.get(token) ?? []).some((base) =>
      form === base || (form.startsWith(base) && LETTERS_ONLY.test(form.slice(base.length))))
  }
  // The spans are found by a search that backs up to the last token with another possible end. It keeps its own
  // stack of open choices, so a page with many thousands of tokens never deepens the call stack.
  interface Choice { key: string; mark: number; oi: number; mi: number; token: string; ends: number[]; next: number }
  const failed = new Set<string>()
  const spans: TokenSpan[] = []
  // Reads plainly from one place to the end or to the next token whose end has to be chosen.
  const readFrom = (fromOi: number, fromMi: number): boolean | Choice => {
    const key = `${String(fromOi)}:${String(fromMi)}`
    if (failed.has(key)) return false
    let oi = fromOi
    let mi = fromMi
    while (mi < masked.length) {
      const tokenHere = TOKEN_AT.exec(masked.slice(mi))?.[0]
      if (tokenHere !== undefined && !original.startsWith(tokenHere, oi)) {
        const next = masked[mi + tokenHere.length]
        const ends: number[] = []
        if (next === undefined) {
          if (oi < original.length) ends.push(original.length)
        } else {
          const stop = Math.min(original.length, oi + limit)
          for (let end = oi + 1; end <= stop; end += 1) {
            if (original[end] === next && fitsEntry(original.slice(oi, end), tokenHere)) ends.push(end)
          }
        }
        // The masker takes the longest entry first.
        ends.sort((left, right) => right - left)
        return { key, mark: spans.length, oi, mi, token: tokenHere, ends, next: 0 }
      }
      if (oi < original.length && original[oi] === masked[mi]) {
        oi += 1
        mi += 1
        continue
      }
      failed.add(key)
      return false
    }
    if (oi >= original.length) return true
    failed.add(key)
    return false
  }
  const open: Choice[] = []
  let read = readFrom(0, 0)
  for (;;) {
    if (read === true) return spans
    if (read !== false) open.push(read)
    const choice = open[open.length - 1]
    if (choice === undefined) return null
    spans.length = choice.mark
    const end = choice.ends[choice.next]
    if (end === undefined) {
      failed.add(choice.key)
      open.pop()
      read = false
      continue
    }
    choice.next += 1
    spans.push({ start: choice.mi, end: choice.mi + choice.token.length, token: choice.token,
      words: original.slice(choice.oi, end) })
    read = readFrom(end, choice.mi + choice.token.length)
  }
}

// A line that holds a token stands for a name in the body, so it is never read as a running title or furniture.
const EDGE_TOKEN_LINE = /\[\[PARTY_\d+\]\]/u

/**
 * The body window of a masked page for the edge join. Page lines (the shared rule) are skipped at either edge; a page
 * line that holds a token or a word of a registered name is no furniture, so the join is not made across it.
 */
const edgeBodyWindow = (text: string, names: ReadonlySet<string>): { start: number; end: number; blocked: boolean } => {
  let start = 0
  let end = text.length
  let blocked = false
  const kind = (line: string): 'skip' | 'block' | 'stop' => {
    const trimmed = line.trim()
    if (trimmed === '' || !/\p{L}/u.test(trimmed)) return 'skip'
    if (!isPageLine(trimmed)) return 'stop'
    if (EDGE_TOKEN_LINE.test(trimmed) || holdsNameWord(trimmed, names)) return 'block'
    return 'skip'
  }
  for (let n = 0; n < FURNITURE_LINES && start < end; n += 1) {
    const at = text.indexOf('\n', start)
    if (at === -1 || at >= end) break
    const decision = kind(text.slice(start, at))
    if (decision === 'block') { blocked = true; break }
    if (decision === 'stop') break
    start = at + 1
  }
  for (let n = 0; n < FURNITURE_LINES && !blocked && end > start; n += 1) {
    const at = text.lastIndexOf('\n', end - 1)
    if (at < start) {
      const decision = kind(text.slice(start, end))
      if (decision === 'block') blocked = true
      else if (decision === 'skip') end = start
      break
    }
    const decision = kind(text.slice(at + 1, end))
    if (decision === 'block') { blocked = true; break }
    if (decision === 'stop') break
    end = at
  }
  return { start, end: stripBoundaryCR(text, start, end), blocked }
}

/** One longer entry of the register, in the words the seam compares. */
interface LongerEntry { token: string; words: string[] }

const longerEntries = (map: MaskMap): LongerEntry[] => {
  const out: LongerEntry[] = []
  for (const entry of map.entries) {
    if (entry.hidden === true || !TOKEN.test(entry.token)) continue
    const words = compareForm(entry.original ?? '').split(' ').filter((word) => word !== '')
    if (words.length === 0) continue
    out.push({ token: entry.token, words })
  }
  return out
}

// A complete word of a name: one letter alone is an initial and is never enough for a join.
const wordLetters = (word: string): number => (word.match(/[\p{L}\p{M}]/gu) ?? []).length
const hasCompleteWord = (words: readonly string[]): boolean => words.some((word) => wordLetters(word) > 1)
const joinWords = (text: string): string[] => compareForm(text).split(' ').filter((word) => word !== '')

const SPACE = /[ \t\u00a0]/u
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u

interface RawCandidate { text: string; start: number; end: number }

/** The word groups at the start of a slice, one candidate per group count. Stops at a token or a line break. */
const startCandidates = (slice: string): RawCandidate[] => {
  const out: RawCandidate[] = []
  let at = 0
  while (at < slice.length && SPACE.test(slice[at] as string)) at += 1
  const from = at
  let count = 0
  while (count < 8 && at < slice.length) {
    if (slice.startsWith('[[', at)) break
    if (slice[at] === '\n') break
    let end = at
    while (end < slice.length && !SPACE.test(slice[end] as string) && slice[end] !== '\n') {
      if (end > at && slice.startsWith('[[', end)) break
      end += 1
    }
    let trimmed = end
    while (trimmed > at && !WORD_CHAR.test(slice[trimmed - 1] as string)) trimmed -= 1
    if (trimmed === at) break
    const next = slice[end]
    // A word that runs on into a letter or a token is not a whole word at a candidate edge.
    if (next !== undefined && next !== '\n' && !SPACE.test(next) && !slice.startsWith('[[', end)
      && WORD_CHAR.test(next)) break
    count += 1
    out.push({ text: slice.slice(from, trimmed), start: from, end: trimmed })
    at = end
    while (at < slice.length && (SPACE.test(slice[at] as string) || slice[at] === ',' || slice[at] === ';')) at += 1
  }
  return out
}

/** The word groups at the end of a slice, one candidate per group count. */
const endCandidates = (slice: string): RawCandidate[] => {
  const out: RawCandidate[] = []
  let end = slice.length
  while (end > 0 && SPACE.test(slice[end - 1] as string)) end -= 1
  if (end === 0 || !WORD_CHAR.test(slice[end - 1] as string)) return out
  let at = end
  let count = 0
  while (count < 8 && at > 0) {
    if (!WORD_CHAR.test(slice[at - 1] as string)) break
    let wordStart = at
    while (wordStart > 0 && !SPACE.test(slice[wordStart - 1] as string) && slice[wordStart - 1] !== '\n') wordStart -= 1
    while (wordStart < at && !WORD_CHAR.test(slice[wordStart] as string)) wordStart += 1
    if (slice.slice(wordStart, at).includes('[[') || slice.slice(wordStart, at).includes(']]')) break
    count += 1
    out.push({ text: slice.slice(wordStart, end), start: wordStart, end })
    at = wordStart
    while (at > 0 && SPACE.test(slice[at - 1] as string)) at -= 1
  }
  return out
}

/** The longer entries one token's words and the raw words at the other page edge complete, when exactly one does. */
const edgeFits = (entries: readonly LongerEntry[], side: 'leftToken' | 'rightToken', wWords: readonly string[],
  others: readonly RawCandidate[]): { token: string; candidate: RawCandidate }[] => {
  if (!hasCompleteWord(wWords)) return []
  const fits: { token: string; candidate: RawCandidate }[] = []
  const seen = new Set<string>()
  for (const candidate of others) {
    const rWords = joinWords(candidate.text)
    if (!hasCompleteWord(rWords)) continue
    for (const entry of entries) {
      if (entry.words.length <= wWords.length) continue
      if (side === 'leftToken') {
        if (!wWords.every((word, index) => entry.words[index] === word)) continue
        if (entry.words.slice(wWords.length).join(' ') !== rWords.join(' ')) continue
      } else {
        const offset = entry.words.length - wWords.length
        if (!wWords.every((word, index) => entry.words[offset + index] === word)) continue
        if (entry.words.slice(0, offset).join(' ') !== rWords.join(' ')) continue
      }
      const key = `${entry.token}\u0000${String(candidate.start)}:${String(candidate.end)}`
      if (seen.has(key)) continue
      seen.add(key)
      fits.push({ token: entry.token, candidate })
    }
  }
  return fits
}

/** True when the candidate words begin another registered name that is longer than they are: that other name may run
 *  on over the next page, so the words are left for the seam guard rather than read as part of this join. */
const startsAnotherName = (entries: readonly LongerEntry[], token: string, words: readonly string[]): boolean =>
  words.length > 0 && entries.some((entry) => entry.token !== token && entry.words.length > words.length
    && words.every((word, index) => entry.words[index] === word))

/** True when the words after a candidate really continue another registered name that the candidate words begin. */
const continuesAnotherName = (entries: readonly LongerEntry[], token: string, words: readonly string[],
  rest: readonly string[]): boolean =>
  words.length > 0 && entries.some((entry) => entry.token !== token && entry.words.length > words.length
    && words.every((word, index) => entry.words[index] === word)
    && rest.length >= entry.words.length - words.length
    && entry.words.slice(words.length).every((word, index) => rest[index] === word))

/** Replaces a short name's token at one page edge and the rest of a longer name at the next page edge by the longer
 *  name's token. Only the words the token really replaced are read, from the original page text, and only when they
 *  with the raw words beside them make exactly one longer registered name. */
const applyEdgeNames = (pages: readonly MaskedPage[], edge: EdgeTokens, map: MaskMap,
  names: ReadonlySet<string>): ((hits: readonly string[]) => boolean)[] => {
  const entries = longerEntries(map)
  if (entries.length < 2) return []
  const held: ((hits: readonly string[]) => boolean)[] = []
  const replace = (page: MaskedPage, index: number, from: number, to: number, token: string): void => {
    const tokens = edge.tokensOf(index)
    const words = originalOfSlice(page.text, from, to, tokens)
    page.text = `${page.text.slice(0, from)}${token}${page.text.slice(to)}`
    edge.setTokens(index, words === null ? null : tokensAfter(tokens, from, to, token, words))
  }
  for (let at = 0; at < pages.length; at += 1) {
    const left = pages[at] as MaskedPage
    if (textOf(left) === '') continue
    let rightIndex = -1
    for (let next = at + 1; next < pages.length; next += 1) {
      if (textOf(pages[next]) !== '') { rightIndex = next; break }
    }
    if (rightIndex === -1) break
    const right = pages[rightIndex] as MaskedPage
    const leftWin = edgeBodyWindow(left.text, names)
    const rightWin = edgeBodyWindow(right.text, names)
    if (leftWin.blocked || rightWin.blocked) continue
    if (leftWin.end <= leftWin.start || rightWin.end <= rightWin.start) continue
    const leftSlice = left.text.slice(leftWin.start, leftWin.end)
    const rightSlice = right.text.slice(rightWin.start, rightWin.end)

    // The token ends the left page and the longer name's remaining words begin the right page.
    const endToken = /(\[\[PARTY_\d+\]\])([ \t\u00a0]*)$/u.exec(leftSlice)
    if (endToken !== null) {
      const tokenAt = leftWin.start + (endToken.index ?? 0)
      const token = endToken[1] as string
      const span = (edge.tokensOf(at) ?? []).find((item) => item.start === tokenAt && item.end === tokenAt + token.length
        && item.token === token)
      if (span !== undefined) {
        const allFits = edgeFits(entries, 'leftToken', joinWords(span.words), startCandidates(rightSlice))
        const fits = allFits.filter((fit) => {
          const words = joinWords(fit.candidate.text)
          if (!startsAnotherName(entries, fit.token, words)) return true
          const rest: string[] = [...joinWords(rightSlice.slice(fit.candidate.end))]
          for (let later = rightIndex + 1; later < pages.length && rest.length < 8; later += 1) {
            rest.push(...joinWords(textOf(pages[later])))
          }
          return !continuesAnotherName(entries, fit.token, words, rest)
        })
        if (fits.length === 1) {
          const fit = fits[0] as { token: string; candidate: RawCandidate }
          replace(left, at, tokenAt, tokenAt + token.length, fit.token)
          replace(right, rightIndex, rightWin.start + fit.candidate.start, rightWin.start + fit.candidate.end, fit.token)
          continue
        }
        // The filter held back the only join that fits. If no later pass hides or reports those words, make main's
        // own join after all, so the result is never less hidden than main. One new refusal is possible: on
        // "Rao Mehra Khan" over "The clerk met Asha" | "Rao." | "Mehra" | "Khan came." the held join cannot be
        // applied and the name is reported where main joins it.
        if (fits.length === 0 && allFits.length === 1) {
          const fit = allFits[0] as { token: string; candidate: RawCandidate }
          const rightFrom = rightWin.start + fit.candidate.start
          const rightTo = rightWin.start + fit.candidate.end
          const rightText = right.text.slice(rightFrom, rightTo)
          const candidateWords = joinWords(rightText)
          held.push((hits) => {
            const leftNow = pages[at] as MaskedPage
            const rightNow = pages[rightIndex] as MaskedPage
            if (!TOKEN.test(leftNow.text.slice(tokenAt, tokenAt + token.length))) return false
            if (rightNow.text.slice(rightFrom, rightTo) !== rightText) return false
            const reported = hits.some((hit) => {
              const hitWords = joinWords(hit)
              return candidateWords.length > 0
                && candidateWords.every((word, index) => hitWords[index] === word)
            })
            if (reported) return false
            replace(leftNow, at, tokenAt, tokenAt + token.length, fit.token)
            replace(rightNow, rightIndex, rightFrom, rightTo, fit.token)
            return true
          })
        }
      }
    }

    // The longer name's first words end the left page and the short name's token begins the right page.
    const startToken = /^([ \t\u00a0]*)(\[\[PARTY_\d+\]\])/u.exec(rightSlice)
    if (startToken !== null) {
      const tokenAt = rightWin.start + (startToken[1]?.length ?? 0)
      const token = startToken[2] as string
      const span = (edge.tokensOf(rightIndex) ?? []).find((item) => item.start === tokenAt
        && item.end === tokenAt + token.length && item.token === token)
      if (span !== undefined) {
        const fits = edgeFits(entries, 'rightToken', joinWords(span.words), endCandidates(leftSlice))
        if (fits.length === 1) {
          const fit = fits[0] as { token: string; candidate: RawCandidate }
          replace(left, at, leftWin.start + fit.candidate.start, leftWin.start + fit.candidate.end, fit.token)
          replace(right, rightIndex, tokenAt, tokenAt + token.length, fit.token)
        }
      }
    }
  }
  // Held joins are applied by maskDocument when no later guard reports those words.
  return held
}

/** The body of one page and the body of the page after it, as one text. A name cut by the page end is whole here,
 *  and a passage that runs over the end can be read the way the model read it. Page numbers and running titles at
 *  the edges of either page are no part of it. */
export const seamText = (text: string, next: string): string => {
  const left = bodyWindow(text)
  const right = bodyWindow(next)
  return `${text.slice(left.start, left.end)}\n${next.slice(right.start, right.end)}`
}

export const maskDocument: MaskDocumentFn = (doc, map, docHidden) => {
  const pages: MaskedPage[] = []
  const unmaskedHits: string[] = []
  // A page that was not read has no text to send and is left out: a scanned or old font page is named on screen, never
  // masked into an empty page.
  const readable = doc.pages.filter((page) => page.status === 'read')
  const texts = readable.map((page) => textOf(page))
  const full = withSpellings(documentMap(map, docHidden), texts)
  // The longest name first, so a name that begins or ends a longer one never takes the longer one's seam.
  const splits = seamSplits(full).map((split, order) => ({ split, order, words: nameWords(split.original).length }))
    .sort((x, y) => y.words - x.words || x.order - y.order).map((item) => item.split)
  const names = nameWordSet(full)
  const triples = tripleSplits(full)
  const wideTriples = tripleSplits(full, TRIPLE_EDGE_WIDE)
  const quads = quadSplits(full)
  const wideQuads = quadSplits(full, TRIPLE_EDGE_WIDE)
  const CONTEXT = 80
  const tailOf = (text: string): string => {
    const body = bodyWindow(text)
    return text.slice(Math.max(body.start, body.end - CONTEXT), body.end)
  }
  const headOf = (text: string): string => {
    const body = bodyWindow(text)
    return text.slice(body.start, Math.min(body.end, body.start + CONTEXT))
  }
  // The word beside an alias on the page before or after decides the alias's token at a page seam too.
  const before: string[] = texts.map(() => '')
  let lastTail = ''
  texts.forEach((text, index) => {
    before[index] = lastTail
    if (text !== '') lastTail = tailOf(text)
  })
  const after: string[] = texts.map(() => '')
  let nextHead = ''
  for (let index = texts.length - 1; index >= 0; index -= 1) {
    after[index] = nextHead
    if (texts[index] !== '') nextHead = headOf(texts[index] as string)
  }
  readable.forEach((page, index) => {
    const raw = texts[index] as string
    const body = bodyWindow(raw)
    const leading = raw.slice(0, body.start)
    const bodyText = raw.slice(body.start, body.end)
    const trailing = raw.slice(body.end)
    let text = maskWithContext(bodyText, full, before[index] as string, after[index] as string)
    if (leading !== '') text = maskWithContext(leading, full, '', '') + text
    if (trailing !== '') text += maskWithContext(trailing, full, '', '')
    pages.push({ ref: page.ref, text })
    // The guard is stronger than the masker: it reads the masked text as a person does and reports every name it can
    // still find, so the caller refuses the whole document rather than sending a part of a name.
    for (const hit of findUnmasked(text, full)) if (!unmaskedHits.includes(hit)) unmaskedHits.push(hit)
  })
  // The seams: a name cut by the end of a page is hidden on both sides of it, and then read again, so a seam that
  // could not be hidden is refused rather than sent as two readable halves.
  if (splits.length > 0) {
    const masked = pages.map((page) => textOf(page))
    let bases: TokenBases | null = null
    const spans: (PageTokens | undefined)[] = pages.map(() => undefined)
    const edge: EdgeTokens = {
      tokensOf: (index) => {
        const held = spans[index]
        if (held !== undefined) return held
        bases ??= tokenBases(full)
        const read = maskTokenSpans(texts[index] ?? '', masked[index] ?? '', bases)
        spans[index] = read
        return read
      },
      setTokens: (index, tokens) => { spans[index] = tokens },
    }
    for (let at = 0; at < pages.length; at += 1) {
      if (textOf(pages[at]) === '') continue
      let nextIndex = -1
      for (let later = at + 1; later < pages.length; later += 1) {
        if (textOf(pages[later]) !== '') { nextIndex = later; break }
      }
      if (nextIndex === -1) break
      hideSeam(pages[at] as MaskedPage, pages[nextIndex] as MaskedPage, splits, full, names, edge, at, nextIndex)
    }
    const tripleWords = edgeTripleWords(full)
    const runTriples = edgeHasNameWord(pages, names, tripleWords)
    if (runTriples) hideThreePage(pages, triples, wideTriples, full, names, edge)
    if (runTriples) hideFourPage(pages, quads, wideQuads, full, names, edge)
    const heldJoins = applyEdgeNames(pages, edge, full, names)
    const readLater = (): string[] => {
      const out: string[] = []
      for (const hit of seamsRead(pages, full, names)) if (!out.includes(hit)) out.push(hit)
      if (runTriples) {
        for (const hit of triplesRead(pages, full, names)) if (!out.includes(hit)) out.push(hit)
        for (const hit of quadsRead(pages, quads, names)) if (!out.includes(hit)) out.push(hit)
      }
      return out
    }
    let later = readLater()
    let joined = false
    // From the last page to the first: a join changes the text of the page on its right, and an earlier page's join
    // would move the position the next join reads on that page.
    for (let index = heldJoins.length - 1; index >= 0; index -= 1) if ((heldJoins[index] as (hits: readonly string[]) => boolean)(later)) joined = true
    if (joined) later = readLater()
    for (const hit of later) if (!unmaskedHits.includes(hit)) unmaskedHits.push(hit)
  }
  return { pages, map: full, unmaskedHits }
}

/** One page's size in both units the part caps count: UTF-16 code units and UTF-8 bytes. */
type PageSize = { chars: number; bytes: number }

// A page whose text is longer than one part in either unit can never be sent, whatever the other pages are, so it is
// refused first: no split helps it and no count of parts hides why.
const firstTooLong = (sizes: readonly PageSize[], charLimit: number, byteLimit: number): number => {
  for (let index = 0; index < sizes.length; index += 1) {
    const size = sizes[index] as PageSize
    if (size.chars > charLimit || size.bytes > byteLimit) return index
  }
  return -1
}

type PlanPartsOutcome = { ok: true; parts: MaskedPage[][] }
  | { ok: false; reason: 'page_too_long'; fitsPages: number; longPage: number }
  | { ok: false; reason: 'too_many_parts'; fitsPages: number }

/**
 * Parts of at most maxChars characters and maxBytes UTF-8 bytes of page text, in page order, never splitting a page
 * (so never a character or a surrogate pair). The caps count the page text only, so the rest of a request's body is
 * no part of them. A part is never empty, and at most READING_MAX_PARTS parts are made: the refusal says how many
 * leading pages did fit, which is what the advocate is told would fit. For page_too_long it also names the real
 * number of the first page that is too long (longPage), because fitsPages only counts the pages before it.
 */
export const planParts = (pages: readonly MaskedPage[], maxChars: number,
  maxBytes: number = READING_PART_MAX_BYTES): PlanPartsOutcome => {
  const charLimit = Number.isFinite(maxChars) ? Math.max(0, Math.floor(maxChars)) : 0
  const byteLimit = Number.isFinite(maxBytes) ? Math.max(0, Math.floor(maxBytes)) : 0
  const sizes = pages.map((page): PageSize => {
    const text = textOf(page)
    return { chars: text.length, bytes: utf8Bytes(text) }
  })
  const tooLong = firstTooLong(sizes, charLimit, byteLimit)
  const reach = tooLong === -1 ? pages.length : tooLong
  const parts: MaskedPage[][] = []
  let current: MaskedPage[] = []
  let chars = 0
  let bytes = 0
  let placed = 0
  let full = false
  for (let index = 0; index < reach; index += 1) {
    const page = pages[index] as MaskedPage
    const size = sizes[index] as PageSize
    if (current.length > 0 && (chars + size.chars > charLimit || bytes + size.bytes > byteLimit)) {
      parts.push(current)
      current = []
      chars = 0
      bytes = 0
      if (parts.length >= READING_MAX_PARTS) {
        full = true
        break
      }
    }
    current.push(page)
    chars += size.chars
    bytes += size.bytes
    placed += 1
  }
  if (!full && current.length > 0) parts.push(current)
  if (tooLong !== -1) {
    const longPage = pages[tooLong]?.ref.n ?? tooLong + 1
    return { ok: false, reason: 'page_too_long', fitsPages: placed, longPage }
  }
  if (full) return { ok: false, reason: 'too_many_parts', fitsPages: placed }
  return { ok: true, parts }
}

// A word of a question: a run of letters and the marks that belong to them. Three letters at least, so "in", "of" and
// a two letter Hindi word are no word of a question and cannot pick a part by themselves.
const WORD = /\p{L}[\p{L}\p{M}]*/gu
const LETTER = /\p{L}/u
const QUESTION_MIN_LETTERS = 3

// Case folded and normalised, so the same word of a question and of a page meet. A token is no word: the letters of
// "PARTY_1" name nobody and would share with a question about a party by chance.
const wordsOf = (text: string): string[] =>
  ((typeof text !== 'string' ? '' : text.replace(TOKEN_REFERENCE, ' ').normalize('NFC')).match(WORD) ?? [])
    .map((word) => word.toLowerCase())

const letterCount = (word: string): number => Array.from(word).filter((char) => LETTER.test(char)).length

const questionWords = (question: string): Set<string> => {
  const asked = new Set<string>()
  for (const word of wordsOf(question)) if (letterCount(word) >= QUESTION_MIN_LETTERS) asked.add(word)
  return asked
}

/**
 * The words of the masked pages that look like the surname of a registered name standing alone, or standing behind an
 * initial: "Tolwalkar" and "H. Tolwalkar" where the register holds "Harbans Tolwalkar". A register name is masked
 * whole, so a shortened spelling of it is read and no rule about the whole name can see it, while hiding every mention
 * of a common surname would hide half a judgment. Nothing is hidden here: the list is shown beside the masked pages and
 * the advocate hides all of it with one press, or sends it as it stands. Local only: never sent, stored or logged.
 */
const SURNAME_MIN_LETTERS = 4
const SURNAME_INITIAL = '(?:\\p{L}\\.\\s{0,2})?'

/**
 * The words of the register that still stand in the masked pages on their own, each spelling once, in the order it is
 * read: a surname ("Tolwalkar") and now a first name ("Harbans") too, behind an initial or alone. Every word of a name
 * of two words or more is offered; a title, an ordinary word or a word of an office names nobody on its own, and a
 * word of three letters points to too many people to be offered. Nothing is hidden here: the list is shown beside the
 * masked pages and the advocate hides all of it with one press, or sends it as it stands. Local only: never sent,
 * stored or logged.
 */
export const surnameWords = (pages: readonly MaskedPage[], map: MaskMap): string[] => {
  const words = new Set<string>(shortNamesOf(map))
  for (const entry of map.entries) {
    if (nameWords(entry.original).length < 2) continue
    for (const word of nameWords(entry.original)) {
      if (Array.from(word).length < SURNAME_MIN_LETTERS || isCommonWord(word)) continue
      words.add(word)
    }
  }
  if (words.size === 0) return []
  const alternation = [...words].sort((a, b) => b.length - a.length).map(seamWord).join('|')
  // A surname cut by a hyphen at a page seam, for a seam scan of two neighbouring pages.
  const seamCut = '[-\\u00ad][^\\S\\n]*\\n[^\\S\\n]*'
  const seamedWord = (word: string): string => Array.from(word).map((char) =>
    char === "'" ? ANY_APOSTROPHE : escapeRegExp(char)).join(`(?:${JOINER_RUN}|${seamCut})`)
  const seamAlternation = [...words].sort((a, b) => b.length - a.length).map(seamedWord).join('|')
  // An ending joined to the surname, with an optional hyphen or soft hyphen: "Tolwalkarji", "Tolwalkars".
  const endings = [...JOINED_ENDINGS, 'es', 's'].sort((left, right) => right.length - left.length)
    .map(escapeRegExp).join('|')
  const joined = `(?:[-\\u00ad]?(?:${endings}))?`
  const pattern = new RegExp(`${HEAD_EDGE_PLAIN}${SURNAME_INITIAL}(?:${alternation})${joined}${TAIL_EDGE_PLAIN}`, 'giu')
  const seamPattern = new RegExp(`${HEAD_EDGE_PLAIN}${SURNAME_INITIAL}(?:${seamAlternation})${joined}${TAIL_EDGE_PLAIN}`, 'giu')
  const found: string[] = []
  const seen = new Set<string>()
  const offer = (raw: string): void => {
    const phrase = raw.trim().replace(/\s+/gu, ' ')
    const key = compareForm(phrase)
    if (phrase === '' || key === '' || seen.has(key)) return
    seen.add(key)
    found.push(phrase)
  }
  for (let index = 0; index < pages.length; index += 1) {
    // A placeholder is not the advocate's text: the words inside it are read as the gap between two words.
    const scan = textOf(pages[index]).replace(TOKEN_REFERENCE, ' ')
    for (const match of scan.matchAll(pattern)) offer(match[0] ?? '')
    const nextPage = pages.slice(index + 1).find((page) => textOf(page) !== '')
    if (nextPage === undefined) continue
    const left = bodyWindow(textOf(pages[index]))
    const right = bodyWindow(textOf(nextPage))
    if (left.end <= left.start || right.end <= right.start) continue
    const beforeText = textOf(pages[index]).slice(Math.max(left.start, left.end - SEAM_WINDOW), left.end)
      .replace(TOKEN_REFERENCE, ' ')
    const afterText = textOf(nextPage).slice(right.start, Math.min(right.end, right.start + SEAM_WINDOW))
      .replace(TOKEN_REFERENCE, ' ')
    const seamAt = beforeText.length
    const joinedPages = `${beforeText}\n${afterText}`
    for (const match of joinedPages.matchAll(seamPattern)) {
      const from = match.index ?? 0
      const to = from + (match[0] ?? '').length
      if (!(from < seamAt && to > seamAt + 1)) continue
      offer((match[0] ?? '').replace(/[-\u00ad][^\S\n]*\n[^\S\n]*/gu, ''))
    }
  }
  return found
}

/**
 * The part to send a follow-up question with: the one whose pages share most of the question's words. The count is of
 * distinct question words, so a page that repeats one word does not outweigh a page that answers two. A tie, no shared
 * word and a question with no word of three letters all give 0, the first part: a choice of part is never made by
 * chance, and part 0 is the one the advocate was shown first.
 */
export const pickPartForQuestion: PickPartForQuestionFn = (parts, question) => {
  const asked = questionWords(typeof question === 'string' ? question : '')
  if (asked.size === 0) return 0
  const scores = parts.map((part) => {
    const words = new Set<string>()
    for (const page of part) for (const word of wordsOf(textOf(page))) words.add(word)
    let score = 0
    for (const word of asked) if (words.has(word)) score += 1
    return score
  })
  let best = 0
  for (let index = 1; index < scores.length; index += 1) {
    if ((scores[index] as number) > (scores[best] as number)) best = index
  }
  const top = scores[best] as number
  if (top === 0) return 0
  return scores.filter((score) => score === top).length > 1 ? 0 : best
}

// ---- A follow-up question -----------------------------------------------------------------------------------
// An advocate types a surname, not a full name: "What did Tolwalkar say?". mask() hides a name whole, so a shortened
// spelling of it cannot be seen by it, and the question would carry the name out of the browser. Every single word of
// a name, of an alias or of a hidden word is therefore looked for in the question and replaced by its own token.
// A word that names two parties, or an ordinary word of a name (State, Nagar, May, Bank ...), cannot be hidden by a
// rule: it is reported, the question is shown as it would go out with those words marked, and the advocate chooses.

/** Three letters at least: one or two letters of a name point to too many people to be offered. */
const QUESTION_MIN_WORD_LETTERS = 3
// A word of a question, with the possessive a name is typed with. Any capitals, and an apostrophe however it is set.
// Invisible joiners and one inner hyphen are part of the word: "Tol\u200bwalkar" and "Tol-walkar" name Tolwalkar.
const QUESTION_WORD = /[\p{L}\p{M}]+(?:[\u200b-\u200d\u2060\u00ad]+[\p{L}\p{M}]+)*(?:-[\p{L}\p{M}]+(?:[\u200b-\u200d\u2060\u00ad]+[\p{L}\p{M}]+)*)?(?:['\u2018\u2019\u02bc`\u00b4][sS])?/gu
// The last word of a token, so a word inside a placeholder is never read as a word of the question.
const PLAIN_TOKEN = /\[\[PARTY_\d+\]\]/gu

/** A word of an office or an institution: it names nobody standing alone, whatever register holds it. */
const ORDINARY_WORDS: ReadonlySet<string> = new Set([
  'bank', 'board', 'court', 'council', 'society', 'trust', 'company', 'corporation', 'hospital', 'school', 'college',
  'university', 'institute', 'office', 'station', 'street', 'road', 'house', 'nagar', 'colony', 'village',
])

/** True for a word that names no person standing alone: an ordinary word, a month or a word of an office. */
const ordinaryWord = (word: string): boolean => isCommonWord(word) || ORDINARY_WORDS.has(word)

// ---- An ending joined to a name -----------------------------------------------------------------------------
// Indian drafting hangs an honorific or a postposition on a name without a space: "Tolwalkarji", "Tolwalkar-saab" and
// "Tolwalkar-sahab" in English, "टोलवलकरजी", "टोलवलकरने" and "टोलवलकरका" in Hindi. The ending is no part of the name:
// the name takes its token and the ending stays where the advocate typed it ("[[PARTY_1]]ji"), so the question still
// reads as a sentence and the name is not on the wire. Same endings in both scripts, the longest first, so "sahab" is
// read before "ji" and no ending is swallowed by a shorter one. The Latin endings are read in any capitals.
const JOINED_ENDINGS: readonly string[] = [
  'sahab', 'sahib', 'saab', 'jee', 'ji', 'ne', 'ka', 'ki', 'ke', 'ko',
  'साहब', 'साहिब', 'जी', 'ने', 'का', 'की', 'के', 'को',
].sort((left, right) => right.length - left.length)

/**
 * One word of a question cut into the name and the ending joined to it, or null. The whole word must be the name and
 * the ending, so a longer word that only holds an ending somewhere is never cut.
 */
const joinedEnding = (word: string): { name: string; ending: string } | null => {
  const lower = word.toLowerCase()
  for (const ending of JOINED_ENDINGS) {
    if (word.length <= ending.length || !lower.endsWith(ending)) continue
    return { name: word.slice(0, word.length - ending.length), ending: word.slice(word.length - ending.length) }
  }
  return null
}

/** What a masker of a question found: the text as it would go out, and the words it could not hide by a rule. */
export interface MaskedQuestion {
  text: string
  /** True when any word or name of the question was replaced, so the screen shows the question as it was sent. */
  replaced: boolean
  /** The words left as typed because hiding them is the advocate's choice, in the order they stand. */
  doubtful: string[]
}

/** Who claims one word of the register: the tokens of the parties, and the token of a word hidden for this document. */
interface WordOwners { tokens: Set<string>; hiddenToken: string | null }

const TOKEN_ONE = /^\[\[PARTY_\d+\]\]$/u

/** Every word of every entry of the map, folded, with the tokens that claim it. A hidden word wins: the advocate's
 *  own choice to hide it is stronger than a register name it shares a spelling with. */
const ownersOf = (map: MaskMap): Map<string, WordOwners> => {
  const owners = new Map<string, WordOwners>()
  const seen = new Set<string>()
  for (const entry of map.entries) {
    if (!TOKEN_ONE.test(entry.token)) continue
    const originalKey = compareForm(entry.original ?? '')
    if (seen.has(originalKey) && entry.hidden !== true) continue
    seen.add(originalKey)
    const words = originalKey.split(' ').filter((word) => word !== '')
    for (const word of words) {
      if (Array.from(word).filter((char) => LETTER.test(char)).length < QUESTION_MIN_WORD_LETTERS) continue
      const held = owners.get(word) ?? { tokens: new Set<string>(), hiddenToken: null }
      if (entry.hidden === true) held.hiddenToken = entry.token
      else held.tokens.add(entry.token)
      owners.set(word, held)
    }
  }
  return owners
}

/** A name of two letters ("Om"): one token cannot stand for it, and it cannot be left as if it named nobody. */
const SHORT_NAME_LETTERS = 2

/**
 * The words of two letters the register names as a person. `ownersOf` drops every word shorter than three letters,
 * because one or two letters point to too many people to be hidden by a rule; but a two letter name the advocate
 * registered IS a person, so it is reported and the advocate decides, never sent without a word. A hidden word wins
 * here too, and an ordinary word ("of", "in") names nobody.
 */
const shortNamesOf = (map: MaskMap): Set<string> => {
  const names = new Set<string>()
  for (const entry of map.entries) {
    if (!TOKEN_ONE.test(entry.token)) continue
    for (const word of nameWords(entry.original)) {
      if (letterCount(word) !== SHORT_NAME_LETTERS || ordinaryWord(word)) continue
      names.add(word)
    }
  }
  return names
}

/**
 * True for a longer word that only begins like a word of a name ("Ramp" where the register holds "Ram", "रामनगर" where
 * it holds "राम"). The masker hides a name whole and never inside a longer word, so such a word would leave the browser
 * as typed with nothing said about it. It is reported instead, and the advocate sends it or hides it. An ordinary word
 * ("stated" beside "State") names nobody, so it is no report.
 */
const beginsLikeAName = (key: string, owners: Map<string, WordOwners>, shortNames: ReadonlySet<string>): boolean => {
  // A name of two letters is a name too: "रामनगर" where the register holds "राम".
  for (const word of shortNames) if (word.length < key.length && key.startsWith(word)) return true
  for (const [word, held] of owners) {
    if (word.length >= key.length || !key.startsWith(word) || ordinaryWord(word)) continue
    if (held.tokens.size > 0 || held.hiddenToken !== null) return true
  }
  return false
}

// The folded spellings of one question word: as typed, and with a joiner or an inner hyphen read as no gap.
const questionKeys = (word: string): string[] => {
  const base = compareForm(word)
  const forms = base.includes(' ') ? [base, base.replace(/ /g, '')] : [base]
  const all = [...forms]
  for (const form of forms) if (form.length > 4 && form.endsWith('s')) all.push(form.slice(0, -1))
  return [...new Set(all)]
}
const ownerOf = (owners: Map<string, WordOwners>, word: string): WordOwners | undefined => {
  for (const key of questionKeys(word)) {
    const reading = owners.get(key)
    if (reading !== undefined) return reading
  }
  return undefined
}
/**
 * Masks a follow-up question the way maskDocument masks the pages: whole names and hidden phrases first, then every
 * single word of a name or of a hidden word, with the possessive left outside the token and an ending joined to the
 * name left outside it too. A word that two parties share, an ordinary word, a name of two letters and a longer word
 * that only begins like a name are left as typed and reported in `doubtful`: nothing is sent by itself, and the
 * advocate chooses.
 */
export const maskQuestion = (question: string, map: MaskMap): MaskedQuestion => {
  const asked = typeof question === 'string' ? question : ''
  const named = mask(asked, map)
  const owners = ownersOf(map)
  const shortNames = shortNamesOf(map)
  const spans: { from: number; to: number }[] = []
  for (const token of named.matchAll(PLAIN_TOKEN)) {
    const at = token.index ?? 0
    spans.push({ from: at, to: at + token[0].length })
  }
  const doubtful: string[] = []
  const doubt = (raw: string, key: string): void => {
    if (!doubtful.some((one) => compareForm(one) === key)) doubtful.push(raw)
  }
  let text = ''
  let last = 0
  for (const match of named.matchAll(QUESTION_WORD)) {
    const from = match.index ?? 0
    const to = from + match[0].length
    if (spans.some((span) => from < span.to && span.from < to)) continue
    const raw = match[0]
    const possessives = /['\u2018\u2019\u02bc`\u00b4][sS]$/u.exec(raw)
    const tail = possessives === null ? '' : possessives[0]
    const word = tail === '' ? raw : raw.slice(0, -tail.length)
    const key = compareForm(word)
    const forms = questionKeys(word)
    // A word typed in the plural ("Tolwalkars") names the same person as the singular, and a joiner or an inner
    // hyphen inside the surname still finds it.
    const reading = ownerOf(owners, word)
    if (reading !== undefined) {
      if (reading.hiddenToken !== null) {
        text += named.slice(last, from) + reading.hiddenToken + tail
        last = to
        continue
      }
      if (reading.tokens.size !== 1 || ordinaryWord(key)) {
        doubt(raw, key)
        continue
      }
      text += named.slice(last, from) + [...reading.tokens][0] + tail
      last = to
      continue
    }
    // A word with an ending joined to it: the name takes the token and the ending stays outside it, as the possessive
    // does. A hyphen written before the ending stays outside it too. A name the ending belongs to but cannot hide by a
    // rule is reported, never half sent.
    const joinedRaw = joinedEnding(word)
    const joined = joinedRaw !== null && joinedRaw.name.endsWith('-')
      ? { name: joinedRaw.name.slice(0, -1), ending: `-${joinedRaw.ending}` } : joinedRaw
    const joinedName = joined === null ? '' : compareForm(joined.name)
    const joinedReading = joined === null ? undefined : ownerOf(owners, joined.name)
    if (joined !== null && joinedReading !== undefined) {
      if (joinedReading.hiddenToken !== null) {
        text += named.slice(last, from) + joinedReading.hiddenToken + joined.ending + tail
        last = to
        continue
      }
      if (joinedReading.tokens.size !== 1 || ordinaryWord(joinedName)) {
        doubt(raw, key)
        continue
      }
      text += named.slice(last, from) + [...joinedReading.tokens][0] + joined.ending + tail
      last = to
      continue
    }
    // A longer word that only begins like a name, and a name of two letters: both name a person and neither can be
    // hidden by a rule, so both are reported and the advocate sends or hides them.
    if (forms.some((form) => shortNames.has(form) || beginsLikeAName(form, owners, shortNames))) doubt(raw, key)
  }
  if (last === 0) return { text: named, replaced: named !== asked, doubtful }
  return { text: text + named.slice(last), replaced: true, doubtful }
}

