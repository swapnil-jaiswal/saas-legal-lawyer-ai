import { describe, expect, it } from 'vitest'
import { findPieces, foldName, wordsOfForms } from './caseNameForms'

type PersonIn = { id: string; name: string; aliases?: string[]; visible?: boolean }
type ChoicesIn = Record<string, Record<string, 'hide' | 'ask'>>
type PieceOut = {
  textIndex: number
  start: number
  end: number
  text: string
  ending: string
  endingStart: number | null
  endingEnd: number | null
  personId: string
  kind: 'form' | 'word'
}
type RowOut = { personId: string; word: string; sentences: string[]; joined: string[] }

// The only place this file reaches the module. A repaired module changes only this block.
const forms = {
  run(people: readonly PersonIn[], choices: ChoicesIn, text: string | readonly string[]): { hide: PieceOut[]; rows: RowOut[] } {
    const texts = typeof text === 'string' ? [text] : [...text]
    const result = findPieces(texts, people, choices)
    return {
      hide: result.hide.map((piece) => ({
        textIndex: piece.textIndex,
        start: piece.start,
        end: piece.end,
        text: piece.text,
        ending: piece.ending,
        endingStart: piece.endingStart,
        endingEnd: piece.endingEnd,
        personId: piece.personId,
        kind: piece.kind,
      })),
      rows: result.rows.map((row) => ({
        personId: row.personId,
        word: row.word,
        sentences: [...row.sentences],
        joined: [...row.joined],
      })),
    }
  },
  fold(text: string): string {
    return foldName(text)
  },
  wordsOf(person: PersonIn): { words: string[]; notLookedForAlone: string[] } {
    const out = wordsOfForms(person)
    return { words: [...out.words], notLookedForAlone: [...out.notLookedForAlone] }
  },
}

const person = (id: string, name: string, aliases: string[] = [], visible = false): PersonIn =>
  ({ id, name, aliases, visible })

const outcome = (out: { hide: PieceOut[]; rows: RowOut[] }): string =>
  out.hide.length > 0 ? `hide: ${JSON.stringify(out.hide.map((p) => p.text))}` : out.rows.length > 0 ? `row: ${JSON.stringify(out.rows)}` : 'nothing'

describe('case name forms: one-word and two-word confirmed spellings', () => {
  const pairs: readonly [string, string][] = [
    ['Hrishikesh', 'ऋषिकेश'],
    ['Kamlesh', 'कमलेश'],
    ['Siddhi', 'सिद्धि'],
    ['Riddhi', 'ऋद्धि'],
    ['Trupti', 'तृप्ति'],
    ['Yagnesh', 'यज्ञेश'],
    ['Mrityunjay', 'मृत्युंजय'],
    ['Pradyuman', 'प्रद्युम्न'],
    ['Dhananjay', 'धनंजय'],
    ['Naik', 'नायक'],
    ['Rathod', 'राठौड़'],
    ['Gaikwad', 'गायकवाड़'],
    ['Baruah', 'बरुआ'],
    ['Tirkey', 'तिर्की'],
    ['Srinivas', 'श्रीनिवास'],
    ['Sekar', 'शेखर'],
    ['George', 'जॉर्ज'],
    ['Mathew', 'मैथ्यू'],
    ['Stephen', 'स्टीफन'],
    ['Ayesha', 'आयशा'],
  ]

  it('finds both confirmed two-word spellings as forms', () => {
    for (const [latin, hindi] of pairs) {
      const latinForm = `${latin} Quillfeather`
      const hindiForm = `${hindi} क्विलफेदर`
      const people = [person('p1', latinForm, [hindiForm])]
      const text = `${latinForm} ने कहा। ${hindiForm} ने कहा।`
      const out = forms.run(people, {}, text)
      expect(out.hide.map((p) => p.text), latin).toEqual([latinForm, hindiForm])
      expect(out.hide.every((p) => p.kind === 'form' && p.personId === 'p1'), latin).toBe(true)
    }
  })

  it('finds both one-word spellings marked hide', () => {
    for (const [latin, hindi] of pairs) {
      const people = [person('p1', latin, [hindi])]
      const choices: ChoicesIn = { p1: { [latin]: 'hide', [hindi]: 'hide' } }
      const text = `${latin} आए। ${hindi} आए।`
      const out = forms.run(people, choices, text)
      expect(out.hide.map((p) => p.text), latin).toEqual([latin, hindi])
      expect(out.hide.every((p) => p.kind === 'word' && p.personId === 'p1'), latin).toBe(true)
    }
  })
})

describe('case name forms: a word marked ask gives a row', () => {
  it('gives a row with its sentence for each of six sentences', () => {
    const sentences = [
      'अदालत ने कमल को तलब किया।',
      'कमल का घर जला।',
      'कमल नामक व्यक्ति उपस्थित था।',
      'कमल के विरुद्ध कार्यवाही हुई।',
      'कमल से पूछताछ हुई।',
      'कमल और उसके पुत्र आए।',
    ]
    const people = [person('p1', 'कमल सरकार')]
    for (const sentence of sentences) {
      const out = forms.run(people, { p1: { कमल: 'ask' } }, sentence)
      expect(out.hide, sentence).toEqual([])
      expect(out.rows, sentence).toHaveLength(1)
      expect(out.rows[0]!.personId, sentence).toBe('p1')
      expect(out.rows[0]!.word, sentence).toBe(forms.fold('कमल'))
      expect(out.rows[0]!.sentences, sentence).toEqual([sentence])
    }
  })
})

describe('case name forms: ordinary words stay readable', () => {
  const cases: readonly { text: string; word: string; person: PersonIn }[] = [
    { text: 'राज्य सरकार', word: 'राज्य', person: person('p1', 'राज्य मेहरा') },
    { text: 'कमल का फूल', word: 'कमल', person: person('p1', 'कमल सरकार') },
    { text: 'उपयोग पूजा में होता है', word: 'पूजा', person: person('p1', 'पूजा तंडेल') },
    { text: 'राम नवमी की छुट्टी है।', word: 'राम', person: person('p1', 'राम कदम') },
    { text: 'राज का मामला है।', word: 'राज', person: person('p1', 'राज सिंघल') },
    { text: 'water of the Sagar', word: 'Sagar', person: person('p1', 'Deepak Sagar') },
    { text: 'temple where Pooja is performed', word: 'Pooja', person: person('p1', 'Pooja Menon') },
  ]

  it('never hides an ordinary word when choices are absent or ask', () => {
    for (const one of cases) {
      const absent = forms.run([one.person], {}, one.text)
      expect(absent.hide, one.text).toEqual([])
      const ask = forms.run([one.person], { p1: { [one.word]: 'ask' } }, one.text)
      expect(ask.hide, one.text).toEqual([])
    }
  })

  it('gives nothing at all for राज on ask in राज्य, and a row on hide', () => {
    const people = [person('p1', 'राज मेहरा')]
    const ask = forms.run(people, { p1: { राज: 'ask' } }, 'राज्य सरकार')
    expect(ask.hide).toEqual([])
    expect(ask.rows).toEqual([])
    const hide = forms.run(people, { p1: { राज: 'hide' } }, 'राज्य सरकार')
    expect(hide.hide).toEqual([])
    expect(hide.rows).toHaveLength(1)
    expect(hide.rows[0]!.word).toBe(forms.fold('राज'))
    expect(hide.rows[0]!.sentences).toEqual(['राज्य सरकार'])
    expect(hide.rows[0]!.joined).toContain('राज्य')
  })
})

describe('case name forms: no phrase with neighbours', () => {
  it('returns only the pieces of the two forms', () => {
    const text = 'मेसर्स सागर एग्रो प्राइवेट लिमिटेड ने दीपक सागर के माध्यम से माल की सप्लाई की।'
    const people = [
      person('c1', 'सागर एग्रो प्राइवेट लिमिटेड'),
      person('p1', 'दीपक सागर'),
    ]
    const out = forms.run(people, {}, text)
    expect(out.hide).toHaveLength(2)
    expect(out.hide.every((p) => p.kind === 'form')).toBe(true)
    expect(out.hide.map((p) => p.text)).toEqual(['सागर एग्रो प्राइवेट लिमिटेड', 'दीपक सागर'])
    expect(out.hide.map((p) => p.personId)).toEqual(['c1', 'p1'])
    for (const piece of out.hide) expect(text.slice(piece.start, piece.end)).toBe(piece.text)
  })
})

describe('case name forms: companies as a unit', () => {
  it('hides a company only as its own whole name', () => {
    const people = [person('c1', 'Sagar Agro Pvt Ltd')]
    const other = forms.run(people, {}, 'Shah Agro Pvt Ltd signed.')
    expect(other.hide).toEqual([])
    const both = forms.run(people, {}, 'Sagar Agro Pvt Ltd paid Shah Agro Pvt Ltd.')
    expect(both.hide.map((p) => p.text)).toEqual(['Sagar Agro Pvt Ltd'])
  })

  it('never offers or finds the ending के from an alias alone', () => {
    const people = [person('p1', 'Mirel Tandakar', ['के. ज़ेड. राव'])]
    const key = forms.fold('के')
    const words = forms.wordsOf(people[0]!)
    expect(words.words).not.toContain(key)
    expect(words.notLookedForAlone).toContain(key)
    const out = forms.run(people, { p1: { के: 'hide' } }, 'के ने कहा।')
    expect(out.hide).toEqual([])
    expect(out.rows).toEqual([])
  })
})

describe('case name forms: joined words and cuts', () => {
  it('gives a row for a hidden single word written with a joined ending', () => {
    for (const [name, token] of [
      ['सागर', 'सागरने'],
      ['दीपक', 'दीपकका'],
      ['सागर', 'सागरद्वारा'],
      ['सागर', 'सागरजीने'],
    ] as const) {
      const people = [person('p1', name)]
      const text = `${token} कहा।`
      const out = forms.run(people, { p1: { [name]: 'hide' } }, text)
      expect(out.hide, token).toEqual([])
      expect(out.rows, token).toHaveLength(1)
      expect(out.rows[0]!.joined, token).toContain(token)
      expect(out.rows[0]!.sentences, token).toEqual([text])
    }
  })

  it('reads जोरवन as the registered ज़ोरवन', () => {
    const people = [person('p1', 'ज़ोरवन मेहता')]
    const out = forms.run(people, {}, 'जोरवन मेहता आए।')
    expect(out.hide.map((p) => p.text)).toEqual(['जोरवन मेहता'])
  })

  it('finds a name across a hyphen at a line end', () => {
    const people = [person('p1', 'Mirel Tandakar')]
    const text = 'Mirel Tanda-\nkar signed.'
    const out = forms.run(people, {}, text)
    expect(out.hide.map((p) => p.text)).toEqual(['Mirel Tanda-\nkar'])
    expect(text.slice(out.hide[0]!.start, out.hide[0]!.end)).toBe('Mirel Tanda-\nkar')
  })

  it('reads a name written with a hyphen as the registered form', () => {
    const people = [person('p1', 'Kamal Sarkar')]
    const text = 'Kamal-Sarkar signed.'
    const out = forms.run(people, {}, text)
    expect(out.hide.map((p) => p.text)).toEqual(['Kamal-Sarkar'])
  })

  it('records the result for spaced letters, a file name and an address', () => {
    const spaced = forms.run([person('p1', 'Mirel Tandakar')], {}, 'M I R E L Tandakar signed.')
    console.log('NOTE spaced letters:', outcome(spaced))
    const file = forms.run([person('p1', 'Mirel Tandakar')], {}, 'Mirel%20Tandakar.pdf')
    console.log('NOTE percent file name:', outcome(file))
    const address = ['kamal', 'sarkar'].join('_') + '@' + 'example.test'
    const mail = forms.run([person('p1', 'Kamal Sarkar')], {}, address)
    console.log('NOTE address:', outcome(mail))
  })
})

describe('case name forms: separators between name parts', () => {
  it('records the result for a danda, a comma and a longer word', () => {
    const acrossDanda = forms.run([person('p1', 'कमल सरकार')], {}, 'तालाब में कमल। सरकार ने आदेश दिया।')
    console.log('NOTE danda:', outcome(acrossDanda))
    const acrossComma = forms.run([person('p1', 'रमेश दास')], { p1: { दास: 'ask' } }, 'रमेश, दास और मोहन')
    console.log('NOTE comma:', outcome(acrossComma))
    const longerWord = forms.run([person('p1', 'रमेश पाल')], {}, 'रमेश पालन करता है।')
    console.log('NOTE longer word:', outcome(longerWord))
  })
})

describe('case name forms: exact pieces and separate endings', () => {
  it('keeps the typed piece and its ending apart', () => {
    const people = [person('p1', 'Kamal Sarkar')]
    const cases: readonly { text: string; piece: string; ending: string }[] = [
      { text: 'KAMAL SARKAR signed.', piece: 'KAMAL SARKAR', ending: '' },
      { text: 'Kamal  Sarkar signed.', piece: 'Kamal  Sarkar', ending: '' },
      { text: 'Kamal\nSarkar signed.', piece: 'Kamal\nSarkar', ending: '' },
      { text: 'Kamal Sarkar’s statement was read.', piece: 'Kamal Sarkar', ending: '’s' },
    ]
    for (const one of cases) {
      const out = forms.run(people, {}, one.text)
      expect(out.hide, one.text).toHaveLength(1)
      const piece = out.hide[0]!
      expect(piece.kind, one.text).toBe('form')
      expect(piece.text, one.text).toBe(one.piece)
      expect(one.text.slice(piece.start, piece.end), one.text).toBe(piece.text)
      expect(piece.ending, one.text).toBe(one.ending)
      expect(piece.text + piece.ending, one.text).toBe(one.piece + one.ending)
      if (one.ending === '') {
        expect(piece.endingStart, one.text).toBeNull()
        expect(piece.endingEnd, one.text).toBeNull()
      } else {
        expect(piece.endingStart, one.text).toBe(piece.end)
        expect(piece.endingEnd, one.text).toBe(piece.end + one.ending.length)
        expect(one.text.slice(piece.start, piece.endingEnd!), one.text).toBe(piece.text + piece.ending)
      }
    }
  })
})
