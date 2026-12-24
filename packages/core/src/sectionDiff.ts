// Piece N3: what changed between two versions of a section, word by word.
//
// The unit is the word. A word keeps its own trailing space and punctuation is a token of its own, so a comma added
// beside a word is shown as a change to the punctuation and never as a changed word. Two texts are compared by the
// words they hold, so a change of spacing alone is no change at all. Hindi is read by the same rule: a Devanagari
// word with its matras is one word, and the danda is a mark beside it.
//
// Speed: a common prefix and suffix are taken off first, then the differing middle is compared by the shortest edit
// script (Myers, with a bounded trace). A middle whose script is longer than the bound is split at a word the two
// sides share and the halves are compared the same way, so a section of 60,000 characters is compared in well under
// a second whether the two texts are nearly alike or wholly different.
//
// Pure: no clock, no ids, no I/O. The screen draws the runs and prints the marks; nothing here knows a colour.
import type { Paragraph } from './matter'

export type WordChange = 'same' | 'added' | 'removed'

/** One run of neighbouring words that share a mark. The text keeps its own spaces and punctuation. */
export interface DiffRun { change: WordChange; text: string }

export interface WordDiff {
  runs: DiffRun[]
  addedWords: number
  removedWords: number
  unchanged: boolean
}

export interface ParagraphText { id: string; text: string }

export interface ParagraphDiff {
  id: string
  /** The old text, or null when the paragraph is only in the new one. */
  before: string | null
  /** The new text, or null when the paragraph is only in the old one. */
  after: string | null
  change: 'same' | 'changed' | 'added' | 'removed'
  words: DiffRun[]
  /** Set when a paragraph both sides hold stands in another order among the others. */
  moved?: true
}

export interface SectionDiff {
  paragraphs: ParagraphDiff[]
  addedWords: number
  removedWords: number
  unchanged: boolean
}

/** A word: letters, marks and digits, with an inner apostrophe, hyphen, comma or dot allowed, so `1,000` and
 * `A.I.R` stay one word. A trailing dot or comma is a token of its own. */
const WORD_SOURCE = "[\\p{L}\\p{M}\\p{N}]+(?:['\\u2019.,\\-][\\p{L}\\p{M}\\p{N}]+)*"

interface Token {
  /** The token with the spaces that follow it, so the runs of a side rebuild its text exactly. */
  text: string
  /** What two tokens are compared by: the word, or the single punctuation mark, without any spacing. */
  key: string
  word: boolean
}

/** Splits a text into word and punctuation tokens, each carrying the spaces that follow it. */
const lex = (text: string): { prefix: string; tokens: Token[] } => {
  const tokens: Token[] = []
  let prefix = ''
  let pending = ''
  const attach = (): void => {
    if (pending === '') return
    if (tokens.length === 0) prefix += pending
    else {
      const last = tokens[tokens.length - 1]
      if (last !== undefined) last.text += pending
    }
    pending = ''
  }
  const gap = (part: string): void => {
    for (const char of part) {
      if (/\s/u.test(char)) {
        pending += char
        continue
      }
      attach()
      tokens.push({ text: char, key: char, word: false })
    }
  }
  let cursor = 0
  const pattern = new RegExp(WORD_SOURCE, 'gu')
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0
    gap(text.slice(cursor, at))
    attach()
    tokens.push({ text: match[0], key: match[0], word: true })
    cursor = at + match[0].length
  }
  gap(text.slice(cursor))
  attach()
  return { prefix, tokens }
}

/** The number of words in a text, counted the way the comparison counts them. */
export const wordCount = (text: string): number => lex(text).tokens.filter((token) => token.word).length

type Op = { change: WordChange; text: string; word: boolean }

// The longest edit script traced exactly. A revision of one section has a far shorter script; a longer one is split
// at a shared word and each half is traced on its own, so the trace never grows past this bound.
const MAX_EDITS = 400
// How far from its expected place a shared word is looked for when a middle is split.
const SPLIT_SCAN = 120
// A middle larger than this is not traced whole: its shortest script is longer than MAX_EDITS by far, so it is split
// at a shared word first. A revised paragraph of any length has a middle far below this.
const TRACE_LIMIT = 4000
// After this many splits without a trace the remaining middle is shown as removed and added, whole.
const MAX_SPLIT_DEPTH = 12

const sameOp = (token: Token): Op => ({ change: 'same', text: token.text, word: token.word })
const addOp = (token: Token): Op => ({ change: 'added', text: token.text, word: token.word })
const removeOp = (token: Token): Op => ({ change: 'removed', text: token.text, word: token.word })

/** Reads a traced path back into ops, from the end, then turns it round into reading order. */
const backtrace = (
  trace: readonly Int32Array[], a: readonly Token[], a0: number, b: readonly Token[], b0: number,
  d0: number, offset: number, n: number, m: number,
): Op[] => {
  const ops: Op[] = []
  let x = n
  let y = m
  for (let d = d0; d > 0; d -= 1) {
    const v = trace[d]
    if (v === undefined) break
    const k = x - y
    const down = k === -d || (k !== d && (v[k - 1 + offset] ?? 0) < (v[k + 1 + offset] ?? 0))
    const prevK = down ? k + 1 : k - 1
    const prevX = v[prevK + offset] ?? 0
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      const token = b[b0 + y - 1]
      if (token !== undefined) ops.push(sameOp(token))
      x -= 1
      y -= 1
    }
    if (down) {
      const token = b[b0 + y - 1]
      if (token !== undefined) ops.push(addOp(token))
      y -= 1
    } else {
      const token = a[a0 + x - 1]
      if (token !== undefined) ops.push(removeOp(token))
      x -= 1
    }
  }
  while (x > 0 && y > 0) {
    const token = b[b0 + y - 1]
    if (token !== undefined) ops.push(sameOp(token))
    x -= 1
    y -= 1
  }
  return ops.reverse()
}

/** The shortest edit script of one range, or null when it is longer than MAX_EDITS. */
const myers = (
  a: readonly Token[], a0: number, a1: number, b: readonly Token[], b0: number, b1: number,
): Op[] | null => {
  const n = a1 - a0
  const m = b1 - b0
  const max = Math.min(n + m, MAX_EDITS)
  const offset = max + 1
  const v = new Int32Array(2 * max + 3)
  const trace: Int32Array[] = []
  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice())
    for (let k = -d; k <= d; k += 2) {
      const fromDown = k === -d || (k !== d && (v[k - 1 + offset] ?? 0) < (v[k + 1 + offset] ?? 0))
      let x = fromDown ? v[k + 1 + offset] ?? 0 : (v[k - 1 + offset] ?? 0) + 1
      let y = x - k
      while (x < n && y < m) {
        const left = a[a0 + x]
        const right = b[b0 + y]
        if (left === undefined || right === undefined || left.key !== right.key) break
        x += 1
        y += 1
      }
      v[k + offset] = x
      if (x >= n && y >= m) return backtrace(trace, a, a0, b, b0, d, offset, n, m)
    }
  }
  return null
}

/** How much of the new range is made of words the old range also holds, counted once per word of the new range. */
const sharedShare = (
  a: readonly Token[], a0: number, a1: number, b: readonly Token[], b0: number, b1: number,
): number => {
  const keys = new Set<string>()
  for (let index = a0; index < a1; index += 1) {
    const token = a[index]
    if (token !== undefined) keys.add(token.key)
  }
  let hits = 0
  for (let index = b0; index < b1; index += 1) {
    const token = b[index]
    if (token !== undefined && keys.has(token.key)) hits += 1
  }
  return hits / Math.max(1, b1 - b0)
}

/** A word both sides hold, near the middle of the old range and near the same place in the new one. */
const findSplit = (
  a: readonly Token[], a0: number, a1: number, b: readonly Token[], b0: number, b1: number,
): { a: number; b: number } | null => {
  const aLen = a1 - a0
  const bLen = b1 - b0
  const middle = a0 + (aLen >> 1)
  for (let back = 0; back <= 40; back += 1) {
    const places = back === 0 ? [middle] : [middle - back, middle + back]
    for (const ai of places) {
      if (ai < a0 || ai >= a1) continue
      const token = a[ai]
      if (token === undefined) continue
      const expected = b0 + Math.round(((ai - a0) / Math.max(aLen, 1)) * bLen)
      for (let step = 0; step <= SPLIT_SCAN; step += 1) {
        const spots = step === 0 ? [expected] : [expected - step, expected + step]
        for (const bi of spots) {
          if (bi < b0 || bi >= b1) continue
          const other = b[bi]
          if (other !== undefined && other.key === token.key) return { a: ai, b: bi }
        }
      }
    }
  }
  return null
}

const allRemoved = (a: readonly Token[], from: number, to: number): Op[] => {
  const ops: Op[] = []
  for (let index = from; index < to; index += 1) {
    const token = a[index]
    if (token !== undefined) ops.push(removeOp(token))
  }
  return ops
}

const allAdded = (b: readonly Token[], from: number, to: number): Op[] => {
  const ops: Op[] = []
  for (let index = from; index < to; index += 1) {
    const token = b[index]
    if (token !== undefined) ops.push(addOp(token))
  }
  return ops
}

const diffRange = (
  a: readonly Token[], b: readonly Token[], a0: number, a1: number, b0: number, b1: number, depth: number,
): Op[] => {
  const head: Op[] = []
  while (a0 < a1 && b0 < b1) {
    const left = a[a0]
    const right = b[b0]
    if (left === undefined || right === undefined || left.key !== right.key) break
    head.push(sameOp(right))
    a0 += 1
    b0 += 1
  }
  const tail: Op[] = []
  while (a1 > a0 && b1 > b0) {
    const left = a[a1 - 1]
    const right = b[b1 - 1]
    if (left === undefined || right === undefined || left.key !== right.key) break
    tail.push(sameOp(right))
    a1 -= 1
    b1 -= 1
  }

  let middle: Op[]
  if (a0 === a1) middle = allAdded(b, b0, b1)
  else if (b0 === b1) middle = allRemoved(a, a0, a1)
  else {
    const large = a1 - a0 + b1 - b0 > TRACE_LIMIT
    // Two long texts with almost no word in common have no useful pairing to show: marking the middle whole is both
    // the honest answer and the fast one, and it keeps a wholly rewritten section from being searched for anchors.
    const unrelated = large && sharedShare(a, a0, a1, b, b0, b1) < 0.25
    const traced = large || unrelated ? null : myers(a, a0, a1, b, b0, b1)
    if (traced !== null) middle = traced
    else {
      const split = depth >= MAX_SPLIT_DEPTH || unrelated ? null : findSplit(a, a0, a1, b, b0, b1)
      middle = split === null
        ? [...allRemoved(a, a0, a1), ...allAdded(b, b0, b1)]
        : [...diffRange(a, b, a0, split.a, b0, split.b, depth + 1),
          ...diffRange(a, b, split.a, a1, split.b, b1, depth + 1)]
    }
  }
  return [...head, ...middle, ...tail.reverse()]
}

/** Neighbouring ops with the same mark, joined into one run. */
const toRuns = (ops: readonly Op[], prefix: string): DiffRun[] => {
  const runs: DiffRun[] = []
  for (const op of ops) {
    const last = runs[runs.length - 1]
    if (last !== undefined && last.change === op.change) last.text += op.text
    else runs.push({ change: op.change, text: op.text })
  }
  const first = runs[0]
  if (first !== undefined && prefix !== '') first.text = prefix + first.text
  return runs.filter((run) => run.text !== '')
}

const countWords = (ops: readonly Op[], change: WordChange): number =>
  ops.reduce((total, op) => (op.change === change && op.word ? total + 1 : total), 0)

/** The word by word comparison of two texts. */
export const diffWords = (before: string, after: string): WordDiff => {
  const left = lex(before)
  const right = lex(after)
  const ops = diffRange(left.tokens, right.tokens, 0, left.tokens.length, 0, right.tokens.length, 0)
  const addedWords = countWords(ops, 'added')
  const removedWords = countWords(ops, 'removed')
  const firstChange = ops[0]?.change
  const prefix = firstChange === 'removed' ? left.prefix : right.prefix
  // A mark on a punctuation mark is a change too, though it adds no word: unchanged means every token is the same.
  return { runs: toRuns(ops, prefix), addedWords, removedWords,
    unchanged: ops.every((op) => op.change === 'same') }
}

/** The ids of the paragraphs that left their order: those outside the longest run both sides hold in one order. */
const movedIds = (before: readonly ParagraphText[], after: readonly ParagraphText[]): ReadonlySet<string> => {
  const places = new Map(before.map((paragraph, index) => [paragraph.id, index]))
  const held = after.filter((paragraph) => places.has(paragraph.id))
  // The longest increasing run of old places, read in the new order.
  const runs: { id: string; place: number }[][] = []
  for (const paragraph of held) {
    const place = places.get(paragraph.id) as number
    let best: { id: string; place: number }[] = []
    for (const run of runs) if ((run[run.length - 1]?.place ?? -1) < place && run.length > best.length) best = run
    runs.push([...best, { id: paragraph.id, place }])
  }
  let longest: { id: string; place: number }[] = []
  for (const run of runs) if (run.length > longest.length) longest = run
  const stayed = new Set(longest.map((one) => one.id))
  return new Set(held.filter((paragraph) => !stayed.has(paragraph.id)).map((paragraph) => paragraph.id))
}

/**
 * One section against another, paragraph by paragraph.
 *
 * A paragraph both sides hold, by its own id, is compared word by word. Among the paragraphs left over, each side's
 * are paired in reading order, so a revised paragraph whose id the model renewed still shows its words instead of
 * vanishing whole; when one side holds more than the other, the extra paragraphs are shown as added or removed. The
 * new text's order comes first, then the paragraphs only the old text holds. A paragraph that changed its place is
 * marked as moved, so a change of order alone is never reported as no change.
 */
export const compareSections = (before: readonly ParagraphText[], after: readonly ParagraphText[]): SectionDiff => {
  const beforeById = new Map(before.map((paragraph) => [paragraph.id, paragraph]))
  const afterIds = new Set(after.map((paragraph) => paragraph.id))
  const pairs: { id: string; before: ParagraphText | null; after: ParagraphText | null }[] = []

  for (const next of after) {
    const prior = beforeById.get(next.id)
    pairs.push({ id: next.id, before: prior ?? null, after: next })
  }
  const spareBefore = before.filter((paragraph) => !afterIds.has(paragraph.id))
  const spareAfter = pairs.filter((pair) => pair.before === null)
  for (let index = 0; index < spareAfter.length && index < spareBefore.length; index += 1) {
    const slot = spareAfter[index]
    const prior = spareBefore[index]
    if (slot !== undefined && prior !== undefined) slot.before = prior
  }
  for (const prior of spareBefore.slice(spareAfter.length)) {
    pairs.push({ id: prior.id, before: prior, after: null })
  }

  const paragraphs: ParagraphDiff[] = []
  let addedWords = 0
  let removedWords = 0
  for (const pair of pairs) {
    if (pair.before === null || pair.after === null) {
      const side = pair.after ?? pair.before
      if (side === null) continue
      const diff = pair.after === null ? diffWords(side.text, '') : diffWords('', side.text)
      addedWords += diff.addedWords
      removedWords += diff.removedWords
      paragraphs.push({ id: pair.id, before: pair.before?.text ?? null, after: pair.after?.text ?? null,
        change: pair.after === null ? 'removed' : 'added', words: diff.runs })
      continue
    }
    const diff = diffWords(pair.before.text, pair.after.text)
    addedWords += diff.addedWords
    removedWords += diff.removedWords
    paragraphs.push({ id: pair.id, before: pair.before.text, after: pair.after.text,
      change: diff.unchanged ? 'same' : 'changed', words: diff.runs })
  }

  const moved = movedIds(before, after)
  for (const paragraph of paragraphs) if (moved.has(paragraph.id)) paragraph.moved = true

  return { paragraphs, addedWords, removedWords,
    unchanged: moved.size === 0 && paragraphs.every((paragraph) => paragraph.change === 'same') }
}

/** The plain texts of a revision's paragraphs, as compareSections reads them. */
export const paragraphTexts = (paragraphs: readonly Paragraph[]): ParagraphText[] =>
  paragraphs.map((paragraph) => ({ id: paragraph.id, text: paragraph.text }))
