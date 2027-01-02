// Both readings rebuilt from the result alone: the proof that nothing was left out.
// See types.ts for the contract.
import type { Piece, RebuildPieces } from './types'

const appendPieces = (target: Piece[], pieces: readonly Piece[]): void => {
  for (const piece of pieces) {
    if (piece.joined === true) {
      const prev = target[target.length - 1]
      if (prev === undefined) {
        const copy: Piece = { kind: piece.kind, text: piece.text }
        if (piece.mark !== undefined) copy.mark = piece.mark
        target.push(copy)
      } else {
        const joined: Piece = { kind: prev.kind, text: prev.text + piece.text }
        if (prev.mark !== undefined) joined.mark = prev.mark
        target[target.length - 1] = joined
      }
    } else {
      const copy: Piece = { kind: piece.kind, text: piece.text }
      if (piece.mark !== undefined) copy.mark = piece.mark
      target.push(copy)
    }
  }
}

export const rebuildPieces: RebuildPieces = (result) => {
  const draft: { key: typeof result.parts[number]['key']; pieces: Piece[] }[] = []
  const file: { key: typeof result.parts[number]['key']; pieces: Piece[] }[] = []
  for (const part of result.parts) {
    const draftPieces: Piece[] = []
    const filePieces: Piece[] = []
    for (const stretch of part.stretches) {
      if (stretch.same) {
        appendPieces(draftPieces, stretch.draft)
        appendPieces(filePieces, stretch.file)
      } else {
        const item = result.items[stretch.item]
        if (item === undefined) continue
        appendPieces(draftPieces, item.draft)
        appendPieces(filePieces, item.file)
      }
    }
    draft.push({ key: part.key, pieces: draftPieces })
    file.push({ key: part.key, pieces: filePieces })
  }
  return { draft, file }
}
