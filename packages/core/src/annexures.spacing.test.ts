// S3-FIX, fault 2: a label whose pattern carries a separator of its own. "Annexure - II" in the template against
// "Annexure-II" in the text used to be read as an annexure word with no number, so the copy looked unreferenced and the
// order rule had nothing to compare. Every spacing around that separator is read now, in both directions, in English
// and in Hindi, and no other label moves: the tables below pin what every pattern read before as well as what it reads
// now. A label is always handed back exactly as the template prints it, never as the sentence happened to write it.
//
// One template per case, the labels built by annexureLabelMaker exactly as the file prints them, and one sentence of
// the advocate's own in the facts. Every name and document below is invented.
import { describe, expect, it } from 'vitest'
import { annexureLabelMaker, annexureReferences } from './annexures'
import { formatNumber } from './numbering'
import type { Annexure, Fact, MatterBodyV1 } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const labelMaker = (pattern: string, style: string) => annexureLabelMaker(pattern, formatNumber, style)
/** The label the template prints for the number. */
const labelOf = (pattern: string, style: string, n: number): string => labelMaker(pattern, style)(n)
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })
const fact = (id: string, text: string): Fact =>
  ({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW })
const matter = (annexures: Annexure[], texts: readonly string[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: texts.map((text, at) => fact(`f${String(at + 1)}`, text)),
  chronology: [], annexures, interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
})
/** Every label one draft's texts name, in the order they are read, as the template prints them. */
const read = (pattern: string, style: string, texts: readonly string[]): string[] => {
  const maker = labelMaker(pattern, style)
  const rows = [annex('a1', maker(1)), annex('a2', maker(2)), annex('a3', maker(11))]
  return annexureReferences(matter(rows, texts), maker).map((reference) => reference.label)
}

// The two spellings of one label, in the whole round: the pattern may carry the separator as a word of its own or
// inside a word, and the sentence may write it either way. `spaced` and `closed` are the sentence's spellings.
const ROUNDS: readonly { pattern: string; style: string; spaced: string; closed: string }[] = [
  { pattern: 'Annexure - {n}', style: 'lower_roman', spaced: 'Annexure - ii', closed: 'Annexure-II' },
  { pattern: 'Annexure-{n}', style: 'lower_roman', spaced: 'Annexure - ii', closed: 'Annexure-II' },
  { pattern: 'Annexure - {n}', style: 'arabic', spaced: 'Annexure - 2', closed: 'Annexure-2' },
  { pattern: 'Annexure No. - {n}', style: 'arabic', spaced: 'Annexure No. - 2', closed: 'Annexure No.-2' },
  { pattern: 'अनुलग्नक - {n}', style: 'arabic', spaced: 'अनुलग्नक - 2', closed: 'अनुलग्नक-2' },
  { pattern: 'अनुलग्नक-{n}', style: 'arabic', spaced: 'अनुलग्नक - 2', closed: 'अनुलग्नक-2' },
]

describe('a label printed with a separator of its own', () => {
  it.each(ROUNDS)('reads "$spaced" and "$closed" alike for the pattern $pattern ($style)',
    ({ pattern, style, spaced, closed }) => {
      // Both spellings name the same label: the one the template prints, never one of its own making.
      const label = labelOf(pattern, style, 2)
      expect(read(pattern, style, [`A copy is ${spaced}.`])).toEqual([label])
      expect(read(pattern, style, [`A copy is ${closed}.`])).toEqual([label])
    })

  it.each(ROUNDS)('reads the separator with no space on one side only, for the pattern $pattern ($style)',
    ({ pattern, style, spaced }) => {
      // "Annexure -II" and "Annexure- II": one side touching, the other not. Both are the same label.
      const found = /^(.*?)\s*-\s*(.*)$/u.exec(spaced)
      const head = found?.[1] ?? ''
      const tail = found?.[2] ?? ''
      expect(read(pattern, style, [`A copy is ${head} -${tail}.`])).toEqual([labelOf(pattern, style, 2)])
      expect(read(pattern, style, [`A copy is ${head}- ${tail}.`])).toEqual([labelOf(pattern, style, 2)])
    })

  it.each(ROUNDS)('reads a dash of another kind in place of the separator, for the pattern $pattern ($style)',
    ({ pattern, style, spaced }) => {
      // An en dash or an em dash where the template prints a hyphen: the same gap, so the same label.
      expect(read(pattern, style, [`A copy is ${spaced.replace(' - ', ' \u2013 ')}.`])).toEqual([labelOf(pattern, style, 2)])
      expect(read(pattern, style, [`A copy is ${spaced.replace(' - ', ' \u2014 ')}.`])).toEqual([labelOf(pattern, style, 2)])
    })

  it('reads the label in the middle of a sentence, in either case, without reading a longer number', () => {
    // "Annexure-1" is label 1 and "Annexure-11" is label 11: a number is never cut out of a longer one, with a
    // separator or without.
    expect(read('Annexure - {n}', 'arabic', ['The copy at Annexure-1 is filed.', 'The copy at annexure-11 is filed.']))
      .toEqual([labelOf('Annexure - {n}', 'arabic', 1), labelOf('Annexure - {n}', 'arabic', 11)])
  })

  it('reads a list of annexures written with the numbers alone', () => {
    // A list is followed by the number alone, so the separator of the pattern never stands in its way.
    expect(read('Annexure - {n}', 'arabic', ['See Annexures 1 to 3.'])).toEqual([
      labelOf('Annexure - {n}', 'arabic', 1), labelOf('Annexure - {n}', 'arabic', 2),
      labelOf('Annexure - {n}', 'arabic', 3),
    ])
  })
})

// No other label moves. Every pattern the app ships or a test writes, in the spellings that were already read, with the
// exact labels each one gives today. A change here is a change to a file that has already been filed by hand.
const UNCHANGED: readonly { pattern: string; style: string; text: string; numbers: readonly number[] }[] = [
  { pattern: 'Annexure No. {n}', style: 'arabic', text: 'The copy is Annexure No. 1.', numbers: [1] },
  { pattern: 'Annexure No. {n}', style: 'arabic', text: 'The copy is Annexure No.1.', numbers: [1] },
  { pattern: 'Annexure No. {n}', style: 'arabic', text: 'The copy is Annexure No 1.', numbers: [1] },
  { pattern: 'Annexure {n}', style: 'arabic', text: 'The copies are Annexures 1, 2 and 4.', numbers: [1, 2, 4] },
  { pattern: 'Annexure {n}', style: 'arabic', text: 'The copies are Annexures 1 to 3.', numbers: [1, 2, 3] },
  { pattern: 'Annexure {n}', style: 'arabic', text: 'The copy at Annexure 11 is filed.', numbers: [11] },
  { pattern: 'Annexure-{n}', style: 'arabic', text: 'The copy at Annexure-2 is filed.', numbers: [2] },
  { pattern: 'Annexure-{n}', style: 'arabic', text: 'The copy at Annexure - 2 is filed.', numbers: [2] },
  { pattern: 'Exhibit P-{n}', style: 'arabic', text: 'The copies are Exhibits P-1 and P-2.', numbers: [1, 2] },
  { pattern: 'Exhibit P-{n}', style: 'arabic', text: 'The copies are Exhibit P1-P3.', numbers: [1, 2, 3] },
  { pattern: 'Exhibit P-{n}', style: 'arabic', text: 'The copies are Exhibit P-1 to P-3.', numbers: [1, 2, 3] },
  { pattern: 'Zq Exhibit {n}', style: 'arabic', text: 'The copy is Zq Exhibit 1.', numbers: [1] },
  { pattern: 'Annexure {n}', style: 'lower_roman', text: 'The copy is Annexure ii.', numbers: [2] },
  { pattern: 'Annexure {n}', style: 'lower_roman', text: 'The copy is Annexure II.', numbers: [2] },
  { pattern: 'अनुलग्नक {n}', style: 'arabic', text: 'प्रति अनुलग्नक 2 है।', numbers: [2] },
]

describe('no other label changes', () => {
  it.each(UNCHANGED)('reads "$text" as the label of $numbers for the pattern $pattern',
    ({ pattern, style, text, numbers }) => {
      expect(read(pattern, style, [text])).toEqual(numbers.map((n) => labelOf(pattern, style, n)))
    })

  it('still reads a label the sentence writes with a different separator inside one word', () => {
    // The same class as the separator that is a word of its own: "P-1" for the label "P/1". An advocate writing the
    // sentence either way names the same copy, so the copy is not called unreferenced.
    expect(read('Exhibit P/{n}', 'arabic', ['The copies are Exhibit P-1 and Exhibit P/2.']))
      .toEqual([labelOf('Exhibit P/{n}', 'arabic', 1), labelOf('Exhibit P/{n}', 'arabic', 2)])
  })

  it('reads no label out of a word that only starts with one', () => {
    // "Annexure" alone is the word, not a number, and the sentence says so: an empty label, never a made-up one.
    expect(read('Annexure - {n}', 'arabic', ['Annexure of the petitioners is filed.'])).toEqual([''])
  })
})
