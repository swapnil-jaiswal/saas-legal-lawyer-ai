// Only a real page number goes uncompared. A word made of roman letters, a short word or a sentence that stands in a
// page-number field is text a reader sees, so it is a difference.
import { describe, expect, it } from 'vitest'
import { compareWord } from './compare'
import { readWordParts } from './reader'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const encoder = new TextEncoder()
const run = (text: string): string => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`
const file = (shown: string): Map<string, Uint8Array> => new Map([['word/document.xml', encoder.encode(
  `<w:document xmlns:w="${W}"><w:body><w:p>${run('Page ')}<w:r><w:fldChar w:fldCharType="begin"/></w:r>`
  + `<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`
  + `${run(shown)}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:body></w:document>`)]])
const stateOf = (draft: string, edited: string): string => {
  const a = readWordParts(file(draft))
  const b = readWordParts(file(edited))
  if (!a.ok || !b.ok) throw new Error('not read')
  return compareWord(a, b).state
}

describe('what counts as a page number', () => {
  for (const shown of ['7', '112', '२', 'IV', 'xlviii', 'MMXXVI', '- 3 -', 'B', 'c', 'AA', 'bb', '']) {
    it(`"${shown}" is one: not compared`, () => { expect(stateOf('1', shown)).toBe('none') })
  }
  for (const shown of ['CIVIL', 'LID', 'MILD', 'no', 'or', 'To', 'Aa', 'IIII', 'VX', 'Iv', '1 of 2', '1a', '12 years', 'nil',
    '- no -', '1.', '१ वर्ष', 'नहीं']) {
    it(`"${shown}" is not: a difference`, () => { expect(stateOf('1', shown)).toBe('differences') })
  }
})
