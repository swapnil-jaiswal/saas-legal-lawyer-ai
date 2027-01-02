// Second look at the full final Word check: tests for wrong answers of the latest repairs.
// Every name, place, date, amount and sentence is invented.
import { describe, expect, it } from 'vitest'
import { doc, esc, para, writeDoc } from './testKit'
import { check, words } from './proofKit'
import type { WordItem } from './types'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const textOf = (parts: Map<string, Uint8Array>, path: string): string => {
  const bytes = parts.get(path)
  if (bytes === undefined) throw new Error(`missing ${path}`)
  return decoder.decode(bytes)
}

const withXml = (parts: Map<string, Uint8Array>, path: string, xml: string): Map<string, Uint8Array> =>
  new Map([...parts, [path, encoder.encode(xml)]])

// A package whose body paragraph holds the given markup in place of one plain run.
const bodyWith = (markup: string): Map<string, Uint8Array> => {
  const parts = writeDoc(doc(para('X')))
  const xml = textOf(parts, 'word/document.xml').replace('<w:r><w:t>X</w:t></w:r>', markup)
  if (xml === textOf(parts, 'word/document.xml')) throw new Error('markup was not placed')
  return withXml(parts, 'word/document.xml', xml)
}

const runXml = (text: string): string => `<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
const fldChar = (type: 'begin' | 'separate' | 'end'): string =>
  `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`
const instr = (text: string): string =>
  `<w:r><w:instrText xml:space="preserve">${esc(text)}</w:instrText></w:r>`

const fileWords = (item: WordItem): string => words(item.file)

describe('a field whose end never comes', () => {
  it('words after an unclosed PAGE field are compared, so a change there is not a silent none', () => {
    const open = (word: string): string =>
      fldChar('begin') + instr(' PAGE ') + fldChar('separate') + runXml('1') +
      runXml(` The order of ${word} stands.`)
    const draft = bodyWith(open('Kestrov'))
    const file = bodyWith(open('Quillon'))
    const result = check(draft, file)
    expect(result.state).toBe('differences')
    expect(result.items.some((item) => fileWords(item).includes('Quillon'))).toBe(true)
  })
})
