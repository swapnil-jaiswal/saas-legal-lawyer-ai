// Roman page numbers behind the dot leaders of an index are no blanks. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

describe('an index with roman page numbers', () => {
  it('reports no blank for the dot leader before a roman page number', () => {
    const text = ['Annexure P-1 ........ iv', 'Annexure P-2 ........ vii', 'Annexure P-3 ........ 12'].join('\n')
    expect(checkFinalWordFull(text, text).findings.filter((one) => one.kind === 'blank')).toEqual([])
  })

  it('reports a dot leader before a word of roman letters as a blank', () => {
    for (const word of ['civil', 'mild', 'dim']) {
      const line = `Annexure P-1 ........ ${word}`
      expect(checkFinalWordFull(line, line).findings.filter((one) => one.kind === 'blank').map((one) => one.words)).toEqual(['........'])
    }
  })
})