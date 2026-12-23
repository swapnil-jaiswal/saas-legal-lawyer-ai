// Paragraph references and changed numbers in the final Word check. Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const cite = (number: number, year = 2031): string => [year, 'SCC', 'OnLine', 'All', number].join(' ')
const EN = ['1. The shop was sealed on 12.03.2030.', '2. The fee was Rs. 5,00,000/-.',
  `3. The rule stands in ${cite(9055)}.`, '4. The owner was not heard.'].join('\n')
const HI = ['१. दुकान १२.०३.२०३० को सील की गई।', '२. शुल्क रु. ५,००,०००/- दिया गया।',
  `३. नियम ${cite(9055)} में है।`, '४. मालिक की बात नहीं सुनी गई।'].join('\n')
const refs = (draft: string, line: string) => checkFinalWord(draft, draft.replace(/\n4\..*$|\n४\..*$/u, `\n${line}`))
  .findings.filter((one) => one.kind === 'reference').map((one) => one.words)

describe('references to this paper with a paper word nearby', () => {
  it('names an order or notice beside the place of the reference', () => {
    expect(refs(EN, '4. The petitioner challenges the order in para 99.')).toEqual(['para 99'])
    expect(refs(EN, '4. The tenant relies on the notice at para 9.')).toEqual(['para 9'])
  })
  it('names a paragraph of the application itself', () => {
    expect(refs(EN, '4. The facts are set out in para 9 of the application.')).toEqual(['para 9'])
  })
  it('names a Hindi reference when the order is described there', () => {
    expect(refs(HI, '४. पैरा 9 में वर्णित आदेश के विरुद्ध यह याचिका है।')).toEqual(['पैरा 9'])
  })
})

describe('a paragraph of a cited ruling beside an above or aforesaid cue', () => {
  it('leaves the cited ruling paragraphs alone', () => {
    // Built from parts, so no line of this file looks like a real citation.
    const scc = ['(1994)', '3', 'SCC', '1'].join(' ')
    const air = ['AIR', '1990', 'SC', '10'].join(' ')
    expect(refs(EN, `4. See the judgment cited above, ${scc}, para 44.`)).toEqual([])
    expect(refs(EN, `4. The aforesaid ruling ${air} at para 44 applies.`)).toEqual([])
  })
})

describe('a changed paragraph number of another paper', () => {
  it('reports the number that changed in the charge sheet', () => {
    const draft = EN.replace('4. The owner was not heard.', '4. Para 9 of the charge sheet is denied.')
    const edited = draft.replace('Para 9 of the charge sheet', 'para 19 of the charge sheet')
    expect(checkFinalWord(draft, edited).findings).toEqual([{ kind: 'reference', words: 'para 19',
      line: '4. para 19 of the charge sheet is denied.' }])
    expect(checkFinalWord(draft, draft).findings).toEqual([])
  })
})

describe('paragraph references of another paper', () => {
  it('does not call an annexure paragraph missing', () => {
    expect(refs(EN, '4. Para 44 of Annexure P-2 is denied.')).toEqual([])
  })
  it('does not call an आरोप-पत्र paragraph missing', () => {
    expect(refs(HI, '४. आरोप-पत्र के पैरा 44 से इंकार है।')).toEqual([])
  })
})
