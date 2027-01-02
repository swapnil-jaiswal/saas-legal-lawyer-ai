// The reader's own proof: the paper the test kit writes, the same saved by the simulated Word, and the three
// real Word files, all read whole: every count adds up, no could-not entries, and the app's own file and the file
// Word saved unchanged hold the same text under the same part keys.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { readWordParts } from './reader'
import { doc, fullPaper, para, wordSave, writeDoc } from './testKit'
import { expectCounted } from './proofKit'
import type { PackageParts, Piece, WordRead } from './types'

const fixture = (name: string): Map<string, Uint8Array> => {
  const root = new URL(`../fixtures/wordParts/${name}/`, import.meta.url)
  const order = JSON.parse(readFileSync(new URL('parts.json', root), 'utf8')) as string[]
  return new Map(order.map((path) => [path, new Uint8Array(readFileSync(new URL(path, root)))]))
}

const sources = (): readonly (readonly [string, PackageParts])[] => [
  ['writeDoc(fullPaper())', writeDoc(fullPaper())],
  ['wordSave(writeDoc(fullPaper()))', wordSave(writeDoc(fullPaper()))],
  ['arzi-original', fixture('arzi-original')],
  ['word-saved-unchanged', fixture('word-saved-unchanged')],
  ['word-saved-edited', fixture('word-saved-edited')],
]

const readOk = (parts: PackageParts): WordRead & { ok: true } => {
  const read = readWordParts(parts)
  if (!read.ok) throw new Error(`not read: ${read.reason}`)
  return read
}

const joinedText = (pieces: readonly Piece[]): string =>
  pieces.filter((piece) => piece.kind === 'text').map((piece) => piece.text).join('')

describe('the reader over every paper', () => {
  for (const [name, parts] of sources()) {
    it(`reads ${name} whole and counts every part two ways`, () => {
      const read = readOk(parts)
      expect(read.couldNot).toEqual([])
      expectCounted(read)
      for (const part of read.parts) expect(part.count.raw, `${part.key} raw`).toBe(part.count.total)
    })
  }

  it('the real file saved by Word unchanged holds the same text as the app\'s own file, under the same keys', () => {
    const original = readOk(fixture('arzi-original'))
    const saved = readOk(fixture('word-saved-unchanged'))
    const perKey = (read: WordRead & { ok: true }): [string, string][] =>
      read.parts.map((part) => [part.key, joinedText(part.pieces)] as [string, string]).filter(([, text]) => text !== '')
    expect(perKey(saved)).toEqual(perKey(original))
  })
})

describe('pieces of the test kit\'s paper', () => {
  it('reads the text box twice, counts the layout and names the old font once', () => {
    const read = readOk(writeDoc(fullPaper()))
    const body = read.parts[0]!
    expect(body.key).toBe('body')
    expect(body.alternateCopies).toHaveLength(1)
    expect(body.count.alternateCopies).toBe('Receipt No. 4471 of 5 April 2030'.length)
    expect(body.count.layout).toBe(8)
    expect(joinedText(body.pieces).split('Receipt No. 4471 of 5 April 2030').length - 1).toBe(1)
    expect(read.oldFonts).toEqual(['Kruti Dev 010'])
    expect(body.pieces.find((piece) => piece.mark?.oldFont !== undefined)?.text).toBe('ihfMr ds vkns\'k dh izfr')
    expect(body.pieces.filter((piece) => piece.kind === 'paragraph_end' && piece.mark?.numbered).length).toBe(2)
  })

  it('gives a simple field and a field of three marks the same pieces and the same field info', () => {
    const simple = readOk(writeDoc(doc(para('Page ', { field: ' PAGE ', value: '1', simple: true })))).parts[0]!
    const marks = readOk(writeDoc(doc(para('Page ', { field: ' PAGE ', value: '1' })))).parts[0]!
    expect(simple.pieces).toEqual(marks.pieces)
    expect(simple.fields).toEqual(marks.fields)
    expect(simple.fields).toEqual([{ instruction: ' PAGE ', code: 'PAGE', calculated: true }])
    expect(marks.count.instructions).toBe(' PAGE '.length)
    expect(simple.count.instructions).toBe(0)
  })

  it('marks hidden text and tracked insertions on their pieces', () => {
    const read = readOk(writeDoc(doc(para('Date:', { t: ' Tamsipur', hidden: true }, { t: ' added', ins: true }))))
    const pieces = read.parts[0]!.pieces
    expect(pieces.find((piece) => piece.text === ' Tamsipur')?.mark?.hidden).toBe(true)
    expect(pieces.find((piece) => piece.text === ' added')?.mark?.tracked).toBe('inserted')
  })

  it('reads a style\'s numbering through w:basedOn', () => {
    const read = readOk(writeDoc(doc(
      { runs: ['A styled line.'], styleNumbered: true },
      { runs: ['A direct line.'], numbered: true },
    )))
    const ends = read.parts[0]!.pieces.filter((piece) => piece.kind === 'paragraph_end')
    expect(ends.map((piece) => piece.mark?.numbered ?? false)).toEqual([true, true])
  })

  it('reports a text box whose fallback holds other words', () => {
    const parts = writeDoc(doc(para('Annexure', { box: [para('Receipt No. 4471')], fallback: [para('Receipt No. 9999')] })))
    const read = readOk(parts)
    expect(read.couldNot).toEqual([{ reason: 'alternate_differs', where: 'word/document.xml' }])
  })
})
