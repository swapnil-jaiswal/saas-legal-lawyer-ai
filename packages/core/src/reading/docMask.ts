// S1-4 MASK: masks a read document for sending and cuts it into parts that fit one request. Contract: ./contract.ts.
//
// The party register, the words hidden for the matter and the words hidden for this document only are masked. The
// masker is the one of core masking.ts, so a document word follows exactly the word boundary rules of mask(): it is
// masked whole and never inside another word. Every page is then read again by findUnmasked, and a name that is still
// readable is reported, never quietly sent: this module decides which names leave the browser, so when in doubt it
// refuses.
import type { MaskMap } from '../masking'
import { buildMaskMap, compareForm, findUnmasked, isCommonWord, mask, maskWithContext, numberSpellings } from '../masking'
import { isPageNumberLine, isRunningTitle } from '../pageLines'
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
const isFurniture = (line: string): boolean => {
  const trimmed = line.trim()
  // A blank line draws nothing, a page number names no party, a short line in capitals is a running title.
  if (trimmed === '' || !/\p{L}/u.test(trimmed)) return true
  if (PAGE_NUMBER_LINE.test(trimmed)) return true
  return trimmed.length <= RUNNING_TITLE_MAX && trimmed === trimmed.toUpperCase()
    && trimmed.split(/\s+/u).length <= 8 && /\p{Lu}/u.test(trimmed)
}
// A page has furniture at its top and at its bottom, never in the middle: four lines each side is generous.
const FURNITURE_LINES = 4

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
  return { start, end }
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
  if (holdsNameWord(trimmed, names)) return false
  return isPageNumberLine(trimmed) || isRunningTitle(trimmed)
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
  return { start, end }
}

/**
 * Hides both halves of a name cut by the end of one page with the party's own token. Both halves are replaced, so the
 * model reads one token on the page that ends and one on the page that begins, never a piece of the name. False when no
 * cut of any name meets this seam, which leaves the seam to the guard below.
 */
const hideSeam = (a: MaskedPage, b: MaskedPage, splits: readonly SeamSplit[], map: MaskMap,
  names: ReadonlySet<string>): boolean => {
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
      const before = endText.slice(Math.max(0, at - 80), at)
      const after = startText.slice(head[0].length, head[0].length + 80)
      const chosen = maskWithContext(split.original, map, before, after)
      const token = TOKEN.test(chosen) ? chosen : split.token
      a.text = `${a.text.slice(0, left.end - tail[0].length)}${token}${a.text.slice(left.end)}`
      // The dozen characters allowed before the second half are kept: a paragraph number or a bracket is no part of it.
      const lead = /^[^\p{L}]*/u.exec(head[0])?.[0].length ?? 0
      b.text = `${b.text.slice(0, right.start + lead)}${token}${b.text.slice(right.start + head[0].length)}`
      return true
    }
    return false
  }
  // The first window first, as before; the second window only when the first hides nothing here.
  return attempt(bodyWindow(a.text), bodyWindow(b.text))
    || attempt(bodyWindow2(a.text, names), bodyWindow2(b.text, names))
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
// registered name or alias it is part of stand at the start of the next page (or the other way round). The token and
// those words together are one longer name, so both are replaced by the longer name's token.

/** One way a seam joins a token of a short entry and the raw words around a longer entry. */
interface EdgeJoin {
  /** Which side of the seam holds the short name's token. */
  side: 'leftToken' | 'rightToken'
  shortToken: string
  longToken: string
  longWordCount: number
  /** The remaining words on the other side, matched whole and in register spelling. */
  rawSource: string
  order: number
}

const edgeJoins = (map: MaskMap): EdgeJoin[] => {
  const entries: { original: string; token: string; rawTokens: string[]; words: string[]; order: number }[] = []
  map.entries.forEach((entry, order) => {
    if (entry.hidden === true || !TOKEN.test(entry.token)) return
    const original = entry.original ?? ''
    const rawTokens = original.trim().split(/\s+/u).filter((token) => token !== '')
    const words = nameWords(original)
    // Only a name whose spelling splits cleanly into its compare words takes part; punctuation kept inside a word or
    // a word without letters is left to the rules already in place.
    if (words.length === 0 || rawTokens.length !== words.length) return
    entries.push({ original, token: entry.token, rawTokens, words, order })
  })
  const initialLike = (token: string): boolean =>
    (token.match(/[\p{L}\p{M}]/gu) ?? []).length <= 1
  const hasCompleteWord = (tokens: readonly string[]): boolean => tokens.some((token) => !initialLike(token))
  const pieceSource = (tokens: readonly string[]): string => tokens.map(seamWord).join('[\\s\\u00a0]+')
  const joins: EdgeJoin[] = []
  const seen = new Set<string>()
  const add = (join: EdgeJoin, remaining: readonly string[]): void => {
    const key = `${join.side}\u0000${join.shortToken}\u0000${join.longToken}\u0000${remaining.join(' ')}`
    if (seen.has(key)) return
    seen.add(key)
    joins.push(join)
  }
  for (const short of entries) {
    for (const long of entries) {
      if (short.words.length >= long.words.length) continue
      if (!hasCompleteWord(short.rawTokens)) continue
      const shortLen = short.words.length
      const prefix = short.words.every((word, index) => word === long.words[index])
      const suffixStart = long.words.length - shortLen
      const suffix = short.words.every((word, index) => word === long.words[suffixStart + index])
      if (prefix) {
        const remaining = long.rawTokens.slice(shortLen)
        if (!hasCompleteWord(remaining)) continue
        add({ side: 'leftToken', shortToken: short.token, longToken: long.token,
          longWordCount: long.words.length, rawSource: pieceSource(remaining), order: long.order }, remaining)
      }
      if (suffix) {
        const remaining = long.rawTokens.slice(0, suffixStart)
        if (!hasCompleteWord(remaining)) continue
        add({ side: 'rightToken', shortToken: short.token, longToken: long.token,
          longWordCount: long.words.length, rawSource: pieceSource(remaining), order: long.order }, remaining)
      }
    }
  }
  return joins.sort((left, right) => right.longWordCount - left.longWordCount || left.order - right.order)
}

// A line that holds a token stands for a name in the body, so it is never read as a running title or furniture.
const EDGE_TOKEN_LINE = /\[\[PARTY_\d+\]\]/u
const isEdgeFurniture = (line: string): boolean => {
  if (EDGE_TOKEN_LINE.test(line)) return false
  return isFurniture(line)
}

/** The body window of a masked page, with a line that is only a token counted as body. */
const edgeBodyWindow = (text: string): { start: number; end: number } => {
  let start = 0
  let end = text.length
  for (let n = 0; n < FURNITURE_LINES && start < end; n += 1) {
    const at = text.indexOf('\n', start)
    if (at === -1 || at >= end) break
    if (!isEdgeFurniture(text.slice(start, at))) break
    start = at + 1
  }
  for (let n = 0; n < FURNITURE_LINES && end > start; n += 1) {
    const at = text.lastIndexOf('\n', end - 1)
    if (at < start) {
      if (isEdgeFurniture(text.slice(start, end))) end = start
      break
    }
    if (!isEdgeFurniture(text.slice(at + 1, end))) break
    end = at
  }
  return { start, end }
}

/** Replaces a short name's token at one page edge and the rest of a longer name at the next page edge by the longer
 *  name's token. Only a token that is the last thing in the body and words that are the first thing in the next body
 *  (or the two the other way round) are read, and only when they are complete words of the register. */
const applyEdgeNames = (pages: readonly MaskedPage[], map: MaskMap): void => {
  const joins = edgeJoins(map)
  if (joins.length === 0) return
  for (let at = 0; at < pages.length; at += 1) {
    const left = pages[at] as MaskedPage
    if (textOf(left) === '') continue
    const right = pages.slice(at + 1).find((page) => textOf(page) !== '')
    if (right === undefined) break
    const leftBody = edgeBodyWindow(left.text)
    const rightBody = edgeBodyWindow(right.text)
    if (leftBody.end <= leftBody.start || rightBody.end <= rightBody.start) continue
    const leftSlice = left.text.slice(leftBody.start, leftBody.end)
    const rightSlice = right.text.slice(rightBody.start, rightBody.end)
    let replaced = false
    for (const join of joins) {
      if (replaced) break
      if (join.side === 'leftToken') {
        const endToken = new RegExp(`(${escapeRegExp(join.shortToken)})([ \\t\\u00a0]*)$`, 'u').exec(leftSlice)
        if (endToken === null) continue
        const startWords = new RegExp(`^([ \\t\\u00a0]*)(${join.rawSource})(?![\\p{L}\\p{M}\\p{N}])`, 'iu').exec(rightSlice)
        if (startWords === null) continue
        const tokenAt = leftBody.start + (endToken.index ?? 0)
        left.text = `${left.text.slice(0, tokenAt)}${join.longToken}${left.text.slice(tokenAt + join.shortToken.length)}`
        const wordsFrom = rightBody.start + (startWords[1]?.length ?? 0)
        const wordsTo = rightBody.start + startWords[0].length
        right.text = `${right.text.slice(0, wordsFrom)}${join.longToken}${right.text.slice(wordsTo)}`
        replaced = true
      } else {
        const endWords = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${join.rawSource})([ \\t\\u00a0]*)$`, 'iu').exec(leftSlice)
        if (endWords === null) continue
        const startToken = new RegExp(`^([ \\t\\u00a0]*)(${escapeRegExp(join.shortToken)})`, 'u').exec(rightSlice)
        if (startToken === null) continue
        const wordsFrom = leftBody.start + (endWords.index ?? 0)
        const wordsTo = wordsFrom + (endWords[1]?.length ?? 0)
        left.text = `${left.text.slice(0, wordsFrom)}${join.longToken}${left.text.slice(wordsTo)}`
        const tokenAt = rightBody.start + (startToken[1]?.length ?? 0)
        right.text = `${right.text.slice(0, tokenAt)}${join.longToken}${right.text.slice(tokenAt + join.shortToken.length)}`
        replaced = true
      }
    }
  }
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
    for (let at = 0; at < pages.length; at += 1) {
      if (textOf(pages[at]) === '') continue
      const next = pages.slice(at + 1).find((page) => textOf(page) !== '')
      if (next === undefined) break
      hideSeam(pages[at] as MaskedPage, next, splits, full, names)
    }
    applyEdgeNames(pages, full)
    for (const hit of seamsRead(pages, full, names)) if (!unmaskedHits.includes(hit)) unmaskedHits.push(hit)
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

