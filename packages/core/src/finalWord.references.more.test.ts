// Paragraph references and changed numbers in the final Word check. Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const cite = (number: number, year = 2031): string => [year, 'SCC', 'OnLine', 'All', number].join(' ')
const EN = ['1. The shop was sealed on 12.03.2030.', '2. The fee was Rs. 5,00,000/-.',
  `3. The rule stands in ${cite(9055)}.`, '4. The owner was not heard.'].join('\n')
const HI = ['१. दुकान १२.०३.२०३० को सील की गई।', '२. शुल्क रु. ५,००,०००/- दिया गया।',
  `३. नियम ${cite(9055)} में है।`, '४. मालिक की बात नहीं सुनी गई।'].join('\n')
const refs = (draft: string, line: string) => checkFinalWordFull(draft, draft.replace(/\n4\..*$|\n४\..*$/u, `\n${line}`))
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
    expect(checkFinalWordFull(draft, edited).findings).toEqual([{ kind: 'reference', words: 'para 19',
      line: '4. para 19 of the charge sheet is denied.' }])
    expect(checkFinalWordFull(draft, draft).findings).toEqual([])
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

describe('a short sentence about an order or notice of this paper', () => {
  it('reports the paragraph of this paper', () => {
    expect(refs(EN, '4. Order in para 99 is challenged.')).toEqual(['para 99'])
    expect(refs(EN, '4. Notice at para 9 is denied.')).toEqual(['para 9'])
    expect(refs(EN, '4. The order in para 99 is challenged.')).toEqual(['para 99'])
    expect(refs(EN, '4. See the order in para 99.')).toEqual(['para 99'])
    expect(refs(EN, '4. The notice at para 9 is denied.')).toEqual(['para 9'])
  })
})

describe('a ruling cited above without a citation on the same line', () => {
  it('leaves its paragraph alone', () => {
    expect(refs(EN, '4. The judgment cited above at para 44 applies.')).toEqual([])
    expect(refs(EN, '4. See the ruling cited above, para 44.')).toEqual([])
    expect(refs(EN, '4. The order referred to above, para 44 applies.')).toEqual([])
    expect(refs(EN, '4. The order mentioned above in para 44 is challenged.')).toEqual([])
    expect(refs(HI, '४. ऊपर उल्लिखित निर्णय में वर्णित पैरा 44 लागू है।')).toEqual([])
  })
})

describe('an annexure named beside a paragraph', () => {
  it('does not call its paragraph missing', () => {
    expect(refs(EN, '4. In Annexure P-2, para 44 is denied.')).toEqual([])
    expect(refs(EN, '4. Annexure P-2 para 44 is denied.')).toEqual([])
    expect(refs(EN, '4. In Annexure P-2 at para 44 the lease is denied.')).toEqual([])
  })
})

describe('the same paragraph of another paper cited again', () => {
  it('reports nothing when the number did not change', () => {
    const draft = EN.replace('4. The owner was not heard.', '4. Para 9 of the charge sheet is denied.')
    const edited = `${draft}\n5. As stated in para 9 of the charge sheet, he was there.`
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
})

describe('a paragraph named as a petition inside another kind of draft', () => {
  const head = (title: string) => [title, '1. The shop was sealed on 12.03.2030.',
    '2. The fee was Rs. 5,00,000/-.', `3. The rule stands in ${cite(9055)}.`, '4. The owner was not heard.']
  const lineIn = (title: string, line: string) => {
    const draft = head(title).join('\n')
    const edited = head(title).map((one) => (one === '4. The owner was not heard.' ? line : one)).join('\n')
    return checkFinalWordFull(draft, edited).findings.filter((one) => one.kind === 'reference').map((one) => one.words)
  }
  it('leaves the writ petition paragraph alone inside a counter affidavit', () => {
    expect(lineIn('COUNTER AFFIDAVIT', '4. In the writ petition, para 44 is denied.')).toEqual([])
    expect(lineIn('Para-wise reply to the writ petition', '4. In the writ petition, para 44 is denied.')).toEqual([])
  })
  it('reads the petition paragraph as this paper inside a petition', () => {
    expect(lineIn('WRIT PETITION', '4. In the writ petition, para 44 is denied.')).toEqual(['para 44'])
  })
})
