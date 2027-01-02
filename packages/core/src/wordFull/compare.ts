// The comparison of the two readings: a general diff of the piece lists, in order.
// See types.ts for the contract. Every piece of both sides goes into exactly one stretch or item,
// so rebuildPieces can put both readings back together from the result alone.
import type {
  ComparedPart, CompareWord, FieldInfo, ItemKind, ItemMark, PartKey, Piece, ReadPart, Stretch,
  WordCompare, WordItem, WordRead,
} from './types'
import { UNLIKE_BELOW } from './types'
import { myersDiff } from './diff'
import type { DiffOp } from './diff'
import { buildSide, emptySide, piecesOfRange } from './tokens'
import type { Side, Token } from './tokens'
import { computeMarks, spansOfParagraph } from './marks'

type Range = [number, number]
type ReadOk = WordRead & { ok: true }

interface UnitSame {
  type: 'same'
  draft: Range
  file: Range
}

interface UnitItem {
  type: 'item'
  draft: Range
  file: Range
  forcedKind?: ItemKind
}

type Unit = UnitSame | UnitItem

type KSeg =
  | { kind: 'equal'; dK0: number; fK0: number; len: number }
  | { kind: 'block'; dK0: number; dK1: number; fK0: number; fK1: number; whole: boolean }

interface ParaGroup {
  startK: number
  endK: number
  key: string
}

const partOrder = (key: PartKey): [number, number, number, number, string] => {
  if (key === 'body') return [0, 0, 0, 0, key]
  const header = /^header:(\d+):(default|first|even)$/.exec(key)
  if (header !== null) {
    const rank = header[2] === 'default' ? 0 : header[2] === 'first' ? 1 : 2
    return [1, Number(header[1]), 0, rank, key]
  }
  const footer = /^footer:(\d+):(default|first|even)$/.exec(key)
  if (footer !== null) {
    const rank = footer[2] === 'default' ? 0 : footer[2] === 'first' ? 1 : 2
    return [1, Number(footer[1]), 1, rank, key]
  }
  if (key === 'footnotes') return [2, 0, 0, 0, key]
  if (key === 'endnotes') return [3, 0, 0, 0, key]
  if (key === 'comments') return [4, 0, 0, 0, key]
  if (key === 'numbering') return [5, 0, 0, 0, key]
  return [6, 0, 0, 0, key]
}

const comparePartOrder = (a: PartKey, b: PartKey): number => {
  const left = partOrder(a)
  const right = partOrder(b)
  for (let i = 0; i < 4; i += 1) {
    const diff = (left[i] as number) - (right[i] as number)
    if (diff !== 0) return diff
  }
  return left[4].localeCompare(right[4])
}

const paragraphGroups = (side: Side): ParaGroup[] => {
  const groups: ParaGroup[] = []
  if (side.keyed.length === 0) return groups
  let start = 0
  for (let k = 0; k < side.keyed.length; k += 1) {
    const tokIndex = side.keyedFull[k]
    const tok = tokIndex === undefined ? undefined : side.tokens[tokIndex]
    if (tok?.kind === 'paragraph_end') {
      groups.push({ startK: start, endK: k + 1, key: side.keyedKeys.slice(start, k + 1).join('\u0000') })
      start = k + 1
    }
  }
  if (start < side.keyed.length) {
    groups.push({
      startK: start,
      endK: side.keyed.length,
      key: side.keyedKeys.slice(start).join('\u0000'),
    })
  }
  return groups
}

// Two stretches of one length too long to diff are set side by side word for word: words replaced one for one are
// each shown alone. A stretch whose words were added or taken away is not of one length, and one with many changed
// places is another text: either stays one block. False when the stretch was left whole.
const POSITIONAL_MAX_CHANGES = 200

const addPositionalBlocks = (
  segs: KSeg[], dSide: Side, fSide: Side, dK0: number, fK0: number, len: number,
): boolean => {
  const runs: KSeg[] = []
  let changes = 0
  let i = 0
  while (i < len) {
    const same = dSide.keyedKeys[dK0 + i] === fSide.keyedKeys[fK0 + i]
    let j = i + 1
    while (j < len && (dSide.keyedKeys[dK0 + j] === fSide.keyedKeys[fK0 + j]) === same) j += 1
    if (same) runs.push({ kind: 'equal', dK0: dK0 + i, fK0: fK0 + i, len: j - i })
    else {
      changes += 1
      if (changes > POSITIONAL_MAX_CHANGES) return false
      runs.push({ kind: 'block', dK0: dK0 + i, dK1: dK0 + j, fK0: fK0 + i, fK1: fK0 + j, whole: false })
    }
    i = j
  }
  segs.push(...runs)
  return true
}

const addTokenDiffBlock = (
  segs: KSeg[],
  dSide: Side,
  fSide: Side,
  dK0: number,
  dK1: number,
  fK0: number,
  fK1: number,
): void => {
  // The words the two sides share at the start and at the end are equal stretches of their own, so a long paragraph
  // with a change or two is diffed on its middle only and never falls to one whole block.
  let head = 0
  while (dK0 + head < dK1 && fK0 + head < fK1 && dSide.keyedKeys[dK0 + head] === fSide.keyedKeys[fK0 + head]) head += 1
  let tail = 0
  while (dK1 - tail > dK0 + head && fK1 - tail > fK0 + head
    && dSide.keyedKeys[dK1 - tail - 1] === fSide.keyedKeys[fK1 - tail - 1]) tail += 1
  if (head > 0 || tail > 0) {
    if (head > 0) segs.push({ kind: 'equal', dK0, fK0, len: head })
    addTokenDiffBlock(segs, dSide, fSide, dK0 + head, dK1 - tail, fK0 + head, fK1 - tail)
    if (tail > 0) segs.push({ kind: 'equal', dK0: dK1 - tail, fK0: fK1 - tail, len: tail })
    return
  }
  const n = dK1 - dK0
  const m = fK1 - fK0
  if (n === 0 && m === 0) return
  if (n + m > 40000) {
    if (n === m && addPositionalBlocks(segs, dSide, fSide, dK0, fK0, n)) return
    segs.push({ kind: 'block', dK0, dK1, fK0, fK1, whole: true })
    return
  }
  const res = myersDiff(dSide.keyedKeys.slice(dK0, dK1), fSide.keyedKeys.slice(fK0, fK1), 4000)
  if (!res.ok) {
    segs.push({ kind: 'block', dK0, dK1, fK0, fK1, whole: true })
    return
  }
  let at = 0
  let aPos = 0
  let bPos = 0
  while (at < res.ops.length) {
    const op = res.ops[at]
    if (op === undefined) break
    if (op.type === 'equal') {
      let len = 0
      const dStart = dK0 + aPos
      const fStart = fK0 + bPos
      while (at < res.ops.length && res.ops[at]?.type === 'equal') {
        aPos += 1
        bPos += 1
        len += 1
        at += 1
      }
      segs.push({ kind: 'equal', dK0: dStart, fK0: fStart, len })
    } else {
      const dStart = dK0 + aPos
      const fStart = fK0 + bPos
      while (at < res.ops.length && res.ops[at]?.type !== 'equal') {
        const step = res.ops[at]
        if (step?.type === 'delete') aPos += 1
        else bPos += 1
        at += 1
      }
      segs.push({
        kind: 'block', dK0: dStart, dK1: dK0 + aPos, fK0: fStart, fK1: fK0 + bPos, whole: false,
      })
    }
  }
}

const segmentsFromParagraphs = (
  dSide: Side,
  fSide: Side,
  dGroups: readonly ParaGroup[],
  fGroups: readonly ParaGroup[],
  ops: readonly DiffOp[],
): KSeg[] => {
  const segs: KSeg[] = []
  let at = 0
  let dParaCursor = 0
  let fParaCursor = 0
  while (at < ops.length) {
    const op = ops[at]
    if (op === undefined) break
    if (op.type === 'equal') {
      let len = 0
      let dStart = -1
      let fStart = -1
      while (at < ops.length && ops[at]?.type === 'equal') {
        const step = ops[at]
        if (step === undefined) break
        const dg = dGroups[step.ai ?? -1]
        const fg = fGroups[step.bi ?? -1]
        if (dg === undefined || fg === undefined) { at += 1; continue }
        if (dStart < 0) dStart = dg.startK
        if (fStart < 0) fStart = fg.startK
        len += dg.endK - dg.startK
        dParaCursor = (step.ai ?? dParaCursor) + 1
        fParaCursor = (step.bi ?? fParaCursor) + 1
        at += 1
      }
      if (len > 0 && dStart >= 0 && fStart >= 0) segs.push({ kind: 'equal', dK0: dStart, fK0: fStart, len })
    } else {
      let dStart: number | undefined
      let dEnd: number | undefined
      let fStart: number | undefined
      let fEnd: number | undefined
      while (at < ops.length && ops[at]?.type !== 'equal') {
        const step = ops[at]
        if (step === undefined) break
        if (step.type === 'delete') {
          const dg = dGroups[step.ai ?? -1]
          if (dg !== undefined) {
            if (dStart === undefined) dStart = dg.startK
            dEnd = dg.endK
          }
          dParaCursor = (step.ai ?? dParaCursor) + 1
        } else {
          const fg = fGroups[step.bi ?? -1]
          if (fg !== undefined) {
            if (fStart === undefined) fStart = fg.startK
            fEnd = fg.endK
          }
          fParaCursor = (step.bi ?? fParaCursor) + 1
        }
        at += 1
      }
      // When a paragraph block has no group on one side, its keyed range is empty at the boundary.
      const dFrom = dStart ?? (dGroups[dParaCursor]?.startK ?? dSide.keyed.length)
      const dTo = dEnd ?? dFrom
      const fFrom = fStart ?? (fGroups[fParaCursor]?.startK ?? fSide.keyed.length)
      const fTo = fEnd ?? fFrom
      addTokenDiffBlock(segs, dSide, fSide, dFrom, dTo, fFrom, fTo)
    }
  }
  return segs
}

const keyedRangeFull = (side: Side, k0: number, k1: number): Range => {
  if (side.keyed.length === 0) return [0, side.tokens.length]
  if (k1 > k0) {
    const start = k0 === 0 ? 0 : (side.keyedFull[k0 - 1] ?? -1) + 1
    const end = (side.keyedFull[k1 - 1] ?? -1) + 1
    return [start, end]
  }
  let pos: number
  if (k0 <= 0) pos = 0
  else if (k0 - 1 < side.keyedFull.length) pos = (side.keyedFull[k0 - 1] ?? 0) + 1
  else pos = side.tokens.length
  return [pos, pos]
}

const deletedToken = (side: Side, tokIndex: number): boolean => {
  const tok = side.tokens[tokIndex]
  if (tok === undefined) return false
  const tracked = side.pieces[tok.pieceIndex]?.mark?.tracked
  return tracked === 'deleted' || tracked === 'moved_from'
}

const deletedSegments = (side: Side, start: number, end: number): { start: number; end: number; deleted: boolean }[] => {
  const out: { start: number; end: number; deleted: boolean }[] = []
  if (start >= end) return out
  let segStart = start
  let segDeleted = deletedToken(side, start)
  for (let i = start + 1; i < end; i += 1) {
    const del = deletedToken(side, i)
    if (del !== segDeleted) {
      out.push({ start: segStart, end: i, deleted: segDeleted })
      segStart = i
      segDeleted = del
    }
  }
  out.push({ start: segStart, end, deleted: segDeleted })
  return out
}

const emitSameWithDeletes = (
  units: Unit[],
  dSide: Side,
  dRange: Range,
  fSide: Side,
  fRange: Range,
): void => {
  const segs = deletedSegments(fSide, fRange[0], fRange[1])
  const hasDeleted = segs.some((seg) => seg.deleted)
  if (!hasDeleted) {
    if (dRange[0] < dRange[1] || fRange[0] < fRange[1]) {
      units.push({ type: 'same', draft: dRange, file: fRange })
    }
    return
  }
  const hasNormal = segs.some((seg) => !seg.deleted)
  if (!hasNormal) {
    if (dRange[0] < dRange[1]) {
      units.push({ type: 'same', draft: dRange, file: [fRange[0], fRange[0]] })
    }
    const dPos = dRange[1]
    for (const seg of segs) {
      units.push({ type: 'item', draft: [dPos, dPos], file: [seg.start, seg.end], forcedKind: 'tracked_deleted' })
    }
    return
  }
  let assigned = false
  let dPos = dRange[0]
  for (const seg of segs) {
    if (seg.deleted) {
      units.push({ type: 'item', draft: [dPos, dPos], file: [seg.start, seg.end], forcedKind: 'tracked_deleted' })
    } else if (!assigned) {
      units.push({ type: 'same', draft: dRange, file: [seg.start, seg.end] })
      assigned = true
      dPos = dRange[1]
    } else {
      units.push({ type: 'same', draft: [dPos, dPos], file: [seg.start, seg.end] })
    }
  }
}

const processEqualPairs = (
  units: Unit[],
  dSide: Side,
  fSide: Side,
  dK0: number,
  fK0: number,
  len: number,
): void => {
  for (let i = 0; i < len; i += 1) {
    const dK = dK0 + i
    const fK = fK0 + i
    const dTok = dSide.keyedFull[dK]
    const fTok = fSide.keyedFull[fK]
    if (dTok === undefined || fTok === undefined) continue
    dSide.matched[dTok] = 1
    const dGapStart = dK === 0 ? 0 : (dSide.keyedFull[dK - 1] ?? 0) + 1
    const fGapStart = fK === 0 ? 0 : (fSide.keyedFull[fK - 1] ?? 0) + 1
    emitSameWithDeletes(units, dSide, [dGapStart, dTok], fSide, [fGapStart, fTok])
    const fTokObj = fSide.tokens[fTok]
    const fPiece = fTokObj === undefined ? undefined : fSide.pieces[fTokObj.pieceIndex]
    const tracked = fPiece?.mark?.tracked
    if (tracked === 'inserted' || tracked === 'moved_to') {
      units.push({ type: 'item', draft: [dTok, dTok + 1], file: [fTok, fTok + 1], forcedKind: 'tracked_inserted' })
    } else {
      units.push({ type: 'same', draft: [dTok, dTok + 1], file: [fTok, fTok + 1] })
    }
  }
}

const splitAtParagraphs = (side: Side, start: number, end: number): Range[] => {
  const out: Range[] = []
  if (start >= end) return out
  let segStart = start
  for (let i = start; i < end; i += 1) {
    const tok = side.tokens[i]
    if (tok?.kind === 'paragraph_end') {
      out.push([segStart, i + 1])
      segStart = i + 1
    }
  }
  if (segStart < end) out.push([segStart, end])
  if (out.length === 0) out.push([start, end])
  return out
}

const addBlockChunk = (
  units: Unit[],
  dSide: Side,
  dRange: Range,
  fSide: Side,
  fRange: Range,
): void => {
  const segs = deletedSegments(fSide, fRange[0], fRange[1])
  const hasDeleted = segs.some((seg) => seg.deleted)
  if (!hasDeleted) {
    if (dRange[0] < dRange[1] || fRange[0] < fRange[1]) {
      units.push({ type: 'item', draft: dRange, file: fRange })
    }
    return
  }
  const normals = segs.filter((seg) => !seg.deleted)
  if (normals.length === 0) {
    if (dRange[0] < dRange[1]) {
      units.push({ type: 'item', draft: dRange, file: [fRange[0], fRange[0]] })
    }
    const dPos = dRange[1]
    for (const seg of segs) {
      units.push({ type: 'item', draft: [dPos, dPos], file: [seg.start, seg.end], forcedKind: 'tracked_deleted' })
    }
    return
  }
  let assigned = false
  let dPos = dRange[0]
  for (const seg of segs) {
    if (seg.deleted) {
      units.push({ type: 'item', draft: [dPos, dPos], file: [seg.start, seg.end], forcedKind: 'tracked_deleted' })
    } else if (!assigned) {
      units.push({ type: 'item', draft: dRange, file: [seg.start, seg.end] })
      assigned = true
      dPos = dRange[1]
    } else {
      units.push({ type: 'item', draft: [dPos, dPos], file: [seg.start, seg.end] })
    }
  }
}

const processBlockRanges = (
  units: Unit[],
  dSide: Side,
  dRange: Range,
  fSide: Side,
  fRange: Range,
  whole: boolean,
): void => {
  if (whole) {
    addBlockChunk(units, dSide, dRange, fSide, fRange)
    return
  }
  if (dRange[0] < dRange[1] && fRange[0] < fRange[1]) {
    const dSegs = splitAtParagraphs(dSide, dRange[0], dRange[1])
    const fSegs = splitAtParagraphs(fSide, fRange[0], fRange[1])
    const count = Math.max(dSegs.length, fSegs.length)
    for (let i = 0; i < count; i += 1) {
      const ds = dSegs[i] ?? [dRange[1], dRange[1]]
      const fs = fSegs[i] ?? [fRange[1], fRange[1]]
      if (ds[0] === ds[1] && fs[0] === fs[1]) continue
      addBlockChunk(units, dSide, ds, fSide, fs)
    }
    return
  }
  addBlockChunk(units, dSide, dRange, fSide, fRange)
}

const keyedTokensIn = (side: Side, ranges: readonly Range[]): Token[] => {
  const out: Token[] = []
  for (const range of ranges) {
    for (let i = range[0]; i < range[1]; i += 1) {
      const tok = side.tokens[i]
      if (tok !== undefined && tok.key !== null) out.push(tok)
    }
  }
  return out
}

const fieldOfToken = (side: Side, tok: Token): FieldInfo | undefined => {
  const piece = side.pieces[tok.pieceIndex]
  const at = piece?.mark?.field
  return at === undefined ? undefined : side.fields[at]
}

const numberedToken = (side: Side, tok: Token): boolean => {
  const piece = side.pieces[tok.pieceIndex]
  return piece?.mark?.numbered === true
}

interface Classified {
  kind: ItemKind
  fields?: { draft?: FieldInfo; file?: FieldInfo }
}

const classify = (
  dSide: Side,
  dRanges: readonly Range[],
  fSide: Side,
  fRanges: readonly Range[],
  filePieces: readonly Piece[],
): Classified => {
  const dKeyed = keyedTokensIn(dSide, dRanges)
  const fKeyed = keyedTokensIn(fSide, fRanges)
  const all = [...dKeyed, ...fKeyed]
  if (all.length > 0 && all.every((tok) => tok.kind === 'field_start')) {
    const fields: { draft?: FieldInfo; file?: FieldInfo } = {}
    const dField = dKeyed[0] === undefined ? undefined : fieldOfToken(dSide, dKeyed[0])
    const fField = fKeyed[0] === undefined ? undefined : fieldOfToken(fSide, fKeyed[0])
    if (dField !== undefined) fields.draft = dField
    if (fField !== undefined) fields.file = fField
    return { kind: 'field_changed', fields }
  }
  if (dKeyed.length === 1 && fKeyed.length === 1) {
    const dTok = dKeyed[0]
    const fTok = fKeyed[0]
    if (dTok !== undefined && fTok !== undefined && dTok.kind === 'paragraph_end' && fTok.kind === 'paragraph_end') {
      const dNum = numberedToken(dSide, dTok)
      const fNum = numberedToken(fSide, fTok)
      if (dNum !== fNum) return { kind: dNum ? 'number_removed' : 'number_added' }
      if (dNum && fNum) return { kind: 'changed' }
    }
  }
  const textPieces = filePieces.filter((piece) => piece.kind === 'text')
  if (textPieces.length > 0) {
    const everyInserted = textPieces.every((piece) => {
      const tracked = piece.mark?.tracked
      return tracked === 'inserted' || tracked === 'moved_to'
    })
    if (everyInserted) return { kind: 'tracked_inserted' }
  }
  return { kind: 'changed' }
}

interface ItemGroup {
  draft: Range
  file: Range
  rangesD: Range[]
  rangesF: Range[]
  forcedKind?: ItemKind
}

const overlapRanges = (a: Range, b: Range): boolean =>
  a[1] > a[0] && b[1] > b[0] && a[0] < b[1] && b[0] < a[1]

const unionRanges = (a: Range, b: Range): Range => [Math.min(a[0], b[0]), Math.max(a[1], b[1])]

// Equal tokens between two items that are only spaces or punctuation do not separate the
// changes (the parts of a date, an amount or a dotted figure stay one item).
const bridgeSeparators = (side: Side, start: number, end: number): boolean => {
  if (start >= end) return false
  for (let i = start; i < end; i += 1) {
    const tok = side.tokens[i]
    if (tok === undefined || tok.key === null || tok.kind !== 'text' || tok.isWord) return false
  }
  return true
}

const groupsMergeable = (
  left: ItemGroup,
  right: ItemGroup,
  dSide: Side,
  fSide: Side,
): boolean => {
  if (
    left.forcedKind === 'tracked_inserted' &&
    right.forcedKind === 'tracked_inserted' &&
    left.draft[1] === right.draft[0] &&
    left.file[1] === right.file[0]
  ) return true
  if (overlapRanges(left.draft, right.draft) || overlapRanges(left.file, right.file)) return true
  if (left.draft[1] >= right.draft[0] || left.file[1] >= right.file[0]) return false
  // Words Word marks as deleted stay an item of their own beside a plain change, so they are still named deleted.
  if ((left.forcedKind === 'tracked_deleted') !== (right.forcedKind === 'tracked_deleted')) return false
  return (
    bridgeSeparators(dSide, left.draft[1], right.draft[0]) &&
    bridgeSeparators(fSide, left.file[1], right.file[0])
  )
}

const isSpaceToken = (tok: Token): boolean =>
  tok.kind === 'text' && /^[\s\u00A0\u202F\u2009]+$/.test(tok.text)

// An expression written without spaces (a formula such as x+1) is shown whole when its last
// part changed, so the item is not just the last character.
const clusterExtension = (side: Side, range: Range): Range => {
  if (range[1] <= range[0]) return range
  const from = range[1] - 1
  const lastTok = side.tokens[from]
  if (lastTok === undefined || lastTok.kind !== 'text' || isSpaceToken(lastTok)) return range
  const next = side.tokens[from + 1]
  if (
    next !== undefined &&
    next.kind === 'text' &&
    next.pieceIndex === lastTok.pieceIndex &&
    !isSpaceToken(next) &&
    next.start === lastTok.end
  ) return range
  let start = from
  while (start > 0) {
    const tok = side.tokens[start]
    const prev = side.tokens[start - 1]
    if (tok === undefined || prev === undefined) break
    if (prev.kind !== 'text' || prev.pieceIndex !== tok.pieceIndex) break
    if (isSpaceToken(prev) || prev.end !== tok.start) break
    start -= 1
  }
  return [Math.min(range[0], start), range[1]]
}

const inRanges = (ranges: readonly Range[], index: number): boolean =>
  ranges.some((range) => index >= range[0] && index < range[1])

// When every figure of an amount changed, the item keeps the currency sign that leads it
// (Rs. 7,43,219), as the amount is one thing on the screen.
const amountExtension = (side: Side, range: Range, ranges: readonly Range[]): Range => {
  if (range[1] <= range[0]) return range
  const firstTok = side.tokens[range[0]]
  const lastTok = side.tokens[range[1] - 1]
  if (firstTok === undefined || lastTok === undefined) return range
  if (firstTok.para !== lastTok.para) return range
  const endChar = lastTok.paraStart + lastTok.text.length
  const spans = spansOfParagraph(side, lastTok.para)
  let best = range[0]
  for (const span of spans) {
    if (span.type !== 'amount') continue
    if (endChar < span.end || span.start >= endChar) continue
    let firstInSpan = -1
    let anyDigit = false
    let covered = true
    for (let i = 0; i < side.tokens.length; i += 1) {
      const tok = side.tokens[i]
      if (tok === undefined || tok.para !== lastTok.para) continue
      const tokStart = tok.paraStart
      const tokEnd = tokStart + tok.text.length
      if (tokEnd <= span.start || tokStart >= span.end) continue
      if (firstInSpan < 0) firstInSpan = i
      if (/[0-9\u0966-\u096F]/.test(tok.text)) {
        anyDigit = true
        if (!inRanges(ranges, i)) { covered = false; break }
      }
    }
    if (anyDigit && covered && firstInSpan >= 0 && firstInSpan < best) best = firstInSpan
  }
  return [best, range[1]]
}

const extendGroups = (groups: readonly ItemGroup[], dSide: Side, fSide: Side): void => {
  let prevD = 0
  let prevF = 0
  for (const group of groups) {
    if (group.draft[1] > group.draft[0]) {
      let start = clusterExtension(dSide, group.draft)[0]
      start = amountExtension(dSide, [start, group.draft[1]], group.rangesD)[0]
      if (start < prevD) start = group.draft[0]
      group.draft = [start, group.draft[1]]
    }
    if (group.file[1] > group.file[0]) {
      let start = clusterExtension(fSide, group.file)[0]
      start = amountExtension(fSide, [start, group.file[1]], group.rangesF)[0]
      if (start < prevF) start = group.file[0]
      group.file = [start, group.file[1]]
    }
    prevD = Math.max(prevD, group.draft[1])
    prevF = Math.max(prevF, group.file[1])
  }
}

const compareSides = (
  key: PartKey,
  dSide: Side,
  fSide: Side,
  items: WordItem[],
): ComparedPart => {
  const units: Unit[] = []
  if (dSide.keyed.length === 0 && fSide.keyed.length === 0) {
    const dRange: Range = [0, dSide.tokens.length]
    const fRange: Range = [0, fSide.tokens.length]
    emitSameWithDeletes(units, dSide, dRange, fSide, fRange)
  } else {
    const dGroups = paragraphGroups(dSide)
    const fGroups = paragraphGroups(fSide)
    const pdOps = myersDiff(dGroups.map((g) => g.key), fGroups.map((g) => g.key), 4000)
    let segs: KSeg[]
    if (!pdOps.ok) {
      segs = [{
        kind: 'block',
        dK0: 0, dK1: dSide.keyed.length,
        fK0: 0, fK1: fSide.keyed.length,
        whole: true,
      }]
    } else {
      segs = segmentsFromParagraphs(dSide, fSide, dGroups, fGroups, pdOps.ops)
    }
    for (const seg of segs) {
      if (seg.kind === 'equal') {
        processEqualPairs(units, dSide, fSide, seg.dK0, seg.fK0, seg.len)
      } else {
        const dRange = keyedRangeFull(dSide, seg.dK0, seg.dK1)
        const fRange = keyedRangeFull(fSide, seg.fK0, seg.fK1)
        processBlockRanges(units, dSide, dRange, fSide, fRange, seg.whole)
      }
    }
  }

  const groups: ItemGroup[] = []
  for (const unit of units) {
    if (unit.type !== 'item') continue
    if (unit.draft[0] === unit.draft[1] && unit.file[0] === unit.file[1]) continue
    const group: ItemGroup = {
      draft: [unit.draft[0], unit.draft[1]],
      file: [unit.file[0], unit.file[1]],
      rangesD: [unit.draft],
      rangesF: [unit.file],
    }
    if (unit.forcedKind !== undefined) group.forcedKind = unit.forcedKind
    groups.push(group)
  }

  let changed = true
  while (changed) {
    changed = false
    outer: for (let i = 0; i < groups.length; i += 1) {
      const left = groups[i]
      if (left === undefined) continue
      for (let j = i + 1; j < groups.length; j += 1) {
        const right = groups[j]
        if (right === undefined) continue
        if (groupsMergeable(left, right, dSide, fSide)) {
          left.draft = unionRanges(left.draft, right.draft)
          left.file = unionRanges(left.file, right.file)
          left.rangesD.push(...right.rangesD)
          left.rangesF.push(...right.rangesF)
          left.forcedKind = left.forcedKind === right.forcedKind ? left.forcedKind : undefined
          groups.splice(j, 1)
          changed = true
          break outer
        }
      }
    }
  }

  extendGroups(groups, dSide, fSide)

  const stretches: Stretch[] = []
  let prevD = 0
  let prevF = 0
  const pushGap = (dEnd: number, fEnd: number): void => {
    const dTo = Math.min(dSide.tokens.length, Math.max(prevD, dEnd))
    const fTo = Math.min(fSide.tokens.length, Math.max(prevF, fEnd))
    const dPieces = piecesOfRange(dSide, prevD, dTo)
    const fPieces = piecesOfRange(fSide, prevF, fTo)
    if (dPieces.length > 0 || fPieces.length > 0) {
      stretches.push({ same: true, draft: dPieces, file: fPieces })
    }
    prevD = Math.max(prevD, dTo)
    prevF = Math.max(prevF, fTo)
  }

  for (const group of groups) {
    pushGap(group.draft[0], group.file[0])
    const dPieces = piecesOfRange(dSide, group.draft[0], group.draft[1])
    const fPieces = piecesOfRange(fSide, group.file[0], group.file[1])
    if (dPieces.length === 0 && fPieces.length === 0) continue
    let kind: ItemKind
    let fields: { draft?: FieldInfo; file?: FieldInfo } | undefined
    if (group.forcedKind !== undefined) {
      kind = group.forcedKind
    } else {
      const made = classify(dSide, group.rangesD, fSide, group.rangesF, fPieces)
      kind = made.kind
      fields = made.fields
    }
    const paragraph = {
      draft: (dSide.prefixParas[group.draft[0]] ?? 0) + 1,
      file: (fSide.prefixParas[group.file[0]] ?? 0) + 1,
    }
    let insideSide: Side
    let insidePos: number
    if (group.file[1] > group.file[0]) { insideSide = fSide; insidePos = group.file[0] }
    else if (group.draft[1] > group.draft[0]) { insideSide = dSide; insidePos = group.draft[0] }
    else { insideSide = fSide; insidePos = group.file[0] }
    const inside = insideSide.enclosing[insidePos]
    const marks: ItemMark[] = computeMarks(
      dSide, group.rangesD, fSide, group.rangesF, dPieces, fPieces,
    )
    const item: WordItem = {
      index: items.length,
      kind,
      part: key,
      paragraph,
      draft: dPieces,
      file: fPieces,
      marks,
    }
    if (inside !== undefined) item.inside = { kind: inside.kind, id: inside.id }
    if (fields !== undefined) item.fields = fields
    items.push(item)
    stretches.push({ same: false, item: item.index })
    prevD = Math.max(prevD, group.draft[1])
    prevF = Math.max(prevF, group.file[1])
  }
  pushGap(dSide.tokens.length, fSide.tokens.length)
  return { key, stretches }
}

const anchorFor = (read: ReadOk, id: string): string => {
  for (const part of read.parts) {
    if (part.key === 'comments') continue
    let inside = false
    let out = ''
    for (const piece of part.pieces) {
      if (piece.kind === 'comment_start' && (piece.mark?.id ?? '') === id) {
        inside = true
        out = ''
        continue
      }
      if (inside && piece.kind === 'comment_end' && (piece.mark?.id ?? '') === id) return out
      if (inside) out += piece.text
    }
  }
  return ''
}

interface CommentSpan {
  id: string
  pieces: Piece[]
  startIndex: number
  paragraph: number
}

const commentSpansOf = (part: ReadPart): CommentSpan[] => {
  const spans: CommentSpan[] = []
  const pieces = part.pieces
  let i = 0
  while (i < pieces.length) {
    const piece = pieces[i]
    if (piece?.kind === 'comment_start') {
      const id = piece.mark?.id ?? ''
      let j = i + 1
      while (j < pieces.length) {
        const end = pieces[j]
        if (end?.kind === 'comment_end' && (end.mark?.id ?? '') === id) break
        j += 1
      }
      if (j >= pieces.length) j = pieces.length - 1
      let paragraphs = 0
      for (let at = 0; at < i; at += 1) if (pieces[at]?.kind === 'paragraph_end') paragraphs += 1
      spans.push({ id, pieces: pieces.slice(i, j + 1), startIndex: i, paragraph: paragraphs + 1 })
      i = j + 1
    } else {
      i += 1
    }
  }
  return spans
}

const buildCommentsPart = (
  key: PartKey,
  dPart: ReadPart | undefined,
  fPart: ReadPart | undefined,
  draftRead: ReadOk,
  fileRead: ReadOk,
  items: WordItem[],
): ComparedPart | undefined => {
  const dSpans = dPart === undefined ? [] : commentSpansOf(dPart)
  const fSpans = fPart === undefined ? [] : commentSpansOf(fPart)
  if (dSpans.length === 0 && fSpans.length === 0) {
    const hasPieces = (dPart?.pieces.length ?? 0) > 0 || (fPart?.pieces.length ?? 0) > 0
    if (!hasPieces) return undefined
  }
  const stretches: Stretch[] = []
  const add = (side: 'draft' | 'file', span: CommentSpan): void => {
    const pieces = span.pieces.map((piece) => {
      const copy: Piece = { kind: piece.kind, text: piece.text }
      if (piece.mark !== undefined) copy.mark = piece.mark
      return copy
    })
    const marks: ItemMark[] = pieces.some((piece) => piece.mark?.hidden === true) ? ['hidden'] : []
    const paragraph = side === 'draft'
      ? { draft: span.paragraph, file: 1 }
      : { draft: 1, file: span.paragraph }
    const item: WordItem = {
      index: items.length,
      kind: 'comment',
      part: key,
      paragraph,
      draft: side === 'draft' ? pieces : [],
      file: side === 'file' ? pieces : [],
      marks,
      anchoredTo: anchorFor(side === 'draft' ? draftRead : fileRead, span.id),
    }
    items.push(item)
    stretches.push({ same: false, item: item.index })
  }
  for (const span of dSpans) add('draft', span)
  for (const span of fSpans) add('file', span)
  return { key, stretches }
}

const countWords = (side: Side): number => {
  let count = 0
  for (const tok of side.tokens) if (tok.isWord) count += 1
  return count
}

const countMatchedWords = (side: Side): number => {
  let count = 0
  for (let i = 0; i < side.tokens.length; i += 1) {
    const tok = side.tokens[i]
    if (tok !== undefined && tok.isWord && side.matched[i] === 1) count += 1
  }
  return count
}

const run = (draft: ReadOk, file: ReadOk): WordCompare => {
  const draftByKey = new Map<PartKey, ReadPart>()
  for (const part of draft.parts) draftByKey.set(part.key, part)
  const fileByKey = new Map<PartKey, ReadPart>()
  for (const part of file.parts) fileByKey.set(part.key, part)

  const keys = new Set<PartKey>()
  for (const key of draftByKey.keys()) keys.add(key)
  for (const key of fileByKey.keys()) keys.add(key)
  const orderedKeys = [...keys].sort(comparePartOrder)

  const items: WordItem[] = []
  const parts: ComparedPart[] = []
  let bodyWords = 0
  let bodyMatched = 0

  for (const key of orderedKeys) {
    const dPart = draftByKey.get(key)
    const fPart = fileByKey.get(key)
    const dHas = (dPart?.pieces.length ?? 0) > 0
    const fHas = (fPart?.pieces.length ?? 0) > 0
    if (!dHas && !fHas) continue

    if (key === 'comments') {
      const compared = buildCommentsPart(key, dPart, fPart, draft, file, items)
      if (compared !== undefined) parts.push(compared)
      continue
    }

    if (!dHas || !fHas) {
      const onlyFile = fHas
      const ownerPart = (onlyFile ? fPart : dPart) as ReadPart
      const ownerSide = buildSide(ownerPart)
      const otherSide = emptySide(key)
      const dSide = onlyFile ? otherSide : ownerSide
      const fSide = onlyFile ? ownerSide : otherSide
      const dRange: Range = onlyFile ? [0, 0] : [0, ownerSide.tokens.length]
      const fRange: Range = onlyFile ? [0, ownerSide.tokens.length] : [0, 0]
      if (key === 'body' && dPart !== undefined && dPart.pieces.length > 0) {
        bodyWords = countWords(dSide)
      }
      const dPieces = piecesOfRange(dSide, dRange[0], dRange[1])
      const fPieces = piecesOfRange(fSide, fRange[0], fRange[1])
      const marks = computeMarks(dSide, [dRange], fSide, [fRange], dPieces, fPieces)
      const item: WordItem = {
        index: items.length,
        kind: onlyFile ? 'part_added' : 'part_removed',
        part: key,
        paragraph: { draft: 1, file: 1 },
        draft: dPieces,
        file: fPieces,
        marks,
      }
      items.push(item)
      parts.push({ key, stretches: [{ same: false, item: item.index }] })
      continue
    }

    const dSide = buildSide(dPart as ReadPart)
    const fSide = buildSide(fPart as ReadPart)
    const compared = compareSides(key, dSide, fSide, items)
    if (key === 'body') {
      bodyWords = countWords(dSide)
      bodyMatched = countMatchedWords(dSide)
    }
    if (compared.stretches.length > 0) parts.push(compared)
  }

  const countNumbered = (read: ReadOk): number => {
    let count = 0
    for (const part of read.parts) {
      for (const piece of part.pieces) {
        if (piece.kind === 'paragraph_end' && piece.mark?.numbered === true) count += 1
      }
    }
    return count
  }
  const numberedParagraphsDraft = countNumbered(draft)
  const numberedParagraphsFile = countNumbered(file)

  const oldFonts: string[] = []
  for (const font of draft.oldFonts) if (!oldFonts.includes(font)) oldFonts.push(font)
  for (const font of file.oldFonts) if (!oldFonts.includes(font)) oldFonts.push(font)

  const unusedParts = file.parts
    .filter((part) => part.key.startsWith('unused:'))
    .map((part) => part.key)

  const counts: WordCompare['notes']['counts'] = []
  for (const part of draft.parts) {
    counts.push({ side: 'draft', key: part.key, path: part.path, count: { ...part.count } })
  }
  for (const part of file.parts) {
    counts.push({ side: 'file', key: part.key, path: part.path, count: { ...part.count } })
  }

  let calculatedFields = 0
  for (const part of file.parts) {
    for (const piece of part.pieces) {
      if (piece.kind !== 'field_start') continue
      const at = piece.mark?.field
      const field = at === undefined ? undefined : part.fields[at]
      if (field?.calculated === true) calculatedFields += 1
    }
  }

  const couldNot: WordCompare['couldNot'] = [
    ...draft.couldNot.map((entry) => ({ ...entry, side: 'draft' as const })),
    ...file.couldNot.map((entry) => ({ ...entry, side: 'file' as const })),
  ]

  const matchPercent = bodyWords === 0 ? 100 : Math.floor((100 * bodyMatched) / bodyWords)
  const state: WordCompare['state'] = couldNot.length > 0 ? 'could_not' : items.length > 0 ? 'differences' : 'none'

  return {
    state,
    items,
    parts,
    couldNot,
    matchPercent,
    unlike: matchPercent < UNLIKE_BELOW,
    notes: {
      numberedParagraphs: Math.max(numberedParagraphsDraft, numberedParagraphsFile),
      oldFonts,
      unusedParts,
      counts,
      notText: [...file.notText],
      calculatedFields,
    },
  }
}

const fallback = (draft: ReadOk, file: ReadOk): WordCompare => {
  const safeFonts = (): string[] => {
    try {
      const seen: string[] = []
      for (const font of draft.oldFonts ?? []) if (!seen.includes(font)) seen.push(font)
      for (const font of file.oldFonts ?? []) if (!seen.includes(font)) seen.push(font)
      return seen
    } catch {
      return []
    }
  }
  const safeNotText = (): string[] => {
    try {
      return [...(file.notText ?? [])]
    } catch {
      return []
    }
  }
  const oldFonts = safeFonts()
  const notText = safeNotText()
  return {
    state: 'could_not',
    items: [],
    parts: [],
    couldNot: [{ reason: 'internal', where: 'compare', side: 'file' }],
    matchPercent: 0,
    unlike: false,
    notes: {
      numberedParagraphs: 0,
      oldFonts,
      unusedParts: [],
      counts: [],
      notText,
      calculatedFields: 0,
    },
  }
}

export const compareWord: CompareWord = (draft, file) => {
  try {
    return run(draft, file)
  } catch {
    return fallback(draft, file)
  }
}
