// The check before download reads the number of a Hindi mark, such as "अनुलग्नक 2", where the list's marks are plain
// numbers. Renumbering and numbering read nothing new. Invented data.
import { describe, expect, it } from 'vitest'
import { annexureReferences, checkAnnexures } from './annexures'
import type { MatterBodyV1 } from './matter'
import type { CourtTemplateV1 } from './courtFormat'
import { COURT_TEMPLATE_DATA } from './templateData'

const body = (text: string, labels: string[] = ['Annexure 1']): MatterBodyV1 => ({ kind: 'matter', version: 1,
  entryMode: 'full_form', impugnedOrder: null, bareFacts: text, reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [], facts: [], chronology: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  annexures: labels.map((label, i) => ({ id: `a${i}`, label, description: 'Paper', date: null, attached: true, scanned: false })),
} as unknown as MatterBodyV1)
const template = (labelPattern: string): CourtTemplateV1 =>
  ({ annexures: { labelPattern, style: 'arabic' } } as unknown as CourtTemplateV1)
const missing = (text: string, pattern = 'Annexure {n}', labels?: string[]): string[] =>
  checkAnnexures(body(text, labels), template(pattern), (n) => String(n)).items
    .filter((item) => item.status === 'referenced_not_listed').map((item) => item.label)

describe('a Hindi mark that names a missing annexure', () => {
  it.each(['अनुलग्नक 2 देखें।', 'प्रति अनुलग्नक संख्या 2 में है।', 'संलग्नक २', 'आदेश (अनुलग्नक-2) पारित हुआ।', 'अनुलग्नक सं. 2 के रूप में',
    'अनुलग्नक क्रमांक २ पर', 'अनुलग्नक 2, जो आदेश की प्रति है।', 'अनुलग्नक 2 से स्पष्ट है', 'अनुलग्नक 1 तथा अनुलग्नक 2 देखें।',
    'संलग्नक संख्या: 2 का अवलोकन करें', 'अनुलग्नक 2 (पृष्ठ 5) देखें', 'अनुलग्नक 2.'])('is reported: %s', (text) => {
    expect(missing(text)).toEqual(['Annexure 2'])
  })

  it('is reported under a template that writes "No.", and only once beside the English mark', () => {
    expect(missing('अनुलग्नक 2 देखें', 'Annexure No. {n}', ['Annexure No. 1'])).toEqual(['Annexure No. 2'])
    expect(missing('Annexure 2 is filed. अनुलग्नक 2 देखें')).toEqual(['Annexure 2'])
  })

  it.each([
    // The list has the number, whatever wording it was stored with.
    'अनुलग्नक 1 देखें', 'संलग्नक १ है',
    // Lists and ranges.
    'अनुलग्नक 2 से 3', 'अनुलग्नक 2 और 3', 'अनुलग्नक 2, 3 तथा 4', 'अनुलग्नक 2 व 3', 'अनुलग्नक 2-3', 'अनुलग्नक 2 – 4', 'अनुलग्नक 2 & 3',
    'अनुलग्नक 2 से लेकर 4', 'अनुलग्नकों 2 और 3',
    // Letter patterns and sub-marks.
    'अनुलग्नक पी-2', 'अनुलग्नक 2-क', 'अनुलग्नक 2क', 'अनुलग्नक 2 क', 'अनुलग्नक 2/1', 'अनुलग्नक 2.1', 'अनुलग्नक 2(क)', 'अनुलग्नक पी 2',
    // A page, a paragraph, a count or a date after the word.
    'अनुलग्नक पृष्ठ 2', 'अनुलग्नक के पैरा 2 में', 'यह अनुलग्नक 5 पृष्ठों का है', 'अनुलग्नक 2 पन्ने', 'अनुलग्नक 12 मई 2020 का है',
    'अनुलग्नक 12.03.2020', 'कुल अनुलग्नक 5 है', 'अनुलग्नक 5 हैं', 'संलग्नक: 3', 'संलग्नक 3 प्रतियों में', 'संलग्नक\n1. आदेश की प्रति',
    'याचिका के साथ अनुलग्नक 5 संलग्न हैं', 'इस याचिका में अनुलग्नक 3 है', 'आदेश के साथ संलग्नक 3 है', 'अनुलग्नक 3 संलग्न हैं',
    // An annexure of another paper.
    'प्रति शपथपत्र का अनुलग्नक 2 देखें', 'रिट याचिका के अनुलग्नक 7 पर', 'नियमावली के अनुलग्नक 3 के अनुसार',
    'संलग्नक 2. आदेश की प्रति', 'अनुलग्नक 2020 का', 'अनुलग्नक 0 है', 'अनुलग्नक 2 से अधिक', 'अनुलग्नक\n2 पृष्ठ',
  ])('gives no report: %j', (text) => {
    expect(missing(text)).toEqual([])
  })

  it.each(['Annexure P-{n}', 'P-{n}', 'Exhibit {n}'])('reads nothing where the marks are not plain annexure numbers: %s', (pattern) => {
    expect(missing('अनुलग्नक 2 देखें', pattern, [])).toEqual([])
  })

  it('counts a stored row that carries the number under another pattern', () => {
    expect(missing('अनुलग्नक 2 देखें', 'Annexure {n}', ['Annexure P-2'])).toEqual([])
  })

  it('leaves the places the numbering reads as they were', () => {
    const labelOf = (n: number): string => `Annexure ${n}`
    expect(annexureReferences(body('अनुलग्नक 2 देखें'), labelOf).map((r) => r.label)).toEqual([''])
  })

  it('points at the sentence, and counts it for the row that carries the number', () => {
    const report = checkAnnexures(body('अनुलग्नक 1 देखें और अनुलग्नक 2 देखें'), template('Annexure {n}'), (n) => String(n))
    expect(report.items.map((item) => [item.status, item.referencedIn.length])).toEqual(
      [['attached', 1], ['referenced_not_listed', 1]])
    expect(checkAnnexures(body('संलग्नक संख्या 1 देखें। कुल संलग्नक 2 हैं।', ['Annexure 1', 'Annexure 2']),
      template('Annexure {n}'), (n) => String(n)).items.map((item) => item.status)).toEqual(['attached', 'listed_not_referenced'])
  })

  it('credits the row that ends in the number, never "1A"', () => {
    const report = checkAnnexures(body('संलग्नक 1 देखें।', ['Annexure 1A', 'Annexure 1']), template('Annexure {n}'), (n) => String(n))
    expect(report.items.map((item) => item.status)).toEqual(['listed_not_referenced', 'attached'])
  })

  it.each(['अनुलग्नक 5 असत्य है।', 'अनुलग्नक क्रमांक 5 असत्य है।', 'संलग्नक 5 असत्य है।'])(
    'reads a Hindi mention that denies the annexure: %s', (text) => {
      const real = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
      const m = { ...body(text, []), docTypeId: 'counter_affidavit' } as unknown as MatterBodyV1
      const report = checkAnnexures(m, real, (n) => String(n))
      expect(report.items.map((item) => [item.label, item.status])).toEqual([['Annexure No. 5', 'referenced_not_listed']])
    })

  it.each(['अनुलग्नक 5 नहीं है।', 'अनुलग्नक 5 नहीं लगाया गया।', 'अनुलग्नक 5 मौजूद नहीं है।'])(
    'reads a Hindi mention denied with नहीं: %s', (text) => {
      const real = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
      const m = { ...body(text, []), docTypeId: 'counter_affidavit' } as unknown as MatterBodyV1
      const report = checkAnnexures(m, real, (n) => String(n))
      expect(report.items.map((item) => [item.label, item.status])).toEqual([['Annexure No. 5', 'referenced_not_listed']])
    })

  it('does not read a numbered list after नहीं as a mark', () => {
    expect(missing('अनुलग्नक 5 नहीं, 6 देखें।')).toEqual([])
  })

  it('reads a long run of spaces quickly', () => {
    const started = performance.now()
    expect(missing(`अनुलग्नक संख्या${' '.repeat(50_000)}क`)).toEqual([])
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
