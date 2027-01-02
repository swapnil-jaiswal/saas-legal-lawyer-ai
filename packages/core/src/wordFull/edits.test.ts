// Three hundred seeded edits in every part of a paper, the 60 fault papers and 112 clean papers of the earlier diff,
// and the pairs of the earlier lite check: zero missed, both proofs on every file.
import { describe, expect, it } from 'vitest'
import { check, words } from './proofKit'
import { doc, fullPaper, generateEdits, para, wordSave, writeDoc } from './testKit'
import { CLEAN_CASES, FAULT_CASES } from './oldCases'
import type { WordCompare } from './types'

// What the list shows of each item on one side: its words, and the instruction of a changed field.
const shown = (result: WordCompare, side: 'draft' | 'file'): string =>
  result.items.map((item) => words(side === 'draft' ? item.draft : item.file) + (item.fields?.[side]?.instruction ?? '')).join('\n')

const asDoc = (textBlock: string) => doc(...textBlock.split('\n').map((line) => para(...(line ? [line] : []))))

describe('300 generated edits in every part, zero missed', () => {
  const original = writeDoc(fullPaper())
  const edits = generateEdits(300)

  it('covers every place of the paper', () => {
    expect(new Set(edits.map((edit) => edit.place)).size).toBe(20)
  })

  it.each(edits.map((edit) => [edit.id, edit] as const))('%s is shown', (_id, edit) => {
    const result = check(original, writeDoc(edit.spec))
    expect(result.state).not.toBe('none')
    expect(shown(result, edit.expect.side)).toContain(edit.expect.words)
    if (edit.expect.kind) expect(result.items.map((item) => item.kind)).toContain(edit.expect.kind)
  })

  it.each(edits.filter((_, at) => at % 10 === 0).map((edit) => [edit.id, edit] as const))('%s is shown through Word\'s saving too', (_id, edit) => {
    const result = check(original, wordSave(writeDoc(edit.spec), 11))
    expect(shown(result, edit.expect.side)).toContain(edit.expect.words)
  })
})

describe('the 60 fault papers of the earlier diff', () => {
  it('there are 60', () => expect(FAULT_CASES).toHaveLength(60))

  it.each(FAULT_CASES.map((fault) => [fault.id, fault] as const))('%s: every changed line is shown on its side', (_id, fault) => {
    const result = check(writeDoc(asDoc(fault.produced)), writeDoc(asDoc(fault.word)))
    expect(result.items.length).toBeGreaterThan(0)
    // Every line of the file that the draft does not have, and every line of the draft that the file does not have,
    // holds a difference of its own side. The fault's own line is one of them (a removed "not" is a draft line).
    const before = new Set(fault.produced.split('\n'))
    const after = new Set(fault.word.split('\n'))
    const added = fault.word.split('\n').filter((line) => line && !before.has(line))
    const gone = fault.produced.split('\n').filter((line) => line && !after.has(line))
    const fileSide = result.items.map((item) => words(item.file).trim()).filter((piece) => piece !== '')
    const draftSide = result.items.map((item) => words(item.draft).trim()).filter((piece) => piece !== '')
    // A pure removal leaves nothing on the file side: its file line is then the draft line with the removed words
    // taken out (and the same the other way round for a pure addition).
    const rawDraft = result.items.map((item) => words(item.draft)).filter((piece) => piece.trim() !== '')
    const rawFile = result.items.map((item) => words(item.file)).filter((piece) => piece.trim() !== '')
    const removedFrom = (line: string, others: string[], pieces: string[]): boolean =>
      others.some((other) => pieces.some((piece) => other.includes(piece) && other.replace(piece, '') === line))
    for (const line of added) {
      expect(fileSide.some((piece) => line.includes(piece)) || removedFrom(line, gone, rawDraft), line).toBe(true)
    }
    for (const line of gone) {
      expect(draftSide.some((piece) => line.includes(piece)) || removedFrom(line, added, rawFile), line).toBe(true)
    }
    expect([...added, ...gone]).toContain(fault.expectedLine)
  })
})

describe('the 112 clean papers of the earlier diff, ten Word-style edits each', () => {
  it('there are 1120', () => expect(CLEAN_CASES).toHaveLength(1120))

  it.each(CLEAN_CASES.map((clean) => [clean.id, clean] as const))('%s: no differences only when the texts are the same', (_id, clean) => {
    const result = check(writeDoc(asDoc(clean.produced)), writeDoc(asDoc(clean.word)))
    const same = clean.produced.normalize('NFC') === clean.word.normalize('NFC')
    expect(result.state === 'none').toBe(same)
  })
})
