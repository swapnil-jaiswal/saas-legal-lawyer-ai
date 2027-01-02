// Turning one part's pieces into the tokens the comparison works on, and recording the paragraph and
// container facts a token needs for numbering, marks and the place of an item.
import type { FieldInfo, PartKey, Piece, PieceKind, PieceMark, ReadPart } from './types'

export interface Span {
  type: 'date' | 'amount' | 'citation'
  start: number
  end: number
}

export interface Inside {
  kind: 'note' | 'comment' | 'box'
  id: string
}

export interface Token {
  pieceIndex: number
  start: number
  end: number
  text: string
  key: string | null
  kind: PieceKind
  isWord: boolean
  para: number
  paraStart: number
}

export interface Side {
  key: PartKey
  pieces: Piece[]
  fields: FieldInfo[]
  tokens: Token[]
  keyed: number[]
  keyedKeys: string[]
  keyedFull: number[]
  prefixParas: number[]
  enclosing: (Inside | undefined)[]
  paraTexts: string[]
  spanCache: (Span[] | undefined)[]
  matched: Uint8Array
  pieceStart: number[]
  pieceEnd: number[]
}

const WORD_TOKEN = /[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}\u200C\u200D]*/uy
const SPACE_TOKEN = /[\s\u00A0\u202F\u2009]+/uy
const ANY_TOKEN = /[\s\S]/uy

interface CutToken {
  start: number
  end: number
  text: string
  isWord: boolean
}

const cutText = (text: string): CutToken[] => {
  const out: CutToken[] = []
  let pos = 0
  while (pos < text.length) {
    WORD_TOKEN.lastIndex = pos
    const word = WORD_TOKEN.exec(text)
    if (word !== null) {
      const end = pos + word[0].length
      out.push({ start: pos, end, text: word[0], isWord: true })
      pos = end
      continue
    }
    SPACE_TOKEN.lastIndex = pos
    const space = SPACE_TOKEN.exec(text)
    if (space !== null) {
      const end = pos + space[0].length
      out.push({ start: pos, end, text: space[0], isWord: false })
      pos = end
      continue
    }
    ANY_TOKEN.lastIndex = pos
    const any = ANY_TOKEN.exec(text)
    const piece = any === null ? text[pos] ?? '' : any[0]
    const end = pos + Math.max(1, piece.length)
    out.push({ start: pos, end, text: text.slice(pos, end), isWord: false })
    pos = end
  }
  return out
}

const fieldOf = (fields: readonly FieldInfo[], piece: Piece): FieldInfo | undefined => {
  const at = piece.mark?.field
  return at === undefined ? undefined : fields[at]
}

const textKey = (piece: Piece, fields: readonly FieldInfo[], text: string): string | null => {
  const tracked = piece.mark?.tracked
  if (tracked === 'deleted' || tracked === 'moved_from') return null
  const field = fieldOf(fields, piece)
  if (field?.calculated === true) return null
  return text.normalize('NFC')
}

/** The instruction of a field as fields are compared: spaces joined to one, trimmed, code and switches upper case,
 *  a `\* MERGEFORMAT` removed. Two calculated fields are equal only when these are equal. */
export const normalizeFieldInstruction = (instruction: string): string => {
  const tokens = instruction.trim().split(/\s+/).filter((token) => token !== '')
  const out: string[] = []
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at] ?? ''
    const shown = at === 0 || token.startsWith('\\') ? token.toUpperCase() : token
    if (shown === '\\*' && (tokens[at + 1] ?? '').toUpperCase() === 'MERGEFORMAT') { at += 1; continue }
    out.push(shown)
  }
  return out.join(' ')
}

const numberingKey = (numbering: NonNullable<PieceMark['numbering']>): string => {
  if (numbering.format === 'none' || numbering.format === 'bullet') return `${numbering.format}|${numbering.text}`
  return `${String(numbering.level)}|${numbering.format}|${numbering.text}|${String(numbering.start)}|${String(numbering.first)}`
}

const otherKey = (piece: Piece, fields: readonly FieldInfo[]): string | null => {
  const tracked = piece.mark?.tracked
  if (tracked === 'deleted' || tracked === 'moved_from') return null
  if (piece.kind === 'field_start') {
    const field = fieldOf(fields, piece) ?? { instruction: '', code: '', calculated: false }
    return `field:${normalizeFieldInstruction(field.instruction)}`
  }
  if (piece.kind === 'field_end') return 'field_end'
  const field = fieldOf(fields, piece)
  if (field?.calculated === true) return null
  switch (piece.kind) {
    case 'paragraph_end':
      if (piece.mark?.numbering !== undefined) return `¶#:${numberingKey(piece.mark.numbering)}`
      return piece.mark?.numbered === true ? '¶#' : '¶'
    case 'tab': return '\t'
    case 'line_break': return '\n'
    case 'page_break': return '\f'
    case 'column_break': return '\v'
    case 'symbol': return `sym:${piece.mark?.symFont ?? ''}:${piece.text}`
    case 'no_break_hyphen':
    case 'soft_hyphen': return piece.text
    case 'cell_end':
    case 'row_end':
    case 'box_start':
    case 'box_end':
    case 'note_start':
    case 'note_end': return piece.kind
    case 'note_ref': return `note_ref:${String(piece.mark?.note ?? 0)}`
    case 'comment_start':
    case 'comment_end': return null
    case 'text': return null
  }
}

export const buildSide = (part: ReadPart): Side => {
  const pieces = part.pieces
  const fields = part.fields
  const tokens: Token[] = []
  const push = (
    pieceIndex: number,
    start: number,
    end: number,
    text: string,
    key: string | null,
    kind: PieceKind,
    isWord: boolean,
  ): void => {
    tokens.push({ pieceIndex, start, end, text, key, kind, isWord, para: 0, paraStart: 0 })
  }
  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i]
    if (piece === undefined) continue
    if (piece.kind === 'text') {
      for (const cut of cutText(piece.text)) {
        push(i, cut.start, cut.end, cut.text, textKey(piece, fields, cut.text), 'text', cut.isWord)
      }
    } else {
      push(i, 0, piece.text.length, piece.text, otherKey(piece, fields), piece.kind, false)
    }
  }

  const keyed: number[] = []
  const keyedKeys: string[] = []
  const keyedFull: number[] = []
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]
    if (tok === undefined || tok.key === null) continue
    keyed.push(i)
    keyedKeys.push(tok.key)
    keyedFull.push(i)
  }

  const pieceStart: number[] = new Array(pieces.length).fill(-1)
  const pieceEnd: number[] = new Array(pieces.length).fill(-1)
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]
    if (tok === undefined) continue
    if (pieceStart[tok.pieceIndex] === -1 || pieceStart[tok.pieceIndex] === undefined) pieceStart[tok.pieceIndex] = i
    pieceEnd[tok.pieceIndex] = i + 1
  }

  const prefixParas: number[] = new Array(tokens.length + 1).fill(0)
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]
    prefixParas[i + 1] = (prefixParas[i] ?? 0) + (tok?.kind === 'paragraph_end' ? 1 : 0)
  }

  const enclosing: (Inside | undefined)[] = new Array(tokens.length + 1)
  const stack: Inside[] = []
  enclosing[0] = undefined
  const kindOf = (name: PieceKind): 'note' | 'comment' | 'box' | null => {
    if (name === 'note_start' || name === 'note_end') return 'note'
    if (name === 'comment_start' || name === 'comment_end') return 'comment'
    if (name === 'box_start' || name === 'box_end') return 'box'
    return null
  }
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]
    if (tok !== undefined) {
      const kind = kindOf(tok.kind)
      const id = pieces[tok.pieceIndex]?.mark?.id
      if (kind !== null && tok.kind.endsWith('_start')) {
        stack.push({ kind, id: id ?? '' })
      } else if (kind !== null && tok.kind.endsWith('_end')) {
        for (let at = stack.length - 1; at >= 0; at -= 1) {
          const open = stack[at]
          if (open !== undefined && open.kind === kind && (open.id === (id ?? '') || open.id === '')) {
            stack.splice(at, 1)
            break
          }
        }
      }
    }
    enclosing[i + 1] = stack[stack.length - 1]
  }

  const paraTexts: string[] = []
  let para = 0
  let offset = 0
  let cur = ''
  let anyInPara = false
  for (const tok of tokens) {
    tok.para = para
    tok.paraStart = offset
    cur += tok.text
    offset += tok.text.length
    anyInPara = true
    if (tok.kind === 'paragraph_end') {
      paraTexts[para] = cur
      para += 1
      offset = 0
      cur = ''
      anyInPara = false
    }
  }
  if (anyInPara) paraTexts[para] = cur

  return {
    key: part.key,
    pieces,
    fields,
    tokens,
    keyed,
    keyedKeys,
    keyedFull,
    prefixParas,
    enclosing,
    paraTexts,
    spanCache: new Array(paraTexts.length),
    matched: new Uint8Array(tokens.length),
    pieceStart,
    pieceEnd,
  }
}

export const emptySide = (key: PartKey): Side => buildSide({
  key,
  path: '',
  pieces: [],
  fields: [],
  alternateCopies: [],
  count: { total: 0, read: 0, layout: 0, instructions: 0, alternateCopies: 0, raw: 0 },
})

/** The pieces of a token range, cutting a text piece where the range starts or ends. */
export const piecesOfRange = (side: Side, start: number, end: number): Piece[] => {
  const out: Piece[] = []
  if (start >= end) return out
  let at = start
  while (at < end) {
    const first = side.tokens[at]
    if (first === undefined) { at += 1; continue }
    const pieceIndex = first.pieceIndex
    let last = at
    while (last + 1 < end) {
      const next = side.tokens[last + 1]
      if (next === undefined || next.pieceIndex !== pieceIndex) break
      last += 1
    }
    const piece = side.pieces[pieceIndex]
    if (piece !== undefined) {
      if (piece.kind === 'text') {
        const from = first.start
        const to = side.tokens[last]?.end ?? piece.text.length
        const cut: Piece = { kind: piece.kind, text: piece.text.slice(from, to) }
        if (piece.mark !== undefined) cut.mark = piece.mark
        if (from > 0) cut.joined = true
        out.push(cut)
      } else {
        const copy: Piece = { kind: piece.kind, text: piece.text }
        if (piece.mark !== undefined) copy.mark = piece.mark
        out.push(copy)
      }
    }
    at = last + 1
  }
  return out
}
