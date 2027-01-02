// The two proofs of the full final Word check, run by every test on every file: every character of every part
// counted two ways, and both readings rebuilt exactly from the result alone. Used by tests only.
import { expect } from 'vitest'
import { readWordParts } from './reader'
import { compareWord } from './compare'
import { rebuildPieces } from './proof'
import type { PackageParts, Piece, WordCompare, WordRead } from './types'

type Read = WordRead & { ok: true }

export const readOk = (parts: PackageParts): Read => {
  const read = readWordParts(parts)
  if (!read.ok) throw new Error(`not read: ${read.reason}`)
  return read
}

/** Both proofs, on one reading: every part's characters add up, and the raw counter agrees. */
export const expectCounted = (read: Read): void => {
  for (const part of read.parts) {
    const c = part.count
    expect(c.read + c.instructions + c.alternateCopies + c.layout, `${part.path} parts of the count`).toBe(c.total)
    expect(c.raw, `${part.path} raw counter`).toBe(c.total)
    const textChars = part.pieces.filter((piece) => piece.kind === 'text').reduce((sum, piece) => sum + piece.text.length, 0)
    expect(textChars, `${part.path} text pieces`).toBe(c.read)
  }
}

/** The proof on a result: both readings rebuilt exactly from the result alone. */
export const expectRebuilt = (result: WordCompare, draft: Read, file: Read): void => {
  const rebuilt = rebuildPieces(result)
  const keep = (read: Read) => read.parts.filter((part) => part.pieces.length > 0).map((part) => ({ key: part.key, pieces: part.pieces }))
  expect(rebuilt.draft.filter((part) => part.pieces.length > 0)).toEqual(keep(draft))
  expect(rebuilt.file.filter((part) => part.pieces.length > 0)).toEqual(keep(file))
}

/** Compares two packages with both proofs run on the way. */
export const check = (draftParts: PackageParts, fileParts: PackageParts): WordCompare => {
  const draft = readOk(draftParts)
  const file = readOk(fileParts)
  expectCounted(draft)
  expectCounted(file)
  const result = compareWord(draft, file)
  expectRebuilt(result, draft, file)
  return result
}

export const words = (pieces: readonly Piece[]): string => pieces.map((piece) => piece.text).join('')
