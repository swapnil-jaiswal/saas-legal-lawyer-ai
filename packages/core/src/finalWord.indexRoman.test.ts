// Roman page numbers behind the dot leaders of an index are no blanks. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

describe('an index with roman page numbers', () => {
  it('reports no blank for the dot leader before a roman page number', () => {
    const text = ['Annexure P-1 ........ iv', 'Annexure P-2 ........ vii', 'Annexure P-3 ........ 12'].join('\n')
    expect(checkFinalWord(text, text).findings.filter((one) => one.kind === 'blank')).toEqual([])
  })
})
