// Piece S4B-FIN: typing a word at a time, and the words of court Hindi an advocate types into a field.
//
// What this file pins:
//   1. a half-typed word stays as it was typed, and a space, a sign of punctuation or Enter is what finishes it;
//   2. only the text typed since the last conversion is read, so English that stood in the field before is untouched;
//   3. a mask, a placeholder, an email address, a web address, a file name and a word with a capital letter are never
//      converted, even when they are typed after the switch was turned on;
//   4. every word of the list below, typed one letter at a time, gives the spelling a reader expects. The words the
//      scheme cannot spell are named in the progress file (out17/S4B-FIN.progress.txt), not left as silent mistakes.
import { describe, expect, it } from 'vitest'
import { hindiSoundCommit } from './hindiSoundText'
import type { HindiSoundTypedOptions } from './hindiSoundText'

/** Types one character at a time, as an advocate's keyboard does, and returns the field as it ends up. */
const typeIt = (steps: string, from = ''): string => {
  let text = from
  let base = from
  if (from !== '') return from
  for (const char of steps) {
    text += char
    const step = hindiSoundCommit(text, base, text.length, {})
    text = step.text
    if (step.changed) base = step.text
  }
  return text
}

/** The words of court Hindi a reader expects, and the letters an advocate types to get them. */
const COURT_WORDS: readonly (readonly [string, string])[] = [
  ['nyayalaya', 'न्यायालय'],
  ['nyaay', 'न्याय'],
  ['vaadee', 'वादी'],
  ['prativaadee', 'प्रतिवादी'],
  ['yaachikaa', 'याचिका'],
  ['aadesh', 'आदेश'],
  ['shapath', 'शपथ'],
  ['patra', 'पत्र'],
  ['adhivaktaa', 'अधिवक्ता'],
  ['adaalat', 'अदालत'],
  ['aavedan', 'आवेदन'],
  ['gavaah', 'गवाह'],
  ['saakshee', 'साक्षी'],
  ['dastaavej', 'दस्तावेज'],
  ['praarthanaa', 'प्रार्थना'],
  ['sunavaaee', 'सुनवाई'],
  ['phaisalaa', 'फैसला'],
  ['virodh', 'विरोध'],
  ['vivaad', 'विवाद'],
  ['sambandh', 'सम्बन्ध'],
  ['taareekh', 'तारीख'],
  ['din', 'दिन'],
  ['maah', 'माह'],
  ['saal', 'साल'],
  ['sthaan', 'स्थान'],
  ['nagar', 'नगर'],
  ['jilaa', 'जिला'],
  ['tahaseel', 'तहसील'],
  ['adhikaaree', 'अधिकारी'],
  ['adhikaar', 'अधिकार'],
  ['kaanoon', 'कानून'],
  ['khulaasaa', 'खुलासा'],
  ['bayaan', 'बयान'],
  ['sootra', 'सूत्र'],
  ['saakshya', 'साक्ष्य'],
  ['abhilekh', 'अभिलेख'],
  ['lekha', 'लेख'],
  ['anusaar', 'अनुसार'],
  ['adhyaay', 'अध्याय'],
  ['dhaaraa', 'धारा'],
  ['vidhi', 'विधि'],
  ['mantree', 'मन्त्री'],
  ['nyaayaadheesh', 'न्यायाधीश'],
  ['abhiyukta', 'अभियुक्त'],
  ['aaropee', 'आरोपी'],
  ['aarop', 'आरोप'],
  ['thaanaa', 'थाना'],
  ['chaukee', 'चौकी'],
  ['pulis', 'पुलिस'],
  ['raajya', 'राज्य'],
  ['kendreeya', 'केन्द्रीय'],
  ['vakaalat', 'वकालत'],
  ['muqadamaa', 'मुकदमा'],
  ['gavaahee', 'गवाही'],
  ['prastut', 'प्रस्तुत'],
  ['parivartita', 'परिवर्तित'],
  ['prabhaav', 'प्रभाव'],
  ['nibandhan', 'निबन्धन'],
  ['shapathapatra', 'शपथपत्र'],
  ['javaab', 'जवाब'],
  ['savaal', 'सवाल'],
  ['uttar', 'उत्तर'],
  ['prashn', 'प्रश्न'],
  ['saabit', 'साबित'],
  ['vakeel', 'वकील'],
  ['sthaayee', 'स्थायी'],
  ['nyaayik', 'न्यायिक'],
  ['pratinidhitva', 'प्रतिनिधित्व'],
  ['vidhaan', 'विधान'],
  ['kshamaa', 'क्षमा'],
  ['jabaanee', 'जबानी'],
  ['utprerak', 'उत्प्रेरक'],
  ['anurodh', 'अनुरोध'],
  ['niyukt', 'नियुक्त'],
  ['nivedan', 'निवेदन'],
  ['adhiveshan', 'अधिवेशन'],
  ['tathya', 'तथ्य'],
]

describe('a word typed letter by letter', () => {
  it('keeps a half-typed word as it is typed and converts it at the space', () => {
    // Every letter of the word on its own changes nothing.
    let text = ''
    let base = ''
    for (const char of 'nyayalaya') {
      text += char
      const step = hindiSoundCommit(text, base, text.length, {})
      expect(step.text, char).toBe(text)
      expect(step.changed, char).toBe(false)
      text = step.text
      base = step.text
    }
    expect(text).toBe('nyayalaya')
    // The space is what finishes the word.
    const afterSpace = hindiSoundCommit('nyayalaya ', '', 10, {})
    expect(afterSpace.text).toBe('न्यायालय ')
    expect(afterSpace.caret).toBe(9)
  })

  it('gives the whole sentence of the brief when it is typed one letter at a time', () => {
    expect(typeIt('nyayalaya kal ')).toBe('न्यायालय कल ')
    expect(typeIt('nyayalaya kal band rahegaa ')).toBe('न्यायालय कल बन्द रहेगा ')
  })

  it('ends a word at a sign of punctuation and at Enter as well as at a space', () => {
    expect(typeIt('kal,')).toBe('कल,')
    // A dot may stand inside an address, so the word waits for the space after it (or for leaving the field).
    expect(typeIt('kal.')).toBe('kal.')
    expect(typeIt('kal. ')).toBe('कल. ')
    expect(hindiSoundCommit('kal.', '', 4, { final: true }).text).toBe('कल.')
    expect(typeIt('kal\n')).toBe('कल\n')
    expect(typeIt('kal, ghar ')).toBe('कल, घर ')
    // A bar is the danda, and it ends the word in front of it.
    expect(typeIt('kal |')).toBe('कल ।')
  })

  it('leaves the word the caret still touches as typed until the field is left', () => {
    // Leaving the field is what finishes the last word.
    expect(hindiSoundCommit('nyayalaya kal', '', 14, { final: true })).toEqual({
      text: 'न्यायालय कल',
      caret: 11,
      changed: true,
    })
    // Nothing left to do: converted text converts to itself.
    expect(hindiSoundCommit('न्यायालय कल', '', 12, { final: true }).changed).toBe(false)
  })

  it('keeps the caret inside the text it converted before, so typing goes on at the same place', () => {
    const step = hindiSoundCommit('kal ghar ', '', 9, {})
    expect(step.text).toBe('कल घर ')
    expect(step.caret).toBe(6)
    expect(step.text.slice(0, step.caret)).toBe('कल घर ')
  })
})

describe('only what was typed since the last conversion', () => {
  it('leaves English that stood in the field before the switch exactly as it was', () => {
    const base = 'IPC Section 106 was read with the order dated 3 March 2026.'
    const text = `${base} nyayalaya `
    const step = hindiSoundCommit(text, base, text.length, {})
    expect(step.text.startsWith(base)).toBe(true)
    expect(step.text).toBe(`${base} न्यायालय `)
  })

  it('leaves an English word alone even when the caret is put in the middle of it', () => {
    const base = 'Section 106'
    // The advocate clicks between "Sec" and "tion" and types "abc": the word holds letters that stood there before.
    const step = hindiSoundCommit('Secabction 106 ', base, 11, {})
    expect(step.text).toBe('Secabction 106 ')
    expect(step.changed).toBe(false)
  })

  it('reads a word typed after the last conversion', () => {
    // "कल " was converted once: the letters typed after it are the advocate's new word, so they convert.
    const step = hindiSoundCommit('कल gh ', 'कल ', 6, {})
    expect(step.text).toBe('कल घ ')
  })

  it('converts a word typed after a conversion, and not the Devanagari before it', () => {
    const base = 'न्यायालय '
    const step = hindiSoundCommit('न्यायालय kal ', base, 13, {})
    expect(step.text).toBe('न्यायालय कल ')
  })
})

describe('what is never converted', () => {
  const typed = (text: string, options?: HindiSoundTypedOptions): string =>
    hindiSoundCommit(text, '', text.length, { ...(options ?? {}), final: true }).text

  it('keeps a mask, a placeholder and a brace run as they are', () => {
    expect(typed('[[PARTY_1]] ')).toBe('[[PARTY_1]] ')
    expect(typed('[PARTY_1] ')).toBe('[PARTY_1] ')
    expect(typed('{{name}} ')).toBe('{{name}} ')
    expect(typed('{name} ')).toBe('{name} ')
    // A lower case word beside them is still a word.
    expect(typed('[[PARTY_1]] ne ')).toBe('[[PARTY_1]] ने ')
  })

  it('keeps a word with a capital letter, an email address, a web address and a file name', () => {
    expect(typed('Kal ')).toBe('Kal ')
    expect(typed('IPC Section 106 ')).toBe('IPC Section 106 ')
    expect(typed('advocate@example.com ')).toBe('advocate@example.com ')
    expect(typed('https://example.com/a?b=1 ')).toBe('https://example.com/a?b=1 ')
    expect(typed('orders.docx ')).toBe('orders.docx ')
  })

  it('keeps a digit run as typed and follows the draft for its numerals', () => {
    expect(typed('din 3 ')).toBe('दिन 3 ')
    expect(typed('din 3 ', { digits: 'devanagari' })).toBe('दिन ३ ')
  })

  it('never throws on hostile input and never moves text it did not convert', () => {
    const hostile = ['', ' ', '\u0000', '[[', ']]', '[[PARTY_', '@', 'http://', 'a.b', 'क', '{{name}}',
      'x'.repeat(2000), '<b>nyayalaya</b>', '\\u0000kal', '**kal**']
    for (const text of hostile) expect(() => hindiSoundCommit(text, '', text.length, {}), JSON.stringify(text.slice(0, 12))).not.toThrow()
    for (const text of hostile) expect(() => hindiSoundCommit(text, text.slice(1), Number.NaN, { final: true })).not.toThrow()
    // A base that is not a string, and a caret that is not a number, are read as "nothing was typed".
    expect(hindiSoundCommit('kal ', undefined as unknown as string, 4, {}).text).toBe('कल ')
    expect(Number.isInteger(hindiSoundCommit('kal ', '', 1e9, {}).caret)).toBe(true)
  })
})

describe('the words of court Hindi, typed one letter at a time', () => {
  it('gives the spelling a reader expects for every word of the list', () => {
    expect(COURT_WORDS.length).toBeGreaterThanOrEqual(60)
    for (const [roman, devanagari] of COURT_WORDS) {
      expect(typeIt(`${roman} `), roman).toBe(`${devanagari} `)
    }
  })

  it('gives the whole list as one field, typed in one go', () => {
    const source = COURT_WORDS.map(([roman]) => roman).join(' ')
    const wanted = COURT_WORDS.map(([, devanagari]) => devanagari).join(' ')
    expect(typeIt(`${source} `)).toBe(`${wanted} `)
  })
})
